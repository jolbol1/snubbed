import { Popover, PopoverClose, PopoverContent, PopoverTitle, PopoverTrigger } from '@ui-sdk/react/popover'
import { Toggle } from '@ui-sdk/react/toggle'
import { hintCost, hintLabel, rowPoints, type PublicPuzzle, type Session } from '../game/rules'
import { Envelope, Star } from './art'

export function NomineeRow({
  index,
  row,
  puzzle,
  session,
  pending,
  onHint,
  onPick,
}: {
  index: number
  row: PublicPuzzle['rows'][number]
  puzzle: PublicPuzzle
  session: Session
  pending: boolean
  onHint: (key: string) => void
  onPick: () => void
}) {
  const found = session.found[index]
  const answer = session.answers?.[index]
  const shown = found ?? answer
  const points = rowPoints(session, puzzle, index)
  const done = session.phase === 'done'
  const name = `nominee ${index + 1}`
  const clues = [
    ...row.clues,
    ...row.hints.flatMap((key) => {
      const value = session.hints[`${index}:${key}`]
      return value === undefined ? [] : [`${hintLabel(key, puzzle.type, puzzle.medium)}: ${value}`]
    }),
  ]
  const left = row.hints.filter((key) => session.hints[`${index}:${key}`] === undefined)

  return (
    <li className="row" data-found={Boolean(found) || undefined} data-winner={answer?.winner || undefined} data-missed={(done && !found) || undefined}>
      <Envelope open={Boolean(shown)} />
      <div className="row-text">
        {shown ? (
          <>
            <p className="row-name">
              {shown.name}
              {answer?.winner && (
                <span className="row-won">
                  <Star /> Winner
                </span>
              )}
            </p>
            {shown.work && <p className="row-work">{shown.work}</p>}
          </>
        ) : (
          <p className="row-clues">
            <span className="sr-only">Nominee {index + 1}: </span>
            {clues.map((clue) => (
              <span key={clue}>{clue}</span>
            ))}
          </p>
        )}
      </div>
      <p className="row-points">
        <b>{done && !found ? 0 : points}</b> pts
      </p>
      {!shown && session.phase === 'playing' && left.length > 0 && (
        <Popover>
          <PopoverTrigger className="row-btn">
            <span>
              Hint <span className="sr-only">for {name}</span>
              <small aria-hidden="true">{points} pts</small>
            </span>
          </PopoverTrigger>
          <PopoverContent className="hints" side="bottom" align="end">
            <PopoverTitle>Hints for {name}</PopoverTitle>
            {left.map((key) => (
              <PopoverClose key={key} className="hint-btn" disabled={pending} onClick={() => onHint(key)}>
                <span>{hintLabel(key, puzzle.type, puzzle.medium)}</span>{' '}
                <b>−{Math.min(points, hintCost(puzzle.type, key, puzzle.rows.length))}</b>
              </PopoverClose>
            ))}
          </PopoverContent>
        </Popover>
      )}
      {found && !done && (
        <Toggle className="row-btn pick" pressed={session.pick === index} onPressedChange={onPick}>
          <Star /> {session.pick === index ? 'Your pick' : 'Pick to win'}
          <span className="sr-only">: {found.name}</span>
        </Toggle>
      )}
    </li>
  )
}
