import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { channel } from 'node:diagnostics_channel'
import { setTimeout as delay } from 'node:timers/promises'
import { DatabaseSync } from 'node:sqlite'
import { applyGuess, applyHint, hasStarted, leaveEarly, newSession, scoreParts, type Session, type Turn } from '../game/rules'
import { answersFor, checkGuess, hintValue, publicPuzzle } from './puzzles.server'
import { analytics, visitor } from './analytics.server'
import { comparisons } from './comparison.server'
import { InvalidInput, type TurnInput } from './validation'

const diagnostic = channel('snubbed.operation')
class RecoveryNeeded extends Error {}

export function advance(state: Session, turn: Turn): Session {
  const { date } = state
  if (state.phase === 'done') return state
  const puzzle = publicPuzzle(date)
  if (turn.kind === 'open') {
    if (state.phase !== 'picking' || (turn.pick !== null && !state.found[turn.pick])) throw new InvalidInput('Invalid winner selection')
    const done: Session = { ...state, phase: 'done', pick: turn.pick, answers: answersFor(date) }
    done.final = { puzzle, score: scoreParts(done, puzzle) }
    return done
  }
  if (state.phase !== 'playing') return state
  if (turn.kind === 'leave') {
    if (!hasStarted(state)) throw new InvalidInput('Start the game first')
    return leaveEarly(state)
  }
  if (turn.kind === 'guess') return applyGuess(state, checkGuess(date, turn.id), puzzle.rows.length)
  return applyHint(state, turn.row, turn.key, hintValue(date, turn.row, turn.key))
}

const applicationId = 0x534e5542
const attemptId = (date: string, token: string) => createHash('sha256').update(date + ':' + token).digest('hex')

