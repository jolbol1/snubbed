import { createFileRoute } from '@tanstack/react-router'
import { LAUNCH, addDays } from '../game/rules'
import { origin, puzzlePath } from '../seo'

export const Route = createFileRoute('/sitemap.xml')({
  server: {
    handlers: {
      GET: () => {
        const today = new Date().toISOString().slice(0, 10)
        const paths = ['/', '/archive']
        for (let day = LAUNCH; day <= today; day = addDays(day, 1)) paths.push(puzzlePath(day))
        const entries = paths.map(path => `<url><loc>${origin}${path}</loc></url>`).join('\n')
        return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>`, {
          headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=300' },
        })
      },
    },
  },
})
