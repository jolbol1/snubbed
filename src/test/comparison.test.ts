// @vitest-environment node
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, test } from 'vitest'
import { openAttempts } from '../server/attempts.server'
import { catalog, puzzleFor } from '../server/puzzles.server'

const date = '2026-12-11'
const { nominees } = puzzleFor(date)
const winner = nominees.findIndex(n => n.winner)
const hit = { kind: 'guess', id: nominees[winner].id } as const
const hint = { kind: 'hint', row: winner, key: 'letters' } as const
const leave = { kind: 'leave' } as const
const open = { kind: 'open', pick: null } as const

test('only a finished attempt can compare, excluding itself, retries, opt-outs and recovered scores', () => {
  const game = openAttempts(':memory:')
  const me = randomUUID()
  try {
    const finish = (pick: number | null, counted = true) => {
      const token = randomUUID()
      const browser = counted ? null : undefined
      game.play(date, token, hit, browser)
      game.play(date, token, leave, browser)
      game.play(date, token, { ...open, pick }, browser)
      return token
    }
    const privateGame = finish(null, false)
    game.submit({ date, token: randomUUID(), version: 2, replay: [hit, leave], turn: open }, 'browser')
    finish(null)
    finish(winner)
    for (let i = 0; i < 2; i++) {
      const token = randomUUID()
      game.play(date, token, hint, null)
      game.play(date, token, leave, null)
      game.play(date, token, open, null)
    }
    expect(game.comparison(date, me)).toBeNull()
    game.play(date, me, hit, 'browser')
    game.play(date, me, leave, 'browser')
    expect(game.comparison(date, me)).toBeNull()
    const mine = game.play(date, me, open, 'browser').final!.score.total
    game.play(date, me, open, 'browser')
    expect(game.comparison(date, me)).toEqual({ scores: null, miss: null })
    expect(game.comparison('2026-12-10', me)).toBeNull()
    expect(game.comparison(date, privateGame)?.scores).toEqual({
      count: 5, average: Math.round((3 * mine + 200) / 5), rank: { below: 2, tied: 2 },
    })
    finish(winner)
    expect(game.comparison(date, me)?.scores).toEqual({
      count: 5, average: Math.round((3 * mine + 400) / 5), rank: { below: 2, tied: 1 },
    })
  } finally { game.close() }
})

test('a miss needs three accepted guesses on this puzzle and ties are marked', () => {
  const game = openAttempts(':memory:')
  const [first, second] = catalog().pools.works.filter(x => x.on?.includes('tv') && !nominees.some(n => n.id === x.id))
  try {
    const tokens = Array.from({ length: 3 }, () => randomUUID())
    const guess = (token: string, id: string) => game.play(date, token, { kind: 'guess', id }, null)
    for (const token of tokens.slice(0, 2)) {
      guess(token, first.id)
      guess(token, first.id)
      guess(token, second.id)
    }
    game.play(date, randomUUID(), { kind: 'guess', id: first.id })
    const me = tokens[0]
    game.play(date, me, leave, null)
    game.play(date, me, open, null)
    expect(game.comparison(date, me)?.miss).toBeNull()
    guess(tokens[2], first.id)
    expect(game.comparison(date, me)?.miss).toEqual({ name: first.name, count: 3, shared: false })
    guess(tokens[2], second.id)
    expect(game.comparison(date, me)?.miss).toMatchObject({ count: 3, shared: true })
    expect(game.comparison(date, tokens[2])).toBeNull()
  } finally { game.close() }
})

test('old daily aggregates provide a puzzle average and common miss without inferring individual rankings', () => {
  const dir = mkdtempSync(join(tmpdir(), 'snubbed-comparison-'))
  const path = join(dir, 'game.sqlite')
  const game = openAttempts(path)
  const db = new DatabaseSync(path)
  const me = randomUUID()
  try {
    game.play(date, me, hit)
    game.play(date, me, leave)
    game.play(date, me, open)
    const add = db.prepare('INSERT INTO counters(day, activity, puzzle, choice, total) VALUES (?, ?, ?, ?, ?)')
    for (const day of [date, '2026-12-12']) {
      add.run(day, 'finishes', date, '', 3)
      add.run(day, 'points', date, '', 1000)
      add.run(day, 'miss', date, 'A series', 2)
    }
    add.run(date, 'miss', '2026-12-10', 'Elsewhere', 90)
    add.run(date, 'finishes', '2026-12-10', '', 90)
    expect(game.comparison(date, me)).toEqual({
      scores: { count: 6, average: 333, rank: null },
      miss: { name: 'A series', count: 4, shared: false },
    })
  } finally {
    game.close()
    db.close()
    rmSync(dir, { recursive: true })
  }
})
