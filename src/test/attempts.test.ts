// @vitest-environment node
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { openAttempts } from '../server/attempts.server'
import { catalog, checkGuess, puzzleFor, publicPuzzle } from '../server/puzzles.server'
import { searchInput, turnInput, validDate } from '../server/validation'
import { scoreParts, type Turn } from '../game/rules'

const date = '2026-12-11'
const puzzle = puzzleFor(date)
const winner = puzzle.nominees.findIndex(n => n.winner)
const hit = { kind: 'guess', id: puzzle.nominees[winner].id } as const

test('the server validates dates, query enums, hint rows, tokens and picks', () => {
  expect(() => validDate('2027-02-31')).toThrow()
  expect(() => searchInput({ type: 'other' as 'work', medium: 'film', query: 'hi' })).toThrow()
  expect(() => searchInput({ type: 'work', medium: 'radio' as 'tv', query: 'hi' })).toThrow()
  expect(() => turnInput({ date, token: 'bad', turn: hit })).toThrow()
  for (const row of [-1, 8, null, 1.5, '0', NaN]) {
    expect(() => turnInput({ date, token: randomUUID(), turn: { kind: 'hint', row: row as number, key: 'letters' } })).toThrow()
  }
  const film = catalog().pools.works.find(item => item.on?.includes('film') && !item.on.includes('tv'))!
  expect(() => checkGuess(date, film.id)).toThrow()
})

test('a real attempt enforces reveal eligibility, charges hints once and rejects a pick outside found rows', () => {
  const db = openAttempts(':memory:')
  const token = randomUUID()
  const play = (turn: Turn) => db.play(date, token, turn)
  try {
    expect(() => play({ kind: 'open', pick: null })).toThrow()
    expect(() => play({ kind: 'leave' })).toThrow()
    const hint = { kind: 'hint', row: winner, key: 'letters' } as const
    const first = play(hint)
    expect(first.hints[`${winner}:letters`]).toBeTruthy()
    expect(play(hint)).toEqual(first)
    const found = play(hit)
    expect(found.answers).toBeNull()
    expect(found.final).toBeUndefined()
    expect(play(hit)).toEqual(found)
    expect(play(hint)).toEqual(found)
    expect(() => play({ kind: 'open', pick: winner })).toThrow()
    const picking = play({ kind: 'leave' })
    expect(play(hit)).toEqual(picking)
    expect(() => play({ kind: 'open', pick: (winner + 1) % puzzle.nominees.length })).toThrow()
    const done = play({ kind: 'open', pick: winner })
    expect(done.answers?.[winner].winner).toBe(true)
    expect(done.final?.score.winner).toBe(200)
    expect(done.final!.score.nominees).toBeLessThan(600 / puzzle.nominees.length)
    expect(scoreParts(done, { ...publicPuzzle(date), rows: [] })).toEqual(done.final?.score)
    expect(play({ kind: 'open', pick: null })).toEqual(done)
    expect(() => db.play(date, randomUUID(), { kind: 'open', pick: winner })).toThrow()
  } finally {
    db.close()
  }
})

test('only ten distinct misses are accepted', () => {
  const db = openAttempts(':memory:')
  const token = randomUUID()
  try {
    const misses = catalog().pools.works.filter(x => x.on?.includes('tv') && !puzzle.nominees.some(n => n.id === x.id)).slice(0, 11)
    const states = misses.map(({ id }) => db.play(date, token, { kind: 'guess', id }))
    expect(states[8].phase).toBe('playing')
    expect(states[9].phase).toBe('picking')
    expect(states[10]).toEqual(states[9])
    expect(db.play(date, token, hit).guesses).toHaveLength(10)
  } finally {
    db.close()
  }
})

test.each([null, winner])('two database connections keep the first completion with pick %s', pick => {
  const dir = mkdtempSync(join(tmpdir(), 'snubbed-test-'))
  const path = join(dir, 'attempts.sqlite')
  const a = openAttempts(path)
  const b = openAttempts(path)
  const token = randomUUID()
  try {
    a.play(date, token, hit)
    b.play(date, token, { kind: 'leave' })
    const first = a.play(date, token, { kind: 'open', pick })
    expect(b.play(date, token, { kind: 'open', pick: pick === null ? winner : null })).toEqual(first)
  } finally {
    a.close()
    b.close()
    rmSync(dir, { recursive: true })
  }
})
