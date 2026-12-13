import type { ReactNode } from 'react'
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
import { MAX_MISSES, MISS_BONUS, NOMINEE_POT, WINNER_BONUS, addDays } from '../game/rules'
import { resultsStore, summarise } from '../game/session'
import { goToToday, useCalendarDay } from '../game/today'
import { Credits } from './Show'
import { Icon, Mark } from './art'
import betterStack from '../assets/better-stack.svg'

export function Theatre({ children }: { children: ReactNode }) {
  return (
    <div className="shell">
      <header className="masthead">
        <Link to="/" className="brand" onClick={goToToday}>
          <Mark />Snubbed
        </Link>
        <nav aria-label="Game">
          <Link to="/archive"><Icon name="archive" />Archive</Link>
          <Stats />
          <HowTo />
        </nav>
      </header>
      {children}
      <footer className="hosting">
        <a href="https://betterstack.com/cloud" aria-label="Powered by Cloud on Better Stack" target="_blank" rel="noopener noreferrer sponsored">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M6 19a5 5 0 0 1-.7-9.95 7 7 0 0 1 13.75 1.5A4.25 4.25 0 0 1 18 19Z"
              stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" />
          </svg>
          <span>Powered by <b>Cloud</b> on</span>
          <img src={betterStack} width="100" height="24" alt="Better Stack" />
          <Icon name="arrow" />
        </a>
      </footer>
    </div>
  )
}

function HowTo() {
  return (
    <Dialog>
      <DialogTrigger className="nav-link help"><Icon name="help" /><span>How to play</span></DialogTrigger>
      <DialogBackdrop />
      <DialogContent className="dialog">
        <DialogTitle>How to play</DialogTitle>
        <DialogDescription>Each day brings a new category from the Oscars, Golden Globes or Emmys.</DialogDescription>
        <ol className="rules">
          <li>
            <b>Find the nominees</b>
            Type two or more letters, choose a match and press Guess. The nominees share {NOMINEE_POT} points. Hints reduce their value.
          </li>
          <li>
            <b>Keep your stars</b>
            You have {MAX_MISSES} misses. Find everyone and each star left earns you {MISS_BONUS} extra points.
          </li>
          <li>
            <b>Pick the winner</b>
            Choose from the nominees you found. You can change your pick until you open the envelope. A correct pick earns {WINNER_BONUS} points.
          </li>
        </ol>
        <p className="credits">
          A first-party cookie lets us count visitors and daily players. We share counts of selected answers and scores
          with Better Stack. Your search text stays out of analytics. Enable Global Privacy Control or Do Not Track to opt out.
        </p>
        <Credits />
        <DialogClose className="btn btn-main">Got it</DialogClose>
      </DialogContent>
    </Dialog>
  )
}

function Stats() {
  const hydrated = useHydrated()
  return (
    <Dialog>
      <DialogTrigger className="nav-link"><Icon name="stats" />Stats</DialogTrigger>
      <DialogBackdrop />
      <DialogContent className="dialog">
        <DialogTitle>Your stats</DialogTitle>
        {hydrated && <StatsBody />}
        <DialogClose className="btn btn-main">Close</DialogClose>
      </DialogContent>
    </Dialog>
  )
}

function StatsBody() {
  const all = useStore(resultsStore(), (s) => s)
  const today = useCalendarDay()
  const s = summarise(all, today, (d) => addDays(d, -1))
  return (
    <>
      {!s.played && <p>Finish your first game to start tracking your scores.</p>}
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
    </>
  )
}
