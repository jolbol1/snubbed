import { randomUUID } from 'node:crypto'
import { channel } from 'node:diagnostics_channel'
import { setResponseStatus } from '@tanstack/react-start/server'
import { InvalidInput } from './validation'

const events = channel('snubbed.operation')

// Validators run before the handler, including when an input is rejected.
export function validate<I, T>(name: string, parse: (input: I) => T) {
  return (input: I) => {
    try {
      return parse(input)
    } catch (error) {
      return operation<never>(name, () => { throw error })
    }
  }
}

// Start can serialize thrown errors into successful HTTP responses.
export async function operation<T>(name: string, run: () => T | Promise<T>): Promise<T> {
  const start = performance.now()
  events.publish({ name })
  let incident: string | undefined
  try {
    return await run()
  } catch (error) {
    if (error instanceof InvalidInput) {
      setResponseStatus(400)
      throw new Error('Invalid request')
    }
    incident = randomUUID()
    const code = (error as { errcode?: number } | null)?.errcode
    console.warn(JSON.stringify({ operation: name, incident, sqlite: Number.isInteger(code) ? code : undefined }))
    setResponseStatus(500)
    throw new Error('Game unavailable. Reference ' + incident)
  } finally {
    events.publish({ name, ms: performance.now() - start, failed: !!incident, incident })
  }
}
