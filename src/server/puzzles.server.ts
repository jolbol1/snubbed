import { rankItem, rankings } from '@tanstack/match-sorter-utils'
import historyData from '../data/history.json'
import poolData from '../data/pools.json'
import puzzleData from '../data/puzzles.json'
import scheduleData from '../data/schedule.json'
import {
  isDate,
  puzzleNumber,
  type Answer,
  type HintKey,
  type Medium,
  type NomineeType,
  type PublicPuzzle,
  type Show,
} from '../game/rules'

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

type Pool = { id: string; name: string }[]

const puzzles = new Map((puzzleData as unknown as Puzzle[]).map((p) => [p.id, p]))
const schedule = scheduleData as string[]
const history = historyData as unknown as Record<string, Record<string, number[]>>
const pools = poolData as { people: Pool; works: Pool; songs: Pool }

export const totalPuzzles = schedule.length

const poolFor = (type: NomineeType): Pool =>
  type === 'song' ? pools.songs : type === 'work' ? pools.works : pools.people

// The furthest-ahead time zone is UTC+14, so its date is the latest anyone can play.
const latestDate = () => new Date(Date.now() + 14 * 36e5).toISOString().slice(0, 10)

export function puzzleFor(date: string): Puzzle {
  if (!isDate(date) || puzzleNumber(date) < 1 || date > latestDate()) throw new Error('No puzzle for that date')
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

export function searchPool(type: NomineeType, query: string) {
  const text = query.trim()
  if (text.length < 2) return []
  return poolFor(type)
    .map((item) => ({ item, rank: rankItem(item.name, text, { threshold: rankings.CONTAINS }) }))
    .filter((x) => x.rank.passed)
    .sort((a, b) => b.rank.rank - a.rank.rank || a.item.name.length - b.item.name.length || a.item.name.localeCompare(b.item.name))
    .slice(0, 8)
    .map(({ item }) => ({ value: item.id, label: item.name }))
}

function listYears(years: number[], around: number) {
  const near = [...years].sort((a, b) => Math.abs(a - around) - Math.abs(b - around)).slice(0, 3).sort((a, b) => a - b)
  const rest = years.length - near.length
  const words = [...near.map(String), ...(rest ? [`${rest} other ${rest === 1 ? 'year' : 'years'}`] : [])]
  return words.length === 1 ? words[0] : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`
}

export function checkGuess(date: string, id: string) {
  const puzzle = puzzleFor(date)
  const row = puzzle.nominees.findIndex((n) => n.id === id)
  if (row >= 0) {
    const { name, work } = puzzle.nominees[row]
    return { hit: true as const, row, id, name, work }
  }
  const name = poolFor(puzzle.type).find((x) => x.id === id)?.name
  if (!name) throw new Error('Unknown guess')
  const years = history[`${puzzle.show}|${puzzle.category}`]?.[id] ?? []
  if (years.length) return { hit: false as const, id, name, note: `Right category, wrong year. Nominated in ${listYears(years, puzzle.year)}.` }
  const elsewhere = Object.keys(history).find(
    (key) => key.startsWith(`${puzzle.show}|`) && history[key][id]?.includes(puzzle.year),
  )
  if (elsewhere) return { hit: false as const, id, name, note: `Up for ${elsewhere.split('|')[1]} that night instead.` }
  return { hit: false as const, id, name, note: 'Never nominated in this category.' }
}

export function hintValue(date: string, row: number, key: string) {
  const value = puzzleFor(date).nominees[row]?.hints.find(([k]) => k === key)?.[1]
  if (!value) throw new Error('No such hint')
  return value
}

export const answersFor = (date: string): Answer[] =>
  puzzleFor(date).nominees.map(({ id, name, work, winner }) => ({ id, name, work, winner }))

export function archive(until: string) {
  if (!isDate(until)) throw new Error('Bad date')
  const last = until < latestDate() ? until : latestDate()
  const days = []
  for (let n = puzzleNumber(last); n >= 1 && days.length < 400; n--) {
    const p = puzzles.get(schedule[(n - 1) % schedule.length])!
    days.push({ number: n, show: p.show, category: p.category, year: p.year })
  }
  return days
}
