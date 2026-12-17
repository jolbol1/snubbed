import assert from 'node:assert/strict'
import { load } from 'cheerio'
import { loadImage } from '@napi-rs/canvas'
import { readFileSync } from 'node:fs'

const base = 'https://snubbed.onbetterstack.com'
const live = process.argv.includes('--live')
const app = live ? null : (await import('../dist/server/server.js')).default
const get = path => {
  const request = new Request(base + path, { headers: { 'User-Agent': 'Snubbed sharing check', Accept: '*/*' } })
  return app ? app.fetch(request) : fetch(request)
}

const today = new Date().toISOString().slice(0, 10)
const sitemap = await get('/sitemap.xml')
assert.equal(sitemap.status, 200)
assert.match(sitemap.headers.get('content-type'), /xml/)
const xml = load(await sitemap.text(), { xml: true })
const urls = xml('loc').map((_, el) => xml(el).text()).get()
assert.equal(new Set(urls).size, urls.length)
assert.equal(urls.at(-1), base + '/play/' + today)
assert.ok(urls.every(url => url.startsWith(base + '/')))
for (const file of ['/favicon.ico', '/favicon.svg', '/icon-96.png', '/icon-180.png', '/manifest.webmanifest', '/robots.txt']) {
  const response = live ? await get(file) : new Response(readFileSync('dist/client' + file))
  assert.equal(response.status, 200)
  const bytes = Buffer.from(await response.arrayBuffer())
  assert.ok(bytes.length && !bytes.toString('utf8', 0, 32).includes('<!DOCTYPE html>'))
  if (file.endsWith('.ico')) assert.equal(bytes.readUInt16LE(4), 3)
  if (file.endsWith('.png')) assert.equal((await loadImage(bytes)).width, Number(file.match(/\d+/)[0]))
  if (file.endsWith('.webmanifest')) assert.equal(JSON.parse(bytes.toString()).name, 'Snubbed')
  if (file === '/robots.txt') assert.ok(bytes.toString().includes('Sitemap: ' + base + '/sitemap.xml'))
}

for (const path of ['/', '/archive', '/play/2026-12-11', '/play/' + today]) {
  const res = await get(path)
  assert.equal(res.status, 200)
  const $ = load(await res.text())
  const url = base + path
  assert.ok(urls.includes(url))
  assert.equal($('h1').length, 1)
  if (path === '/') assert.equal($('h1').text().trim(), 'Snubbed')
  assert.equal($('title').length, 1)
  assert.equal($('link[rel=canonical]').length, 1)
  assert.equal($('link[rel=canonical]').attr('href'), url)
  assert.equal($('meta[property="og:url"]').attr('content'), url)
  assert.equal($('meta[name=robots]').length, 1)
  assert.ok(!$('meta[name=robots]').attr('content').includes('noindex'))
  assert.equal($('meta[name="twitter:card"]').attr('content'), 'summary_large_image')
  assert.ok($('meta[name=description]').attr('content').length > 50)
  assert.ok($('footer a[href="https://betterstack.com/cloud"] img[alt="Better Stack"]').length)
  const graph = JSON.parse($('script[type="application/ld+json"]').text())['@graph']
  const sites = graph.filter(node => node['@type'] === 'WebSite')
  assert.equal(sites.length, 1)
  assert.equal(sites[0].name, 'Snubbed')
  assert.equal(sites[0].alternateName, 'Snubbed Game')
  assert.equal(sites[0].url, base + '/')
  assert.equal($('meta[property="og:site_name"]').attr('content'), sites[0].name)
  assert.ok(graph.some(page => page.url === url && page.isPartOf?.['@id'] === sites[0]['@id']))
  if (path === '/archive') assert.ok($('a[href^="/play/"]').length)
  const image = $('meta[property="og:image"]').attr('content')
  assert.ok(image.startsWith(base + '/og/'))
  assert.match(image, /\.jpg\?v=[0-9a-f]{12}$/)
  assert.equal($('meta[name="twitter:image"]').attr('content'), image)
  const response = await get(image.slice(base.length))
  assert.equal(response.headers.get('content-type'), 'image/jpeg')
  assert.equal(response.status, 200)
  const bytes = Buffer.from(await response.arrayBuffer())
  const card = await loadImage(bytes)
  assert.deepEqual([card.width, card.height], [1200, 630])
  console.log(path, $('title').text(), bytes.length, 'bytes')
}
for (const path of ['/og/2099-12-31.jpg', '/play/2099-12-31', '/missing']) {
  const res = await get(path)
  assert.equal(res.status, 404)
  if (!path.startsWith('/og/')) assert.equal(load(await res.text())('meta[name=robots]').attr('content'), 'noindex')
}
console.log('Validated metadata, share images, icons, crawler files and missing pages')
