import { keepPreviousData, queryOptions } from '@tanstack/react-query'
import type { NomineeType } from './game/rules'
import { getArchive, getPuzzle, searchNames } from './server/api'

export const puzzleOptions = (date: string) =>
  queryOptions({
    queryKey: ['puzzle', date],
    queryFn: () => getPuzzle({ data: { date } }),
    staleTime: Infinity,
  })

export const searchOptions = (type: NomineeType, query: string) =>
  queryOptions({
    queryKey: ['search', type, query.trim().toLowerCase()],
    queryFn: ({ signal }) => searchNames({ data: { type, query }, signal }),
    enabled: query.trim().length >= 2,
    placeholderData: query.trim().length >= 2 ? keepPreviousData : undefined,
    staleTime: Infinity,
  })

export const archiveOptions = (until: string) =>
  queryOptions({
    queryKey: ['archive', until],
    queryFn: () => getArchive({ data: { until } }),
    staleTime: Infinity,
  })
