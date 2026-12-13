import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query'
import { fold } from './game/search'
import { addDays, LAUNCH, type Medium, type NomineeType } from './game/rules'
import { getArchive, getPuzzle, searchNames } from './server/api'

export const puzzleOptions = (date: string) =>
  queryOptions({
    queryKey: ['puzzle', date],
    queryFn: () => getPuzzle({ data: { date } }),
    staleTime: Infinity,
  })

export const searchOptions = (type: NomineeType, medium: Medium, query: string) =>
  queryOptions({
    queryKey: ['search', type, medium, fold(query)],
    queryFn: ({ signal }) => searchNames({ data: { type, medium, query }, signal }),
    enabled: fold(query).length >= 2,
    staleTime: Infinity,
  })

export const archiveOptions = (until: string) =>
  infiniteQueryOptions({
    queryKey: ['archive', until],
    initialPageParam: until,
    queryFn: ({ pageParam }) => getArchive({ data: { until: pageParam } }),
    getNextPageParam: (page) => {
      const last = page.at(-1)
      return last && last.number > 1 ? addDays(LAUNCH, last.number - 2) : undefined
    },
    staleTime: Infinity,
  })
