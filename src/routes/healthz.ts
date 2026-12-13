import { createFileRoute } from '@tanstack/react-router'
import { checkDatabase } from '../server/attempts.server'
import { publicPuzzle } from '../server/puzzles.server'

export const Route = createFileRoute('/healthz')({
  server: {
    handlers: {
      GET: async () => {
        const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }
        try {
          const puzzle = publicPuzzle(new Date().toISOString().slice(0, 10))
          if (!puzzle.rows.length) throw new Error('Missing ballot')
          await checkDatabase()
          return new Response('Snubbed ready', { headers })
        } catch {
          return new Response('Unavailable', { status: 503, headers })
        }
      },
    },
  },
})
