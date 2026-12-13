import { createHash, randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { getCookie, getRequestHeaders, setCookie } from '@tanstack/react-start/server'
import type { Session, Turn } from '../game/rules'

// undefined = opted out, null = aggregate-only, string = confirmed returning cookie.
export function visitor(issue = false) {
  if (process.env.SNUBBED_ANALYTICS !== '1') return
  const headers = getRequestHeaders()
  if (headers.get('sec-gpc') === '1' || headers.get('dnt') === '1') return
  const key = '__Host-snubbed-browser'
  const id = getCookie(key)
  if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)) {
    if (issue) setCookie(key, randomUUID(), { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 365 * 86400 })
    return null
  }
  return createHash('sha256').update(id).digest('hex')
}

// Identifiers are used only for deduplication. No answer or puzzle history is linked to a browser.
export function analytics(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS browsers (
      id TEXT PRIMARY KEY, visited TEXT NOT NULL, played TEXT
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS counters (
      day TEXT NOT NULL, activity TEXT NOT NULL, puzzle TEXT NOT NULL, choice TEXT NOT NULL,
      total INTEGER NOT NULL, pending INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY (day, activity, puzzle, choice)
    ) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS pending_counters ON counters(pending) WHERE pending = 1;
  `)
  if (!db.prepare('PRAGMA table_info(counters)').all().some(column => column.name === 'pending_since')) {
    db.exec('ALTER TABLE counters ADD COLUMN pending_since INTEGER')
  }
  const read = db.prepare('SELECT visited, played FROM browsers WHERE id = ?')
  const save = db.prepare(`INSERT INTO browsers VALUES (?, ?, ?) ON CONFLICT(id)
    DO UPDATE SET visited = excluded.visited, played = excluded.played`)
  const bump = db.prepare(`INSERT INTO counters (day, activity, puzzle, choice, total, pending_since) VALUES (?, ?, ?, ?, ?, unixepoch())
    ON CONFLICT(day, activity, puzzle, choice) DO UPDATE SET total = total + excluded.total,
      pending_since = CASE WHEN pending = 1 THEN coalesce(pending_since, unixepoch()) ELSE unixepoch() END, pending = 1`)

  // Called inside the same write transaction as the accepted turn.
  return (id: string | null, move?: { turn: Turn; state: Session }, day = new Date().toISOString().slice(0, 10)) => {
    if (id !== null) {
      const prior = read.get(id)
      if (!prior) bump.run('all', 'visitors', '', '', 1)
      if (prior?.visited !== day) bump.run(day, 'visitors', '', '', 1)
      if (move && !prior?.played) bump.run('all', 'players', '', '', 1)
      if (move && prior?.played !== day) bump.run(day, 'players', '', '', 1)
      if (prior?.visited !== day || (move && prior?.played !== day)) {
        save.run(id, day, move ? day : prior?.played ?? null)
      }
    }
    if (!move) return
    const { turn, state } = move
    const count = (activity: string, choice = '', amount = 1) => bump.run(day, activity, state.date, choice, amount)
    if (state.version === 1) count('starts')
    if (turn.kind === 'guess') {
      const guess = state.guesses.at(-1)!
      count(guess.row === null ? 'miss' : 'hit', guess.name)
    }
    if (turn.kind === 'hint') count('hints', turn.key)
    if (turn.kind === 'leave') count('gave_up')
    if (turn.kind === 'open' && state.final) {
      count('finishes')
      count('points', '', state.final.score.total)
      if (state.final.score.swept) count('sweeps')
      const pick = turn.pick === null ? 'Skipped' : state.found[turn.pick].name
      count(state.final.score.winner ? 'winner_hit' : 'winner_miss', pick)
    }
  }
}
