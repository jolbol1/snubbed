import { createServerFn } from '@tanstack/react-start'
import { playTurn, visit } from './attempts.server'
import { archive, publicPuzzle, searchPool } from './puzzles.server'
import { searchInput, turnInput, validDate } from './validation'

export const getPuzzle = createServerFn({ method: 'GET' })
  .validator((input: { date: string }) => ({ date: validDate(input?.date) }))
  .handler(({ data }) => publicPuzzle(data.date))

export const searchNames = createServerFn({ method: 'GET' })
  .validator(searchInput)
  .handler(({ data }) => searchPool(data.type, data.medium, data.query))

export const submitTurn = createServerFn({ method: 'POST' })
  .validator(turnInput)
  .handler(({ data }) => playTurn(data.date, data.token, data.turn))

export const recordVisit = createServerFn({ method: 'POST' }).handler(() => visit())

export const getArchive = createServerFn({ method: 'GET' })
  .validator((input: { until: string }) => ({ until: validDate(input?.until) }))
  .handler(({ data }) => archive(data.until))
