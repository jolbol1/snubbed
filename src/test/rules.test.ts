import { expect, test } from 'vitest'
import {
  MAX_MISSES,
  addDays,
  applyGuess,
  applyHint,
  leaveEarly,
  togglePick,
  hintCost,
  hintLine,
  newSession,
  puzzleNumber,
  rowPoints,
  rowValue,
  scoreParts,
  shareText,
  type PublicPuzzle,
} from '../game/rules'
import { summarise } from '../game/session'

const puzzle: PublicPuzzle = {
  date: '2026-12-11', number: 11, show: 'oscars', category: 'Best Actor', type: 'actor', medium: 'film', nth: 87, year: 2015,
  rows: Array.from({ length: 5 }, () => ({ clues: [], hints: ['director', 'role', 'letters', 'work'] as const })).map((r) => ({ clues: r.clues, hints: [...r.hints] })),
}
const hit = (row: number) => ({ hit: true, row, id: `n${row}`, name: `N${row}`, work: 'W' })
const miss = (id: string) => ({ hit: false, id, name: id })
const answers = [0, 1, 2, 3, 4].map((i) => ({ id: `n${i}`, name: `N${i}`, work: 'W', winner: i === 3 }))
const allFound = () => [0, 1, 2, 3, 4].reduce((s, i) => applyGuess(s, hit(i), 5), newSession('2026-12-11'))

test('every size of category shares out exactly 600 points', () => {
  for (const n of [5, 6, 7, 8]) {
    expect(Array.from({ length: n }, (_, i) => rowValue(n, i)).reduce((a, b) => a + b)).toBe(600)
  }
})

test('a perfect night scores 1000', () => {
  const s = { ...togglePick(allFound(), 3), phase: 'done' as const, answers }
  expect(scoreParts(s, puzzle).total).toBe(1000)
})

test('the wrong winner and unused misses are scored separately', () => {
  let s = applyGuess(newSession('2026-12-11'), miss('x'), 5)
  for (let i = 0; i < 5; i++) s = applyGuess(s, hit(i), 5)
  expect(scoreParts({ ...togglePick(s, 1), answers }, puzzle)).toMatchObject({ nominees: 600, misses: 180, winner: 0 })
})

test('unused misses only count once everyone is found', () => {
  expect(scoreParts(applyGuess(newSession('d'), hit(0), 5), puzzle).misses).toBe(0)
})

test('hints cost points and a nominee never goes below zero', () => {
  let s = applyHint(newSession('d'), 0, 'director', 'Ang Lee')
  expect(rowPoints(s, puzzle, 0)).toBe(120 - hintCost('actor', 'director', 5))
  for (const key of puzzle.rows[0].hints) s = applyHint(s, 0, key, 'x')
  expect(rowPoints(s, puzzle, 0)).toBe(0)
})

test('guessing stops after the last miss, and repeats are free', () => {
  let s = newSession('d')
  s = applyGuess(applyGuess(s, miss('same'), 5), miss('same'), 5)
  expect(s.guesses).toHaveLength(1)
  for (let i = 1; i < MAX_MISSES; i++) s = applyGuess(s, miss(`m${i}`), 5)
  expect(s.phase).toBe('picking')
  expect(applyGuess(s, hit(0), 5)).toBe(s)
})

test('only found nominees can go to the podium, and never after the envelope', () => {
  const s = applyGuess(newSession('d'), hit(0), 5)
  expect(togglePick(s, 2).pick).toBeNull()
  expect(togglePick(s, 0).pick).toBe(0)
  expect(togglePick({ ...s, phase: 'done' }, 0).pick).toBeNull()
  expect(togglePick(leaveEarly(s), 0).pick).toBe(0)
})

test('dates and streaks', () => {
  expect(puzzleNumber('2026-12-01')).toBe(1)
  expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  const r = { score: 500, found: 3, rows: 5, winner: false, live: true }
  const back = (d: string) => addDays(d, -1)
  expect(summarise({ '2026-12-10': r, '2026-12-09': r }, '2026-12-11', back).streak).toBe(2)
  expect(summarise({ '2026-12-10': r, '2026-12-09': { ...r, live: false } }, '2026-12-11', back).streak).toBe(1)
  expect(summarise({ '2026-12-08': r }, '2026-12-11', back).streak).toBe(0)
})

test('the share text gives nothing away', () => {
  const text = shareText({ ...togglePick(allFound(), 3), answers }, puzzle)
  expect(text).toContain('🟨🟨🟨🟨🟨 🏆')
  expect(text).not.toContain('N3')
})

test('any mix of hints reads as a sentence', () => {
  expect(hintLine({ director: 'Ang Lee', costar: 'Kate Winslet' }, 'work', 'film')).toBe('From Ang Lee, with Kate Winslet')
  expect(hintLine({ costar: 'Kate Winslet' }, 'work', 'film')).toBe('With Kate Winslet')
  expect(hintLine({ role: 'Abraham Lincoln', director: 'Steven Spielberg' }, 'actor', 'film')).toBe('As Abraham Lincoln in a film directed by Steven Spielberg')
  expect(hintLine({ role: 'Mark S.', work: 'Severance', creator: 'Dan Erickson' }, 'actor', 'tv')).toBe('As Mark S. in Severance, created by Dan Erickson')
  expect(hintLine({ genre: 'drama, war' }, 'work', 'film')).toBe('Drama, war')
  expect(hintLine({ genre: 'drama, war', costar: 'Kate Winslet' }, 'work', 'film')).toBe('Drama, war. With Kate Winslet')
  expect(hintLine({ work: 'Lincoln' }, 'director', 'film')).toBe('For Lincoln')
  expect(hintLine({ letters: 'L_____' }, 'work', 'film')).toBe('')
})

test('last-letter hints keep their original price for people and titles', () => {
  for (const type of ['actor', 'work'] as const) {
    expect(hintCost(type, 'ending', 5)).toBe(25)
    expect(hintCost(type, 'ending', 6)).toBe(20)
  }
})
