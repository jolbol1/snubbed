import { instrument } from './telemetry.mjs'
import { serve } from 'srvx'
import app from '../dist/server/server.js'

const handler = instrument(app.fetch)
const server = serve({
  hostname: '127.0.0.1',
  port: Number(process.env.PORT ?? 3000),
  trustProxy: true,
  maxRequestBodySize: 16 * 1024,
  fetch: handler,
  gracefulShutdown: false,
})

let closing = false
async function shutdown() {
  if (closing) return
  closing = true
  const deadline = setTimeout(() => process.exit(1), 25000)
  await server.close()
  await handler.close()
  clearTimeout(deadline)
}
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
