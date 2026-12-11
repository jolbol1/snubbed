import '@fontsource-variable/jost'
import type { QueryClient } from '@tanstack/react-query'
import { HeadContent, Link, Outlet, Scripts, createRootRouteWithContext } from '@tanstack/react-router'
import { Theatre } from '../components/Theatre'
import appCss from '../styles.css?url'

const description = 'A new awards category every day. Name every nominee, then call the winner.'

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
      { name: 'theme-color', content: '#3c0a19' },
      { title: 'Snubbed, the daily nominee game' },
      { name: 'description', content: description },
      { property: 'og:title', content: 'Snubbed' },
      { property: 'og:description', content: description },
    ],
    links: [
      { rel: 'stylesheet', href: appCss },
      { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' },
    ],
  }),
  component: () => (
    <Theatre>
      <Outlet />
    </Theatre>
  ),
  notFoundComponent: () => <Problem title="Wrong theatre" text="There’s nothing showing at this address." />,
  errorComponent: () => <Problem title="Technical difficulties" text="We couldn’t load this one. It may not have aired yet." />,
  shellComponent: RootDocument,
})

function Problem({ title, text }: { title: string; text: string }) {
  return (
    <main className="stage stage-page">
      <h1>{title}</h1>
      <p>{text}</p>
      <p>
        <Link className="btn btn-main" to="/">
          Go to tonight’s game
        </Link>
      </p>
    </main>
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
