// @vitest-environment node
import { expect, test } from 'vitest'
import { archive, checkGuess, publicPuzzle, puzzleFor, searchPool, totalPuzzles } from '../server/puzzles.server'
import pools from '../data/pools.json'
import puzzles from '../data/puzzles.json'
import schedule from '../data/schedule.json'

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
      expect(n.clues.length, `${p.id}: ${n.name} has no clue`).toBeGreaterThan(0)
      expect(n.hints.length, `${p.id}: ${n.name} has no hints`).toBeGreaterThan(0)
    }
  }
})

test('the schedule plays every puzzle once, with no category twice in a week', () => {
  expect(new Set(schedule).size).toBe(puzzles.length)
  expect(totalPuzzles).toBe(puzzles.length)
  const category = new Map(puzzles.map((p) => [p.id, p.show + p.category]))
  for (let i = 1; i < 365; i++) {
    expect(schedule.slice(Math.max(0, i - 6), i).map((id) => category.get(id))).not.toContain(category.get(schedule[i]))
  }
})

test('the public puzzle never contains an answer', () => {
  const sent = JSON.stringify(publicPuzzle('2026-12-11'))
  for (const n of puzzleFor('2026-12-11').nominees) expect(sent).not.toContain(n.name)
  expect(sent).not.toContain('winner')
})

test('guesses land, and misses explain themselves', () => {
  expect(checkGuess('2026-12-11', 'the-crown')).toMatchObject({ hit: true, name: 'The Crown' })
  expect(checkGuess('2026-12-11', 'breaking-bad')).toMatchObject({ hit: false, note: 'Right category, wrong year. Nominated in 2013 and 2014.' })
  expect(() => checkGuess('2026-12-11', 'not-a-show')).toThrow()
})

test('future and malformed dates are refused', () => {
  expect(() => publicPuzzle('2199-01-01')).toThrow()
  expect(() => publicPuzzle('2026-11-30')).toThrow()
  expect(() => publicPuzzle('tomorrow')).toThrow()
  expect(archive('2199-01-01').length).toBeLessThan(400)
})

test('search finds names without accents', () => {
  expect(searchPool('director', 'inarritu').map((x) => x.label)).toContain('Alejandro G. Iñárritu')
  expect(searchPool('actor', 'm')).toEqual([])
})
