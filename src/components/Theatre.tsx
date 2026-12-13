import { useEffect, useState, type ReactNode } from 'react'
import { Link, useHydrated } from '@tanstack/react-router'
import { useStore } from '@tanstack/react-store'
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@ui-sdk/react/dialog'
import { MAX_MISSES, MISS_BONUS, NOMINEE_POT, WINNER_BONUS, addDays, localDate } from '../game/rules'
import { resultsStore, summarise } from '../game/session'
import { goToToday } from '../game/today'
import { Credits } from './Show'

/** Holds the curtains until the game and its font are in, so nothing is seen moving into place. */
function useCurtainUp() {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let frame = 0
    const check = () => {
      if (document.querySelector('.stage-waiting')) frame = requestAnimationFrame(check)
      // Past this point the stylesheet has opened them itself, and raising them again would replay it.
      else document.fonts?.ready.then(() => performance.now() < 2300 && setReady(true))
    }
    frame = requestAnimationFrame(check)
    return () => cancelAnimationFrame(frame)
  }, [])
  return ready
}

export function Theatre({ children }: { children: ReactNode }) {
  const hydrated = useHydrated()
  const ready = useCurtainUp()
  return (
    <div className="theatre" data-hydrated={hydrated || undefined} data-ready={ready || undefined}>
      <div className="backdrop" aria-hidden="true" />
      <div className="curtain curtain-left" aria-hidden="true" />
      <div className="curtain curtain-right" aria-hidden="true" />
      <header className="valance">
        <Link to="/" className="logo" onClick={goToToday}>
          Snubbed
        </Link>
        <nav>
          <Link to="/archive">Archive</Link>
          <HowTo />
          <Stats />
        </nav>
      </header>
      {children}
    </div>
  )
}

function HowTo() {
  return (
    <Dialog>
      <DialogTrigger className="nav-btn">Rules</DialogTrigger>
      <DialogBackdrop />
      <DialogContent className="dialog">
        <DialogTitle>House rules</DialogTitle>
        <DialogDescription>One category a night, from the Oscars, Golden Globes or Emmys. Name everyone who was up for it.</DialogDescription>
        <ul className="rules">
          <li>
            <b>Finding nominees is worth {NOMINEE_POT}.</b> Hints cost some of that nominee’s points.
          </li>
          <li>
            <b>Calling the winner is worth {WINNER_BONUS}.</b> Pick one of the nominees you’ve found before the envelope opens.
          </li>
          <li>
            <b>You get {MAX_MISSES} misses.</b> Find everyone and each one left over is worth {MISS_BONUS}.
          </li>
        </ul>
        <Credits />
        <DialogClose className="btn btn-main">Got it</DialogClose>
      </DialogContent>
    </Dialog>
  )
}

function Stats() {
  const hydrated = useHydrated()
  if (!hydrated) return <span className="nav-btn">Stats</span>
  return (
    <Dialog>
      <DialogTrigger className="nav-btn">Stats</DialogTrigger>
      <DialogBackdrop />
      <DialogContent className="dialog">
        <DialogTitle>Your career so far</DialogTitle>
        <StatsBody />
        <DialogClose className="btn btn-main">Close</DialogClose>
      </DialogContent>
    </Dialog>
  )
}

function StatsBody() {
  const all = useStore(resultsStore(), (s) => s)
  const s = summarise(all, localDate(), (d) => addDays(d, -1))
  if (!s.played) return <p>Nothing yet. Finish a night and it’ll show up here.</p>
  return (
      <dl className="stats">
        {[
          ['Played', s.played],
          ['Streak', s.streak],
          ['Average', s.average],
          ['Best', s.best],
          ['Full sweeps', s.sweeps],
          ['Winners', s.winners],
        ].map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
  )
}

export function Waiting() {
  return (
    <main className="stage stage-waiting">
      <p role="status">The curtain’s about to go up.</p>
    </main>
  )
}
