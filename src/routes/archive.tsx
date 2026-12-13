import { Button } from '@ui-sdk/react/button'
import { useInfiniteQuery } from '@tanstack/react-query'
import { Link, createFileRoute, useHydrated } from '@tanstack/react-router'
import { useStore } from '@tanstack/react-store'
import { Trophy } from '../components/Show'
import { pageHead } from '../seo'
import { Icon } from '../components/art'
import { LAUNCH, SHOWS, addDays, dayName, localDate } from '../game/rules'
import { resultsStore } from '../game/session'
import { goToToday, useCalendarDay } from '../game/today'
import { archiveOptions } from '../queries'

export const Route = createFileRoute('/archive')({
  head: () => pageHead('archive'),
  loader: async ({ context }) => {
    const day = typeof window === 'undefined' ? new Date().toISOString().slice(0, 10) : localDate()
    await context.queryClient.ensureInfiniteQueryData(archiveOptions(day))
    return day
  },
  component: Archive,
})

function Archive() {
  const hydrated = useHydrated()
  const local = useCalendarDay()
  const initial = Route.useLoaderData()
  const today = hydrated ? local : initial
  const { queryClient } = Route.useRouteContext()
  const { data, hasNextPage, fetchNextPage, isFetchingNextPage, isFetchNextPageError, isError, refetch } = useInfiniteQuery(archiveOptions(today))
  const fallback = queryClient.getQueryData(archiveOptions(initial).queryKey)
  const nights = (data ?? fallback)?.pages.flat() ?? []
  const results = useStore(resultsStore(), (s) => s)
  return (
    <main className="archive">
      <header>
        <h1>Archive</h1>
        <Link to="/" onClick={goToToday}>Today’s game <Icon name="arrow" /></Link>
      </header>
      <ol>
        {nights.map((night) => {
          const date = addDays(LAUNCH, night.number - 1)
          if (date > today) return null
          const result = hydrated && results[date]
          return (
            <li key={night.number}>
              <Link to="/play/$date" params={{ date }}>
                <span className="archive-date">
                  <b>#{String(night.number).padStart(3, '0')}</b>
                  <time dateTime={date}>{date === today ? 'Today' : hydrated ? dayName(date) : date}</time>
                </span>
                <Trophy show={night.show} />
                <span className="archive-name">
                  <span>{night.year} {SHOWS[night.show].name}</span>
                  <b>{night.category}</b>
                </span>
                <b className="archive-score">{result ? `${result.score} pts` : 'Play'} <Icon name="arrow" /></b>
              </Link>
            </li>
          )
        })}
      </ol>
      {isError && !data && <Button className="btn" onClick={() => refetch()}>Retry updating the archive</Button>}
      {hasNextPage && (
        <Button className="btn" disabled={isFetchingNextPage} onClick={() => fetchNextPage()}>
          {isFetchingNextPage ? 'Loading…' : isFetchNextPageError ? 'Try loading earlier games again' : 'Load earlier games'}
        </Button>
      )}
    </main>
  )
}
