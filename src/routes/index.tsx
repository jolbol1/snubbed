import { Suspense } from 'react'
import { ClientOnly, createFileRoute } from '@tanstack/react-router'
import { Game } from '../components/Game'
import { Waiting } from '../components/Theatre'
import { localDate } from '../game/rules'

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
  const today = localDate()
  return <Game key={today} date={today} today={today} />
}
