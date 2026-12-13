import { createHash } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { applyGuess, applyHint, leaveEarly, newSession, scoreParts, type Session, type Turn } from '../game/rules'
import { answersFor, checkGuess, hintValue, publicPuzzle } from './puzzles.server'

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
    if (!state.guesses.length) throw new Error('Start the game first')
    return leaveEarly(state)
  }
  if (turn.kind === 'guess') return applyGuess(state, checkGuess(date, turn.id), puzzle.rows.length)
  return applyHint(state, turn.row, turn.key, hintValue(date, turn.row, turn.key))
}

export function openAttempts(path: string) {
  mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  db.exec(`PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS attempts (id TEXT PRIMARY KEY, state TEXT NOT NULL)`)
  const read = db.prepare('SELECT state FROM attempts WHERE id = ?')
  const save = db.prepare('INSERT INTO attempts (id, state) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET state = excluded.state')

  function play(date: string, token: string, turn: Turn) {
    const id = createHash('sha256').update(date + ':' + token).digest('hex')
    // Serialize the read, score and write even when two server processes share the same database.
    db.exec('BEGIN IMMEDIATE')
    try {
      const row = read.get(id)
      const state: Session = row ? JSON.parse(String(row.state)) : newSession(date)
      const next = advance(state, turn)
      if (state !== next) {
        next.version = (state.version ?? 0) + 1
        save.run(id, JSON.stringify(next))
      }
      db.exec('COMMIT')
      return next
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
  return { play, close: () => db.close() }
}

let attempts: ReturnType<typeof openAttempts> | undefined
export function playTurn(date: string, token: string, turn: Turn) {
  attempts ??= openAttempts(process.env.SNUBBED_DB ?? join(process.cwd(), '.snubbed.local', 'attempts.sqlite'))
  return attempts.play(date, token, turn)
}
