import { Suspense } from 'react'
import { ClientOnly, createFileRoute } from '@tanstack/react-router'
import { Game } from '../components/Game'
import { Waiting } from '../components/Theatre'
import { useToday } from '../game/today'

export const Route = createFileRoute('/')({ component: Tonight })

function Tonight() {
  return (
    <ClientOnly fallback={<Waiting />}>
      <Suspense fallback={<Waiting />}>
        <TonightGame />
      </Suspense>
    </ClientOnly>
  )
}

function TonightGame() {
  const { date, today } = useToday()
  return <Game key={date} date={date} today={today} />
}
