import { createHash } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { channel } from 'node:diagnostics_channel'
import { setTimeout as delay } from 'node:timers/promises'
import { DatabaseSync } from 'node:sqlite'
import { applyGuess, applyHint, hasStarted, leaveEarly, newSession, scoreParts, type Session, type Turn } from '../game/rules'
import { answersFor, checkGuess, hintValue, publicPuzzle } from './puzzles.server'
import { analytics, visitor } from './analytics.server'
import type { TurnInput } from './validation'

const diagnostic = channel('snubbed.operation')
class RecoveryNeeded extends Error {}

export function advance(state: Session, turn: Turn): Session {
  const { date } = state
  if (state.phase === 'done') return state
  const puzzle = publicPuzzle(date)
  if (turn.kind === 'open') {
    if (state.phase !== 'picking' || (turn.pick !== null && !state.found[turn.pick])) throw new Error('Invalid winner selection')
    const done: Session = { ...state, phase: 'done', pick: turn.pick, answers: answersFor(date) }
    done.final = { puzzle, score: scoreParts(done, puzzle) }
    return done
  }
  if (state.phase !== 'playing') return state
  if (turn.kind === 'leave') {
    if (!hasStarted(state)) throw new Error('Start the game first')
    return leaveEarly(state)
  }
  if (turn.kind === 'guess') return applyGuess(state, checkGuess(date, turn.id), puzzle.rows.length)
  return applyHint(state, turn.row, turn.key, hintValue(date, turn.row, turn.key))
}

export function openAttempts(path: string) {
  mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  db.exec(`PRAGMA busy_timeout = 0;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS attempts (id TEXT PRIMARY KEY, state TEXT NOT NULL)`)
  if (!db.prepare('PRAGMA table_info(attempts)').all().some(column => column.name === 'touched')) {
    db.exec('ALTER TABLE attempts ADD COLUMN touched INTEGER')
  }
  const record = analytics(db)
  const read = db.prepare('SELECT state FROM attempts WHERE id = ?')
  const save = db.prepare('INSERT INTO attempts (id, state, touched) VALUES (?, ?, unixepoch()) ON CONFLICT(id) DO UPDATE SET state = excluded.state, touched = excluded.touched')

  function transaction<T>(work: () => T): T {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = work()
      db.exec('COMMIT')
      return result
    } catch (error) {
      if (db.isTransaction) db.exec('ROLLBACK')
      throw error
    }
  }

  function recover(date: string, prior: Session, version: number, replay?: Turn[]) {
    if (!replay || replay.length !== version) throw new RecoveryNeeded()
    let rebuilt = newSession(date)
    try {
      for (const action of replay) {
        if (action.kind === 'open') throw new RecoveryNeeded()
        const next = advance(rebuilt, action)
        if (next === rebuilt) throw new RecoveryNeeded()
        rebuilt = next
      }
    } catch {
      throw new RecoveryNeeded()
    }
    // A restored prefix may include paid hints and misses. Never discard either.
    if (prior.phase === 'done' || (prior.phase === 'picking' && rebuilt.phase !== 'picking')
      || prior.guesses.some((g, i) => g.id !== rebuilt.guesses[i]?.id)
      || Object.keys(prior.hints).some(key => !(key in rebuilt.hints))) throw new RecoveryNeeded()
    return { ...rebuilt, version }
  }

  function play(date: string, token: string, turn: Turn, browser?: string | null, version = 0, replay?: Turn[]) {
    const id = createHash('sha256').update(date + ':' + token).digest('hex')
    // Serialize the read, score and write even when two server processes share the same database.
    return transaction(() => {
      const row = read.get(id)
      const prior: Session = row ? JSON.parse(String(row.state)) : newSession(date)
      const state = prior.phase !== 'done' && version > (prior.version ?? 0)
        ? recover(date, prior, version, replay)
        : prior
      const next = advance(state, turn)
      if (prior !== next) {
        if (state !== next) next.version = (state.version ?? 0) + 1
        save.run(id, JSON.stringify(next))
        if (browser !== undefined && state !== next) {
          db.exec('SAVEPOINT count_turn')
          try {
            record(browser, { turn, state: next })
          } catch (error) {
            if (!db.isTransaction) throw error
            db.exec('ROLLBACK TO count_turn')
            diagnostic.publish({ name: 'analytics.write', failed: true })
          }
          db.exec('RELEASE count_turn')
        }
      }
      return next
    })
  }
  function submit(input: TurnInput, browser?: string | null) {
    try {
      return play(input.date, input.token, input.turn, browser, input.version, input.replay)
    } catch (error) {
      if (error instanceof RecoveryNeeded) return { recovery: true } as const
      throw error
    }
  }
  function check() {
    return transaction(() => {
      read.get('health')
      db.prepare('SELECT 1 FROM counters LIMIT 1').get()
    })
  }
  return { play, submit, check, visit: (browser: string) => transaction(() => record(browser)), close: () => db.close() }
}

let attempts: ReturnType<typeof openAttempts> | undefined
function database() {
  attempts ??= openAttempts(process.env.SNUBBED_DB ?? join(process.cwd(), '.snubbed.local', 'attempts.sqlite'))
  return attempts
}

// Never let SQLite's synchronous busy handler park the Node event loop.
export async function writeWithRetry<T>(write: () => T): Promise<T> {
  const start = performance.now()
  let busy = 0
  try {
    for (;;) {
      try {
        return write()
      } catch (error) {
        const code = (error as { errcode?: number }).errcode ?? 0
        if ((code & 255) !== 5 || busy >= 6) throw error
        await delay(5 * 2 ** busy++ + Math.random() * 5)
      }
    }
  } finally {
    diagnostic.publish({ name: 'sqlite.write', ms: performance.now() - start, busy })
  }
}

export function checkDatabase() {
  return writeWithRetry(() => database().check())
}

export async function visit() {
  diagnostic.publish({ name: 'visit' })
  const browser = visitor(true)
  if (browser) await writeWithRetry(() => database().visit(browser))
  return browser === null
}

export function playTurn(input: TurnInput) {
  const browser = visitor()
  diagnostic.publish({ name: 'turn.' + input.turn.kind })
  return writeWithRetry(() => database().submit(input, browser))
}
