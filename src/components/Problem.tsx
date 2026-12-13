import { Link } from '@tanstack/react-router'
import { goToToday } from '../game/today'

export function Problem({ title, text }: { title: string; text: string }) {
  return (
    <main className="stage stage-page">
      <h1>{title}</h1>
      <p>{text}</p>
      <p>
        <Link className="btn btn-main" to="/" onClick={goToToday}>
          Go to tonight’s game
        </Link>
      </p>
    </main>
  )
}
