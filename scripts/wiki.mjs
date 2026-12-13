import { publishFiles } from './atomic.mjs'
import { fileURLToPath } from 'node:url'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

const CACHE = fileURLToPath(new URL('./.cache/', import.meta.url))
fs.mkdirSync(CACHE, { recursive: true })
const UA = { 'User-Agent': 'award-nominee-game-builder/0.1' }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export async function cached(key, get) {
  const file = path.join(CACHE, crypto.createHash('sha1').update(key).digest('hex') + '.json')
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'))
  const value = await get()
  publishFiles([[file, JSON.stringify(value)]])
  return value
}

async function request(url, init, tries = 5) {
  for (let i = 0; i < tries; i++) {
    const res = await fetch(url, init)
    if (res.ok) return res
    if (res.status !== 429 && res.status < 500) throw new Error(`${res.status} ${url}`)
    await sleep(Number(res.headers.get('retry-after') ?? 0) * 1000 || 2000 * 2 ** i)
  }
  throw new Error(`gave up: ${url}`)
}

const api = async (params) => {
  const url = 'https://en.wikipedia.org/w/api.php?' + new URLSearchParams({ format: 'json', formatversion: '2', ...params })
  await sleep(300)
  const json = await (await request(url, { headers: UA })).json()
  // Errors come back as a 200, so stop here rather than cache one.
  if (json.error) throw new Error(`Wikipedia: ${json.error.info}`)
  return json
}

export const text = (url) => cached(url, async () => (await request(url, { headers: UA })).text())

export const page = (title) =>
  cached('html:' + title, async () => {
    const json = await api({ action: 'parse', page: title, prop: 'text', redirects: '1' })
    return { title: json.parse.title, html: json.parse.text }
  })

export async function qids(titles) {
  const out = {}
  for (let i = 0; i < titles.length; i += 50) {
    const batch = titles.slice(i, i + 50)
    const json = await cached('qid:' + batch.join('|'), () =>
      api({ action: 'query', titles: batch.join('|'), prop: 'pageprops', ppprop: 'wikibase_item', redirects: '1' }),
    )
    const next = new Map()
    for (const m of [...(json.query?.normalized ?? []), ...(json.query?.redirects ?? [])]) next.set(m.from, m.to)
    const byTitle = new Map((json.query?.pages ?? []).map((p) => [p.title, p.pageprops?.wikibase_item]))
    for (const t of batch) {
      let at = t
      for (let hop = 0; next.has(at) && hop < 4; hop++) at = next.get(at)
      if (byTitle.get(at)) out[t] = byTitle.get(at)
    }
  }
  return out
}

export const sparql = (query) =>
  cached('sparql:' + query, async () => {
    await sleep(800)
    const res = await request('https://query.wikidata.org/sparql', {
      method: 'POST',
      headers: { ...UA, Accept: 'application/sparql-results+json', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ query }),
    })
    return (await res.json()).results.bindings
  })
