import assert from 'node:assert/strict'
import { get } from 'node:http'
import { loadImage } from '@napi-rs/canvas'

const host = 'snubbed.onbetterstack.com'
const port = Number(process.argv[2] || 0)
const game = '/play/2026-12-01'
let app
if (!port) {
  assert.equal(process.env.SNUBBED_DB, ':memory:')
  app = (await import('../dist/server/server.js')).default
}

function request(path) {
  if (app) return app.fetch(new Request('https://' + host + path))
  return new Promise((resolve, reject) => {
    const req = get({ host: '127.0.0.1', port, path, signal: AbortSignal.timeout(8000),
      headers: { host, 'x-forwarded-proto': 'https' } }, res => {
      resolve(new Response(res, { status: res.statusCode, headers: res.headers }))
    })
    req.on('error', reject)
  })
}

const checks = ['/healthz', '/', game]
for (const path of checks) {
  const response = await request(path)
  assert.equal(response.status, 200, path)
  if (path.startsWith('/og/')) {
    assert.equal(response.headers.get('content-type'), 'image/jpeg')
    const image = await loadImage(Buffer.from(await response.arrayBuffer()))
    assert.deepEqual([image.width, image.height], [1200, 630])
  } else if (path === '/healthz') {
    assert.equal(await response.text(), 'Snubbed ready')
  } else {
    const html = await response.text()
    assert.match(html, /<h1[ >]/)
    assert.ok(html.includes('<link rel="canonical" href="https://' + host + path + '"'))
    if (path === game) {
      const image = html.match(/<meta property="og:image" content="([^"]+)"/)?.[1]
      assert.ok(image?.startsWith('https://' + host + '/og/2026-12-01.jpg?v='))
      assert.match(image, /\?v=[0-9a-f]{12}$/)
      checks.push(image.slice(('https://' + host).length))
    }
  }
}
