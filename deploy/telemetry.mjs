import { AsyncLocalStorage } from 'node:async_hooks'
import { randomBytes } from 'node:crypto'
import { channel } from 'node:diagnostics_channel'
import { monitorEventLoopDelay } from 'node:perf_hooks'

const id = size => randomBytes(size).toString('hex')
const stamp = ms => String(BigInt(Math.round((performance.timeOrigin + ms) * 1000)) * 1000n)
const attr = (key, value) => ({ key, value: { stringValue: String(value) } })
const operations = new Set(['puzzle', 'archive', 'search', 'visit', 'turn.guess', 'turn.hint',
  'turn.open', 'turn.leave', 'turn', 'result', 'comparison', 'sqlite.write', 'analytics.write'])

export function routeName(path) {
  if (path.startsWith('/_serverFn/')) return 'rpc'
  if (path.startsWith('/play/')) return 'game'
  if (path.startsWith('/og/')) return 'card'
  return ({ '/': 'home', '/archive': 'archive', '/sitemap.xml': 'sitemap', '/healthz': 'health' })[path] ?? 'other'
}

// No URLs, headers, request bodies, user identifiers, exception text or SQL.
export function instrument(fetchApp, { env = process.env, send = fetch, now = Date.now } = {}) {
  const { SNUBBED_OTEL_HOST: host, SNUBBED_OTEL_TOKEN: token } = env
  if (!host || !token) return Object.assign(request => fetchApp(request), { close: async () => {} })
  if (!/^[a-z0-9.-]+\.betterstackdata\.com$/.test(host)) throw new Error('Invalid telemetry host')
  const context = new AsyncLocalStorage()
  const events = channel('snubbed.operation')
  const collect = event => {
    const active = context.getStore()
    if (!active || !operations.has(event.name)) return
    if (active.name === 'rpc') active.name = event.name
    if (event.ms != null || event.failed) active.events.push({ ...event, end: performance.now() })
  }
  events.subscribe(collect)
  const loop = monitorEventLoopDelay({ resolution: 20 })
  loop.enable()
  let spans = []
  const totals = new Map()

  const backlog = []
  let bytes = 0
  let dropped = 0
  let inFlight

  function drop(item) {
    bytes -= item.size
    dropped++
    console.warn('Telemetry batch dropped', item.path === '/' ? 'logs' : 'spans', dropped)
  }

  function enqueue(path, data) {
    const body = JSON.stringify(data)
    const size = Buffer.byteLength(body)
    backlog.push({ path, body, size, created: now(), due: now(), attempts: 0 })
    bytes += size
    while (backlog.length > 24 || bytes > 4 * 1024 * 1024) drop(backlog.shift())
  }

  async function deliver(item) {
    if (now() - item.created > 180000) return drop(item)
    try {
      const response = await send('https://' + host + item.path, {
        method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: item.body, redirect: 'error', signal: AbortSignal.timeout(5000),
      })
      await response.body?.cancel()
      if (!response.ok) throw new Error(String(response.status))
      bytes -= item.size
    } catch (error) {
      console.warn('Telemetry delivery failed', item.path === '/' ? 'logs' : 'spans',
        /^\d{3}$/.test(error?.message) ? error.message : 'transport')
      if (++item.attempts >= 6) return drop(item)
      item.due = now() + Math.min(60000, 10000 * 2 ** (item.attempts - 1))
      backlog.push(item)
    }
  }

  function collectBatch() {
    const lag = Math.round(loop.max / 1e6)
    loop.reset()
    if (!totals.size) return
    const batch = spans
    spans = []
    const logs = [...totals.values()].map(row => ({
      ...row, message: 'Snubbed ' + row.operation, event_loop_ms: lag, dropped_batches: dropped,
    }))
    totals.clear()
    enqueue('/', logs)
    if (batch.length) enqueue('/v1/traces', { resourceSpans: [{
      resource: { attributes: [attr('service.name', 'snubbed')] },
      scopeSpans: [{ scope: { name: 'snubbed' }, spans: batch }],
    }] })
  }

  async function flush(force = false) {
    if (inFlight) await inFlight
    collectBatch()
    const due = []
    for (let i = backlog.length - 1; i >= 0; i--) {
      if (force || backlog[i].due <= now()) due.push(...backlog.splice(i, 1))
    }
    inFlight = Promise.all(due.reverse().map(deliver))
    await inFlight
  }
  const timer = setInterval(flush, 10000)
  timer.unref()
  async function close() {
    clearInterval(timer)
    events.unsubscribe(collect)
    await flush(true)
    if (backlog.length) await flush(true)
    for (const item of backlog.splice(0)) drop(item)
    loop.disable()
    context.disable()
  }

  async function handle(request) {
    const active = { name: routeName(new URL(request.url).pathname), events: [] }
    const start = performance.now()
    let code = 500
    try {
      const response = await context.run(active, () => fetchApp(request))
      code = response.status
      return response
    } finally {
      const end = performance.now()
      const duration = Math.ceil(end - start)
      const failed = code >= 500 || active.events.some(e => e.failed)
      const status = Math.floor(code / 100) + 'xx'
      const name = active.name
      const key = name + status
      const row = totals.get(key) ?? { operation: name, status, requests: 0, failures: 0, slow: 0,
        duration_ms: 0, max_ms: 0, sqlite_ms: 0, busy_retries: 0 }
      row.requests++
      row.failures += Number(failed)
      row.slow += Number(duration >= 1000)
      row.duration_ms += duration
      row.max_ms = Math.max(row.max_ms, duration)
      for (const event of active.events) {
        if (event.name === 'sqlite.write') row.sqlite_ms += Math.round(event.ms ?? 0)
        row.busy_retries += event.busy ?? 0
      }
      totals.set(key, row)
      const incident = active.events.find(e => e.incident)?.incident
      if (failed) console.warn(JSON.stringify({ operation: name, status, duration, incident }))
      if (spans.length < 512 && (failed || duration >= 1000 || name === 'health' || Math.random() < 0.1)) {
        const traceId = id(16)
        const spanId = id(8)
        spans.push({ traceId, spanId, name: 'snubbed.' + name, kind: 2,
          startTimeUnixNano: stamp(start), endTimeUnixNano: stamp(end),
          attributes: [attr('http.response.status_code', code), ...(incident ? [attr('incident', incident)] : [])], status: { code: failed ? 2 : 1 } })
        for (const event of active.events) {
          if (spans.length >= 512) break
          if (event.name === name && !['puzzle', 'archive', 'search'].includes(name)) continue
          const from = event.end - (event.ms ?? 0)
          spans.push({ traceId, spanId: id(8), parentSpanId: spanId, name: event.name, kind: 1,
            startTimeUnixNano: stamp(Math.max(start, from)), endTimeUnixNano: stamp(event.end),
            attributes: event.busy == null ? [] : [attr('busy_retries', event.busy)], status: { code: event.failed ? 2 : 1 } })
        }
      }
    }
  }
  return Object.assign(handle, { flush, close })
}
