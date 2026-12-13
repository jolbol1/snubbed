import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { recordVisit } from '../server/api'

vi.mock('../server/api', () => ({ recordVisit: vi.fn() }))

beforeEach(() => {
  vi.resetModules()
  vi.useFakeTimers()
  vi.mocked(recordVisit).mockReset()
})

afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
})

test('a failed receipt is retried without another move and then removed', async () => {
  const { startVisit, creditPlay } = await import('../game/visits')
  const visit = vi.mocked(recordVisit)
  visit.mockResolvedValueOnce(false).mockRejectedValueOnce(Error('offline')).mockResolvedValue(false)
  expect(await startVisit()).toBe(true)
  creditPlay('opaque')
  await vi.advanceTimersByTimeAsync(2100)
  expect(visit).toHaveBeenCalledTimes(3)
  expect(visit.mock.calls.slice(1).map(([arg]) => arg?.data)).toEqual(Array(2).fill({ confirm: true, receipt: 'opaque' }))
  await startVisit()
  expect(visit).toHaveBeenCalledTimes(3)
})

test.each(['blocked', 'disabled'] as const)('a %s response stops all outstanding visit retries', async status => {
  const { startVisit, creditPlay } = await import('../game/visits')
  const visit = vi.mocked(recordVisit)
  visit.mockResolvedValueOnce(false).mockResolvedValue(status)
  await startVisit()
  creditPlay('first')
  await vi.advanceTimersByTimeAsync(10)
  creditPlay('next')
  await vi.advanceTimersByTimeAsync(86400000)
  await startVisit()
  expect(visit).toHaveBeenCalledTimes(2)
})

test('a new day or online check refreshes an exhausted retry budget', async () => {
  const { startVisit } = await import('../game/visits')
  const visit = vi.mocked(recordVisit).mockRejectedValue(Error('offline'))
  await startVisit()
  await vi.advanceTimersByTimeAsync(20000)
  expect(visit).toHaveBeenCalledTimes(4)
  await startVisit()
  visit.mockResolvedValue(false)
  await vi.advanceTimersByTimeAsync(2200)
  expect(visit).toHaveBeenCalledTimes(6)
  await startVisit()
  expect(visit).toHaveBeenCalledTimes(6)
  await vi.advanceTimersByTimeAsync(86400000)
  await startVisit()
  expect(visit).toHaveBeenCalledTimes(7)
})
