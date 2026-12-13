// @vitest-environment node
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, test } from 'vitest'
import { analytics } from '../server/analytics.server'
import { openAttempts } from '../server/attempts.server'
import { newSession } from '../game/rules'
import { puzzleFor } from '../server/puzzles.server'

const date = '2026-12-11'

test('one browser visiting and playing across UTC days has one lifetime identity', () => {
  const db = new DatabaseSync(':memory:')
  const record = analytics(db)
  const count = (day: string, activity: string) =>
    db.prepare('SELECT total FROM counters WHERE day=? AND activity=?').get(day, activity)?.total
  const move = { turn: { kind: 'hint', row: 0, key: 'letters' } as const, state: newSession(date) }
  try {
    record('a', undefined, date)
    record('a', undefined, date)
    record('b', undefined, date)
    record('a', move, date)
    record('a', move, date)
    record('a', move, '2026-12-12')
    expect(count('all', 'visitors')).toBe(2)
    expect(count('all', 'players')).toBe(1)
    expect(count(date, 'visitors')).toBe(2)
    expect(count(date, 'players')).toBe(1)
    expect(count('2026-12-12', 'visitors')).toBe(1)
    expect(count('2026-12-12', 'players')).toBe(1)
  } finally {
    db.close()
  }
})

test('retries, rejected moves and opted-out games do not inflate the answer counts', () => {
  const dir = mkdtempSync(join(tmpdir(), 'snubbed-counts-'))
  const path = join(dir, 'stats.sqlite')
  const attempts = openAttempts(path)
  const db = new DatabaseSync(path)
  const puzzle = puzzleFor(date)
  const winner = puzzle.nominees.findIndex(n => n.winner)
  const guess = { kind: 'guess', id: puzzle.nominees[winner].id } as const
  const token = randomUUID()
  const browser = randomUUID()
  try {
    attempts.play(date, randomUUID(), guess)
    expect(() => attempts.play(date, token, { kind: 'guess', id: 'raw search text' }, browser)).toThrow()
    expect(db.prepare('SELECT * FROM counters').all()).toEqual([])
    attempts.visit(browser)
    for (const turn of [guess, guess, { kind: 'leave' }, { kind: 'open', pick: winner }, { kind: 'open', pick: null }] as const) {
      attempts.play(date, token, turn, browser)
    }
    const rows = db.prepare('SELECT * FROM counters').all()
    for (const activity of ['starts', 'hit', 'gave_up', 'finishes', 'winner_hit']) {
      expect(rows.filter(row => row.activity === activity)).toEqual([expect.objectContaining({ total: 1 })])
    }
    expect(rows.find(row => row.activity === 'hit')?.choice).toBe(puzzle.nominees[winner].name)
    for (const text of [browser, token, 'raw search text']) expect(JSON.stringify(rows)).not.toContain(text)
  } finally {
    db.close()
    attempts.close()
    rmSync(dir, { recursive: true })
  }
})

test('a late handshake can credit a play across UTC midnight once, without linking the attempt', () => {
  const db = new DatabaseSync(':memory:')
  const record = analytics(db)
  const receipt = randomUUID()
  const later = '2026-12-12'
  try {
    const turn = { kind: 'leave' } as const
    const state = newSession(date)
    record(null, { turn, state, receipt }, date)
    record('browser', { turn, state }, later)
    record('browser', undefined, later, receipt)
    record('browser', undefined, later, receipt)
    record('browser', undefined, later)
    expect(db.prepare('SELECT * FROM receipts').all()).toHaveLength(0)
    for (const key of ['visitors', 'players']) {
      const rows = db.prepare('SELECT day,total FROM counters WHERE activity=? ORDER BY day').all(key)
      expect(rows).toEqual([date, later, 'all'].map(day => ({ day, total: 1 })))
    }
    expect(db.prepare('SELECT visited,played FROM browsers').get()).toEqual({ visited: later, played: later })
  } finally { db.close() }
})
