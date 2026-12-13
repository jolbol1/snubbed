import { Store } from '@tanstack/react-store'
import {
  foundCount,
  missesLeft,
  newSession,
  scoreParts,
  type Answer,
  type Guess,
  type PublicPuzzle,
  type Session,
} from './rules'

export interface Result {
  score: number
  found: number
  rows: number
  winner: boolean
  live?: boolean
}

type Results = Record<string, Result>

const read = <T,>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key)
    const value = raw && JSON.parse(raw)
    return value && typeof value === 'object' ? (value as T) : fallback
  } catch {
    return fallback
  }
}
const write = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Private windows can refuse storage; the game still plays.
  }
}

const sessionKey = (date: string) => `snubbed:game:${date}`
const RESULTS = 'snubbed:results'

const sessions = new Map<string, Store<Session>>()

const load = (date: string): Session => {
  const saved = read<Partial<Session>>(sessionKey(date), {})
  return Array.isArray(saved.guesses) && saved.found && saved.hints ? { ...newSession(date), ...saved } : newSession(date)
}

export function sessionFor(date: string) {
  let store = sessions.get(date)
  if (!store) {
    store = new Store<Session>(load(date))
    const created = store
    created.subscribe(() => {
      // Another tab may have finished this game; nothing here should undo that.
      const saved = load(date)
      if (saved.phase === 'done' && created.state.phase !== 'done') created.setState(() => saved)
      else write(sessionKey(date), created.state)
    })
    sessions.set(date, created)
  }
  return store
}

let results: Store<Results> | undefined
export const resultsStore = () => (results ??= new Store<Results>(read<Results>(RESULTS, {})))

// Keeps tabs in step, so one can't overwrite what another has saved.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', ({ key }) => {
    if (key === RESULTS) results?.setState(() => read<Results>(RESULTS, {}))
    for (const [date, store] of sessions) if (key === sessionKey(date)) store.setState(() => load(date))
  })
}

export function applyGuess(
  state: Session,
  outcome: { hit: boolean; id: string; name: string; row?: number; work?: string },
  rows: number,
): Session {
  if (state.phase !== 'playing' || state.guesses.some((g) => g.id === outcome.id)) return state
  const guess: Guess = {
    id: outcome.id,
    name: outcome.name,
    row: outcome.hit ? outcome.row! : null,
  }
  const next: Session = { ...state, guesses: [...state.guesses, guess] }
  if (outcome.hit) next.found = { ...state.found, [outcome.row!]: { id: outcome.id, name: outcome.name, work: outcome.work ?? '' } }
  if (foundCount(next) === rows || missesLeft(next) === 0) next.phase = 'picking'
  return next
}

// A hint that arrives after its nominee has been found is too late to charge for.
export const applyHint = (state: Session, row: number, key: string, value: string): Session =>
  state.found[row] ? state : { ...state, hints: { ...state.hints, [`${row}:${key}`]: value } }

export const togglePick = (state: Session, row: number): Session =>
  state.phase === 'done' || !state.found[row] ? state : { ...state, pick: state.pick === row ? null : row }

export const leaveEarly = (state: Session): Session =>
  state.phase === 'playing' ? { ...state, phase: 'picking' } : state

export function finish(state: Session, answers: Answer[], puzzle: PublicPuzzle): Session {
  const done: Session = { ...state, phase: 'done', answers }
  const parts = scoreParts(done, puzzle)
  const store = resultsStore()
  store.setState((all) => ({
    ...all,
    ...read<Results>(RESULTS, {}),
    [state.date]: {
      score: parts.total,
      found: foundCount(done),
      rows: puzzle.rows.length,
      winner: parts.winner > 0,
      live: done.live,
    },
  }))
  write(RESULTS, store.state)
  return done
}

export function summarise(all: Results, today: string, previous: (date: string) => string) {
  const list = Object.values(all)
  let streak = 0
  let day = all[today]?.live ? today : previous(today)
  while (all[day]?.live) {
    streak++
    day = previous(day)
  }
  return {
    played: list.length,
    streak,
    best: Math.max(0, ...list.map((r) => r.score)),
    average: list.length ? Math.round(list.reduce((sum, r) => sum + r.score, 0) / list.length) : 0,
    winners: list.filter((r) => r.winner).length,
    sweeps: list.filter((r) => r.found === r.rows).length,
  }
}