export function openAttempts(path: string, provision = true) {
  if (provision) mkdirSync(dirname(path), { recursive: true })
  const file = path === ':memory:' ? undefined : statSync(path, { throwIfNoEntry: false })
  if (!provision && !file?.size) throw new Error('Missing game database')
  const db = new DatabaseSync(path)
  let record: ReturnType<typeof analytics>
  let standings: ReturnType<typeof comparisons>
  try {
    if (typeof db.isTransaction !== 'boolean') throw new Error('Unsupported Node.js version for SQLite transactions')
    const id = db.prepare('PRAGMA application_id').get()!.application_id
    if (id && id !== applicationId) throw new Error('Unexpected database')
    if (!provision) {
      // Validate the pre-identity release before adopting it. Never recreate lost tables.
      db.prepare('SELECT id, state, touched FROM attempts')
      db.prepare('SELECT id, visited, played FROM browsers')
      db.prepare('SELECT day, activity, puzzle, choice, total, pending, pending_since FROM counters')
    }
    db.exec(`PRAGMA busy_timeout = 0; PRAGMA journal_mode = WAL; BEGIN IMMEDIATE;
      CREATE TABLE IF NOT EXISTS attempts (id TEXT PRIMARY KEY, state TEXT NOT NULL)`)
    const columns = db.prepare('PRAGMA table_info(attempts)').all()
    if (!columns.some(column => column.name === 'touched')) db.exec('ALTER TABLE attempts ADD COLUMN touched INTEGER')
    if (!columns.some(column => column.name === 'restored')) db.exec('ALTER TABLE attempts ADD COLUMN restored INTEGER NOT NULL DEFAULT 0')
    if (!columns.some(column => column.name === 'ranked')) db.exec('ALTER TABLE attempts ADD COLUMN ranked INTEGER NOT NULL DEFAULT 0')
    db.exec(`CREATE INDEX IF NOT EXISTS attempts_touched ON attempts(touched);
      UPDATE attempts SET touched=unixepoch() WHERE touched IS NULL;
      CREATE TABLE IF NOT EXISTS cancelled (id TEXT PRIMARY KEY, expires INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS cancelled_expires ON cancelled(expires);`)
    record = analytics(db)
    standings = comparisons(db)
    if (!id) db.exec('PRAGMA application_id = ' + applicationId)
    db.exec('COMMIT')
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK')
    db.close()
    throw error
  }
  const read = db.prepare('SELECT state, restored, ranked FROM attempts WHERE id = ?')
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

  function play(date: string, token: string, turn: Turn, browser?: string | null, version = 0, replay?: Turn[], submission?: string, receipt?: string) {
    const id = attemptId(date, token)
    // Serialize the read, score and write even when two server processes share the same database.
    return transaction(() => {
      const row = read.get(id)
      const prior: Session = row ? JSON.parse(String(row.state)) : newSession(date)
      if (turn.kind === 'open' && submission && prior.phase !== 'done'
        && db.prepare('SELECT 1 FROM cancelled WHERE id=?').get(attemptId(id, submission))) {
        throw new InvalidInput('Cancelled submission')
      }
      const state = prior.phase !== 'done' && version > (prior.version ?? 0)
        ? recover(date, prior, version, replay)
        : prior
      const next = advance(state, turn)
      if (prior !== next) {
        if (state !== next) next.version = (state.version ?? 0) + 1
        save.run(id, JSON.stringify(next))
        if (prior !== state) db.prepare('UPDATE attempts SET restored=1 WHERE id=?').run(id)
        if (browser !== undefined && state !== next) {
          db.exec('SAVEPOINT count_turn')
          try {
            const restored = prior !== state || !!row?.restored
            record(browser, { turn, state: next, restored, receipt })
            if (next.final && !restored) standings.record(id, date, next.final.score.total)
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
  function comparison(date: string, token: string) {
    const row = read.get(attemptId(date, token))
    if (!row) return null
    const state: Session = JSON.parse(String(row.state))
    if (state.phase !== 'done' || !state.final) return null
    return standings.read(date, state.final.score.total, !!row.ranked)
  }
  function submit(input: TurnInput, browser?: string | null, receipt?: string) {
    try {
      return play(input.date, input.token, input.turn, browser, input.version, input.replay, input.submission, receipt)
    } catch (error) {
      if (error instanceof RecoveryNeeded) return { recovery: true } as const
      throw error
    }
  }
  function result(date: string, token: string, submission: string, inspect = false): Session | null {
    return transaction(() => {
      const id = attemptId(date, token)
      const row = read.get(id)
      const state = row && JSON.parse(String(row.state))
      if (state?.phase === 'done') return state
      if (inspect) return null
      // A delayed POST must not seal a choice after the picker becomes editable again.
      db.prepare('INSERT OR IGNORE INTO cancelled VALUES (?, unixepoch()+86400)').run(attemptId(id, submission))
      return null
    })
  }
  const identity = path === ':memory:' ? undefined : statSync(path)
  function check() {
    if (identity) {
      const current = statSync(path)
      if (current.dev !== identity.dev || current.ino !== identity.ino) throw new Error('Database replaced')
    }
    db.exec('BEGIN IMMEDIATE')
    try {
      if (db.prepare('PRAGMA application_id').get()?.application_id !== applicationId) throw new Error('Database changed')
      db.prepare('SELECT total FROM counters LIMIT 1').get()
      db.prepare('SELECT visited FROM browsers LIMIT 1').get()
      save.run('health', '{}')
      if (read.get('health')?.state !== '{}') throw new Error('Database write failed')
    } finally {
      if (db.isTransaction) db.exec('ROLLBACK')
    }
  }
  const visit = (browser: string, receipt?: string) => transaction(() => record(browser, undefined, undefined, receipt))
  return { play, submit, check, visit, result, comparison, close: () => db.close() }
}

let attempts: ReturnType<typeof openAttempts> | undefined
function database() {
  const path = process.env.SNUBBED_DB ?? join(process.cwd(), '.snubbed.local', 'attempts.sqlite')
  attempts ??= openAttempts(path, path === ':memory:' || !import.meta.env.PROD || process.env.SNUBBED_PROVISION === '1')
  return attempts
}

// Never let SQLite's synchronous busy handler park the Node event loop.
export async function writeWithRetry<T>(write: () => T): Promise<T> {
  const start = performance.now()
  let busy = 0
  let failed = false
  try {
    for (;;) {
      try {
        return write()
      } catch (error) {
        const code = (error as { errcode?: number }).errcode ?? 0
        if ((code & 255) !== 5 || busy >= 12) throw error
        await delay(Math.min(250, 5 * 2 ** busy++) + Math.random() * 10)
      }
    }
  } catch (error) {
    failed = !(error instanceof InvalidInput)
    throw error
  } finally {
    diagnostic.publish({ name: 'sqlite.write', ms: performance.now() - start, busy, failed })
  }
}

export function checkDatabase() {
  return writeWithRetry(() => database().check())
}

export async function visit({ confirm, receipt }: { confirm: boolean; receipt?: string }) {
  const browser = visitor(!confirm)
  if (browser === undefined) return 'disabled' as const
  if (browser === null) return confirm ? 'blocked' as const : true
  await writeWithRetry(() => database().visit(browser, receipt))
  return false
}

export function checkResult(input: { date: string; token: string; submission: string; inspect: boolean }) {
  return writeWithRetry(() => database().result(input.date, input.token, input.submission, input.inspect))
}

export function compareResult(input: { date: string; token: string }) {
  return database().comparison(input.date, input.token)
}

export async function playTurn(input: TurnInput): Promise<(Session & { receipt?: string }) | { recovery: true }> {
  const browser = visitor()
  const receipt = browser === null ? randomUUID() : undefined
  const result = await writeWithRetry(() => database().submit(input, browser, receipt))
  return receipt && !('recovery' in result) ? { ...result, receipt } : result
}
