import { Suspense } from 'react'
import { useSuspenseQuery } from '@tanstack/react-query'
import { ClientOnly, Link, createFileRoute } from '@tanstack/react-router'
import { useStore } from '@tanstack/react-store'
import { Trophy } from '../components/Show'
import { Waiting } from '../components/Theatre'
import { LAUNCH, SHOWS, addDays, dayName, localDate } from '../game/rules'
import { resultsStore } from '../game/session'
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
  const today = localDate()
  const { data } = useSuspenseQuery(archiveOptions(today))
  const results = useStore(resultsStore(), (s) => s)
  return (
    <main className="stage stage-page">
      <h1>Every night so far</h1>
      <ul className="archive">
        {data.map((night) => {
          const date = addDays(LAUNCH, night.number - 1)
          const result = results[date]
          return (
            <li key={night.number}>
              <Link to="/play/$date" params={{ date }}>
                <span className="archive-date">
                  {date === today ? 'Tonight' : dayName(date)}
                </span>
                <Trophy show={night.show} />
                <span className="archive-name">
                  <b>
                    {night.year} {SHOWS[night.show].name}
                  </b>
                  {night.category}
                </span>
                <b className="archive-score">{result ? result.score : 'Play'}</b>
              </Link>
            </li>
          )
        })}
      </ul>
    </main>
  )
}
