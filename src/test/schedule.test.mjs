// @vitest-environment node
import { expect, test } from 'vitest'
import { ballotKey, schedule } from '../../scripts/schedule.mjs'

const puzzles = Array.from({ length: 15 }, (_, i) => ({
  id: 'p' + i,
  show: 'oscars',
  category: 'Category ' + i,
  year: 2020,
  type: 'work',
  nominees: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }],
}))
const locked = puzzles.slice(0, 14).map(p => [p.id, ballotKey(p)])
const saved = locked.map(([id]) => id)

test('fresh and cached builds preserve every locked date and append new puzzles identically', () => {
  const clean = schedule(puzzles, locked, [])
  expect(clean).toEqual(schedule(puzzles, locked, saved))
  expect(clean.slice(0, -1)).toEqual(locked)
  expect(clean.at(-1)[0]).toBe('p14')
})

test('a lost puzzle, reordered ballot or divergent schedule stops the release', () => {
  expect(() => schedule(puzzles.slice(1), locked, [])).toThrow('changed ballot')
  const reordered = structuredClone(puzzles)
  reordered[0].nominees.reverse()
  expect(() => schedule(reordered, locked, saved)).toThrow('changed ballot')
  expect(() => schedule(puzzles, locked, saved.toReversed())).toThrow('differs')
  expect(() => schedule(puzzles, [], [])).toThrow('Invalid schedule')
})
