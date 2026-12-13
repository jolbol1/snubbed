import { act, renderHook } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { goToToday, useCalendarDay, useToday } from '../game/today'
import { newSession, scoreParts, spokenHint, type PublicPuzzle, type Session } from '../game/rules'
import { attemptToken, beginOpen, restartAttempt, resultsStore, saveTurn, sessionFor } from '../game/session'
import { play } from '../game/play'
import { submitTurn } from '../server/api'

vi.mock('../server/api', () => ({ submitTurn: vi.fn() }))

const puzzle: PublicPuzzle = {
  date: '2026-12-08', number: 8, show: 'emmys', category: 'Comedy', type: 'work', medium: 'tv', nth: 70, year: 2018,
  rows: Array.from({ length: 5 }, () => ({ clues: [], hints: ['letters'] })),
}

const clear = () => {
  localStorage.clear()
  window.dispatchEvent(new StorageEvent('storage', { key: null }))
}

afterEach(() => {
  vi.useRealTimers()
  goToToday()
  clear()
  vi.restoreAllMocks()
})

test('midnight advances idle games and archive dates but keeps games in progress', async () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 11, 5, 23, 59, 59))
  goToToday()
  const home = renderHook(useToday)
  const archive = renderHook(useCalendarDay)
  act(() => vi.advanceTimersByTime(1100))
  expect(home.result.current.date).toBe('2026-12-06')
  expect(archive.result.current).toBe('2026-12-06')
  const date = home.result.current.date
  await saveTurn({ ...newSession(date), version: 1, hints: { '1:letters': 'A.' } }, true)
  act(() => vi.advanceTimersByTime(86400000))
  expect(home.result.current).toEqual({ date, today: '2026-12-07' })
  expect(archive.result.current).toBe('2026-12-07')
  act(goToToday)
  expect(home.result.current.date).toBe('2026-12-07')
  home.unmount()
  archive.unmount()
})

test('an idle tab does not earn a streak, and an earlier response cannot revert a later save', async () => {
  const date = '2026-12-09'
  const store = sessionFor(date)
  expect(store.state.live).toBe(false)
  await saveTurn({ ...newSession(date), version: 2, hints: { '1:letters': 'A.' } }, false)
  await saveTurn({ ...newSession(date), version: 1 }, true)
  expect(store.state.version).toBe(2)
  expect(store.state.live).toBe(false)
  const writer = vi.spyOn(Storage.prototype, 'setItem')
  window.dispatchEvent(new StorageEvent('storage', { key: 'snubbed:game:' + date }))
  expect(writer).not.toHaveBeenCalled()
  clear()
  expect(store.state.hints).toEqual({})
})

test('a finished save in another tab wins over a late local completion before storage event delivery', async () => {
  const { date } = puzzle
  const store = sessionFor(date)
  const score = { nominees: 600, winner: 200, swept: true, misses: 200, total: 1000 }
  const prior: Session = { ...newSession(date), phase: 'done', final: { puzzle, score }, pick: 0, version: 6 }
  localStorage.setItem('snubbed:game:' + date, JSON.stringify(prior))
  localStorage.setItem('snubbed:results', JSON.stringify({ [date]: { score: 1000 } }))
  window.dispatchEvent(new StorageEvent('storage', { key: 'snubbed:results' }))
  await saveTurn({ ...prior, pick: null, final: { puzzle, score: { ...score, winner: 0, total: 800 } } }, true)
  expect(store.state).toEqual(prior)
  expect(resultsStore().state[date].score).toBe(1000)
  expect(scoreParts(store.state, { ...puzzle, rows: [] }).total).toBe(1000)
})

test('completed legacy games retain the total originally recorded', () => {
  const date = '2026-12-10'
  localStorage.setItem('snubbed:game:' + date, JSON.stringify({ ...newSession(date), phase: 'done', answers: [] }))
  localStorage.setItem('snubbed:results', JSON.stringify({ [date]: { score: 940 } }))
  expect(scoreParts(sessionFor(date).state, puzzle).total).toBe(940)
})

test('old progress replays hints and guesses once before a new turn', async () => {
  const date = '2026-12-04'
  const previous = { ...newSession(date), hints: { '0:letters': 'A.' }, guesses: [{ id: 'one', name: 'One', row: null }] }
  localStorage.setItem('snubbed:game:' + date, JSON.stringify(previous))
  const send = vi.mocked(submitTurn)
  send.mockResolvedValue({ ...previous, version: 3 })
  await play(date, { kind: 'guess', id: 'two' })
  await play(date, { kind: 'guess', id: 'three' })
  expect(send.mock.calls.map(([input]) => input.data.turn.kind)).toEqual(['hint', 'guess', 'guess', 'guess'])
  expect(new Set(send.mock.calls.map(([input]) => input.data.token)).size).toBe(1)
})

test('spoken titles count letters across apostrophes, hyphens and ellipses', () => {
  expect(spokenHint('letters', "…A__ B_'_ C_-___")).toBe('A, 3 letters, B, 3 letters, C, 5 letters')
  expect(spokenHint('letters', 'A. B.')).toBe('A. B.')
})

test('a late turn from a restarted attempt cannot replace the fresh game', async () => {
  const date = '2026-12-10'
  clear()
  const old = await attemptToken(date)
  await restartAttempt(date)
  await saveTurn({ ...newSession(date), version: 9, phase: 'picking' }, true, old)
  expect(sessionFor(date).state).toEqual(newSession(date))
})

test('the immutable answer wins over a higher version of an unfinished browser save', async () => {
  const date = '2026-12-06'
  const token = await attemptToken(date)
  await saveTurn({ ...newSession(date), phase: 'picking', version: 10 }, false, token)
  await beginOpen(date, token, null)
  await saveTurn({ ...newSession(date), phase: 'done', version: 3 }, false, token)
  expect(sessionFor(date).state.phase).toBe('done')
  expect(sessionFor(date).state.pending).toBeUndefined()
})
