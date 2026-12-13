import assert from 'node:assert/strict'
import app from '../dist/server/server.js'

assert.equal(process.env.SNUBBED_DB, ':memory:')
for (const path of ['/healthz', '/', '/play/2026-12-01', '/og/home.jpg']) {
  const response = await app.fetch(new Request('https://snubbed.onbetterstack.com' + path))
  assert.equal(response.status, 200, path)
  if (path.endsWith('.jpg')) {
    assert.equal(response.headers.get('content-type'), 'image/jpeg')
    assert.ok((await response.arrayBuffer()).byteLength > 5000)
  } else {
    assert.ok((await response.text()).includes(path === '/healthz' ? 'Snubbed ready' : 'Snubbed'))
  }
}
