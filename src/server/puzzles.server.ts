import { InvalidInput } from './validation'
import { editHints } from '../../scripts/ballots.mjs'
import { ballotKey } from '../../scripts/schedule.mjs'
import lock from '../../scripts/schedule.lock.json'
import data from '../data/catalog.json'
import {
  isDate,
  latestDate,
  puzzleNumber,
  type Answer,
  type HintKey,
  type Medium,
  type NomineeType,
  type PublicPuzzle,
  type Show,
} from '../game/rules'
import { fold, matchScore } from '../game/search'

interface Nominee extends Answer {
  clues: string[]
  hints: [HintKey, string][]
}

interface Puzzle {
  id: string
  show: Show
  category: string
  type: NomineeType
  medium: Medium
  nth: number
  year: number
  nominees: Nominee[]
}

type Pool = { id: string; name: string; on?: string[] }[]

const puzzles = new Map(editHints(data.puzzles as unknown as Puzzle[]).map((p) => [p.id, p]))
const schedule = data.schedule as string[]
if (puzzles.size !== lock.length || schedule.length !== lock.length || lock.some(([id, key], i) =>
  id !== schedule[i] || !puzzles.has(id) || ballotKey(puzzles.get(id)!) !== key)) {
  throw new Error('Catalogue does not match the schedule lock. Run npm run data before building.')
}
const pools = data.pools as { people: Pool; works: Pool; songs: Pool }
const folded = new Map(Object.values(pools).map((pool) => [pool, pool.map((item) => ({ item, text: fold(item.name) }))]))

export const totalPuzzles = schedule.length
export const catalog = () => ({ puzzles: [...puzzles.values()], schedule, pools })

const poolFor = (type: NomineeType): Pool =>
  type === 'song' ? pools.songs : type === 'work' ? pools.works : pools.people

export function puzzleFor(date: string): Puzzle {
  if (!isDate(date) || puzzleNumber(date) < 1 || date > latestDate()) throw new InvalidInput('No puzzle for that date')
  const id = schedule[(puzzleNumber(date) - 1) % schedule.length]
  return puzzles.get(id)!
}

export function publicPuzzle(date: string): PublicPuzzle {
  const { show, category, type, medium, nth, year, nominees } = puzzleFor(date)
  return {
    date,
    number: puzzleNumber(date),
    show,
    category,
    type,
    medium,
    nth,
    year,
    rows: nominees.map((n) => ({ clues: n.clues, hints: n.hints.map(([key]) => key) })),
  }
}

export function searchPool(type: NomineeType, medium: Medium, query: string) {
  const text = fold(query)
  if (text.length < 2) return []
  return folded
    .get(poolFor(type))!
    .filter(({ item }) => !item.on || item.on.includes(medium))
    .map(({ item, text: name }) => ({ item, score: matchScore(name, text) }))
    .filter((x) => x.score)
    .sort((a, b) => b.score - a.score || a.item.name.length - b.item.name.length || a.item.name.localeCompare(b.item.name))
    .slice(0, 8)
    .map(({ item }) => ({ value: item.id, label: item.name }))
}

export function checkGuess(date: string, id: string) {
  const puzzle = puzzleFor(date)
  const row = puzzle.nominees.findIndex((n) => n.id === id)
  if (row >= 0) {
    const { name, work } = puzzle.nominees[row]
    return { hit: true as const, row, id, name, work }
  }
  const name = poolFor(puzzle.type).find((x) => x.id === id && (!x.on || x.on.includes(puzzle.medium)))?.name
  if (!name) throw new InvalidInput('Unknown guess')
  return { hit: false as const, id, name }
}

export function hintValue(date: string, row: number, key: string) {
  const value = puzzleFor(date).nominees[row]?.hints.find(([k]) => k === key)?.[1]
  if (!value) throw new InvalidInput('No such hint')
  return value
}

export const answersFor = (date: string): Answer[] =>
  puzzleFor(date).nominees.map(({ id, name, work, winner }) => ({ id, name, work, winner }))

export function archive(until: string) {
  if (!isDate(until)) throw new InvalidInput('Bad date')
  const last = until < latestDate() ? until : latestDate()
  const days = []
  for (let n = puzzleNumber(last); n >= 1 && days.length < 400; n--) {
    const p = puzzles.get(schedule[(n - 1) % schedule.length])!
    days.push({ number: n, show: p.show, category: p.category, year: p.year })
  }
  return days
}
