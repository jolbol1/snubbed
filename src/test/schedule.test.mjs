// @vitest-environment node
import { expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import { catalog } from '../server/puzzles.server'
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

test('the installed catalogue matches every ordered winner and hint key in the release lock', () => {
  const lock = JSON.parse(readFileSync('scripts/schedule.lock.json', 'utf8'))
  const data = catalog()
  expect(schedule(data.puzzles, lock, data.schedule)).toEqual(lock)
  const copy = structuredClone(data.puzzles[0])
  const key = ballotKey(copy)
  copy.nominees[0].winner = !copy.nominees[0].winner
  expect(ballotKey(copy)).not.toBe(key)
  copy.nominees[0].winner = !copy.nominees[0].winner
  copy.nominees[0].hints.pop()
  expect(ballotKey(copy)).not.toBe(key)
})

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
