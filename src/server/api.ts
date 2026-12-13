import { createServerFn } from '@tanstack/react-start'
import { operation, validate } from './operation.server'
import { playTurn, visit, checkResult, compareResult } from './attempts.server'
import { archive, publicPuzzle, searchPool } from './puzzles.server'
import { searchInput, turnInput, validDate, uuid } from './validation'

export const getPuzzle = createServerFn({ method: 'GET' })
  .validator(validate('puzzle', (input: { date: string }) => ({ date: validDate(input?.date) })))
  .handler(({ data }) => operation('puzzle', () => publicPuzzle(data.date)))

export const searchNames = createServerFn({ method: 'GET' })
  .validator(validate('search', searchInput))
  .handler(({ data }) => operation('search', () => searchPool(data.type, data.medium, data.query)))

export const submitTurn = createServerFn({ method: 'POST' })
  .validator(validate('turn', turnInput))
  .handler(({ data }) => operation('turn.' + data.turn.kind, () => playTurn(data)))

export const checkEnvelope = createServerFn({ method: 'POST' })
  .validator(validate('result', (input: { date: string; token: string; submission: string; inspect?: boolean }) =>
    ({ date: validDate(input?.date), token: uuid(input?.token), submission: uuid(input?.submission), inspect: input?.inspect === true })))
  .handler(({ data }) => operation('result', () => checkResult(data)))

export const getComparison = createServerFn({ method: 'POST' })
  .validator(validate('comparison', (input: { date: string; token: string }) => ({
    date: validDate(input?.date), token: uuid(input?.token),
  })))
  .handler(({ data }) => operation('comparison', () => compareResult(data)))

export const recordVisit = createServerFn({ method: 'POST' })
  .validator(validate('visit', (input?: { confirm?: boolean; receipt?: string }) => ({
    confirm: input?.confirm === true, receipt: input?.receipt === undefined ? undefined : uuid(input.receipt),
  })))
  .handler(({ data }) => operation('visit', () => visit(data)))

export const getArchive = createServerFn({ method: 'GET' })
  .validator(validate('archive', (input: { until: string }) => ({ until: validDate(input?.until) })))
  .handler(({ data }) => operation('archive', () => archive(data.until)))
