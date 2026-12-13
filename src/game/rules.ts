export type Show = 'oscars' | 'globes' | 'emmys'
export type NomineeType = 'actor' | 'director' | 'work' | 'song'
export type Medium = 'film' | 'tv'
export type HintKey = 'genre' | 'director' | 'creator' | 'costar' | 'role' | 'letters' | 'work'

export interface PublicPuzzle {
  date: string
  number: number
  show: Show
  category: string
  type: NomineeType
  medium: Medium
  nth: number
  year: number
  rows: { clues: string[]; hints: HintKey[] }[]
}

export interface Answer {
  id: string
  name: string
  work: string
  winner: boolean
}

export const MAX_MISSES = 10
export const NOMINEE_POT = 600
export const WINNER_BONUS = 200
export const MISS_BONUS = 20
export const LAUNCH = '2026-12-01'

export const SHOWS: Record<Show, { name: string; plural: string }> = {
  oscars: { name: 'Oscars', plural: 'the Oscars' },
  globes: { name: 'Golden Globes', plural: 'the Golden Globes' },
  emmys: { name: 'Emmys', plural: 'the Emmys' },
}

const dayNumber = (date: string) => Math.round(Date.parse(`${date}T00:00:00Z`) / 864e5)

export const puzzleNumber = (date: string) => dayNumber(date) - dayNumber(LAUNCH) + 1
export const isDate = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date))
export const addDays = (date: string, days: number) =>
  new Date((dayNumber(date) + days) * 864e5).toISOString().slice(0, 10)

// The furthest-ahead time zone is UTC+14, so its date is the latest anyone can play.
export const latestDate = () => new Date(Date.now() + 14 * 36e5).toISOString().slice(0, 10)

export function localDate(now = new Date()) {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export const dayName = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: date.slice(0, 4) === localDate().slice(0, 4) ? undefined : 'numeric',
    timeZone: 'UTC',
  })

export function rowValue(rows: number, row: number) {
  const base = Math.floor(NOMINEE_POT / rows)
  return base + (row < NOMINEE_POT - base * rows ? 1 : 0)
}

const SHARES: Record<NomineeType, Partial<Record<HintKey, number>>> = {
  actor: { genre: 0.1, director: 0.2, creator: 0.2, costar: 0.2, role: 0.3, letters: 0.4, work: 0.6 },
  director: { genre: 0.1, costar: 0.4, letters: 0.4, work: 0.6 },
  work: { genre: 0.1, director: 0.3, creator: 0.3, costar: 0.4, letters: 0.5 },
  song: { genre: 0.1, director: 0.2, letters: 0.4, work: 0.5 },
}

export const hintCost = (type: NomineeType, key: HintKey, rows: number) =>
  Math.round((Math.floor(NOMINEE_POT / rows) * (SHARES[type][key] ?? 0.2)) / 5) * 5

export function hintLabel(key: HintKey, type: NomineeType, medium: Medium) {
  if (key === 'work') return medium === 'tv' ? 'Show' : 'Film'
  if (key === 'letters') return type === 'actor' || type === 'director' ? 'Initials' : 'First letters'
  if (key === 'costar') return type === 'actor' ? 'Co-star' : 'Star'
  return { genre: 'Genre', director: 'Director', creator: 'Creator', role: 'Character' }[key]
}

/** The revealed hints as one line, such as "Drama, war. As Abraham Lincoln in a film directed by Steven Spielberg". */
export function hintLine(hints: Partial<Record<HintKey, string>>, type: NomineeType, medium: Medium) {
  const { role, work, costar } = hints
  const maker = hints.director ?? hints.creator
  const kind = medium === 'tv' ? 'show' : 'film'
  const made = `${hints.creator ? 'created' : 'directed'} by ${maker}`
  const title =
    type === 'work'
      ? maker && `from ${maker}`
      : work
        ? `${type === 'director' ? 'for' : type === 'song' ? 'from' : 'in'} ${work}${maker ? `, ${made}` : ''}`
        : maker && `${type === 'song' ? 'from' : 'in'} a ${kind} ${made}`
  const start = [role && `as ${role}`, title].filter(Boolean).join(' ')
  const line = [start, costar && `with ${costar}`].filter(Boolean).join(', ')
  return [hints.genre, line]
    .flatMap((part) => (part ? [part[0].toUpperCase() + part.slice(1)] : []))
    .join('. ')
}

export interface Guess {
  id: string
  name: string
  row: number | null
}

export type Phase = 'playing' | 'picking' | 'done'

export interface Session {
  date: string
  phase: Phase
  guesses: Guess[]
  found: Record<number, { id: string; name: string; work: string }>
  hints: Record<string, string>
  pick: number | null
  answers: Answer[] | null
  /** Begun on its own day, so it counts towards the streak. */
  live: boolean
}

export const newSession = (date: string): Session => ({
  date,
  phase: 'playing',
  guesses: [],
  found: {},
  hints: {},
  pick: null,
  answers: null,
  live: date === localDate(),
})

export const missesOf = (s: Session) => s.guesses.filter((g) => g.row === null).length
export const missesLeft = (s: Session) => MAX_MISSES - missesOf(s)
export const foundCount = (s: Session) => Object.keys(s.found).length

export function rowPoints(s: Session, p: PublicPuzzle, row: number) {
  const spent = p.rows[row].hints
    .filter((key) => s.hints[`${row}:${key}`] !== undefined)
    .reduce((sum, key) => sum + hintCost(p.type, key, p.rows.length), 0)
  return Math.max(0, rowValue(p.rows.length, row) - spent)
}

export const pickedWinner = (s: Session) =>
  s.pick !== null && s.answers !== null && Boolean(s.answers[s.pick]?.winner)

export function scoreParts(s: Session, p: PublicPuzzle) {
  const nominees = p.rows.reduce((sum, _, row) => sum + (s.found[row] ? rowPoints(s, p, row) : 0), 0)
  const swept = foundCount(s) === p.rows.length
  const misses = swept ? missesLeft(s) * MISS_BONUS : 0
  const winner = pickedWinner(s) ? WINNER_BONUS : 0
  return { nominees, misses, winner, swept, total: nominees + misses + winner }
}

function ordinal(n: number) {
  const last = n % 100
  const end = last > 10 && last < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')
  return `${n}${end}`
}

export function ceremony(p: Pick<PublicPuzzle, 'show' | 'nth' | 'year' | 'medium'>) {
  const name = `${ordinal(p.nth)} ceremony`
  if (p.show === 'emmys') return name
  return `${name}, for the ${p.medium === 'tv' ? 'shows' : 'films'} of ${p.year - 1}`
}

export function shareText(s: Session, p: PublicPuzzle, url: string) {
  const { total } = scoreParts(s, p)
  const squares = p.rows
    .map((row, i) => {
      if (!s.found[i]) return '⬛'
      return row.hints.some((key) => s.hints[`${i}:${key}`] !== undefined) ? '🟧' : '🟨'
    })
    .join('')
  return [
    `Snubbed #${p.number}: ${p.category}, ${p.year} ${SHOWS[p.show].name}`,
    `${squares} ${pickedWinner(s) ? '🏆' : '✉️'}`,
    `${total}/1000`,
    url,
  ].join('\n')
}
