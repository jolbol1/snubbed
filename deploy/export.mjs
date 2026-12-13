import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'

// Each report replaces a previous total (max in Better Stack). Retries are idempotent.
// A concurrent increment keeps the row pending for the next pass.
export async function publish(db, send, channel, refresh = false) {
  db.exec('PRAGMA busy_timeout = 5000')
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='counters'").get()) return
  // Emit real zeroes on quiet days and republish lifetime totals after midnight.
  db.exec(`INSERT OR IGNORE INTO counters (day, activity, puzzle, choice, total) VALUES
    ('all', 'visitors', '', '', 0), ('all', 'players', '', '', 0),
    (date('now'), 'visitors', '', '', 0), (date('now'), 'players', '', '', 0)`)
  if (refresh) db.exec(`UPDATE counters SET pending = 1
    WHERE activity IN ('visitors', 'players') AND day IN ('all', date('now'))`)
  const batch = db.prepare(`SELECT day AS stat_day, activity, puzzle AS ballot, choice, total AS tally
    FROM counters WHERE pending = 1 LIMIT 250`)
  const ack = db.prepare(`UPDATE counters SET pending = 0
    WHERE day = ? AND activity = ? AND puzzle = ? AND choice = ? AND total = ?`)
  for (let i = 0; i < 40; i++) {
    const rows = batch.all()
    if (!rows.length) break
    await send(rows.map(row => ({ ...row, channel, message: 'Snubbed ' + row.activity })))
    db.exec('BEGIN IMMEDIATE')
    try {
      for (const r of rows) ack.run(r.stat_day, r.activity, r.ballot, r.choice, r.tally)
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { SNUBBED_DB, BETTER_STACK_HOST, BETTER_STACK_TOKEN, SNUBBED_CHANNEL } = process.env
  if (!/^[a-z0-9.-]+\.betterstackdata\.com$/.test(BETTER_STACK_HOST) || !BETTER_STACK_TOKEN || !SNUBBED_DB ||
      !['live', 'check'].includes(SNUBBED_CHANNEL)) throw new Error('Missing analytics configuration')
  const db = new DatabaseSync(SNUBBED_DB)
  try {
    await publish(db, async rows => {
      const result = await fetch('https://' + BETTER_STACK_HOST, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
        headers: { Authorization: 'Bearer ' + BETTER_STACK_TOKEN, 'Content-Type': 'application/json' },
        body: JSON.stringify(rows),
      })
      if (!result.ok) throw new Error('Better Stack ingestion failed with HTTP ' + result.status)
    }, SNUBBED_CHANNEL, new Date().getUTCMinutes() % 15 === 0)
  } finally {
    db.close()
  }
}
