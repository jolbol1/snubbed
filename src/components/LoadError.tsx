import { useQueryErrorResetBoundary } from '@tanstack/react-query'
import { useRouter, type ErrorComponentProps } from '@tanstack/react-router'
import { Button } from '@ui-sdk/react/button'

export function LoadError({ reset, error }: ErrorComponentProps) {
  const staleChunk = error instanceof Error && /dynamically imported module|loading chunk|module script|Importing a module script failed/i.test(error.message)
  const router = useRouter()
  const queries = useQueryErrorResetBoundary()
  const retry = () => {
    if (staleChunk) {
      window.location.reload()
      return
    }
    queries.reset()
    reset()
    router.invalidate()
  }
  return (
    <main className="message">
      <h1>Technical difficulties</h1>
      <p>{staleChunk ? 'Reload to get the latest version. Your saved games will stay on this device.' : 'That didn’t load. Check your connection and try again.'}</p>
      <p>
        <Button className="btn btn-main" onClick={retry}>
          {staleChunk ? 'Reload game' : 'Try again'}
        </Button>
      </p>
    </main>
  )
}
