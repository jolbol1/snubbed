import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createAgent } from '@ui-sdk/react/agent'
import { Suspense, type ReactNode } from 'react'
import { beforeEach, expect, test, vi } from 'vitest'
import { Game } from '../components/Game'
import { newSession, type PublicPuzzle, type Session, type Turn } from '../game/rules'
import { advance } from '../server/attempts.server'
import { getComparison, submitTurn } from '../server/api'

const names = ['Steve Carell', 'Bradley Cooper', 'Benedict Cumberbatch', 'Michael Keaton', 'Eddie Redmayne']
const puzzle: Omit<PublicPuzzle, 'date'> = {
  number: 1, show: 'oscars', category: 'Best Actor', type: 'actor', medium: 'film', nth: 87, year: 2015,
  rows: names.map(() => ({ clues: ['First nod in this category'], hints: ['costar', 'letters'] })),
}

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: ReactNode }) => <a href="/archive">{children}</a>,
  useMatch: () => true,
}))
const sessions = new Map<string, Session>()
vi.mock('../server/api', () => ({
  getPuzzle: ({ data }: { data: { date: string } }) => Promise.resolve({ ...puzzle, date: data.date }),
  getArchive: vi.fn(),
  getComparison: vi.fn(async () => null),
  checkEnvelope: vi.fn(async () => null),
  searchNames: ({ data }: { data: { query: string } }) =>
    Promise.resolve([...names, 'Jake Gyllenhaal', 'Steve Carell Junior'].filter((n) => n.toLowerCase().includes(data.query.toLowerCase())).map((n) => ({ value: n, label: n }))),
  submitTurn: vi.fn(async ({ data }: { data: { date: string; turn: Turn } }) => {
    const prior = sessions.get(data.date) ?? newSession(data.date)
    const state = { ...advance(prior, data.turn), version: (prior.version ?? 0) + 1 }
    sessions.set(data.date, state)
    return state
  }),
}))
vi.mock('../server/puzzles.server', () => ({
  publicPuzzle: (date: string) => ({ ...puzzle, date }),
  checkGuess: (_date: string, id: string) => {
    const row = names.indexOf(id)
    return row < 0 ? { hit: false, id, name: id } : { hit: true, row, id, name: id, work: 'A film' }
  },
  hintValue: () => 'E.R.',
  answersFor: () => names.map((name) => ({ id: name, name, work: 'A film', winner: name === 'Eddie Redmayne' })),
}))

const agent = createAgent()
let night = 1
let client: QueryClient

beforeEach(async () => {
  localStorage.clear()
  vi.mocked(getComparison).mockClear()
  client = new QueryClient()
  const date = `2026-12-${String(night++).padStart(2, '0')}`
  await act(async () => {
    render(
      <QueryClientProvider client={client}>
        <Suspense fallback="Loading">
          <Game date={date} today={date} />
        </Suspense>
      </QueryClientProvider>,
    )
  })
  await screen.findByRole('heading', { name: 'Best Actor' })
})

const guess = async (name: string) => {
  await userEvent.type(screen.getByRole('combobox', { name: 'Guess a nominated actor' }), name)
  await userEvent.click(await screen.findByRole('option', { name, hidden: true }))
  await userEvent.click(screen.getByRole('button', { name: 'Guess' }))
  await waitFor(() => expect(screen.getAllByRole('status').some((s) => s.textContent?.includes(name) || s.textContent?.includes('everyone'))).toBe(true))
}

test('every control has a name', () => {
  const entries = agent.snapshot().filter((e) => !e.offPage && !['more', 'closed'].includes(e.component))
  expect(entries.length).toBeGreaterThan(5)
  for (const e of entries) expect(e.label, `${e.component} ${e.ref} has no name`).toBeTruthy()
  expect(entries.map((e) => e.label)).toEqual(expect.arrayContaining([
    'Guess a nominated actor', 'Guess', ...names.map((_, i) => `Hint for nominee ${i + 1}`),
  ]))
})

test('an empty guess prompts for a name without spending a star', async () => {
  await userEvent.click(screen.getByRole('button', { name: 'Guess' }))
  expect(await screen.findByText('Type two letters or more.')).toBeTruthy()
  expect(document.activeElement).toBe(screen.getByRole('combobox'))
  expect(screen.getByText('0 of 5 found')).toBeTruthy()
  expect(screen.getByText(/misses left/).textContent).toBe('10 misses left')
})

