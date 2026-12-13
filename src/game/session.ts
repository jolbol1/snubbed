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

type LocalSession = Session & { pending?: { token: string; submission: string; since: number } }
const sessions = new Map<string, Store<LocalSession>>()

const load = (date: string): LocalSession => {
  const saved = read<Partial<Session>>(sessionKey(date), {})
  if (!Array.isArray(saved.guesses) || !saved.found || !saved.hints) return newSession(date)
  const state = { ...newSession(date), ...saved, date }
  if (state.phase === 'done' && !state.final) state.recordedTotal = read<Results>(RESULTS, {})[date]?.score
  return state
}

export function sessionFor(date: string) {
  if (!sessions.has(date)) sessions.set(date, new Store<LocalSession>(load(date)))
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

export function latest(date: string) {
  const stored = load(date)
  const current = sessionFor(date).state
  if (current.phase === 'done') return current
  if (stored.phase === 'done' || (stored.version ?? 0) > (current.version ?? 0)) return stored
  if (stored.version === current.version && stored.pending) return stored
  return current
}

function publish(state: LocalSession) {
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

function sameAttempt(date: string, token: string) {
  return (read<{ id?: string }>(`snubbed:attempt:${date}`, {}).id ?? tokens.get(date)) === token
}

export function pickNominee(date: string, row: number) {
  return exclusive(() => {
    const state = latest(date)
    if (!state.pending) publish(togglePick(state, row))
  })
}

export function beginOpen(date: string, token: string, pick: number | null) {
  return exclusive(() => {
    const current = latest(date)
    if (!sameAttempt(date, token) || current.phase !== 'picking' || current.pending) throw new Error('Game changed')
    const submission = crypto.randomUUID()
    publish({ ...current, pick, pending: { token, submission, since: Date.now() } })
    return submission
  })
}

export function clearOpen(date: string, submission: string) {
  return exclusive(() => {
    const current = latest(date)
    if (current.pending?.submission === submission) publish({ ...current, pending: undefined })
  })
}

export function saveTurn(next: Session, startedToday: boolean, token?: string) {
  return exclusive(() => {
    const { date } = next
    if (token && !sameAttempt(date, token)) return
    const current = latest(date)
    if (current.phase === 'done' || (next.phase !== 'done' && (current.pending || (current.version ?? 0) > (next.version ?? 0)))) {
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
