import type { Show } from '../game/rules'
import emmysTrophy from '../assets/emmy.webp'
import globesTrophy from '../assets/globe.webp'
import oscarsTrophy from '../assets/oscar.webp'

const TROPHIES: Record<Show, { src: string; width: number }> = {
  oscars: { src: oscarsTrophy, width: 275 },
  globes: { src: globesTrophy, width: 260 },
  emmys: { src: emmysTrophy, width: 404 },
}

export function Trophy({ show }: { show: Show }) {
  const { src, width } = TROPHIES[show]
  return <img className="trophy" src={src} width={width} height={720} alt="" />
}

const CREDITS = [
  { name: 'Oscar', by: 'Waltramp', licence: 'public domain', href: 'https://commons.wikimedia.org/wiki/File:Honorary_Academy_Award.JPG' },
  { name: 'Golden Globe', by: 'Mavelus', licence: 'CC BY-SA 4.0', href: 'https://commons.wikimedia.org/wiki/File:Golden_Globe.jpg' },
  {
    name: 'Emmy',
    by: 'NASA/Bill Ingalls',
    licence: 'CC BY 2.0',
    href: 'https://commons.wikimedia.org/wiki/File:NASA_Television_2009_Philo_T._Farnsworth_Primetime_Emmy_Award.jpg',
  },
]

export function Credits() {
  return (
    <p className="credits">
      Trophy photos include the{' '}
      {CREDITS.map((c, i) => (
        <span key={c.name}>
          {i > 0 && ', '}
          <a href={c.href}>{c.name}</a> by {c.by} ({c.licence})
        </span>
      ))}
      . Not connected to any of the shows.
    </p>
  )
}
