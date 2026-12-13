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
    CREATE INDEX IF NOT EXISTS browsers_visited ON browsers(visited);
    CREATE TABLE IF NOT EXISTS receipts (
      id TEXT PRIMARY KEY, day TEXT NOT NULL, expires INTEGER NOT NULL
    ) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS receipts_expires ON receipts(expires);
    CREATE TABLE IF NOT EXISTS audience (
      day TEXT NOT NULL, digest TEXT NOT NULL, PRIMARY KEY(day, digest)
    ) WITHOUT ROWID;
    CREATE UNIQUE INDEX IF NOT EXISTS audience_digest ON audience(digest);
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
  db.exec('UPDATE counters SET pending_since=unixepoch() WHERE pending=1 AND pending_since IS NULL')
  const read = db.prepare('SELECT visited, played FROM browsers WHERE id = ?')
  const save = db.prepare(`INSERT INTO browsers (id, visited, played) VALUES (?, ?, ?) ON CONFLICT(id)
    DO UPDATE SET visited = max(visited,excluded.visited),
      played = coalesce(max(played,excluded.played),played,excluded.played)`)
  const seen = db.prepare('INSERT OR IGNORE INTO audience VALUES (?, ?)')
  const consume = db.prepare('DELETE FROM receipts WHERE id=? AND expires>unixepoch() RETURNING day')
  const issue = db.prepare('INSERT INTO receipts VALUES (?, ?, unixepoch()+300)')
  const bump = db.prepare(`INSERT INTO counters (day, activity, puzzle, choice, total, pending_since) VALUES (?, ?, ?, ?, ?, unixepoch())
    ON CONFLICT(day, activity, puzzle, choice) DO UPDATE SET total = total + excluded.total,
      pending_since = CASE WHEN pending = 1 THEN coalesce(pending_since, unixepoch()) ELSE unixepoch() END, pending = 1`)

  // A receipt for yesterday can arrive after today's first visit. Keep only
  // short-lived, independently hashed daily membership for that overlap.
  function credit(id: string, day: string, played: boolean) {
    const prior = read.get(id)
    function count(activity: string, last: unknown) {
      if (!last) bump.run('all', activity, '', '', 1)
      const digest = createHash('sha256').update(day + activity + id).digest('hex')
      if (seen.run(day, digest).changes && last !== day) bump.run(day, activity, '', '', 1)
    }
    count('visitors', prior?.visited)
    if (played) count('players', prior?.played)
    if (prior?.visited !== day || (played && prior?.played !== day)) save.run(id, day, played ? day : null)
  }

  type Move = { turn: Turn; state: Session; restored?: boolean; receipt?: string }
  return (id: string | null, move?: Move, day = new Date().toISOString().slice(0, 10), receipt?: string) => {
    if (id !== null) {
      const original = receipt && consume.get(receipt)?.day
      if (original) credit(id, String(original), true)
      credit(id, day, !!move)
    } else if (move?.receipt) issue.run(move.receipt, day)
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
      if (move.restored) return void count('recovered_finishes')
      count('finishes')
      count('points', '', state.final.score.total)
      if (state.final.score.swept) count('sweeps')
      const pick = turn.pick === null ? 'Skipped' : state.found[turn.pick].name
      count(state.final.score.winner ? 'winner_hit' : 'winner_miss', pick)
    }
  }
}
