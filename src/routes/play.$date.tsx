import { Suspense } from 'react'
import { ClientOnly, createFileRoute, notFound } from '@tanstack/react-router'
import { Game } from '../components/Game'
import { Waiting } from '../components/Theatre'
import { LAUNCH, addDays, isDate, localDate } from '../game/rules'
import { puzzleOptions } from '../queries'

export const Route = createFileRoute('/play/$date')({
  loader: ({ context, params: { date } }) => {
    // A day's slack, because the server's date can trail the player's.
    if (!isDate(date) || date < LAUNCH || date > addDays(localDate(), 1)) throw notFound()
    return context.queryClient.ensureQueryData(puzzleOptions(date))
  },
  component: PastNight,
})

function PastNight() {
  const { date } = Route.useParams()
  return (
    <ClientOnly fallback={<Waiting />}>
      <Suspense fallback={<Waiting />}>
        <Game key={date} date={date} today={localDate()} />
      </Suspense>
    </ClientOnly>
  )
}
