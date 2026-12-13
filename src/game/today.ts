import { useEffect } from 'react'
import { Store, useStore } from '@tanstack/react-store'
import { localDate } from './rules'
import { sessionFor } from './session'

const store = new Store(localDate())

/** Moves the game on to the player's current date. */
export const goToToday = () => store.setState(() => localDate())

const midGame = () => {
  const { phase, guesses, hints } = sessionFor(store.state).state
  return phase !== 'done' && (guesses.length > 0 || Object.keys(hints).length > 0)
}

/** Today's date, kept right in a tab left open overnight. A game in progress is left alone. */
export function useToday() {
  useEffect(() => {
    const check = () => {
      if (store.state !== localDate() && !midGame()) goToToday()
    }
    check()
    document.addEventListener('visibilitychange', check)
    addEventListener('focus', check)
    addEventListener('pageshow', check)
    return () => {
      document.removeEventListener('visibilitychange', check)
      removeEventListener('focus', check)
      removeEventListener('pageshow', check)
    }
  }, [])
  return useStore(store, (date) => date)
}
