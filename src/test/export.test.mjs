// @vitest-environment node
import { DatabaseSync } from 'node:sqlite'
import { test, expect } from 'vitest'
import { analytics } from '../server/analytics.server'
import { publish } from '../../deploy/export.mjs'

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
