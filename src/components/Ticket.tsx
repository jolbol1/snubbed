import { SHOWS, ceremony, type PublicPuzzle } from '../game/rules'
import { useHomePage } from '../game/today'
import { Star } from './art'
import { Trophy } from './Show'

const ticketDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
})

export function Ticket({ puzzle }: { puzzle: PublicPuzzle }) {
  const Heading = useHomePage() ? 'h2' : 'h1'
  const [category, qualifier] = puzzle.category.split(', ')
  return (
    <header className="ticket" data-show={puzzle.show}>
      <div className="billing">
        <div className="billing-copy">
          <p className="award"><Star /> {puzzle.year} {SHOWS[puzzle.show].name} <Star /></p>
          <Heading className="category" data-long={puzzle.category.length > 27 || undefined}>
            {category}{qualifier && <>, <em>{qualifier}</em></>}
          </Heading>
          <p className="ceremony">{ceremony(puzzle)}</p>
        </div>
        <div className="print" aria-hidden="true">
          <Trophy show={puzzle.show} />
          <svg viewBox="0 0 260 200" preserveAspectRatio="none" fill="currentColor">
            <path d="M48 39q-2 19-14 21 12 2 14 21 2-19 14-21-12-2-14-21M230 103q-2 18-13 20 11 2 13 20 2-18 13-20-11-2-13-20" />
            <path d="M211 24q-1 9-8 10 7 1 8 10 1-9 8-10-7-1-8-10M39 124q-1 10-8 11 7 1 8 11 1-10 8-11-7-1-8-11"/>
          </svg>
        </div>
      </div>
      <div className="stub">
        <p>Game <b>#{String(puzzle.number).padStart(3, '0')}</b></p>
        <div className="barcode" aria-hidden="true" />
        <time dateTime={puzzle.date}>{ticketDate.format(Date.parse(puzzle.date))}</time>
      </div>
    </header>
  )
}
