// @vitest-environment node
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, test } from 'vitest'
import { openAttempts, writeWithRetry } from '../server/attempts.server'
import { turnInput } from '../server/validation'

const date = '2026-12-11'
const guess = { kind: 'guess', id: 'the-crown' } as const
const hint = { kind: 'hint', row: 0, key: 'letters' } as const
const leave = { kind: 'leave' } as const
const open = { kind: 'open', pick: null } as const

test.each([0, 1, 2])('recovering a game from version %i revalidates each action and keeps the score', prefix => {
  const token = randomUUID()
  const fresh = openAttempts(':memory:')
  const restored = openAttempts(':memory:')
  try {
    const replay = [hint, guess, leave]
    replay.forEach((turn, i) => {
      fresh.play(date, token, turn)
      if (i < prefix) restored.play(date, token, turn)
    })
    const input = { date, token, version: 3, turn: open }
    expect(restored.submit(input)).toEqual({ recovery: true })
    expect(restored.submit({ ...input, replay: [guess, guess, leave] })).toEqual({ recovery: true })
    expect(() => turnInput({ ...input, replay: [guess, leave, open] })).toThrow()
    const done = fresh.play(date, token, open)
    expect(restored.submit(turnInput({ ...input, replay }))).toEqual(done)
    expect(restored.submit(input)).toEqual(done)
  } finally {
    fresh.close()
    restored.close()
  }
})

test('a hint starts a game and permits leaving without a false guess', () => {
  const server = openAttempts(':memory:')
  const token = randomUUID()
  try {
    server.play(date, token, hint)
    expect(server.play(date, token, leave).phase).toBe('picking')
    expect(server.play(date, token, open).final?.score.total).toBe(0)
  } finally { server.close() }
})

test('a held database lock yields to timers and a counter failure does not lose the guess', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'snubbed-resilience-'))
  const path = join(dir, 'game.sqlite')
  const server = openAttempts(path)
  const db = new DatabaseSync(path)
  const token = randomUUID()
  try {
    db.exec("CREATE TRIGGER fail_counts BEFORE INSERT ON counters BEGIN SELECT RAISE(ABORT, 'counter unavailable'); END")
    db.exec('BEGIN IMMEDIATE')
    const release = setTimeout(() => db.exec('ROLLBACK'), 20)
    try {
      const state = await writeWithRetry(() => server.play(date, token, guess, 'player'))
      expect(state.guesses).toHaveLength(1)
      expect(server.play(date, token, guess)).toEqual(state)
    } finally {
      clearTimeout(release)
    }
    expect(db.prepare('SELECT * FROM counters').all()).toHaveLength(0)
    db.exec("CREATE TRIGGER abort_tx BEFORE INSERT ON attempts BEGIN SELECT RAISE(ROLLBACK, 'storage failure'); END")
    expect(() => server.play(date, token, leave)).toThrow('storage failure')
  } finally {
    server.close()
    db.close()
    rmSync(dir, { recursive: true })
  }
})

test('an uncommitted envelope is cancelled before another pick is accepted', () => {
  const server = openAttempts(':memory:')
  const token = randomUUID()
  const submission = randomUUID()
  try {
    server.play(date, token, guess)
    server.play(date, token, leave)
    expect(server.result(date, token, submission)).toBeNull()
    expect(() => server.submit({ date, token, submission, turn: open })).toThrow('Cancelled')
    const done = server.submit({ date, token, submission: randomUUID(), turn: open })
    expect(server.result(date, token, submission)).toEqual(done)
  } finally { server.close() }
})

test('production readiness refuses missing or unrelated stores and actually writes without leaving a row', () => {
  const dir = mkdtempSync(join(tmpdir(), 'snubbed-health-'))
  const path = join(dir, 'game.sqlite')
  try {
    expect(() => openAttempts(path, false)).toThrow('Missing game database')
    const db = new DatabaseSync(path)
    try {
      db.exec('CREATE TABLE other (id INTEGER)')
      expect(() => openAttempts(path, false)).toThrow()
      openAttempts(path).close()
      const game = openAttempts(path, false)
      try {
        game.check()
        expect(db.prepare('SELECT * FROM attempts').all()).toEqual([])
        for (const [table, field] of [['attempts', 'touched'], ['browsers', 'visited']]) {
          const plan = db.prepare(`EXPLAIN QUERY PLAN SELECT id FROM ${table} WHERE ${field} < ? LIMIT 250`).all(2)
          expect(String(plan[0].detail)).toContain(`${table}_${field}`)
        }
        db.exec("CREATE TRIGGER busy BEFORE INSERT ON attempts BEGIN SELECT RAISE(ABORT, 'full'); END")
        expect(() => game.check()).toThrow('full')
        db.exec('DROP TRIGGER busy')
        game.check()
        db.exec('PRAGMA application_id=10')
        expect(() => game.check()).toThrow('Database changed')
      } finally { game.close() }
    } finally { db.close() }
  } finally { rmSync(dir, { recursive: true }) }
})

test.each([0, 1, 2])('a restored prefix of %i moves never records a normal finish or duplicates a start', prefix => {
  const dir = mkdtempSync(join(tmpdir(), 'snubbed-count-'))
  const path = join(dir, 'game.sqlite')
  const game = openAttempts(path)
  const db = new DatabaseSync(path)
  const token = randomUUID()
  try {
    const replay = [hint, guess, leave]
    for (const turn of replay.slice(0, prefix)) game.play(date, token, turn, 'browser')
    db.exec('UPDATE counters SET pending=0')
    const input = { date, token, replay, version: 3, turn: open }
    game.submit(input, 'browser')
    game.submit(input, 'browser')
    const total = (action: string) => db.prepare('SELECT total FROM counters WHERE activity=?').get(action)?.total
    expect(total('starts')).toBe(prefix ? 1 : undefined)
    expect(total('finishes')).toBeUndefined()
    expect(total('recovered_finishes')).toBe(1)
  } finally { game.close(); db.close(); rmSync(dir, { recursive: true }) }
})
