import assert from 'node:assert/strict'
import { chromium } from 'playwright'

// Use an isolated copy on loopback to test telemetry. Always opt out on the public site.
const test = process.argv.includes('--isolated')
const baseURL = test ? 'http://127.0.0.1:13011' : 'https://snubbed.onbetterstack.com'
const ip = process.env.SNUBBED_EDGE_IP
const browser = await chromium.launch({ args: ip ? ['--host-resolver-rules=MAP snubbed.onbetterstack.com ' + ip] : [] })
try {
  for (const optOut of test ? [false, true] : [true]) {
    const context = await browser.newContext({
      baseURL, viewport: { width: 390, height: 844 }, reducedMotion: 'reduce',
      extraHTTPHeaders: optOut ? { DNT: '1' } : {},
    })
    const page = await context.newPage()
    const failures = []
    page.setDefaultTimeout(12000)
    page.on('pageerror', err => failures.push(err.message))
    page.on('response', r => { if (r.status() >= 400) failures.push([r.status(), new URL(r.url()).pathname]) })
    const visit = page.waitForResponse(r => r.request().method() === 'POST')
    await page.goto('/')
    await page.locator('.row').first().waitFor()
    assert.equal((await visit).ok(), true)
    const cookies = (await context.cookies()).filter(c => c.name === '__Host-snubbed-browser')
    assert.equal(cookies.length, optOut ? 0 : 1)
    if (!optOut) assert.ok(cookies[0].httpOnly && cookies[0].secure)
    await page.goto('/archive')
    await page.locator('.archive li').first().waitFor()
    await page.goto('/play/2026-12-11')
    for (const name of ['Breaking Bad', 'The Crown']) {
      const input = page.getByRole('combobox')
      await input.fill(name)
      await page.getByRole('option', { name, exact: true }).click()
      await page.getByRole('button', { name: 'Guess', exact: true }).click()
      if (name === 'Breaking Bad') await page.getByText('9 misses left', { exact: false }).first().waitFor()
    }
    await page.locator('.pick').click()
    await page.getByRole('button', { name: 'Give up' }).click()
    await page.getByRole('button', { name: 'Leave now' }).click()
    await page.locator('.btn-open').click()
    const result = await page.locator('.verdict h2').innerText()
    await page.reload()
    assert.equal(await page.locator('.verdict h2').innerText(), result)
    assert.deepEqual(failures, [])
    console.log('Passed hosted game, archive, answer, result, reload and cookie checks', { baseURL, optOut })
    await context.close()
  }
} finally {
  await browser.close()
}
