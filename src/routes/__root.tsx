import display from '@fontsource-variable/newsreader/files/newsreader-latin-standard-normal.woff2?url'
import body from '@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2?url'
import type { QueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { recordVisit } from '../server/api'
import { HeadContent, Outlet, Scripts, createRootRouteWithContext } from '@tanstack/react-router'
import { Problem } from '../components/Problem'
import { Theatre } from '../components/Theatre'
import appCss from '../styles.css?url'

const description = 'A new awards category every day. Name every nominee, then call the winner.'

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
      { name: 'theme-color', content: '#f8f6ef' },
      { title: 'Snubbed, the daily nominee game' },
      { name: 'description', content: description },
      { name: 'apple-mobile-web-app-title', content: 'Snubbed' },
      { property: 'og:title', content: 'Snubbed' },
      { property: 'og:description', content: description },
    ],
    links: [
      { rel: 'preload', href: display, as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' },
      { rel: 'preload', href: body, as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' },
      { rel: 'stylesheet', href: appCss },
      { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' },
      { rel: 'apple-touch-icon', href: '/icon-180.png' },
      { rel: 'manifest', href: '/manifest.webmanifest' },
    ],
  }),
  component: Root,
  notFoundComponent: () => <Problem title="Wrong theatre" text="There’s nothing showing at this address." />,
  shellComponent: RootDocument,
})

function Root() {
  useEffect(() => {
    if (import.meta.env.PROD) void recordVisit().catch(() => {})
  }, [])
  return (
    <Theatre>
      <Outlet />
    </Theatre>
  )
}

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  )
}
