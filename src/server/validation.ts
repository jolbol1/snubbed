import { isDate, latestDate, LAUNCH, type HintKey, type Medium, type NomineeType, type Turn } from '../game/rules'

export class InvalidInput extends Error {}

function invalid(): never {
  throw new InvalidInput('Bad input')
}

function text(value: unknown) {
  return typeof value === 'string' && value.length <= 120 ? value : invalid()
}

function allowed<T extends string>(value: unknown, values: readonly T[]): T {
  return values.find((candidate) => candidate === value) ?? invalid()
}

function row(value: unknown) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < 8 ? value : invalid()
}

export function validDate(value: unknown) {
  const date = text(value)
  return isDate(date) && date >= LAUNCH && date <= latestDate() ? date : invalid()
}

export function searchInput(input: { type: NomineeType; medium: Medium; query: string }) {
  return {
    type: allowed(input?.type, ['actor', 'director', 'song', 'work']),
    medium: allowed(input?.medium, ['film', 'tv']),
    query: text(input?.query),
  }
}

function action(turn: Turn): Turn {
  switch (turn?.kind) {
    case 'guess':
      return { kind: 'guess', id: text(turn.id) }
    case 'hint':
      return { kind: 'hint', row: row(turn.row), key: allowed<HintKey>(turn.key, ['genre', 'director', 'creator', 'costar', 'role', 'ending', 'letters', 'work']) }
    case 'leave':
      return { kind: 'leave' }
    case 'open':
      return { kind: 'open', pick: turn.pick === null ? null : row(turn.pick) }
    default:
      return invalid()
  }
}

export interface TurnInput {
  date: string
  token: string
  turn: Turn
  version?: number
  submission?: string
  replay?: Turn[]
}

export function uuid(value: unknown) {
  const token = text(value)
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(token)) invalid()
  return token
}

export function turnInput(input: TurnInput) {
  const token = uuid(input?.token)
  const version = input.version ?? 0
  if (!Number.isInteger(version) || version < 0 || version > 96) return invalid()
  if (input.replay !== undefined && (!Array.isArray(input.replay) || input.replay.length !== version)) return invalid()
  const replay = input.replay?.map(turn => turn?.kind === 'open' ? invalid() : action(turn))
  const submission = input.submission === undefined ? undefined : uuid(input.submission)
  return { date: validDate(input.date), token, turn: action(input.turn), version, replay, submission }
}
