import { instrument } from './telemetry.mjs'
import { serve } from 'srvx'
import app from '../dist/server/server.js'

serve({
  hostname: '127.0.0.1',
  port: Number(process.env.PORT ?? 3000),
  trustProxy: true,
  maxRequestBodySize: 16 * 1024,
  fetch: instrument(app.fetch),
})
