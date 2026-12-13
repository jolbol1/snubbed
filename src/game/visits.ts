import { recordVisit } from '../server/api'

let initializing: Promise<boolean> | undefined
let lastDay = ''
let disabled = false
let retryTimer: ReturnType<typeof setTimeout> | undefined
const receipts = new Map<string, number>()

// Only a lock holder may issue a new cookie. Without locks we can still
// recognize a returning cookie, but never race to mint two new identities.
async function register() {
  const signal = AbortSignal.timeout(4000)
  const status = await recordVisit({ data: { confirm: !navigator.locks }, signal })
  const result = status === true ? await recordVisit({ data: { confirm: true }, signal }) : status
  if (result === 'disabled' || result === 'blocked') stop()
  return disabled || result === false
}

function stop() {
  disabled = true
  receipts.clear()
  clearTimeout(retryTimer)
}

async function initialize() {
  const day = new Date().toISOString().slice(0, 10)
  if (disabled || (day === lastDay && !receipts.size)) return true
  if (initializing) return initializing
  async function run() {
    if (day !== lastDay) {
      const ok = navigator.locks
        ? await navigator.locks.request('snubbed:visit', { signal: AbortSignal.timeout(5000) }, register)
        : await register()
      if (!ok) return false
      lastDay = day
    }
    for (const [receipt, expires] of receipts) {
      if (expires > Date.now()) {
        const status = await recordVisit({ data: { confirm: true, receipt }, signal: AbortSignal.timeout(4000) })
        if (status === 'blocked' || status === 'disabled') {
          stop()
          break
        }
      }
      receipts.delete(receipt)
    }
    return true
  }
  initializing = run().catch(() => false).finally(() => { initializing = undefined })
  return initializing
}

export async function startVisit(retry = 0) {
  const ok = await initialize()
  clearTimeout(retryTimer)
  if (!ok && retry < 3 && !document.hidden) {
    retryTimer = setTimeout(() => { void startVisit(retry + 1) }, 2000 * 2 ** retry)
  }
  return ok
}

export function creditPlay(receipt: string) {
  if (disabled) return
  receipts.set(receipt, Date.now() + 300000)
  void startVisit().then(ok => { if (ok && receipts.has(receipt)) void startVisit() })
}

// A slow analytics handshake must never block a turn indefinitely.
export async function waitForVisit() {
  if (!import.meta.env.PROD) return
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([startVisit(), new Promise(resolve => { timer = setTimeout(resolve, 450) })])
  } finally {
    clearTimeout(timer)
  }
}
