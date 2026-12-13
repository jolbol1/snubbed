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
  MISS_BONUS,
  ceremony,
  dayName,
  WINNER_BONUS,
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
import { Envelope, Lamps } from './art'
import { GuessForm } from './GuessForm'
import { NomineeRow } from './NomineeRow'
import { ShowLogo, Trophy } from './Show'

const REVEAL = 2100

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

  // Letting go waits a moment: the page grows back when typing ends, which would move a button mid-tap.
  const [typing, setTypingNow] = useState(false)
  const release = useRef(0)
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

  const { total } = scoreParts(session, puzzle)

  return (
      <main className="stage stage-game" data-phase={session.phase} data-typing={(typing && session.phase === 'playing') || undefined} data-past={date !== today || undefined} style={{ '--rows': rows } as CSSProperties}>
        <section className="announce">
          <header className="billing">
            <Trophy show={puzzle.show} />
            <div className="billing-text">
              <p className="billing-show">
                <ShowLogo show={puzzle.show} /> <span className="billing-year">{puzzle.year}</span>
              </p>
              <h1 data-long={puzzle.category.length > 20 || undefined}>{puzzle.category}</h1>
              <p className="announce-sub">{ceremony(puzzle)}</p>
              {date !== today && <p className="announce-sub announce-date">From {dayName(date)}</p>}
            </div>
          </header>

          {session.phase === 'playing' && (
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
          {session.phase === 'picking' && (
            <Picking session={session} rows={rows} revealing={revealing} />
          )}
          {session.phase === 'done' && <Verdict session={session} puzzle={puzzle} isToday={date === today} />}
          {latest.isError && (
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

        <p className="sr-only" role="status">
          {hint.isSuccess && `Nominee ${hint.variables.row + 1}. ${hintLabel(hint.variables.key as HintKey, puzzle.type, puzzle.medium)}: ${hint.data}`}
          {revealing && `The winner is ${saved.answers?.find((a) => a.winner)?.name}`}
        </p>

        <section className="house" aria-label="Nominees">
          <TopSpot session={saved} opened={revealing || envelope.isSuccess} revealing={revealing} pending={envelope.isPending} onOpen={() => envelope.mutate()} />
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
  opened,
  revealing,
  pending,
  onOpen,
}: {
  session: Session
  opened: boolean
  revealing: boolean
  pending: boolean
  onOpen: () => void
}) {
  const { pick, found, phase, answers } = session
  const won = answers?.find((a) => a.winner)
  const picked = pick === null ? null : found[pick]
  const any = foundCount(session) > 0
  return (
    <div
      className="top-spot"
      data-open={phase === 'done' || undefined}
      data-called={(phase === 'done' && pickedWinner(session)) || undefined}
      data-opened={opened || undefined}
      data-revealing={revealing || undefined}
    >
      <Envelope open={phase === 'done'} />
      <div>
        {phase === 'done' && won ? (
          <>
            <p>{pickedWinner(session) ? 'You called it. The winner is' : picked ? `Not ${picked.name}. The winner is` : 'The winner is'}</p>
            <Name>{won.name}</Name>
          </>
        ) : picked ? (
          <>
            <p>Your pick to win</p>
            <Name>{picked.name}</Name>
          </>
        ) : (
          <>
            <Name>And the winner is…</Name>
            <p>
              {phase === 'picking' && !any ? 'Open it to see who won.' : `Call it right for ${WINNER_BONUS} points.`}
            </p>
          </>
        )}
      </div>
      {phase === 'picking' && (
        <Button className="btn btn-open" onClick={onOpen} disabled={pending} focusableWhenDisabled>
          {any && !picked ? 'Open with no pick' : 'Open the envelope'}
        </Button>
      )}
    </div>
  )
}

/** Long names shrink to stay on one line where they can. */
const Name = ({ children }: { children: string }) => (
  <p className="top-spot-name" style={{ '--len': children.length } as CSSProperties}>
    {children}
  </p>
)

function Picking({ session, rows, revealing }: { session: Session; rows: number; revealing: boolean }) {
  const found = foundCount(session)
  const spare = missesLeft(session)
  const why =
    found === rows ? `That’s everyone, with ${spare} ${spare === 1 ? 'miss' : 'misses'} to spare: +${spare * MISS_BONUS} points.` : spare === 0 ? 'Lights out.' : 'You’re leaving early.'
  const picked = session.pick === null ? null : session.found[session.pick]
  const message = useRef<HTMLParagraphElement>(null)
  useEffect(() => message.current?.focus({ preventScroll: true }), [])
  return (
    <div className="picking" data-revealing={revealing || undefined}>
      <p role="status" ref={message} tabIndex={-1}>
        <b>{why}</b>{' '}
        {picked
          ? 'Open it when you’re ready.'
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
          {copied === 'done' ? 'Copied' : onPhone() ? 'Share result' : 'Copy result'}
        </Button>
        <Link className="btn" to="/archive">
          Play another night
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
