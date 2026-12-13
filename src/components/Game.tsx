import { useEffect, useRef, useState } from 'react'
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
  MISS_BONUS,
  WINNER_BONUS,
  dayName,
  foundCount,
  hintLabel,
  localDate,
  missesLeft,
  pickedWinner,
  scoreParts,
  shareText,
  type HintKey,
  type PublicPuzzle,
  type Session,
} from '../game/rules'
import { applyGuess, applyHint, finish, leaveEarly, sessionFor, togglePick } from '../game/session'
import { puzzleOptions } from '../queries'
import { openEnvelope, revealHint, submitGuess } from '../server/api'
import { Icon, PrizeEnvelope, Star } from './art'
import { GuessForm } from './GuessForm'
import { NomineeRow } from './NomineeRow'
import { Ticket } from './Ticket'

const REVEAL = 1450

export function Game({ date, today }: { date: string; today: string }) {
  const { data: puzzle } = useSuspenseQuery(puzzleOptions(date))
  const store = sessionFor(date)
  const saved = useStore(store, (s) => s)
  const rows = puzzle.rows.length

  // The winner gets a moment alone before the score and the rest of the names.
  const [revealing, setRevealing] = useState(false)
  const reveal = useRef(0)
  useEffect(() => () => clearTimeout(reveal.current), [])
  const session: Session = revealing ? { ...saved, phase: 'picking', answers: null } : saved

  // Keep mobile controls still until a tap outside the keyboard has finished.
  const [typing, setTypingNow] = useState(false)
  const release = useRef(0)
  useEffect(() => () => clearTimeout(release.current), [])
  const setTyping = (next: boolean) => {
    clearTimeout(release.current)
    if (next) setTypingNow(true)
    else release.current = window.setTimeout(() => setTypingNow(false), 300)
  }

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
    onSuccess: (answers) => {
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches
      if (!still) setRevealing(true)
      store.setState((s) => finish(s, answers, puzzle))
      if (!still) reveal.current = window.setTimeout(() => setRevealing(false), REVEAL)
    },
  })
  const [latest] = [guess, hint, envelope].sort((a, b) => b.submittedAt - a.submittedAt)

  const { phase } = session
  const count = foundCount(session)

  return (
    <main className="game" data-phase={phase} data-typing={(typing && phase === 'playing') || undefined} data-rows={rows}>
      <Ticket puzzle={puzzle} />
      <div className="play">
        <div className="entry">
          {phase === 'playing' && (
            <>
              <GuessForm
                puzzle={puzzle}
                guessed={session.guesses.map((g) => g.id)}
                pending={guess.isPending}
                onGuess={(id) => guess.mutateAsync(id)}
                onTyping={setTyping}
              />
              <LastGuess session={session} rows={rows} fresh={guess.isSuccess} />
            </>
          )}
          {phase === 'picking' && <Picking session={session} rows={rows} revealing={revealing} />}
          {latest.isError && (
            <p className="problem" role="alert">That didn’t go through. Check your connection and try again.</p>
          )}
          <p className="sr-only" role="status">
            {hint.isSuccess && `Nominee ${hint.variables.row + 1}. ${hintLabel(hint.variables.key as HintKey, puzzle.type, puzzle.medium)}: ${hint.data}`}
            {revealing && `The winner is ${saved.answers?.find((a) => a.winner)?.name}`}
          </p>
        </div>

        <section className="ballot" aria-label="Nominees">
          <div className="roll-call">
            <h2>Nominees</h2>
            <p>
              {date !== today && <time dateTime={date}>{dayName(date)} · </time>}
              {count} of {rows} found
            </p>
          </div>
          <ol className="rows">
            {puzzle.rows.map((row, i) => (
              <NomineeRow
                key={`${date}-nominee-${i}`}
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

        <aside className="summary" aria-label="Score and winner">
          {phase !== 'done' && <Score total={scoreParts(session, puzzle).total} left={missesLeft(session)} />}
          <TopSpot session={saved} revealing={revealing} pending={envelope.isPending} onOpen={() => envelope.mutate()} />
          {phase === 'done' && <Verdict session={session} puzzle={puzzle} isToday={date === today} />}
        </aside>

        {session.guesses.length > 0 && (
          <div className="extras">
            <Misses session={session} />
            {phase === 'playing' && <LeaveEarly onLeave={() => store.setState(leaveEarly)} />}
          </div>
        )}
      </div>
    </main>
  )
}

function Score({ total, left }: { total: number; left: number }) {
  return (
    <div className="scoreboard">
      <div className="score">
        <h2>Score</h2>
        <p><b>{total}</b> <span>/ 1,000</span></p>
      </div>
      <div className="chances">
        <p><b>{left}</b> {left === 1 ? 'miss' : 'misses'} left</p>
        <div className="stars" aria-hidden="true">
          {Array.from({ length: MAX_MISSES }, (_, i) => (
            <span key={i} data-out={i >= left || undefined}><Star /></span>
          ))}
        </div>
      </div>
    </div>
  )
}

function LastGuess({ session, rows, fresh }: { session: Session; rows: number; fresh: boolean }) {
  const last = session.guesses.at(-1)
  return (
    <p className="last-guess" role="status">
      {!last ? null : (
        // The key makes each new guess play its animation.
        <span key={last.id} data-hit={last.row !== null} data-fresh={fresh || undefined}>
          {last.row === null ? 'No, ' : 'Yes, '}
          <i>{last.name}</i>
          {last.row === null ? ' wasn’t nominated.' : ` is in. ${rows - foundCount(session)} to go.`}
        </span>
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
          <li key={g.id}>{g.name}</li>
        ))}
      </ul>
    </details>
  )
}

function TopSpot({
  session,
  revealing,
  pending,
  onOpen,
}: {
  session: Session
  revealing: boolean
  pending: boolean
  onOpen: () => void
}) {
  const { pick, found, phase, answers } = session
  const won = answers?.find((a) => a.winner)
  const picked = pick === null ? null : found[pick]
  const any = foundCount(session) > 0
  return (
    <div className="top-spot" data-revealing={revealing || undefined}>
      <PrizeEnvelope open={phase === 'done'} />
      <div className="winner-copy">
        {won ? (
          <>
            <p>{pickedWinner(session) ? 'You called it! The winner is' : picked ? `You picked ${picked.name}. The winner is` : 'The winner is'}</p>
            <h2>{won.name}</h2>
          </>
        ) : picked ? (
          <>
            <p>Your pick to win</p>
            <h2>{picked.name}</h2>
          </>
        ) : (
          <>
            <h2>Pick the winner</h2>
            <p>{phase === 'picking' && !any ? 'Open the envelope to see who won.' : <><span>Choose from the nominees you find. </span>Get it right for <b>{WINNER_BONUS} bonus points.</b></>}</p>
          </>
        )}
      </div>
      {phase === 'picking' && (
        <Button className="btn btn-main btn-open" onClick={onOpen} disabled={pending} focusableWhenDisabled data-agent-confirm="Reveals the winner and ends this game">
          {any && !picked ? 'Open with no pick' : 'Open the envelope'}
        </Button>
      )}
    </div>
  )
}

function Picking({ session, rows, revealing }: { session: Session; rows: number; revealing: boolean }) {
  const found = foundCount(session)
  const spare = missesLeft(session)
  const why =
    found === rows ? `That’s everyone, with ${spare} ${spare === 1 ? 'miss' : 'misses'} to spare. +${spare * MISS_BONUS} points.` : spare === 0 ? 'No misses left.' : 'You’re leaving early.'
  const picked = session.pick === null ? null : session.found[session.pick]
  const message = useRef<HTMLParagraphElement>(null)
  useEffect(() => message.current?.focus({ preventScroll: true }), [])
  return (
    <div className="picking" data-revealing={revealing || undefined}>
      <p role="status" ref={message} tabIndex={-1}>
        <b>{why}</b>{' '}
        {picked
          ? 'Open the envelope when you’re ready.'
          : found
            ? 'Now pick who won.'
            : 'You didn’t find anyone, so let’s see who was up.'}
      </p>
    </div>
  )
}

const onPhone = () => typeof navigator.share === 'function' && matchMedia('(pointer: coarse)').matches

function Verdict({ session, puzzle, isToday }: { session: Session; puzzle: PublicPuzzle; isToday: boolean }) {
  const parts = scoreParts(session, puzzle)
  const [copied, setCopied] = useState<'idle' | 'done' | 'failed'>('idle')
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus(), [])
  const share = async () => {
    const text = shareText(session, puzzle, session.date === localDate() ? location.origin : `${location.origin}/play/${session.date}`)
    try {
      if (onPhone()) return await navigator.share({ text })
      await navigator.clipboard.writeText(text)
      setCopied('done')
    } catch (error) {
      if ((error as Error).name !== 'AbortError') setCopied('failed')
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
          <dt>{parts.winner ? 'Winner called' : session.pick === null ? 'No winner picked' : 'Winner missed'}</dt>
          <dd>{parts.winner}</dd>
        </div>
        <div>
          <dt>{parts.swept ? `${missesLeft(session)} misses unused` : 'Full sweep bonus'}</dt>
          <dd>{parts.misses}</dd>
        </div>
      </dl>
      <div className="verdict-actions">
        <Button className="btn btn-main" onClick={share}>
          <Icon name={copied === 'done' ? 'check' : 'copy'} />
          {copied === 'done' ? 'Copied' : onPhone() ? 'Share result' : 'Copy result'}
        </Button>
        <Link className="btn" to="/archive">
          Play another game
        </Link>
      </div>
      {copied === 'failed' && <p role="alert">Your browser blocked sharing.</p>}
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
      <AlertDialogTrigger className="btn-quiet">Give up</AlertDialogTrigger>
      <AlertDialogBackdrop />
      <AlertDialogContent className="dialog">
        <AlertDialogTitle>Leave the ceremony early?</AlertDialogTitle>
        <AlertDialogDescription>
          You keep your points and can still pick a winner. You won’t be able to guess again for this category.
        </AlertDialogDescription>
        <div className="dialog-actions">
          <AlertDialogClose className="btn">Stay</AlertDialogClose>
          <AlertDialogClose className="btn btn-main" value="confirm" data-agent-confirm="Ends guessing for this game">
            Leave now
          </AlertDialogClose>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  )
}
