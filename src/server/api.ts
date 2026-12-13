import { createServerFn } from '@tanstack/react-start'
import type { Medium, NomineeType } from '../game/rules'
import { answersFor, archive, checkGuess, hintValue, publicPuzzle, searchPool } from './puzzles.server'

const object = (input: unknown) => {
  if (typeof input !== 'object' || input === null) throw new Error('Bad input')
  return input as Record<string, unknown>
}
const string = (value: unknown) => {
  if (typeof value !== 'string' || value.length > 120) throw new Error('Bad input')
  return value
}

export const getPuzzle = createServerFn({ method: 'GET' })
  .validator((input: { date: string }) => ({ date: string(object(input).date) }))
  .handler(({ data }) => publicPuzzle(data.date))

export const searchNames = createServerFn({ method: 'GET' })
  .validator((input: { type: NomineeType; medium: Medium; query: string }) => ({
    type: string(object(input).type) as NomineeType,
    medium: string(object(input).medium) as Medium,
    query: string(object(input).query),
  }))
  .handler(({ data }) => searchPool(data.type, data.medium, data.query))

export const submitGuess = createServerFn({ method: 'POST' })
  .validator((input: { date: string; id: string }) => ({ date: string(object(input).date), id: string(object(input).id) }))
  .handler(({ data }) => checkGuess(data.date, data.id))

export const revealHint = createServerFn({ method: 'POST' })
  .validator((input: { date: string; row: number; key: string }) => ({
    date: string(object(input).date),
    row: Number(object(input).row),
    key: string(object(input).key),
  }))
  .handler(({ data }) => hintValue(data.date, data.row, data.key))

export const openEnvelope = createServerFn({ method: 'POST' })
  .validator((input: { date: string }) => ({ date: string(object(input).date) }))
  .handler(({ data }) => answersFor(data.date))

export const getArchive = createServerFn({ method: 'GET' })
  .validator((input: { until: string }) => ({ until: string(object(input).until) }))
  .handler(({ data }) => archive(data.until))
