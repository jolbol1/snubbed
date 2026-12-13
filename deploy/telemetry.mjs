import { AsyncLocalStorage } from 'node:async_hooks'
import { randomBytes } from 'node:crypto'
import { channel } from 'node:diagnostics_channel'
import { monitorEventLoopDelay } from 'node:perf_hooks'

const id = size => randomBytes(size).toString('hex')
const stamp = ms => String(BigInt(Math.round((performance.timeOrigin + ms) * 1000)) * 1000n)
const attr = (key, value) => ({ key, value: { stringValue: String(value) } })
const operations = new Set(['puzzle', 'archive', 'search', 'visit', 'turn.guess', 'turn.hint',
  'turn.open', 'turn.leave', 'sqlite.write', 'analytics.write'])

export function routeName(path) {
  if (path.startsWith('/_serverFn/')) return 'rpc'
  if (path.startsWith('/play/')) return 'game'
  if (path.startsWith('/og/')) return 'card'
  return ({ '/': 'home', '/archive': 'archive', '/sitemap.xml': 'sitemap', '/healthz': 'health' })[path] ?? 'other'
}

// No URLs, headers, request bodies, user identifiers, exception text or SQL.
export function instrument(fetchApp) {
  const { SNUBBED_OTEL_HOST: host, SNUBBED_OTEL_TOKEN: token } = process.env
  if (!host || !token) return fetchApp
  if (!/^[a-z0-9.-]+\.betterstackdata\.com$/.test(host)) throw new Error('Invalid telemetry host')
  const context = new AsyncLocalStorage()
  channel('snubbed.operation').subscribe(event => {
    const active = context.getStore()
    if (!active || !operations.has(event.name)) return
    if (active.name === 'rpc') active.name = event.name
    active.events.push({ ...event, end: performance.now() })
  })
  const loop = monitorEventLoopDelay({ resolution: 20 })
  loop.enable()
  let spans = []
  const totals = new Map()

  async function post(path, data) {
    const response = await fetch('https://' + host + path, {
      method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(data), redirect: 'error', signal: AbortSignal.timeout(5000),
    })
    await response.body?.cancel()
    if (!response.ok) throw new Error(String(response.status))
  }

  async function flush() {
    if (!totals.size) return
    const batch = spans
    spans = []
    const logs = [...totals.values()].map(row => ({
      ...row, message: 'Snubbed ' + row.operation, event_loop_ms: Math.round(loop.max / 1e6),
    }))
    loop.reset()
    totals.clear()
    const sends = [post('/', logs)]
    if (batch.length) sends.push(post('/v1/traces', { resourceSpans: [{
      resource: { attributes: [attr('service.name', 'snubbed')] },
      scopeSpans: [{ scope: { name: 'snubbed' }, spans: batch }],
    }] }))
    const responses = await Promise.allSettled(sends)
    responses.forEach((r, i) => {
      if (r.status === 'rejected') console.warn('Telemetry delivery failed', i ? 'spans' : 'logs',
        /^\d{3}$/.test(r.reason?.message) ? r.reason.message : 'transport')
    })
  }
  setInterval(flush, 10000).unref()

  return async request => {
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
        row.sqlite_ms += Math.round(event.ms ?? 0)
        row.busy_retries += event.busy ?? 0
      }
      totals.set(key, row)
      if (failed) console.warn(JSON.stringify({ operation: name, status, duration }))
      if (spans.length < 512 && (failed || duration >= 1000 || name === 'health' || Math.random() < 0.1)) {
        const traceId = id(16)
        const spanId = id(8)
        spans.push({ traceId, spanId, name: 'snubbed.' + name, kind: 2,
          startTimeUnixNano: stamp(start), endTimeUnixNano: stamp(end),
          attributes: [attr('http.response.status_code', code)], status: { code: failed ? 2 : 1 } })
        for (const event of active.events) {
          const from = event.ms == null ? event.end : event.end - event.ms
          spans.push({ traceId, spanId: id(8), parentSpanId: spanId, name: event.name, kind: 1,
            startTimeUnixNano: stamp(Math.max(start, from)), endTimeUnixNano: stamp(event.ms == null ? end : event.end),
            attributes: [attr('busy_retries', event.busy ?? 0)], status: { code: event.failed ? 2 : 1 } })
        }
      }
    }
  }
}
