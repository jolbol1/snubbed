// @vitest-environment node
import { channel } from 'node:diagnostics_channel'
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, vi } from 'vitest'
import { instrument } from '../../deploy/telemetry.mjs'
import { prune } from '../../deploy/prune.mjs'
import { publishFiles } from '../../scripts/atomic.mjs'
import { writeWithRetry } from '../server/attempts.server'

const env = { SNUBBED_OTEL_HOST: 'example.betterstackdata.com', SNUBBED_OTEL_TOKEN: 'fixture' }
const request = new Request('https://example.test/_serverFn/private?query=hidden')
const events = channel('snubbed.operation')
const spans = payload => payload.resourceSpans[0].scopeSpans[0].spans

test('a serialized failure is counted and traced even with status 200, and only failed batches are retried', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const batches = []
  let time = 0
  const app = instrument(async () => {
    events.publish({ name: 'turn.guess' })
    for (let i = 0; i < 96; i++) events.publish({ name: 'puzzle' })
    await writeWithRetry(() => { throw Error('do not publish') }).catch(() => {})
    return new Response()
  }, { env, now: () => time, send: async (url, init) => {
    batches.push(JSON.parse(init.body))
    return new Response(null, { status: time || url.endsWith('/v1/traces') ? 200 : 503 })
  } })
  try {
    await app(request)
    await app.flush()
    expect(batches[0][0]).toMatchObject({ operation: 'turn.guess', status: '2xx', failures: 1 })
    expect(spans(batches[1]).map(s => [s.name, s.status.code])).toEqual([['snubbed.turn.guess', 2], ['sqlite.write', 2]])
    await app.flush()
    expect(batches).toHaveLength(2)
    time = 10000
    await app.flush()
    expect(batches).toHaveLength(3)
    expect(batches[2]).toEqual(batches[0])
    expect(JSON.stringify([batches, warn.mock.calls])).not.toMatch(/private|hidden|do not publish|fixture/)
  } finally { await app.close(); warn.mockRestore() }
})

test('shutdown sends pending metrics and times successful retries without marking failure', async () => {
  const batches = []
  let busy = true
  const app = instrument(async () => {
    await writeWithRetry(() => {
      if (busy) {
        busy = false
        throw Object.assign(Error(), { errcode: 5 })
      }
    })
    return new Response()
  }, { env, send: async (_url, init) => { batches.push(JSON.parse(init.body)); return new Response() } })
  await app(new Request('https://example.test/healthz'))
  await app.close()
  expect(batches[0][0]).toMatchObject({ operation: 'health', failures: 0, busy_retries: 1 })
  expect(spans(batches[1])[1]).toMatchObject({ name: 'sqlite.write', status: { code: 1 } })
})

test.each([1, 2, 3])('a failure at publication step %i preserves the original lock, schedule and bundle', fail => {
  const dir = mkdtempSync(join(tmpdir(), 'snubbed-publish-'))
  try {
    const entries = ['lock', 'schedule', 'bundle'].map(f => [join(dir, f), 'next'])
    for (const [path] of entries) writeFileSync(path, 'original')
    let n = 0
    expect(() => publishFiles(entries, (from, to) => {
      if (++n === fail) throw Error('publish failed')
      renameSync(from, to)
    })).toThrow('publish failed')
    expect(readdirSync(dir)).toHaveLength(3)
    for (const [path] of entries) expect(readFileSync(path, 'utf8')).toBe('original')
  } finally { rmSync(dir, { recursive: true }) }
})

test('pruning keeps active, previous and reserve releases, and assets needed for rollback', () => {
  const dir = mkdtempSync(join(tmpdir(), 'snubbed-prune-'))
  try {
    const releases = ['01', '02', '03', '04'].map(id => join(dir, 'releases/20261201-' + id))
    const assets = join(dir, 'static/assets')
    mkdirSync(assets, { recursive: true })
    for (const [index, release] of releases.entries()) {
      mkdirSync(join(release, 'dist/client/assets'), { recursive: true })
      const name = 'page-' + index + 'aaaaaaa.js'
      writeFileSync(join(release, 'dist/client/assets', name), 'bundle')
      writeFileSync(join(assets, name), 'bundle')
      utimesSync(release, index + 1, index + 1)
    }
    writeFileSync(join(assets, 'keep.txt'), 'important')
    symlinkSync(releases[3], join(dir, 'current'))
    expect(() => prune(dir, releases[0], releases[1])).toThrow('Release changed')
    prune(dir, releases[3], releases[2], Date.now() + 31 * 86400000)
    expect(readdirSync(join(dir, 'releases')).sort()).toEqual(['20261201-02', '20261201-03', '20261201-04'])
    expect(readdirSync(assets).sort()).toEqual(['keep.txt', 'page-2aaaaaaa.js', 'page-3aaaaaaa.js'])
  } finally { rmSync(dir, { recursive: true }) }
})
