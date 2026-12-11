import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useMutation, useSuspenseQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useStore } from '@tanstack/react-store'
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@ui-sdk/react/alert-dialog'
import { Button } from '@ui-sdk/react/button'
import {
  MAX_MISSES,
  ceremony,
  WINNER_BONUS,
  foundCount,
  missesLeft,
  pickedWinner,
  scoreParts,
  shareText,
  type PublicPuzzle,
  type Session,
} from '../game/rules'
import { applyGuess, applyHint, finish, leaveEarly, sessionFor, togglePick } from '../game/session'
import { puzzleOptions } from '../queries'
import { openEnvelope, revealHint, submitGuess } from '../server/api'
import { Envelope, Lamps } from './art'
import { GuessForm } from './GuessForm'
import { NomineeRow } from './NomineeRow'
import { ShowLogo, Trophy } from './Show'

export function Game({ date, today }: { date: string; today: string }) {
  const { data: puzzle } = useSuspenseQuery(puzzleOptions(date))
  const store = sessionFor(date)
  const session = useStore(store, (s) => s)
  const rows = puzzle.rows.length

  useEffect(() => {
    document.documentElement.dataset.show = puzzle.show
    return () => {
      delete document.documentElement.dataset.show
    }
  }, [puzzle.show])

  const guess = useMutation({
    mutationFn: (id: string) => submitGuess({ data: { date, id } }),
    onSuccess: (outcome) => store.setState((s) => applyGuess(s, outcome, rows)),
  })
  const hint = useMutation({
    mutationFn: (input: { row: number; key: string }) => revealHint({ data: { date, ...input } }),
    onSuccess: (value, input) => store.setState((s) => applyHint(s, input.row, input.key, value)),
  })
  const envelope = useMutation({
    mutationFn: () => openEnvelope({ data: { date } }),
    onSuccess: (answers) => store.setState((s) => finish(s, answers, puzzle)),
  })
  const failed = guess.isError || hint.isError || envelope.isError

  const { total } = scoreParts(session, puzzle)

  return (
      <main className="stage stage-game" data-phase={session.phase} style={{ '--rows': rows } as CSSProperties}>
        <section className="announce">
          <header className="billing">
            <Trophy show={puzzle.show} />
            <div className="billing-text">
              <p className="billing-show">
                <ShowLogo show={puzzle.show} /> <span className="billing-year">{puzzle.year}</span>
              </p>
              <h1 data-long={puzzle.category.length > 20 || undefined}>{puzzle.category}</h1>
              <p className="announce-sub">{ceremony(puzzle)}</p>
            </div>
          </header>

          {session.phase === 'playing' && (
            <>
              <GuessForm
                puzzle={puzzle}
                guessed={session.guesses.map((g) => g.id)}
                pending={guess.isPending}
                onGuess={(id) => guess.mutate(id)}
              />
              <LastGuess session={session} rows={rows} />
            </>
          )}
          {session.phase === 'picking' && (
            <Picking session={session} rows={rows} />
          )}
          {session.phase === 'done' && <Verdict session={session} puzzle={puzzle} isToday={date === today} />}
          {failed && (
            <p className="problem" role="alert">
              That didn’t go through. Check your connection and try again.
            </p>
          )}

          {session.phase !== 'done' && (
            <div className="tally">
              <Lamps left={missesLeft(session)} total={MAX_MISSES} />
              <p className="score">
                <b>{total}</b> {total === 1 ? 'point' : 'points'}
              </p>
            </div>
          )}
        </section>

        <section className="house" aria-label="Nominees">
          <TopSpot session={session} pending={envelope.isPending} onOpen={() => envelope.mutate()} />
          <ol className="rows">
            {puzzle.rows.map((row, i) => (
              <NomineeRow
                key={i}
                index={i}
                row={row}
                puzzle={puzzle}
                session={session}
                pending={hint.isPending}
                onHint={(key) => hint.mutate({ row: i, key })}
                onPick={() => store.setState((s) => togglePick(s, i))}
              />
            ))}
          </ol>
        </section>

        {session.guesses.length > 0 && (
          <div className="extras">
            <Misses session={session} />
            {session.phase === 'playing' && <LeaveEarly onLeave={() => store.setState(leaveEarly)} />}
          </div>
        )}
      </main>
  )
}

function LastGuess({ session, rows }: { session: Session; rows: number }) {
  const last = session.guesses.at(-1)
  return (
    <p className="last-guess" role="status">
      {!last ? null : last.row === null ? (
        <>
          <b>{last.name}:</b> {last.note}
        </>
      ) : (
        <>
          <b>{last.name}</b> was nominated. {rows - foundCount(session)} to go.
        </>
      )}
    </p>
  )
}

