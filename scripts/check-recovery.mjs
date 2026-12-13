// Run after npm run build. Route every request into the compiled app and a disposable DB.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { chromium } from 'playwright'

const root = mkdtempSync(join(tmpdir(), 'snubbed-app-'))
process.env.SNUBBED_DB = join(root, 'game.sqlite')
process.env.SNUBBED_ANALYTICS = '1'
const app = (await import('../dist/server/server.js')).default
const browser = await chromium.launch()
const path = '/play/2026-12-11'
const baseURL = 'https://snubbed.test'
let db

try {
  for (const mode of ['overlap', 'blocked', 'dnt', 'gpc']) {
    const context = await browser.newContext({
      baseURL, viewport: { width: 390, height: 690 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce',
      extraHTTPHeaders: mode === 'dnt' ? { DNT: '1' } : mode === 'gpc' ? { 'Sec-GPC': '1' } : {},
    })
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
      const res = await app.fetch(new Request(req.url(), {
        method: req.method(), headers: await req.allHeaders(), body: req.postDataBuffer() ?? undefined,
      }))
      const headers = Object.fromEntries(res.headers)
      const body = Buffer.from(await res.arrayBuffer())
      if (mode === 'blocked') delete headers['set-cookie']
      if (mode === 'overlap' && first) await delay
      await route.fulfill({ status: res.status, headers, body })
    })
    const page = await context.newPage()
    page.setDefaultTimeout(6500)
    try {
      await page.goto(path)
      const input = page.getByRole('combobox')
      await input.waitFor()
      const tab = mode === 'overlap' ? await context.newPage() : null
      if (tab) await tab.goto('/')
      await input.fill('The Crown')
      await input.press('Enter')
      await page.locator('.pick').waitFor()
      release()
      if (tab) await tab.waitForLoadState('networkidle')
      await page.waitForLoadState('networkidle')
      await page.locator('.pick').click()
      await page.getByRole('button', { name: 'Give up' }).click()
      await page.getByRole('button', { name: 'Leave now' }).click()
      await page.locator('.btn-open').waitFor()
      db ??= new DatabaseSync(process.env.SNUBBED_DB)
      if (mode === 'overlap') {
        // Simulate a restore that lost this session. The browser retains its last acknowledgement.
        db.exec('DELETE FROM attempts')
        await page.reload()
      }
      await page.locator('.btn-open').click()
      await page.locator('.verdict').waitFor()
      const score = await page.locator('.verdict h2').innerText()
      await page.reload()
      assert.equal(await page.locator('.verdict h2').innerText(), score)
      assert.equal(await page.locator('.verdict h2').evaluate(el => el === document.activeElement), false)
      const cookies = (await context.cookies()).filter(c => c.name === '__Host-snubbed-browser')
      assert.equal(cookies.length, mode === 'overlap' ? 1 : 0)
      if (cookies.length) assert.ok(cookies[0].httpOnly && cookies[0].secure)
      const count = activity => db.prepare("SELECT sum(total) n FROM counters WHERE day <> 'all' AND activity=?").get(activity).n
      for (const key of ['visitors', 'players']) assert.equal(count(key), 1, mode + ' ' + key)
      assert.equal(db.prepare('SELECT count(*) n FROM browsers').get().n, 1)
      for (const key of ['hit', 'finishes', 'starts', 'gave_up']) assert.equal(count(key), mode === 'overlap' ? 1 : 2, mode + ' ' + key)
      assert.deepEqual(errors, [])
      console.log('Passed isolated production game:', mode)
    } finally {
      release()
      await context.close()
    }
  }
} finally {
  db?.close()
  await browser.close()
  rmSync(root, { recursive: true })
}
