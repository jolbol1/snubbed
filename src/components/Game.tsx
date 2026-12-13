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
  hasStarted,
  hintLabel,
  missesLeft,
  pickedWinner,
  scoreParts,
  shareText,
  spokenHint,
  type Turn,
  type PublicPuzzle,
  type Session,
} from '../game/rules'
import { pickNominee, restartAttempt, savedToken, sessionFor } from '../game/session'
import { play, RecoveryError, resumeOpen } from '../game/play'
import { goToToday } from '../game/today'
import { puzzleOptions } from '../queries'
import { puzzlePath } from '../seo'
import { Icon, PrizeEnvelope, Star } from './art'
import { Comparison } from './Comparison'
import { GuessForm } from './GuessForm'
import { NomineeRow } from './NomineeRow'
import { Ticket } from './Ticket'

const REVEAL = 1450

export function Game({ date, today }: { date: string; today: string }) {
  const { data: current } = useSuspenseQuery(puzzleOptions(date))
  const store = sessionFor(date)
  const saved = useStore(store, (s) => s)
  const puzzle = saved.final?.puzzle ?? current
  const rows = puzzle.rows.length

  // The winner gets a moment alone before the score and the rest of the names.
  const [wasFinished] = useState(() => saved.phase === 'done')
  const [animate, setAnimate] = useState(false)
  const revealing = animate && saved.phase === 'done'
  useEffect(() => {
    if (!revealing) return
    const timer = window.setTimeout(() => setAnimate(false), REVEAL)
    return () => clearTimeout(timer)
  }, [revealing])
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

  const move = useMutation({
    networkMode: 'always',
    mutationFn: (turn: Turn) => play(date, turn),
    onMutate: (turn) => setAnimate(turn.kind === 'open' && !matchMedia('(prefers-reduced-motion: reduce)').matches),
    onError: () => setAnimate(false),
  })
  const resume = useMutation({ mutationFn: (id: string) => resumeOpen(date, id), networkMode: 'always' })
  const pending = saved.pending?.submission
  const checking = pending && !move.isPending
  useEffect(() => {
    if (!checking || pending === resume.variables) return
    // A second tab without Web Locks has to let the original request finish first.
    const wait = navigator.locks || move.isError ? 0 : Math.max(0, (saved.pending?.since ?? 0) + 30000 - Date.now())
    if (wait) void resumeOpen(date, pending, true).catch(() => {
      // The scheduled reconciliation below will retry.
    })
    const timer = setTimeout(() => resume.mutate(pending), wait)
    return () => clearTimeout(timer)
  }, [checking, pending, resume.variables, resume.mutate, move.isError, saved.pending?.since])
  const progress = checking ? 'Checking your result…' : revealing ? 'The envelope is open.' : 'Opening the envelope…'
  const opening = !!pending || revealing || (move.isPending && move.variables.kind === 'open')
  const hint = move.isSuccess && move.variables.kind === 'hint' && session.phase === 'playing' ? move.variables : null
  const value = hint && session.hints[`${hint.row}:${hint.key}`]
  const winner = saved.answers?.find((a) => a.winner)?.name
  const announcement = hint && value
    ? `Nominee ${hint.row + 1}. ${hintLabel(hint.key, puzzle.type, puzzle.medium)}: ${spokenHint(hint.key, value)}`
    : null
  const { phase } = session
  const count = foundCount(session)
  const token = saved.phase === 'done' ? savedToken(date) : undefined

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
                pending={move.isPending}
                onGuess={(id) => move.mutateAsync({ kind: 'guess', id })}
                onTyping={setTyping}
              />
              <LastGuess session={session} rows={rows} fresh={move.isSuccess && move.variables.kind === 'guess'} />
            </>
          )}
          {phase === 'picking' && !opening && <Picking session={session} rows={rows} />}
          {checking && resume.isError ? (
            <div className="recovery">
              <p className="problem" role="alert">We couldn’t check your result. Your progress is saved.</p>
              <Button className="btn" onClick={() => resume.mutate(pending)}>Check result</Button>
            </div>
          ) : opening && <p className="opening">{progress}</p>}
          {move.isError && !pending && phase !== 'done' && (
            move.error instanceof RecoveryError ? (
              <div className="recovery">
                <p className="problem" role="alert">We couldn’t restore this game. Your other scores are safe.</p>
                <AlertDialog onOpenChange={async (open, details) => {
                  if (open || details.returnValue !== 'confirm') return
                  await restartAttempt(date)
                  move.reset()
                  requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.guess-input')?.focus())
                }}>
                  <AlertDialogTrigger className="btn">Restart this game</AlertDialogTrigger>
                  <AlertDialogBackdrop />
                  <AlertDialogContent className="dialog">
                    <AlertDialogTitle>Restart this game?</AlertDialogTitle>
                    <AlertDialogDescription>This clears only this game’s progress. Your other scores will stay saved.</AlertDialogDescription>
                    <div className="dialog-actions">
                      <AlertDialogClose className="btn">Cancel</AlertDialogClose>
                      <AlertDialogClose className="btn btn-main" value="confirm" data-agent-confirm="Clears progress for this game">Restart</AlertDialogClose>
                    </div>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            ) : <p className="problem" role="alert">That didn’t go through. Check your connection and try again.</p>
          )}
          <p className="sr-only" role="status">
            {revealing && winner ? `The winner is ${winner}` : opening && !resume.isError ? progress : announcement}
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
                pending={move.isPending || opening}
                onHint={(key) => move.mutate({ kind: 'hint', row: i, key })}
                onPick={() => pickNominee(date, i)}
              />
            ))}
          </ol>
        </section>

        <aside className="summary" aria-label="Score and winner">
          {phase !== 'done' && <Score total={scoreParts(session, puzzle).total} left={missesLeft(session)} />}
          <TopSpot session={saved} revealing={revealing} pending={opening} onOpen={() => move.mutate({ kind: 'open', pick: session.pick })} />
          {phase === 'done' && <Verdict focusScore={!wasFinished} session={session} puzzle={puzzle} isToday={date === today} />}
        </aside>

        {token && saved.final && <Comparison date={date} token={token} score={saved.final.score.total} revealing={revealing} />}

        {hasStarted(session) && (
          <div className="extras">
            <Misses session={session} />
            {phase === 'playing' && <LeaveEarly pending={move.isPending} onLeave={() => move.mutate({ kind: 'leave' })} />}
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

function Picking({ session, rows }: { session: Session; rows: number }) {
  const found = foundCount(session)
  const spare = missesLeft(session)
  const why =
    found === rows ? `That’s everyone, with ${spare} ${spare === 1 ? 'miss' : 'misses'} to spare. +${spare * MISS_BONUS} points.` : spare === 0 ? 'No misses left.' : 'You’re leaving early.'
  const picked = session.pick === null ? null : session.found[session.pick]
  const message = useRef<HTMLParagraphElement>(null)
  useEffect(() => message.current?.focus({ preventScroll: true }), [])
  return (
    <div className="picking">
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

function Verdict({ session, puzzle, isToday, focusScore }: { focusScore: boolean; session: Session; puzzle: PublicPuzzle; isToday: boolean }) {
  const parts = scoreParts(session, puzzle)
  const [copied, setCopied] = useState<'idle' | 'done' | 'copy' | 'manual'>('idle')
  const native = copied === 'idle' && onPhone()
  const url = location.origin + puzzlePath(session.date)
  const text = shareText(session, puzzle)
  const result = text + '\n' + url
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { if (focusScore) heading.current?.focus() }, [focusScore])
  const share = async () => {
    try {
      if (native) return await navigator.share({ text, url })
      await navigator.clipboard.writeText(result)
      setCopied('done')
    } catch (error) {
      if (native && (error as Error)?.name === 'AbortError') return
      setCopied(native ? 'copy' : 'manual')
    }
  }
  return (
    <div className="verdict">
      <h2 ref={heading} tabIndex={-1} aria-describedby="winner-summary">
        {parts.total} <span>out of 1,000</span>
      </h2>
      <p className="sr-only" id="winner-summary">The winner is {session.answers?.find((a) => a.winner)?.name}.</p>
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
          <dt>{parts.swept ? `${missesLeft(session)} ${missesLeft(session) === 1 ? 'miss' : 'misses'} unused` : 'Full sweep bonus'}</dt>
          <dd>{parts.misses}</dd>
        </div>
      </dl>
      <div className="verdict-actions">
        <Button className="btn btn-main" onClick={share}>
          <Icon name={copied === 'done' ? 'check' : 'copy'} />
          {copied === 'done' ? 'Copied' : native ? 'Share result' : 'Copy result'}
        </Button>
        <Link className="btn" to="/archive">
          Play another game
        </Link>
      </div>
      <div role="status">
        {copied === 'copy' && <p>Sharing didn’t work. You can copy the result instead.</p>}
        {copied === 'manual' && <p id="copy-help">Select and copy your result</p>}
        {copied === 'done' && <span className="sr-only">Result copied</span>}
      </div>
      {copied === 'manual' && (
        <div className="manual-copy">
          <textarea aria-labelledby="copy-help" rows={5} value={result} readOnly onFocus={event => event.target.select()} />
        </div>
      )}
      {isToday ? <p>The next ceremony starts at midnight.</p> : <p><Link to="/" onClick={goToToday}>Play today’s game</Link></p>}
    </div>
  )
}

function LeaveEarly({ pending, onLeave }: { pending: boolean; onLeave: () => void }) {
  return (
    <AlertDialog
      onOpenChange={(open, details) => {
        if (!open && details.returnValue === 'confirm') onLeave()
      }}
    >
      <AlertDialogTrigger className="btn-quiet" disabled={pending}>Give up</AlertDialogTrigger>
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
