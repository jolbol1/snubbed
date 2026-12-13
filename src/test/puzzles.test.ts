// @vitest-environment node
import { expect, test, vi } from 'vitest'
import { archive, catalog, checkGuess, publicPuzzle, puzzleFor, searchPool, totalPuzzles } from '../server/puzzles.server'
import { isDate } from '../game/rules'
import { fold } from '../game/search'

const { puzzles, pools, schedule } = catalog()

test('every puzzle is playable', () => {
  const ids = {
    people: new Set(pools.people.map((x) => x.id)),
    works: new Set(pools.works.map((x) => x.id)),
    songs: new Set(pools.songs.map((x) => x.id)),
  }
  for (const p of puzzles) {
    const pool = p.type === 'song' ? ids.songs : p.type === 'work' ? ids.works : ids.people
    expect(p.nominees.filter((n) => n.winner), p.id).toHaveLength(1)
    expect(p.nominees.length, p.id).toBeGreaterThanOrEqual(5)
    expect(p.nominees.length, p.id).toBeLessThanOrEqual(8)
    expect(new Set(p.nominees.map((n) => n.id)).size, p.id).toBe(p.nominees.length)
    for (const n of p.nominees) {
      expect(pool.has(n.id), `${p.id}: ${n.name} can't be guessed`).toBe(true)
      if (p.type === 'work') expect(pools.works.find((x) => x.id === n.id)!.on, `${p.id}: ${n.name}`).toContain(p.medium)
      expect(n.clues.length, `${p.id}: ${n.name} has no clue`).toBeGreaterThan(0)
      expect(n.hints.length, `${p.id}: ${n.name} needs at least two hints`).toBeGreaterThan(1)
    }
  }
})

test('the schedule plays every puzzle once, with no category twice in a week', () => {
  expect(new Set(schedule).size).toBe(puzzles.length)
  expect(totalPuzzles).toBe(puzzles.length)
  const category = new Map(puzzles.map((p) => [p.id, p.show + p.category]))
  for (let i = 0; i < schedule.length; i++) {
    expect(category.has(schedule[i])).toBe(true)
    for (let k = 1; k <= 6; k++) expect(category.get(schedule.at(i - k)!)).not.toBe(category.get(schedule[i]))
  }
})

test('the public puzzle never contains an answer', () => {
  const sent = JSON.stringify(publicPuzzle('2026-12-11'))
  for (const n of puzzleFor('2026-12-11').nominees) expect(sent).not.toContain(n.name)
  expect(sent).not.toContain('winner')
})

test('a miss says nothing about when or where else someone was nominated', () => {
  expect(checkGuess('2026-12-11', 'the-crown')).toMatchObject({ hit: true, name: 'The Crown' })
  expect(checkGuess('2026-12-11', 'breaking-bad')).toEqual({ hit: false, id: 'breaking-bad', name: 'Breaking Bad' })
  expect(() => checkGuess('2026-12-11', 'not-a-show')).toThrow()
})

test('future and malformed dates are refused', () => {
  expect(() => publicPuzzle('2199-01-01')).toThrow()
  expect(() => publicPuzzle('2026-11-30')).toThrow()
  expect(() => publicPuzzle('tomorrow')).toThrow()
  expect(isDate('2028-02-29')).toBe(true)
  for (const date of ['2027-02-29', '2027-02-31', '2026-11-31', '2028-02-30', '2027-13-01']) {
    expect(isDate(date)).toBe(false)
    expect(() => archive(date)).toThrow()
  }
})

test('search finds names without accents', () => {
  expect(searchPool('director', 'film', 'inarritu').map((x) => x.label)).toContain('Alejandro González Iñárritu')
  expect(searchPool('actor', 'film', 'm')).toEqual([])
})

test('no answer is in the search twice under two spellings', () => {
  const bare = (name: string) => name.normalize('NFD').replace(/ *\(.*\)/, '').replace(/[^a-z0-9]/gi, '').toLowerCase()
  const pools_ = { actor: pools.people, director: pools.people, work: pools.works, song: pools.songs }
  for (const p of puzzles) {
    const pool = pools_[p.type as keyof typeof pools_].filter((x) => !('on' in x) || (x.on as string[]).includes(p.medium))
    const ids = new Map(p.nominees.map((n) => [n.id, bare(n.name)]))
    const answers = new Set(ids.values())
    if (p.type === 'song') continue
    expect(pool.filter((x) => answers.has(bare(x.name)) && !ids.has(x.id)).map((x) => x.name), p.id).toEqual([])
  }
})

test('the archive is bounded at 400, ordered and pageable', () => {
  vi.useFakeTimers()
  try {
    vi.setSystemTime(new Date('2028-01-05T00:00Z'))
    const page = archive('2199-01-01')
    expect(page.map((p) => p.number)).toEqual(Array.from({ length: 400 }, (_, i) => 401 - i))
    expect(archive('2026-12-01').map((p) => p.number)).toEqual([1])
    expect(archive('2028-01-04')).toHaveLength(400)
  } finally {
    vi.useRealTimers()
  }
})

test('a paid hint never spells another answer, and every masked word has an initial', () => {
  for (const p of puzzles) {
    const names = new Set(p.nominees.map((n) => fold(n.name)))
    for (const n of p.nominees) {
      for (const [key, value] of n.hints) {
        expect(names.has(fold(value)), p.id).toBe(false)
        if (key === 'letters') {
          for (const word of value.split(/\s+/)) if (word.includes('_')) expect(word).toMatch(/[\p{L}\p{N}]/u)
        }
      }
    }
  }
})
