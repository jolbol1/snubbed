import { useQuery } from '@tanstack/react-query'
import { Meter, MeterIndicator, MeterLabel, MeterTrack, MeterValue } from '@ui-sdk/react/meter'
import { ordinal } from '../game/rules'
import { comparisonOptions } from '../queries'

function ScoreBar({ label, value }: { label: string; value: number }) {
  return (
    <Meter className="score-bar" value={value} max={1000} format={{ style: 'decimal' }}>
      <MeterLabel>{label}</MeterLabel>
      <MeterTrack><MeterIndicator /></MeterTrack>
      <MeterValue />
    </Meter>
  )
}

function headline(below: number, count: number) {
  if (below === count) return 'You took the top spot!'
  if (below === 0) return 'How you compare'
  const percent = Math.round(100 * below / count)
  const share = percent === 100 ? 'over 99' : percent === 0 ? 'under 1' : percent
  return `You beat ${share}% of other scores`
}

function placement(count: number, rank: { below: number; tied: number } | null) {
  if (!rank) return `${count.toLocaleString()} finishes`
  const higher = count - rank.below - rank.tied
  return `${rank.tied ? 'Tied for ' : ''}${ordinal(higher + 1)} of ${(count + 1).toLocaleString()}`
}

export function Comparison({ date, token, score, revealing }: {
  date: string; token: string; score: number; revealing: boolean
}) {
  const { data } = useQuery(comparisonOptions(date, token))
  const { scores, miss } = data ?? {}
  const rank = scores?.rank
  return (
    <div className="comparison" aria-live="polite" aria-atomic="true">
      {!revealing && data && (
        <section aria-label="Puzzle stats">
          {scores ? (
            <>
              <div className="comparison-heading">
                <h2>{rank ? headline(rank.below, scores.count) : 'How you compare'}</h2>
                <p>{placement(scores.count, scores.rank)}</p>
              </div>
              <ScoreBar label="You" value={score} />
              <ScoreBar label="Average" value={scores.average} />
            </>
          ) : (
            <p>Check back when more scores are in to see how you compare.</p>
          )}
          {miss && (
            <p className="common-miss">
              {miss.shared ? 'A common miss' : 'Most common miss'}
              <b>{miss.name}</b>
              <span>{miss.count.toLocaleString()} guesses</span>
            </p>
          )}
        </section>
      )}
    </div>
  )
}