function Misses({ session }: { session: Session }) {
  const misses = session.guesses.filter((g) => g.row === null)
  if (!misses.length) return null
  return (
    <details className="misses">
      <summary>Wrong guesses</summary>
      <ul>
        {misses.map((g) => (
          <li key={g.id}>
            <b>{g.name}</b> {g.note}
          </li>
        ))}
      </ul>
    </details>
  )
}

function TopSpot({ session, pending, onOpen }: { session: Session; pending: boolean; onOpen: () => void }) {
  const { pick, found, phase, answers } = session
  const won = answers?.find((a) => a.winner)
  const picked = pick === null ? null : found[pick]
  return (
    <div className="top-spot" data-open={phase === 'done' || undefined}>
      <Envelope open={phase === 'done'} />
      <div>
        {phase === 'done' && won ? (
          <>
            <p>{pickedWinner(session) ? 'You called it. The winner is' : picked ? `Not ${picked.name}. The winner is` : 'The winner is'}</p>
            <p className="top-spot-name">{won.name}</p>
          </>
        ) : picked ? (
          <>
            <p>And the winner is</p>
            <p className="top-spot-name">{picked.name}</p>
          </>
        ) : (
          <>
            <p className="top-spot-name">And the winner is…</p>
            <p>Call it right for {WINNER_BONUS} points.</p>
          </>
        )}
      </div>
      {phase === 'picking' && (
        <Button className="btn btn-open" onClick={onOpen} disabled={pending} focusableWhenDisabled>
          {foundCount(session) && !picked ? 'Open with no pick' : 'Open the envelope'}
        </Button>
      )}
    </div>
  )
}

function Picking({ session, rows }: { session: Session; rows: number }) {
  const found = foundCount(session)
  const why = found === rows ? 'That’s everyone.' : missesLeft(session) === 0 ? 'Lights out.' : 'You’re leaving early.'
  const picked = session.pick === null ? null : session.found[session.pick]
  return (
    <div className="picking">
      <p role="status">
        <b>{why}</b>{' '}
        {picked
          ? `${picked.name} is your pick. Last chance to change it.`
          : found
            ? 'So who won? Pick one of the nominees you found.'
            : 'You didn’t find anyone, so let’s see who was up.'}
      </p>
    </div>
  )
}

function Verdict({ session, puzzle, isToday }: { session: Session; puzzle: PublicPuzzle; isToday: boolean }) {
  const parts = scoreParts(session, puzzle)
  const [copied, setCopied] = useState<'idle' | 'done' | 'failed'>('idle')
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus({ preventScroll: true }), [])
  const share = async () => {
    try {
      await navigator.clipboard.writeText(shareText(session, puzzle, location.origin))
      setCopied('done')
    } catch {
      setCopied('failed')
    }
  }
  return (
    <div className="verdict">
      <h2 ref={heading} tabIndex={-1}>
        {parts.total} <span>out of 1,000</span>
      </h2>
      <dl>
        <div>
          <dt>
            {foundCount(session)} of {puzzle.rows.length} nominees
          </dt>
          <dd>{parts.nominees}</dd>
        </div>
        <div>
          <dt>Winner {parts.winner ? 'called' : 'missed'}</dt>
          <dd>{parts.winner}</dd>
        </div>
        <div>
          <dt>{parts.swept ? `${missesLeft(session)} misses unused` : 'Unused misses, if you find everyone'}</dt>
          <dd>{parts.misses}</dd>
        </div>
      </dl>
      <div className="verdict-actions">
        <Button className="btn btn-main" onClick={share}>
          {copied === 'done' ? 'Copied' : 'Copy result'}
        </Button>
        <Link className="btn" to="/archive">
          Play another night
        </Link>
      </div>
      {copied === 'failed' && <p role="alert">Your browser blocked copying.</p>}
      {isToday && <p>The next ceremony starts at midnight.</p>}
    </div>
  )
}

function LeaveEarly({ onLeave }: { onLeave: () => void }) {
  return (
    <AlertDialog
      onOpenChange={(open, details) => {
        if (!open && details.returnValue === 'confirm') onLeave()
      }}
    >
      <AlertDialogTrigger className="btn btn-quiet">Give up</AlertDialogTrigger>
      <AlertDialogBackdrop />
      <AlertDialogContent className="dialog">
        <AlertDialogTitle>Leave the ceremony early?</AlertDialogTitle>
        <AlertDialogDescription>
          You keep your points and still get to pick a winner, but you can’t guess again today.
        </AlertDialogDescription>
        <div className="dialog-actions">
          <AlertDialogClose className="btn">Stay</AlertDialogClose>
          <AlertDialogClose className="btn btn-main" value="confirm" data-agent-confirm="Ends today’s guessing for good">
            Leave now
          </AlertDialogClose>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  )
}
