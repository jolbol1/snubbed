import { recordVisit } from '../server/api'

let initializing: Promise<void> | undefined

// Only this handshake can set a cookie. A turn never issues or replaces one.
// Hold the cross-tab lock until the browser has processed Set-Cookie.
export function startVisit() {
  if (initializing) return initializing
  const register = async () => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 4000)
    try {
      if (await recordVisit({ signal: controller.signal })) {
        await recordVisit({ signal: controller.signal })
      }
    } finally {
      clearTimeout(timer)
    }
  }
  initializing = (navigator.locks ? navigator.locks.request('snubbed:visit', register) : register())
    .catch(() => {})
    .finally(() => { initializing = undefined })
  return initializing
}

// A failed or slow analytics request must never block gameplay indefinitely.
export async function waitForVisit() {
  if (!initializing) return
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([initializing, new Promise(resolve => { timer = setTimeout(resolve, 450) })])
  } finally {
    clearTimeout(timer)
  }
}
