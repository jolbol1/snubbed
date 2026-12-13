import { Suspense } from 'react'
import { ClientOnly, Link, createFileRoute } from '@tanstack/react-router'
import { Game } from '../components/Game'
import { useToday } from '../game/today'
import { localDate } from '../game/rules'
import { puzzleOptions } from '../queries'
import { pageHead } from '../seo'

export const Route = createFileRoute('/')({
  head: () => pageHead('home'),
  loader: async ({ context }) => {
    const day = typeof window === 'undefined' ? new Date().toISOString().slice(0, 10) : localDate()
    await context.queryClient.ensureQueryData(puzzleOptions(day))
  },
  component: Tonight,
})

function Tonight() {
  const introduction = (
    <main className="game-intro">
      <h1>Daily film and TV awards trivia</h1>
      <p>Can you name every nominee and pick the winner? Play a new Oscars, Golden Globes or Emmys category each day.</p>
      <p>You have ten misses. Use hints if you get stuck, then open the envelope to see your score.</p>
      <Link to="/archive">Explore past games</Link>
      <noscript>Enable JavaScript to play Snubbed.</noscript>
    </main>
  )
  return (
    <ClientOnly fallback={introduction}>
      <Suspense fallback={introduction}>
        <TonightGame />
      </Suspense>
    </ClientOnly>
  )
}

function TonightGame() {
  const { date, today } = useToday()
  return <Game key={date} date={date} today={today} />
}
