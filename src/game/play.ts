import { submitTurn } from '../server/api'
import { localDate, type HintKey, type Session, type Turn } from './rules'
import { attemptToken, saveTurn, sessionFor } from './session'

export async function play(date: string, turn: Turn) {
  const startedToday = date === localDate()
  const token = await attemptToken(date)
  const previous = sessionFor(date).state
  const send = (turn: Turn): Promise<Session> => submitTurn({ data: { date, token, turn } })

  // Replay pre-server saves through the same checks. Never trust cached hits or point totals.
  if (previous.version === undefined && previous.phase !== 'done') {
    for (const hint of Object.keys(previous.hints)) {
      const [row, key] = hint.split(':')
      await send({ kind: 'hint', row: Number(row), key: key as HintKey })
    }
    for (const { id } of previous.guesses) await send({ kind: 'guess', id })
    if (previous.phase === 'picking') await send({ kind: 'leave' })
  }
  const state = await send(turn)
  await saveTurn(state, startedToday)
  return state
}
