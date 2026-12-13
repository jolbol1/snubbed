import { waitForVisit } from './visits'
import { submitTurn } from '../server/api'
import { localDate, type HintKey, type Session, type Turn } from './rules'
import { attemptToken, saveTurn, sessionFor } from './session'

export class RecoveryError extends Error {}

function actions(saved: Session): Turn[] {
  const replay: Turn[] = Object.keys(saved.hints).map(hint => {
    const [row, key] = hint.split(':')
    return { kind: 'hint', row: Number(row), key: key as HintKey }
  })
  replay.push(...saved.guesses.map(({ id }) => ({ kind: 'guess' as const, id })))
  if (saved.phase === 'picking' && replay.length < (saved.version ?? Infinity)) replay.push({ kind: 'leave' })
  return replay
}

export async function play(date: string, turn: Turn) {
  const startedToday = date === localDate()
  const token = await attemptToken(date)
  const previous = sessionFor(date).state
  await waitForVisit()
  const send = (turn: Turn, replay?: Turn[]) =>
    submitTurn({ data: { date, token, turn, version: previous.version, replay } })

  // Replay pre-server saves through the same checks. Never trust cached hits or point totals.
  if (previous.version === undefined && previous.phase !== 'done') {
    for (const action of actions(previous)) await send(action)
  }
  let state = await send(turn)
  if ('recovery' in state) {
    const replay = actions(previous)
    if (replay.length !== previous.version) throw new RecoveryError()
    state = await send(turn, replay)
    if ('recovery' in state) throw new RecoveryError()
  }
  await saveTurn(state, startedToday)
  return state
}
