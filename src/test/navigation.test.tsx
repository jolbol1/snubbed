import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createAgent } from '@ui-sdk/react/agent'
import type { ReactNode } from 'react'
import { expect, test, vi } from 'vitest'
import { Theatre } from '../components/Theatre'

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
  useHydrated: () => true,
  useMatch: () => true,
}))

const agent = createAgent()

test('the navigation links to today and the archive, and both dialogs restore focus', async () => {
  render(<Theatre><p>Game</p></Theatre>)
  expect(screen.getByRole('heading', { level: 1, name: 'Snubbed' })).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Snubbed' }).getAttribute('href')).toBe('/')
  expect(screen.getByRole('link', { name: 'Archive' }).getAttribute('href')).toBe('/archive')
  const credit = within(screen.getByRole('contentinfo')).getByRole('link', { name: 'Powered by Cloud on Better Stack' })
  expect(credit.getAttribute('href')).toBe('https://betterstack.com/cloud')
  const controls = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== 'more')
  expect(controls.map((entry) => entry.label)).toEqual(expect.arrayContaining(['Stats', 'How to play']))
  for (const [label, close] of [['How to play', 'Got it'], ['Stats', 'Close']]) {
    const trigger = screen.getByRole('button', { name: label })
    trigger.focus()
    await act(async () => {
      const result = await agent.act({ steps: [{ ref: label, action: 'press' }] })
      expect(result.ok, result.error?.message).toBe(true)
    })
    const dialog = await screen.findByRole('dialog', { hidden: true })
    await userEvent.click(within(dialog).getByRole('button', { name: close, hidden: true }))
    await waitFor(() => expect(document.activeElement).toBe(trigger))
  }
})
