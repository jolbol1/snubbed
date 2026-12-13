import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/og/$card')({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const { cardResponse } = await import('../server/card.server')
        return cardResponse(params.card)
      },
    },
  },
})
