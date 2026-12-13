import { Store } from '@tanstack/react-store'
import { foundCount, hasStarted, newSession, togglePick, type Session } from './rules'

export interface Result {
  score: number
  found: number
  rows: number
  winner: boolean
  live?: boolean
}

type Results = Record<string, Result>

const read = <T,>(key: string, fallback: T): T => {
  if (typeof window === 'undefined') return fallback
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
  if (!Array.isArray(saved.guesses) || !saved.found || !saved.hints) return newSession(date)
  const state = { ...newSession(date), ...saved, date }
  if (state.phase === 'done' && !state.final) state.recordedTotal = read<Results>(RESULTS, {})[date]?.score
  return state
}

export function sessionFor(date: string) {
  if (!sessions.has(date)) sessions.set(date, new Store<Session>(load(date)))
  return sessions.get(date)!
}

let results: Store<Results> | undefined
export const resultsStore = () => (results ??= new Store<Results>(read<Results>(RESULTS, {})))

if (typeof window !== 'undefined') {
  window.addEventListener('storage', ({ key }) => {
    if (key === null || key === RESULTS) results?.setState(() => read<Results>(RESULTS, {}))
    for (const [date, store] of sessions) {
      if (key === null || key === sessionKey(date)) store.setState(() => load(date))
    }
    if (key === null) tokens.clear()
  })
}

const tokens = new Map<string, string>()
const exclusive = <T,>(action: () => T): Promise<T> =>
  navigator.locks ? navigator.locks.request('snubbed:save', action) : Promise.resolve(action())

export function attemptToken(date: string) {
  return exclusive(() => {
    const key = `snubbed:attempt:${date}`
    const token = read<{ id?: string }>(key, {}).id ?? tokens.get(date) ?? crypto.randomUUID()
    tokens.set(date, token)
    write(key, { id: token })
    return token
  })
}

function latest(date: string) {
  const stored = load(date)
  const current = sessionFor(date).state
  if (current.phase === 'done') return current
  return stored.phase === 'done' || (stored.version ?? 0) > (current.version ?? 0) ? stored : current
}

function publish(state: Session) {
  write(sessionKey(state.date), state)
  sessionFor(state.date).setState(() => state)
}

export function restartAttempt(date: string) {
  return exclusive(() => {
    if (latest(date).phase === 'done') return
    const id = crypto.randomUUID()
    tokens.set(date, id)
    write(`snubbed:attempt:${date}`, { id })
    publish(newSession(date))
  })
}

export function pickNominee(date: string, row: number) {
  return exclusive(() => publish(togglePick(latest(date), row)))
}

export function saveTurn(next: Session, startedToday: boolean) {
  return exclusive(() => {
    const { date } = next
    const current = latest(date)
    if (current.phase === 'done' || (current.version ?? 0) > (next.version ?? 0)) {
      sessionFor(date).setState(() => current)
      return
    }
    const live = hasStarted(current) ? current.live : startedToday
    const state = { ...next, live, pick: next.phase === 'done' ? next.pick : current.pick }
    if (state.final) {
      const { score, puzzle } = state.final
      const store = resultsStore()
      const all = { ...store.state, ...read<Results>(RESULTS, {}) }
      all[date] ??= { score: score.total, found: foundCount(state), rows: puzzle.rows.length, winner: score.winner > 0, live }
      store.setState(() => all)
      write(RESULTS, all)
    }
    publish(state)
  })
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
