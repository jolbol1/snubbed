import { useQueryErrorResetBoundary } from '@tanstack/react-query'
import { useRouter, type ErrorComponentProps } from '@tanstack/react-router'
import { Button } from '@ui-sdk/react/button'

export function LoadError({ reset }: ErrorComponentProps) {
  const router = useRouter()
  const queries = useQueryErrorResetBoundary()
  const retry = () => {
    queries.reset()
    reset()
    router.invalidate()
  }
  return (
    <main className="stage stage-page">
      <h1>Technical difficulties</h1>
      <p>That didn’t load. Check your connection and try again.</p>
      <p>
        <Button className="btn btn-main" onClick={retry}>
          Try again
        </Button>
      </p>
    </main>
  )
}
