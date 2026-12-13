// Run after npm run build. Route every request into the compiled app and a disposable DB.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { instrument } from '../deploy/telemetry.mjs'
import { chromium } from 'playwright'

const root = mkdtempSync(join(tmpdir(), 'snubbed-app-'))
process.env.SNUBBED_DB = join(root, 'game.sqlite')
process.env.SNUBBED_PROVISION = '1'
process.env.SNUBBED_ANALYTICS = '1'
const compiled = (await import('../dist/server/server.js')).default
const deliveries = []
const app = { fetch: instrument(compiled.fetch, {
  env: { SNUBBED_OTEL_HOST: 'fixture.betterstackdata.com', SNUBBED_OTEL_TOKEN: 'fixture' },
  send: async (_url, init) => { deliveries.push(JSON.parse(init.body)); return new Response() },
}) }
const browser = await chromium.launch()
const path = '/play/2026-12-11'
const baseURL = 'https://snubbed.test'
let db

try {
  for (const mode of ['overlap', 'blocked', 'dnt', 'gpc', 'no-locks', 'offline', 'lost', 'unsent', 'reload', 'reload-no-locks', 'restored', 'failure']) {
    const optedOut = ['dnt', 'gpc'].includes(mode)
    const lockless = mode.endsWith('no-locks')
    const counted = !optedOut && !lockless && mode !== 'blocked'
    const recovered = mode === 'overlap' || mode === 'restored'
    if (db) db.exec('DELETE FROM attempts; DELETE FROM browsers; DELETE FROM counters; DELETE FROM audience; DELETE FROM receipts; DELETE FROM puzzle_scores')
    let drop = false
    let blocked = false
    let firstVisit
    let fault
    const context = await browser.newContext({
      baseURL, viewport: { width: 390, height: 690 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce',
      extraHTTPHeaders: mode === 'dnt' ? { DNT: '1' } : mode === 'gpc' ? { 'Sec-GPC': '1' } : {},
    })
    if (lockless) await context.addInitScript(() => Object.defineProperty(navigator, 'locks', { value: undefined }))
    let release
    const delay = new Promise(resolve => { release = resolve })
    let posts = 0
    const errors = []
    context.on('weberror', error => errors.push(error.error().message))
    await context.route('**/*', async route => {
      const req = route.request()
      const url = new URL(req.url())
      if (url.origin !== baseURL) return route.abort()
      const file = './dist/client' + url.pathname
      if (statSync(file, { throwIfNoEntry: false })?.isFile()) return route.fulfill({ path: file })
      const first = req.method() === 'POST' && ++posts === 1
      if (first) firstVisit = req.url()
      if (mode === 'offline' && first) return route.abort()
      const rpc = req.method() === 'POST' && req.url() !== firstVisit
      if (rpc && blocked) return route.abort()
      const lose = rpc && drop
      if (lose) {
        drop = false
        if (mode === 'unsent') return route.abort()
      }
      if (rpc && mode === 'no-locks' && req.postData()?.includes('"open"')) await new Promise(resolve => setTimeout(resolve, 350))
      const res = await app.fetch(new Request(req.url(), {
        method: req.method(), headers: await req.allHeaders(), body: req.postDataBuffer() ?? undefined,
      }))
      const headers = Object.fromEntries(res.headers)
      const body = Buffer.from(await res.arrayBuffer())
      if (rpc && res.status >= 500) fault = { status: res.status, text: body.toString(), url: req.url(), data: req.postData() }
      if (lose) {
        blocked = mode.startsWith('reload')
        return route.abort()
      }
      if (mode === 'blocked') delete headers['set-cookie']
      if ((mode === 'overlap' || mode === 'no-locks') && first) await delay
      await route.fulfill({ status: res.status, headers, body })
    })
    const page = await context.newPage()
    if (mode === 'lost') await page.addInitScript(() => {
      Object.defineProperty(navigator, 'share', { value: undefined })
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.copied = text } } })
    })
    page.setDefaultTimeout(6500)
    try {
      await page.goto(path)
      const input = page.getByRole('combobox')
      await input.waitFor()
      if (mode === 'offline') {
        await page.waitForLoadState('networkidle')
        await page.evaluate(() => window.dispatchEvent(new Event('online')))
        await page.waitForLoadState('networkidle')
      }
      if (mode === 'failure') {
        await page.waitForLoadState('networkidle')
        db.exec("CREATE TRIGGER fail_game BEFORE INSERT ON attempts BEGIN SELECT RAISE(ABORT, 'internal-only'); END")
      }
      const tab = mode === 'overlap' || mode === 'no-locks' ? await context.newPage() : null
      if (tab) await tab.goto(mode === 'no-locks' ? path : '/')
      await input.fill('The Crown')
      if (mode === 'lost') await page.getByRole('option', { name: 'The Crown', exact: true }).waitFor()
      await input.press('Enter')
      if (mode === 'failure') {
        await page.getByRole('alert').waitFor()
        assert.equal(fault?.status, 500)
        assert.doesNotMatch(fault.text, /internal-only|SQLITE|attempts\.server/)
        assert.match(fault.text, /Game unavailable/)
        const health = await app.fetch(new Request(baseURL + '/healthz'))
        assert.equal(health.status, 503)
        db.exec('DROP TRIGGER fail_game')
        assert.equal((await app.fetch(new Request(baseURL + '/healthz'))).status, 200)
        assert.equal(db.prepare('SELECT COUNT(*) AS n FROM attempts').get().n, 0)
        await app.fetch.flush()
        const failures = deliveries.filter(Array.isArray).flat().filter(row => row.operation === 'turn.guess' && row.failures)
        assert.equal(failures.length, 1)
        const object = { t: 10, p: { k: [], v: [] } }
        for (const malformed of [{}, { t: object, m: [] }, { t: object, m: [], f: 127 },
          { t: { ...object, i: 0, o: 0, p: { k: ['data'], v: [{ t: 9, a: [] }] } }, m: [], f: 127 }]) {
          const invalid = await app.fetch(new Request(firstVisit, { method: 'POST', headers: {
            'content-type': 'application/json', 'x-tsr-serverfn': 'true',
          }, body: JSON.stringify(malformed) }))
          assert.equal(invalid.status, 400)
        }
        const invalidTurn = await app.fetch(new Request(fault.url, { method: 'POST', headers: {
          'content-type': 'application/json', 'x-tsr-serverfn': 'true', origin: baseURL,
        }, body: fault.data.replace('2026-12-11', 'bad-date') }))
        assert.equal(invalidTurn.status, 400)
        assert.match(await invalidTurn.text(), /Invalid request/)
        await app.fetch.flush()
        assert.equal(deliveries.filter(Array.isArray).flat().filter(row => row.status === '4xx' && row.failures).length, 0)
        assert.ok(deliveries.filter(d => d.resourceSpans).flatMap(d => d.resourceSpans[0].scopeSpans[0].spans)
          .some(span => span.name === 'snubbed.turn.guess' && span.status.code === 2))
        await page.getByRole('button', { name: 'Guess', exact: true }).click()
      }
      await page.locator('.pick').waitFor()
      release()
      if (tab) await tab.waitForLoadState('networkidle')
      await page.waitForLoadState('networkidle')
      db ??= new DatabaseSync(process.env.SNUBBED_DB)
      const count = activity => db.prepare("SELECT coalesce(sum(total),0) n FROM counters WHERE day <> 'all' AND activity=?").get(activity).n
      if (counted) await page.waitForLoadState('networkidle')
      assert.equal(count('players'), Number(counted), mode + ' first play')
      assert.equal(count('visitors'), Number(counted), mode + ' first visit')
      await page.locator('.pick').click()
      await page.getByRole('button', { name: 'Give up' }).click()
      await page.getByRole('button', { name: 'Leave now' }).click()
      await page.locator('.btn-open').waitFor()
      const stats = page.getByRole('region', { name: 'Puzzle stats' })
      assert.equal(await stats.count(), 0)
      if (mode === 'lost') {
        db.exec(`INSERT INTO puzzle_scores VALUES ('2026-12-11',0,8), ('2026-12-11',1000,2);
          INSERT INTO counters(day,activity,puzzle,choice,total)
          VALUES ('2026-12-11','miss','2026-12-11','The West Wing',4)`)
      }
      if (recovered) {
        // Simulate a restore that lost this session. The browser retains its last acknowledgement.
        db.exec('DELETE FROM attempts')
        if (mode === 'restored') db.exec('DELETE FROM browsers; DELETE FROM counters; DELETE FROM audience')
        await page.reload()
        await page.waitForLoadState('networkidle')
      }
      drop = ['lost', 'unsent', 'reload', 'reload-no-locks'].includes(mode)
      await page.locator('.btn-open').click()
      if (mode === 'unsent') {
        await page.getByRole('alert').waitFor()
        assert.equal(await page.locator('.pick').isDisabled(), false)
        await page.locator('.pick').click()
        await page.getByRole('button', { name: 'Open with no pick' }).click()
      }
      if (mode.startsWith('reload')) {
        await page.getByRole('button', { name: 'Check result' }).waitFor()
        assert.ok(await page.locator('.pick').isDisabled())
        blocked = false
        await page.reload()
      }
      await page.locator('.verdict').waitFor()
      await stats.waitFor()
      const total = db.prepare('SELECT coalesce(sum(total),0) AS n FROM puzzle_scores').get().n
      assert.equal(total, Number(!recovered && !optedOut) + (mode === 'lost' ? 10 : 0), mode + ' scored games')
      if (mode === 'lost') {
        assert.match(await stats.innerText(), /You beat 80% of other scores/)
        assert.match(await stats.innerText(), /3rd of 11/)
        assert.match(await stats.innerText(), /The West Wing/)
        assert.equal(await stats.getByRole('meter', { name: 'Average' }).getAttribute('aria-valuenow'), '200')
        await page.getByRole('button', { name: 'Copy result' }).click()
        await page.getByRole('button', { name: 'Copied' }).waitFor()
        assert.doesNotMatch(await page.evaluate(() => window.copied), /The West Wing|The Crown|80%/)
        db.exec("UPDATE puzzle_scores SET total=9 WHERE score=0")
      } else {
        assert.equal(await stats.getByRole('meter').count(), 0)
      }
      if (mode === 'no-locks') await tab.locator('.verdict').waitFor({ timeout: 4000 })
      const score = await page.locator('.verdict h2').innerText()
      if (mode === 'lost') {
        blocked = true
        await page.reload()
        assert.equal(await page.locator('.verdict h2').innerText(), score)
        await page.getByRole('button', { name: 'Copy result' }).click()
        await page.getByRole('button', { name: 'Copied' }).waitFor()
        assert.equal(await stats.count(), 0)
        blocked = false
      }
      await page.reload()
      assert.equal(await page.locator('.verdict h2').innerText(), score)
      if (mode === 'lost') assert.match(await stats.innerText(), /You beat 82% of other scores/)
      assert.equal(await page.locator('.verdict h2').evaluate(el => el === document.activeElement), false)
      const cookies = (await context.cookies()).filter(c => c.name === '__Host-snubbed-browser')
      assert.equal(cookies.length, Number(counted))
      if (cookies.length) assert.ok(cookies[0].httpOnly && cookies[0].secure)
      for (const key of ['visitors', 'players']) assert.equal(count(key), Number(counted), mode + ' ' + key)
      assert.equal(db.prepare('SELECT count(*) n FROM browsers').get().n, Number(counted))
      for (const key of ['hit', 'starts', 'gave_up']) assert.equal(count(key), Number(!optedOut && mode !== 'restored'), mode + ' ' + key)
      assert.equal(count('finishes'), Number(!optedOut && !recovered))
      assert.equal(count('recovered_finishes'), Number(recovered))
      if (mode === 'lost' || mode.startsWith('reload')) assert.match(await page.locator('.winner-copy').innerText(), /You picked|You called it/)
      assert.deepEqual(errors, [])
      console.log('Passed isolated production game:', mode)
    } finally {
      release()
      await context.close()
    }
  }
} finally {
  await app.fetch.close()
  db?.close()
  await browser.close()
  rmSync(root, { recursive: true })
}
