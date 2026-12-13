import { creditPlay, waitForVisit } from './visits'
import { checkEnvelope, submitTurn } from '../server/api'
import { localDate, type HintKey, type Session, type Turn } from './rules'
import { attemptToken, beginOpen, clearOpen, latest, saveTurn, sessionFor } from './session'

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

function envelopeLock<T>(date: string, work: () => Promise<T>) {
  return navigator.locks ? navigator.locks.request('snubbed:open:' + date, work) : work()
}

async function reconcile(date: string, expected: string, inspect = false) {
  const saved = latest(date)
  if (saved.phase === 'done') {
    sessionFor(date).setState(() => saved)
    return saved
  }
  if (saved.pending?.submission !== expected) return null
  const { token, submission } = saved.pending
  const state = await checkEnvelope({ data: { date, token, submission, inspect }, signal: AbortSignal.timeout(8000) })
  if (state) await saveTurn(state, saved.live, token)
  else if (!inspect) await clearOpen(date, submission)
  return state
}

export function resumeOpen(date: string, submission: string, inspect = false) {
  return envelopeLock(date, () => reconcile(date, submission, inspect))
}

export function play(date: string, turn: Turn) {
  return turn.kind === 'open' ? envelopeLock(date, () => perform(date, turn)) : perform(date, turn)
}

async function perform(date: string, turn: Turn) {
  const startedToday = date === localDate()
  const token = await attemptToken(date)
  const previous = latest(date)
  const submission = turn.kind === 'open' ? await beginOpen(date, token, turn.pick) : undefined
  const send = async (action: Turn, replay?: Turn[]) => {
    const result = await submitTurn({
      data: { date, token, turn: action, version: previous.version, replay, submission },
      signal: AbortSignal.timeout(12000),
    })
    if ('recovery' in result) return result
    const { receipt, ...state } = result
    if (receipt) creditPlay(receipt)
    return state
  }

  try {
    await waitForVisit()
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
    await saveTurn(state, startedToday, token)
    return state
  } catch (error) {
    if (submission && error instanceof RecoveryError) await clearOpen(date, submission)
    else if (submission) {
      const result = await reconcile(date, submission)
      if (result) return result
    }
    throw error
  }
}
