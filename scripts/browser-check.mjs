import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'

process.env.SNUBBED_BROWSER_TEST = '1'
process.env.SNUBBED_DB = ':memory:'
const server = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' })
let browser
try {
  await server.listen()
  console.log('Testing in Chromium at', server.resolvedUrls.local[0])
  const card = await fetch(new URL('/og/2026-12-11.jpg', server.resolvedUrls.local[0]))
  assert.equal(card.headers.get('content-type'), 'image/jpeg')
  await card.arrayBuffer()
  browser = await chromium.launch()
  const context = await browser.newContext({
    baseURL: server.resolvedUrls.local[0], viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
  })
  const page = await context.newPage()
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.copied = text } } })
    Object.defineProperty(navigator, 'share', { value: undefined })
  })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.setDefaultTimeout(8000)
  const load = async path => {
    await page.goto(path)
    await page.locator('.row').first().waitFor()
    await page.evaluate(() => document.fonts.ready)
  }
  const guess = page.getByRole('button', { name: 'Guess', exact: true })
  const input = page.getByRole('combobox')
  await load('/play/2026-12-07')
  await input.fill('Tom Hanks')
  await page.getByRole('option', { name: 'Tom Hanks' }).waitFor()
  let release
  const delay = new Promise(resolve => { release = resolve })
  await page.route('**/*', async route => {
    if (route.request().resourceType() === 'fetch' && route.request().method() === 'GET') await delay
    await route.continue()
  })
  await input.fill('Tom')
  await guess.click()
  await input.fill('Tom')
  await page.waitForTimeout(200)
  await guess.click()
  assert.equal(await input.inputValue(), 'Tom')
  assert.match(await page.locator('.chances').innerText(), /10 misses left/)
  release()
  await page.waitForFunction(() => document.querySelectorAll('[role=option]').length > 1)
  await page.unrouteAll({ behavior: 'wait' })

  await input.fill('Tom Hanks')
  await input.press('Enter')
  await page.locator('.last-guess').getByText('Tom Hanks', { exact: true }).waitFor()
  await load('/play/2026-12-06')
  const firstHint = page.getByRole('button', { name: 'Hint for nominee 1', exact: true })
  await firstHint.focus()
  await page.keyboard.press('Enter')
  const choice = page.locator('.hint-btn').first()
  await choice.focus()
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Give up' }).waitFor()
  await page.waitForFunction(() => document.activeElement === document.querySelector('.row-btn'))
  console.log('Search and hint checks passed')
  await load('/play/2026-12-11')
  await input.fill('The Crown')
  await page.getByRole('option', { name: 'The Crown', exact: true }).click()
  await guess.click()
  await page.locator('.pick').click()
  await page.getByRole('button', { name: 'Give up' }).click()
  await page.getByRole('button', { name: 'Leave now' }).click()
  await page.locator('.btn-open').waitFor()
  const other = await context.newPage()
  await other.goto('/play/2026-12-11')
  await other.locator('.btn-open').waitFor()
  let reply
  const gate = new Promise(resolve => { reply = resolve })
  await page.route('**/*', async route => {
    if (route.request().method() !== 'POST') return route.continue()
    const response = await route.fetch()
    await gate
    await route.fulfill({ response })
  })
  await page.locator('.btn-open').click()
  await page.locator('.opening').waitFor()
  assert.ok(await page.locator('.pick').isDisabled())
  reply()
  await page.locator('.top-spot[data-revealing]').waitFor()
  assert.equal(await page.locator('.picking').count(), 0)
  assert.ok(await page.locator('.pick').isDisabled())
  await page.locator('.verdict').waitFor()
  await other.locator('.verdict').waitFor()
  const result = await page.locator('.verdict h2').innerText()
  assert.equal(await other.locator('.verdict h2').innerText(), result)
  assert.ok(await page.locator('.verdict h2').evaluate(el => el === document.activeElement))
  await page.getByRole('button', { name: 'Copy result' }).click()
  await page.getByRole('button', { name: 'Copied' }).waitFor()
  const copied = await page.evaluate(() => window.copied)
  assert.ok(copied.includes('/play/2026-12-11') && !copied.includes('The Crown'))
  assert.equal((copied.match(/https?:\/\//g) ?? []).length, 1)
  // Reopen this puzzle as today's game on a phone with a native share sheet.
  const phone = await context.newPage()
  phone.setDefaultTimeout(8000)
  await phone.clock.setFixedTime(new Date(2026, 11, 11, 12))
  await phone.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: async payload => {
      if (window.denied) throw new DOMException('blocked', window.denied)
      window.payload = payload
    } })
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => { throw Error('blocked') } } })
  })
  await phone.goto('/')
  await phone.getByRole('button', { name: 'Share result' }).click()
  const payload = await phone.evaluate(() => window.payload)
  assert.equal(payload.url, new URL('/play/2026-12-11', phone.url()).href)
  assert.equal(payload.text, copied.split('\n').slice(0, -1).join('\n'))
  await phone.evaluate(() => { window.denied = 'AbortError' })
  await phone.getByRole('button', { name: 'Share result' }).click()
  await phone.evaluate(() => { window.denied = 'NotAllowedError' })
  await phone.getByRole('button', { name: 'Share result' }).click()
  await phone.getByRole('button', { name: 'Copy result' }).click()
  assert.equal(await phone.getByRole('textbox', { name: 'Select and copy your result' }).inputValue(), copied)
  await phone.close()
  await other.close()
  await page.unrouteAll({ behavior: 'wait' })
  await page.reload()
  assert.equal(await page.locator('.verdict h2').innerText(), result)
  assert.equal(await page.locator('.verdict h2').evaluate(el => el === document.activeElement), false)
  for (const width of [320, 375, 390, 430]) {
    await page.setViewportSize({ width, height: 740 })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
    const credit = page.getByRole('link', { name: 'Powered by Cloud on Better Stack' })
    const badge = await credit.boundingBox()
    assert.ok(badge.x >= 0 && badge.x + badge.width <= width)
    assert.ok(await credit.locator('img').evaluate(img => img.complete && img.naturalWidth > 0))
  }

  console.log('Winner and results checks passed')
  await page.setViewportSize({ width: 375, height: 667 })
  await load('/play/2026-12-08')
  // The live archive has no eight-row ballot yet. Exercise the same CSS with two more nominee rows.
  await page.evaluate(() => {
    const list = document.querySelector('.rows')
    while (list.children.length < 8) list.append(list.firstElementChild.cloneNode(true))
    document.querySelector('.game').dataset.rows = '8'
  })
  for (const [width, height] of [[375, 667], [320, 568]]) {
    await page.setViewportSize({ width, height })
    const box = await page.locator('.row-btn').last().boundingBox()
    assert.ok(box.height >= 44 && box.y + box.height <= height, JSON.stringify(box))
    await input.focus()
    await page.locator('[data-typing]').waitFor()
    assert.equal(await page.locator('.billing').evaluate(el => getComputedStyle(el).minHeight), '0px')
    await input.blur()
    await page.locator('[data-typing]').waitFor({ state: 'detached' })
  }
  await page.goto('/archive')
  await page.locator('.archive li').first().waitFor()
  await page.locator('a[href="/play/2026-12-11"]').click()
  await page.locator('.verdict').waitFor()
  assert.equal(await page.locator('head link[rel=canonical]').getAttribute('href'), 'https://snubbed.onbetterstack.com/play/2026-12-11')
  assert.match(await page.locator('head meta[property="og:image"]').getAttribute('content'), /^https:\/\/snubbed\.onbetterstack\.com\/og\/2026-12-11\.jpg\?v=[0-9a-f]{12}$/)
  await page.goto('/play/bad-date')
  await page.getByRole('heading', { name: 'Wrong theatre' }).waitFor()
  await page.locator('.masthead').waitFor()
  await page.goto('/missing-page')
  await page.locator('.masthead').waitFor()
  await page.getByRole('heading', { name: 'Wrong theatre' }).waitFor()
  assert.deepEqual(errors, [])
  console.log('Passed search, winner reveal, cross-tab persistence, mobile layout and navigation checks')
} finally {
  await browser?.close()
  await server.close()
}