test('the ticket, progress and score follow the current puzzle', async () => {
  expect(screen.getByRole('heading', { level: 2, name: 'Best Actor' })).toBeTruthy()
  expect(screen.getByText('2015 Oscars')).toBeTruthy()
  expect(screen.getByText('#001')).toBeTruthy()
  const score = screen.getByRole('complementary', { name: 'Score and winner' })
  await guess('Jake Gyllenhaal')
  expect(within(score).getByText(/misses left/).textContent).toBe('9 misses left')
  expect(screen.getByText('0 of 5 found')).toBeTruthy()
  await guess(names[0])
  expect(screen.getByText('1 of 5 found')).toBeTruthy()
  expect(within(score).getByText('120')).toBeTruthy()
  const button = screen.getByRole('button', { name: /Pick to win.*Steve Carell/ })
  button.focus()
  await userEvent.keyboard(' ')
  expect(within(score).getByRole('heading', { name: names[0] })).toBeTruthy()
  await userEvent.keyboard(' ')
  expect(within(score).getByRole('heading', { name: 'Pick the winner' })).toBeTruthy()
})

test('a whole night, from first guess to the envelope', async () => {
  vi.mocked(getComparison).mockResolvedValueOnce({
    scores: { count: 12, average: 520, rank: { below: 9, tied: 1 } },
    miss: { name: 'Jake Gyllenhaal', count: 4, shared: false },
  })
  await guess('Jake Gyllenhaal')
  expect(screen.getByText(/wasn’t nominated/)).toBeTruthy()
  for (const name of names) await guess(name)
  await userEvent.click(screen.getByRole('button', { name: /Pick to win.*Eddie Redmayne/ }))
  expect(getComparison).not.toHaveBeenCalled()
  expect(screen.queryByRole('region', { name: 'Puzzle stats' })).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Open the envelope' }))
  expect(await screen.findByRole('heading', { name: /980 out of 1,000/ })).toBe(document.activeElement)
  expect(screen.queryByRole('combobox')).toBeNull()
  const stats = within(await screen.findByRole('region', { name: 'Puzzle stats' }))
  expect(stats.getByRole('heading', { name: 'You beat 75% of other scores' })).toBeTruthy()
  expect(stats.getByText('Tied for 3rd of 13')).toBeTruthy()
  expect(stats.getByRole('meter', { name: 'You' }).getAttribute('aria-valuenow')).toBe('980')
  expect(stats.getByRole('meter', { name: 'Average' }).getAttribute('aria-valuenow')).toBe('520')
  expect(stats.getByText('Most common miss')).toBeTruthy()
  expect(stats.getByText('Jake Gyllenhaal')).toBeTruthy()
  expect(stats.getByText('4 guesses')).toBeTruthy()
  const entries = agent.snapshot().filter(e => !e.offPage && !['more', 'closed'].includes(e.component))
  for (const entry of entries) expect(entry.label, entry.component).toBeTruthy()
  expect(entries.map(e => e.label)).toContain('Copy result')
})

test('giving up asks first, and staying changes nothing', async () => {
  vi.mocked(getComparison).mockResolvedValueOnce({ scores: null, miss: null })
  await guess('Bradley Cooper')
  await userEvent.click(screen.getByRole('button', { name: 'Give up' }))
  await userEvent.click(within(await screen.findByRole('alertdialog', { hidden: true })).getByRole('button', { name: 'Stay', hidden: true }))
  expect(screen.getByRole('combobox')).toBeTruthy()
  await userEvent.click(screen.getByRole('button', { name: 'Give up' }))
  await userEvent.click(within(await screen.findByRole('alertdialog', { hidden: true })).getByRole('button', { name: 'Leave now', hidden: true }))
  await waitFor(() => expect(screen.queryByRole('combobox')).toBeNull())
  await userEvent.click(screen.getByRole('button', { name: 'Open with no pick' }))
  expect(await screen.findByRole('heading', { name: /120 out of 1,000/ })).toBeTruthy()
  expect(await screen.findByText(/Check back when more scores/)).toBeTruthy()
  expect(screen.queryByRole('meter')).toBeNull()
})

