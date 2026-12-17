import { useEffect, useState } from 'react'
import { useMatch } from '@tanstack/react-router'
import { Store, useStore } from '@tanstack/react-store'
import { hasStarted, localDate } from './rules'
import { sessionFor } from './session'

const active = new Store(localDate())
export const goToToday = () => active.setState(() => localDate())

export function useHomePage() {
  return useMatch({ from: '/', shouldThrow: false, select: match => match.status === 'success' })
}

export function useCalendarDay() {
  const [day, setDay] = useState(localDate)
  useEffect(() => {
    let timer: number
    const check = () => {
      const now = new Date()
      const next = new Date(now)
      next.setHours(24, 0, 0, 0)
      setDay(localDate(now))
      clearTimeout(timer)
      timer = window.setTimeout(check, next.getTime() - now.getTime())
    }
    check()
    document.addEventListener('visibilitychange', check)
    addEventListener('focus', check)
    addEventListener('pageshow', check)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', check)
      removeEventListener('focus', check)
      removeEventListener('pageshow', check)
    }
  }, [])
  return day
}

export function useToday() {
  const today = useCalendarDay()
  const date = useStore(active, (value) => value)
  useEffect(() => {
    if (date === today) return
    const game = sessionFor(date).state
    if (game.phase === 'done' || !hasStarted(game)) goToToday()
  }, [date, today])
  return { date, today }
}
