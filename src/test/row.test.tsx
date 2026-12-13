import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { NomineeRow } from '../components/NomineeRow'
import { newSession, type PublicPuzzle } from '../game/rules'
import { applyGuess } from '../game/session'

const puzzle: PublicPuzzle = {
  date: 'd', number: 1, show: 'oscars', category: 'Best Actor', type: 'actor', medium: 'film', nth: 87, year: 2015,
  rows: Array.from({ length: 5 }, () => ({ clues: ['First nod in this category'], hints: ['costar', 'letters'] })),
}
const props = { index: 0, row: puzzle.rows[0], puzzle, pending: false }

test('hints open from a named control and ask for the one pressed', async () => {
  const onHint = vi.fn()
  render(<ol><NomineeRow {...props} session={newSession('d')} onHint={onHint} onPick={() => {}} /></ol>)
  await userEvent.click(screen.getByRole('button', { name: 'Hint for nominee 1' }))
  await userEvent.click(await screen.findByRole('button', { name: /Initials/, hidden: true }))
  expect(onHint).toHaveBeenCalledWith('letters')
})

test('a found nominee can be sent to the podium with the keyboard', async () => {
  const onPick = vi.fn()
  const session = applyGuess(newSession('d'), { hit: true, row: 0, id: 'x', name: 'Eddie Redmayne', work: 'The Theory of Everything' }, 5)
  render(<ol><NomineeRow {...props} session={session} onHint={() => {}} onPick={onPick} /></ol>)
  const button = screen.getByRole('button', { name: /Pick to win.*Eddie Redmayne/ })
  button.focus()
  await userEvent.keyboard(' ')
  expect(onPick).toHaveBeenCalledOnce()
})

test('revealed hints read as one line, with the letters as the headline', () => {
  const session = { ...newSession('d'), hints: { '0:costar': 'Felicity Jones', '0:letters': 'E. R.' } }
  render(<ol><NomineeRow {...props} session={session} onHint={() => {}} onPick={() => {}} /></ol>)
  expect(screen.getByText('With Felicity Jones')).toBeTruthy()
  expect(screen.getByText('E. R.')).toBeTruthy()
  expect(screen.getByText(/^Initials/)).toBeTruthy()
})