test('rankings refresh without changing the result, counting ties as wins or rounding up to 100%', async () => {
  vi.mocked(getComparison).mockResolvedValueOnce({
    scores: { count: 5, average: 120, rank: { below: 0, tied: 5 } },
    miss: { name: 'A guess', count: 3, shared: true },
  })
  await guess(names[0])
  await userEvent.click(screen.getByRole('button', { name: 'Give up' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Leave now', hidden: true }))
  await userEvent.click(await screen.findByRole('button', { name: 'Open with no pick' }))
  const stats = within(await screen.findByRole('region', { name: 'Puzzle stats' }))
  expect(stats.getByText('Tied for 1st of 6')).toBeTruthy()
  expect(stats.getByText('A common miss')).toBeTruthy()
  expect(stats.queryByText(/You beat/)).toBeNull()
  vi.mocked(getComparison).mockResolvedValueOnce({
    scores: { count: 1200, average: 20, rank: { below: 1195, tied: 5 } }, miss: null,
  })
  await act(async () => { await client.invalidateQueries({ queryKey: ['comparison'] }) })
  expect(await stats.findByText('You beat over 99% of other scores')).toBeTruthy()
  expect(stats.queryByText('A common miss')).toBeNull()
  expect(screen.getByRole('heading', { name: '120 out of 1,000' })).toBeTruthy()
})

test('an unconfirmed agent cannot open the envelope, and a failed attempt leaves the pick editable', async () => {
  await guess(names[0])
  await userEvent.click(screen.getByRole('button', { name: 'Give up' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Leave now', hidden: true }))
  const button = await screen.findByRole('button', { name: 'Open with no pick' })
  const refused = await agent.act({ steps: [{ ref: 'Open with no pick', action: 'press' }] })
  expect(refused.ok).toBe(false)
  expect(button.isConnected).toBe(true)
  vi.mocked(submitTurn).mockRejectedValueOnce(new Error('offline'))
  await userEvent.click(button)
  expect(await screen.findByRole('alert')).toBeTruthy()
  await userEvent.click(screen.getByRole('button', { name: /Pick to win/ }))
  const accepted = createAgent({ allow: step => !!step.confirm })
  await act(async () => {
    const result = await accepted.act({ steps: [{ ref: 'Open the envelope', action: 'press' }] })
    expect(result.ok, result.error?.message).toBe(true)
  })
  const heading = await screen.findByRole('heading', { name: /120 out of 1,000/ })
  expect(document.getElementById(heading.getAttribute('aria-describedby')!)?.textContent).toContain(names[4])
})

test('a failed guess restores the selection and does not charge the player', async () => {
  const input = screen.getByRole('combobox') as HTMLInputElement
  await userEvent.type(input, names[1])
  await userEvent.click(await screen.findByRole('option', { name: names[1], hidden: true }))
  vi.mocked(submitTurn).mockRejectedValueOnce(new Error('offline'))
  await userEvent.click(screen.getByRole('button', { name: 'Guess' }))
  await screen.findByRole('alert')
  expect(input.value).toBe(names[1])
  expect(screen.getByText(/misses left/).textContent).toBe('10 misses left')
  await userEvent.click(screen.getByRole('button', { name: 'Guess' }))
  expect(await screen.findByText('1 of 5 found')).toBeTruthy()
})

test('recovery asks in a dialog and cancels or restarts this game only', async () => {
  await guess(names[0])
  vi.mocked(submitTurn).mockResolvedValueOnce({ recovery: true }).mockResolvedValueOnce({ recovery: true })
  await userEvent.click(screen.getByRole('button', { name: 'Give up' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Leave now', hidden: true }))
  const restart = await screen.findByRole('button', { name: 'Restart this game' })
  expect(restart.closest('[role=alert]')).toBeNull()
  await userEvent.click(restart)
  await userEvent.click(await screen.findByRole('button', { name: 'Cancel', hidden: true }))
  expect(screen.getByText('1 of 5 found')).toBeTruthy()
  await userEvent.click(restart)
  await userEvent.click(await screen.findByRole('button', { name: 'Restart', hidden: true }))
  expect(await screen.findByText('0 of 5 found')).toBeTruthy()
  expect(screen.queryByRole('alert')).toBeNull()
})

test('Enter submits an exact name with both pending and visible results, but arrow selection only fills the field', async () => {
  const input = screen.getByRole('combobox') as HTMLInputElement
  await userEvent.type(input, names[0] + '{Enter}')
  await screen.findByText('1 of 5 found')
  await userEvent.type(input, names[1])
  await screen.findByRole('option', { name: names[1], hidden: true })
  await userEvent.keyboard('{Enter}')
  await screen.findByText('2 of 5 found')
  await userEvent.type(input, 'el')
  await screen.findByRole('option', { name: names[3], hidden: true })
  await userEvent.keyboard('{ArrowDown}{Enter}')
  expect(screen.getByText('2 of 5 found')).toBeTruthy()
  expect(input.value.length).toBeGreaterThan(2)
})

test('Enter respects a hovered alternative and does not trap the alternatives to an already guessed name', async () => {
  const input = screen.getByRole('combobox') as HTMLInputElement
  const alternative = 'Steve Carell Junior'
  await userEvent.type(input, names[0])
  const other = await screen.findByRole('option', { name: alternative, hidden: true })
  await userEvent.hover(other)
  await userEvent.keyboard('{Enter}')
  expect(input.value).toBe(alternative)
  expect(screen.getByText('0 of 5 found')).toBeTruthy()
  await userEvent.clear(input)
  await guess(names[0])
  await userEvent.type(input, names[0])
  await screen.findByRole('option', { name: alternative, hidden: true })
  await userEvent.keyboard('{Enter}')
  expect(input.value).toBe(alternative)
})
