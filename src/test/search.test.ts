// @vitest-environment node
import { expect, test } from 'vitest'
import { fold, matchScore } from '../game/search'
import { searchPool } from '../server/puzzles.server'
import puzzles from '../data/puzzles.json'

const matches = (name: string, query: string) => matchScore(fold(name), fold(query)) > 0

test('punctuation and accents never hide a name', () => {
  expect(matches('Schindler’s List', 'schindlers list')).toBe(true)
  expect(matches('Daniel Day Lewis', 'daniel day-lewis')).toBe(true)
  expect(matches('WALL-E', 'walle')).toBe(true)
  expect(matches('Will & Grace', 'will and grace')).toBe(true)
  expect(matches('Penélope Cruz', 'penelope cruz')).toBe(true)
  expect(matches('M*A*S*H', 'mash')).toBe(true)
})

test('every nominee matches when typed in full, with or without its punctuation', () => {
  const names = new Set(puzzles.flatMap((p) => p.nominees.map((n) => n.name)))
  const misses = [...names].filter((name) => [/[^\p{L}\p{N}& ]/gu].some((marks) => !matches(name, name.replace(marks, '')) || !matches(name, name.replace(marks, ' '))))
  expect(misses).toEqual([])
})

test('a full title comes first in the search', () => {
  expect(searchPool('work', 'film', 'birdman')[0].label).toBe('Birdman')
  expect(searchPool('actor', 'film', 'daniel day lewis')[0].label).toBe('Daniel Day-Lewis')
  expect(searchPool('actor', 'film', 'samuel jackson').map((x) => x.label)).toContain('Samuel L. Jackson')
})
