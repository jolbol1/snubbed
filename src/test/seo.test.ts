// @vitest-environment node
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { expect, test } from 'vitest'
import { addDays, latestDate } from '../game/rules'
import { origin, pageHead } from '../seo'
import { cardResponse, fitHeadline } from '../server/card.server'
import { catalog, publicPuzzle, puzzleFor } from '../server/puzzles.server'

test('one website identity names Snubbed and gives Google a branded alternative', () => {
  const { meta } = pageHead('home')
  const graph = meta.find(entry => 'script:ld+json' in entry)?.['script:ld+json']?.['@graph']
  expect(graph?.filter(item => item['@type'] === 'WebSite')).toEqual([
    expect.objectContaining({ name: 'Snubbed', alternateName: 'Snubbed Game', url: origin + '/' }),
  ])
  expect(meta).toContainEqual({ property: 'og:site_name', content: 'Snubbed' })
})

test('every title in the schedule fits its ticket without truncation', () => {
  const ctx = createCanvas(1200, 630).getContext('2d')
  const categories = new Set(catalog().puzzles.map(p => p.category))
  for (const category of categories) {
    const { lines, size } = fitHeadline(ctx, category)
    expect(lines.join(' ')).toBe(category)
    expect(lines.length * size).toBeLessThanOrEqual(186)
    for (const line of lines) expect(ctx.measureText(line).width).toBeLessThanOrEqual(565)
  }
})

test('dated preview metadata points to the original game without revealing its answers', () => {
  const date = '2026-12-11'
  const head = pageHead(publicPuzzle(date))
  const text = JSON.stringify(head)
  expect(head.links).toContainEqual({ rel: 'canonical', href: origin + '/play/' + date })
  expect(head.meta).toContainEqual({ property: 'og:image', content: expect.stringMatching(/\/og\/2026-12-11\.jpg\?v=[0-9a-f]{12}$/) })
  expect(text).toContain('Best Drama Series')
  for (const entry of puzzleFor(date).nominees) expect(text).not.toContain(entry.name)
})

test('only published games and the two landing pages get share images', async () => {
  for (const id of ['home', 'archive', '2026-12-11']) {
    const response = await cardResponse(id + '.jpg')
    expect(response.headers.get('content-type')).toBe('image/jpeg')
    expect(response.headers.get('cache-control')).toBe('public, max-age=300')
    const bytes = Buffer.from(await response.arrayBuffer())
    expect(bytes.length).toBeLessThan(500_000)
    const image = await loadImage(bytes)
    expect([image.width, image.height]).toEqual([1200, 630])
  }
  for (const name of ['home', '2026-11-30.jpg', '2027-02-29.jpg', addDays(latestDate(), 1) + '.jpg', 'private.jpg']) {
    expect((await cardResponse(name)).status).toBe(404)
  }
})
