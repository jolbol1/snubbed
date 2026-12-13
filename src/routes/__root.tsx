import display from '@fontsource-variable/newsreader/files/newsreader-latin-standard-normal.woff2?url'
import body from '@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2?url'
import type { QueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { startVisit } from '../game/visits'
import { HeadContent, Outlet, Scripts, createRootRouteWithContext } from '@tanstack/react-router'
import { Problem } from '../components/Problem'
import { Theatre } from '../components/Theatre'
import appCss from '../styles.css?url'

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
      { name: 'theme-color', content: '#f8f6ef' },
      { title: 'Page not found | Snubbed' },
      { name: 'robots', content: 'noindex' },
      { name: 'apple-mobile-web-app-title', content: 'Snubbed' },
    ],
    links: [
      { rel: 'preload', href: display, as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' },
      { rel: 'preload', href: body, as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' },
      { rel: 'stylesheet', href: appCss },
      { rel: 'icon', href: '/favicon.ico', sizes: '16x16 32x32 48x48' },
      { rel: 'icon', href: '/icon-96.png', type: 'image/png', sizes: '96x96' },
      { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml', sizes: 'any' },
      { rel: 'apple-touch-icon', href: '/icon-180.png', sizes: '180x180' },
      { rel: 'manifest', href: '/manifest.webmanifest' },
    ],
  }),
  component: Root,
  notFoundComponent: () => <Problem title="Wrong theatre" text="There’s nothing showing at this address." />,
  shellComponent: RootDocument,
})

function Root() {
  useEffect(() => {
    if (!import.meta.env.PROD) return
    let lastDay = ''
    let timer: number
    const check = () => {
      clearTimeout(timer)
      const now = new Date()
      const day = now.toISOString().slice(0, 10)
      if (!document.hidden && day !== lastDay) {
        lastDay = day
        void startVisit()
      }
      timer = window.setTimeout(check, now.setUTCHours(24, 0, 0, 0) - Date.now() + 50)
    }
    check()
    document.addEventListener('visibilitychange', check)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', check)
    }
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
