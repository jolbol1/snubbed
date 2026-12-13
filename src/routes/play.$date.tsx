import { Suspense } from 'react'
import { ClientOnly, createFileRoute, notFound } from '@tanstack/react-router'
import { Game } from '../components/Game'
import { Problem } from '../components/Problem'
import { Waiting } from '../components/Theatre'
import { LAUNCH, isDate, latestDate } from '../game/rules'
import { useCalendarDay } from '../game/today'
import { puzzleOptions } from '../queries'

export const Route = createFileRoute('/play/$date')({
  loader: ({ context, params: { date } }) => {
    if (!isDate(date) || date < LAUNCH || date > latestDate()) throw notFound()
    return context.queryClient.ensureQueryData(puzzleOptions(date))
  },
  component: PastNight,
})

function PastNight() {
  const { date } = Route.useParams()
  return (
    <ClientOnly fallback={<Waiting />}>
      <Suspense fallback={<Waiting />}>
        <NightGame key={date} date={date} />
      </Suspense>
    </ClientOnly>
  )
}

function NightGame({ date }: { date: string }) {
  const today = useCalendarDay()
  // Only the browser knows the player's date; the server lets in anything that's begun somewhere.
  if (date > today) return <Problem title="Not yet" text="This one hasn’t started where you are. Come back after midnight." />
  return <Game date={date} today={today} />
}
