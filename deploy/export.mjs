import { statSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'

// Each report replaces a previous total (max in Better Stack). Retries are idempotent.
// A concurrent increment keeps the row pending for the next pass.
export async function publish(db, send, channel, refresh = false) {
  if (typeof db.isTransaction !== 'boolean') throw new Error('Unsupported Node.js version for SQLite transactions')
  db.exec('PRAGMA busy_timeout = 5000')
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='counters'").get()) return
  // Emit real zeroes on quiet days and republish lifetime totals after midnight.
  db.exec(`INSERT OR IGNORE INTO counters (day, activity, puzzle, choice, total, pending_since) VALUES
    ('all', 'visitors', '', '', 0, unixepoch()), ('all', 'players', '', '', 0, unixepoch()),
    (date('now'), 'visitors', '', '', 0, unixepoch()), (date('now'), 'players', '', '', 0, unixepoch())`)
  if (refresh) db.exec(`UPDATE counters SET pending = 1, pending_since = coalesce(pending_since, unixepoch())
    WHERE activity IN ('visitors', 'players') AND day IN ('all', date('now'))`)
  const snapshot = db.prepare(`SELECT day AS stat_day, activity, puzzle AS ballot, choice, total AS tally
    FROM counters WHERE pending = 1 ORDER BY pending_since LIMIT 10000`).all()
  const ack = db.prepare(`UPDATE counters SET pending = 0, pending_since = NULL
    WHERE day = ? AND activity = ? AND puzzle = ? AND choice = ? AND total = ?`)
  const newer = db.prepare(`UPDATE counters SET pending_since = unixepoch()
    WHERE day = ? AND activity = ? AND puzzle = ? AND choice = ? AND total > ? AND pending = 1`)
  for (let i = 0; i < snapshot.length; i += 250) {
    const rows = snapshot.slice(i, i + 250)
    await send(rows.map(row => ({ ...row, channel, message: 'Snubbed ' + row.activity })))
    db.exec('BEGIN IMMEDIATE')
    try {
      for (const r of rows) {
        const key = [r.stat_day, r.activity, r.ballot, r.choice, r.tally]
        if (!ack.run(...key).changes) newer.run(...key)
      }
      db.exec('COMMIT')
    } catch (error) {
      if (db.isTransaction) db.exec('ROLLBACK')
      throw error
    }
  }
  // A hot key may have advanced during delivery. Its delivered version is fresh.
  const age = db.prepare('SELECT coalesce(unixepoch() - min(pending_since), 0) AS age FROM counters WHERE pending = 1').get().age
  return { delivered: snapshot.length, age }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { SNUBBED_DB, BETTER_STACK_HOST, BETTER_STACK_TOKEN, SNUBBED_CHANNEL } = process.env
  if (!/^[a-z0-9.-]+\.betterstackdata\.com$/.test(BETTER_STACK_HOST) || !BETTER_STACK_TOKEN || !SNUBBED_DB ||
      !['live', 'check'].includes(SNUBBED_CHANNEL)) throw new Error('Missing analytics configuration')
  if (!statSync(SNUBBED_DB).size) throw new Error('Missing game database')
  const db = new DatabaseSync(SNUBBED_DB)
  try {
    const report = await publish(db, async rows => {
      const result = await fetch('https://' + BETTER_STACK_HOST, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
        headers: { Authorization: 'Bearer ' + BETTER_STACK_TOKEN, 'Content-Type': 'application/json' },
        body: JSON.stringify(rows),
      })
      if (!result.ok) throw new Error('Better Stack ingestion failed with HTTP ' + result.status)
    }, SNUBBED_CHANNEL, new Date().getUTCMinutes() % 15 === 0)
    if (!report) throw new Error('Missing analytics database')
    console.log(JSON.stringify({ operation: 'export', delivered: report.delivered, backlog_seconds: report.age }))
    if (report.age > 300) throw new Error('Stale analytics backlog')
    if (process.env.EXPORT_HEARTBEAT) {
      const ping = await fetch(process.env.EXPORT_HEARTBEAT, { signal: AbortSignal.timeout(5000), redirect: 'error' })
      if (!ping.ok) throw new Error('Export heartbeat failed')
    }
  } finally {
    db.close()
  }
}
