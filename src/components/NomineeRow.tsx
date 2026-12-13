import { useEffect, useRef } from 'react'
import { Popover, PopoverClose, PopoverContent, PopoverTitle, PopoverTrigger } from '@ui-sdk/react/popover'
import { Toggle } from '@ui-sdk/react/toggle'
import { hintCost, hintLabel, hintLine, rowPoints, spokenHint, type HintKey, type PublicPuzzle, type Session } from '../game/rules'
import { Envelope, Icon, Star } from './art'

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
  onHint: (key: HintKey) => void
  onPick: () => void
}) {
  const rowElement = useRef<HTMLLIElement>(null)
  const restoring = useRef(false)
  const found = session.found[index]
  const answer = session.answers?.[index]
  const shown = found ?? answer
  const points = rowPoints(session, puzzle, index)
  const done = session.phase === 'done'
  const name = `nominee ${index + 1}`
  const revealed = Object.fromEntries(
    row.hints.flatMap((key) => {
      const value = session.hints[`${index}:${key}`]
      return value === undefined ? [] : [[key, value]]
    }),
  ) as Partial<Record<HintKey, string>>
  const line = hintLine(revealed, puzzle.type, puzzle.medium)
  const left = row.hints.filter((key) => session.hints[`${index}:${key}`] === undefined)

  useEffect(() => {
    if (!restoring.current || pending) return
    restoring.current = false
    const current = rowElement.current
    if (!current || (document.activeElement !== document.body && !current.contains(document.activeElement))) return
    const target = current.querySelector('button') ?? current.nextElementSibling?.querySelector('button')
      ?? current.closest('main')?.querySelector<HTMLInputElement>('.guess-input')
    target?.focus({ preventScroll: true })
  }, [pending, left.length])

  return (
    <li ref={rowElement} className="row" data-hinted={(!shown && left.length < row.hints.length) || undefined} data-found={Boolean(found) || undefined} data-winner={answer?.winner || undefined} data-missed={(done && !found) || undefined}>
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
          <>
            <p className="sr-only">Nominee {index + 1}</p>
            {revealed.letters && (
              <p className="row-name">
                <span className="sr-only">
                  {hintLabel('letters', puzzle.type, puzzle.medium)}: {spokenHint('letters', revealed.letters)}
                </span>
                <span className="row-letters" aria-hidden="true">
                  {revealed.letters}
                </span>
              </p>
            )}
            {line && <p className="row-line">{line}</p>}
            <p className="row-clues">
              {row.clues.map((clue) => <span key={clue}>{clue}</span>)}
            </p>
          </>
        )}
      </div>
      {(found || session.phase !== 'picking') && (
        <p className="row-points">
          <b>{done && !found ? 0 : points}</b> pts
        </p>
      )}
      {!shown && session.phase === 'playing' && left.length > 0 && (
        <Popover presentation="auto">
          <PopoverTrigger focusableWhenDisabled disabled={pending} className="row-btn">
            <Icon name="bulb" />
            <span>
              Hint <span className="sr-only">for {name}</span>
            </span>
          </PopoverTrigger>
          <PopoverContent className="hints" side="bottom" align="end">
            <PopoverTitle>
              <span className="sr-only">Nominee {index + 1}: </span>
              Hints <span>· {points} pts left</span>
            </PopoverTitle>
            <p className="hints-for">
              {row.clues.map((clue) => (
                <span key={clue}>{clue}</span>
              ))}
            </p>
            {left.map((key) => (
              <PopoverClose key={key} className="hint-btn" disabled={pending} onClick={() => { restoring.current = true; onHint(key) }}>
                <span>{hintLabel(key, puzzle.type, puzzle.medium)}</span>{' '}
                <b>−{Math.min(points, hintCost(puzzle.type, key, puzzle.rows.length))}</b>
              </PopoverClose>
            ))}
          </PopoverContent>
        </Popover>
      )}
      {found && !done && (
        <Toggle aria-label={`Pick to win: ${found.name}`} disabled={pending} className="row-btn pick" pressed={session.pick === index} onPressedChange={onPick}>
          <Star /> {session.pick === index ? (
            'Your pick'
          ) : (
            <span>
              Pick <span className="pick-more">to win</span>
            </span>
          )}
          <span className="sr-only">: {found.name}</span>
        </Toggle>
      )}
    </li>
  )
}
