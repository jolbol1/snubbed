// @vitest-environment node
import { DatabaseSync } from 'node:sqlite'
import { test, expect } from 'vitest'
import { analytics } from '../server/analytics.server'
import { publish } from '../../deploy/export.mjs'

test('a busy counter is sent only once per run and unconfirmed visitors never enter audience statistics', async () => {
  const db = new DatabaseSync(':memory:')
  try {
    const visit = analytics(db)
    visit(null, { turn: { kind: 'hint', key: 'letters' }, state: { date: '2026-12-12', version: 1 } })
    expect(db.prepare('SELECT * FROM browsers').all()).toHaveLength(0)
    expect(db.prepare("SELECT total FROM counters WHERE activity='hints'").get().total).toBe(1)
    let sends = 0
    await publish(db, async () => visit('id' + ++sends), 'check')
    expect(sends).toBe(1)
    expect(db.prepare('SELECT * FROM counters WHERE pending=1').all()).toHaveLength(2)
  } finally { db.close() }
})

test('a failed report is retried and concurrent increments survive acknowledgement', async () => {
  const db = new DatabaseSync(':memory:')
  try {
    const visit = analytics(db)
    const reports = []
    const send = async rows => { reports.push(rows) }
    await publish(db, send, 'check')
    expect(reports[0]).toHaveLength(4)
    expect(reports[0].every(row => row.tally === 0)).toBe(true)
    visit('a')
    await expect(publish(db, async () => { throw new Error('Unavailable') }, 'check')).rejects.toThrow('Unavailable')
    await publish(db, async rows => {
      await send(rows)
      if (reports.length === 2) visit('b')
    }, 'check')
    await publish(db, send, 'check')
    expect(reports).toHaveLength(3)
    expect(reports[1].map(row => row.tally)).toEqual([1, 1])
    expect(reports[2].map(row => row.tally)).toEqual([2, 2])
    expect(Object.keys(reports[2][0]).sort()).toEqual(['activity', 'ballot', 'channel', 'choice', 'message', 'stat_day', 'tally'])
  } finally {
    db.close()
  }
})

test('quiet-day totals keep a backlog timestamp even when the first upload fails outside refresh', async () => {
  const db = new DatabaseSync(':memory:')
  try {
    analytics(db)
    await expect(publish(db, async () => { throw Error('unavailable') }, 'check', false)).rejects.toThrow()
    const rows = db.prepare('SELECT pending_since FROM counters WHERE pending=1').all()
    expect(rows).toHaveLength(4)
    expect(rows.every(row => row.pending_since > 0)).toBe(true)
    db.exec('UPDATE counters SET pending_since = NULL')
    analytics(db)
    expect(db.prepare('SELECT count(*) n FROM counters WHERE pending_since IS NULL').get().n).toBe(0)
  } finally { db.close() }
})
