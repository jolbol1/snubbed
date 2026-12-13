import { Button } from '@ui-sdk/react/button'
import { Suspense } from 'react'
import { useSuspenseInfiniteQuery } from '@tanstack/react-query'
import { ClientOnly, Link, createFileRoute } from '@tanstack/react-router'
import { useStore } from '@tanstack/react-store'
import { Trophy } from '../components/Show'
import { Waiting } from '../components/Theatre'
import { Icon } from '../components/art'
import { LAUNCH, SHOWS, addDays, dayName } from '../game/rules'
import { resultsStore } from '../game/session'
import { goToToday, useCalendarDay } from '../game/today'
import { archiveOptions } from '../queries'

export const Route = createFileRoute('/archive')({
  component: () => (
    <ClientOnly fallback={<Waiting />}>
      <Suspense fallback={<Waiting />}>
        <Archive />
      </Suspense>
    </ClientOnly>
  ),
})

function Archive() {
  const today = useCalendarDay()
  const { data, hasNextPage, fetchNextPage, isFetchingNextPage, isFetchNextPageError } = useSuspenseInfiniteQuery(archiveOptions(today))
  const results = useStore(resultsStore(), (s) => s)
  return (
    <main className="archive">
      <header>
        <h1>Archive</h1>
        <Link to="/" onClick={goToToday}>Today’s game <Icon name="arrow" /></Link>
      </header>
      <ol>
        {data.pages.flat().map((night) => {
          const date = addDays(LAUNCH, night.number - 1)
          const result = results[date]
          return (
            <li key={night.number}>
              <Link to="/play/$date" params={{ date }}>
                <span className="archive-date">
                  <b>#{String(night.number).padStart(3, '0')}</b>
                  <time dateTime={date}>{date === today ? 'Today' : dayName(date)}</time>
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
      {hasNextPage && (
        <Button className="btn" disabled={isFetchingNextPage} onClick={() => fetchNextPage()}>
          {isFetchingNextPage ? 'Loading…' : isFetchNextPageError ? 'Try loading earlier games again' : 'Load earlier games'}
        </Button>
      )}
    </main>
  )
}
