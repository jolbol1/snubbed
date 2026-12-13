import type { DatabaseSync } from 'node:sqlite'

const minimumOthers = 5

export function comparisons(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS puzzle_scores (
      puzzle TEXT NOT NULL, score INTEGER NOT NULL, total INTEGER NOT NULL,
      PRIMARY KEY (puzzle, score)
    ) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS puzzle_counters ON counters(puzzle, activity, choice);
  `)
  const increment = db.prepare(`INSERT INTO puzzle_scores VALUES (?, ?, 1)
    ON CONFLICT(puzzle, score) DO UPDATE SET total = total + 1`)
  const mark = db.prepare('UPDATE attempts SET ranked=1 WHERE id=?')
  const distribution = db.prepare(`SELECT sum(total) AS games, sum(score * total) AS points,
    sum(total) FILTER (WHERE score < ?) AS below, sum(total) FILTER (WHERE score = ?) AS tied
    FROM puzzle_scores WHERE puzzle = ?`)
  const history = db.prepare(`SELECT sum(total) FILTER (WHERE activity='finishes') AS games,
    sum(total) FILTER (WHERE activity='points') AS points
    FROM counters WHERE puzzle=? AND activity IN ('finishes','points')`)
  const popular = db.prepare(`SELECT choice, sum(total) AS guesses FROM counters
    WHERE puzzle=? AND activity='miss' GROUP BY choice HAVING sum(total) >= 3
    ORDER BY guesses DESC, choice LIMIT 2`)

  function record(id: string, date: string, score: number) {
    increment.run(date, score)
    mark.run(id)
  }

  function scores(date: string, score: number, included: boolean) {
    const row = distribution.get(score, score, date)!
    const own = Number(included)
    const count = Number(row.games) - own
    if (count >= minimumOthers) {
      return {
        count,
        average: Math.round((Number(row.points) - score * own) / count),
        rank: { below: Number(row.below), tied: Number(row.tied) - own },
      }
    }
    // Older attempts have no opt-out marker. Only their existing aggregate totals are safe to use.
    const totals = history.get(date)!
    const games = Number(totals.games)
    return games > minimumOthers ? { count: games, average: Math.round(Number(totals.points) / games), rank: null } : null
  }

  function read(date: string, score: number, included: boolean) {
    const [first, second] = popular.all(date)
    const miss = first ? {
      name: String(first.choice), count: Number(first.guesses), shared: first.guesses === second?.guesses,
    } : null
    return { scores: scores(date, score, included), miss }
  }

  return { record, read }
}
