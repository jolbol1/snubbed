import { createServerEntry, createStartHandler, defaultStreamHandler } from '@tanstack/react-start/server'
import * as api from './server/api'

const handle = createStartHandler(defaultStreamHandler)
const functions = new Set(Object.values(api).map(fn => fn.url))

// Start serializes these inputs as a tree of scalar, array and object nodes.
// The game accepts no references, class instances or deserializer plugins.
function plainNode(value: unknown, ids: Set<number>, depth = 0): boolean {
  if (!value || typeof value !== 'object' || depth > 8) return false
  const node = value as { t: number; i: number; o: number; s?: unknown; a?: unknown[]; p?: { k: unknown[]; v: unknown[] } }
  if (node.t === 0) return typeof node.s === 'number'
  if (node.t === 1) return typeof node.s === 'string'
  if (node.t === 2) return typeof node.s === 'number' && [0, 1, 2, 3].includes(node.s)
  if (!Number.isInteger(node.i) || node.i < 0 || node.i > 16384 || ids.has(node.i) || node.o !== 0) return false
  ids.add(node.i)
  if (node.t === 9) return Array.isArray(node.a) && node.a.every(item => plainNode(item, ids, depth + 1))
  const props = node.p
  return node.t === 10 && !!props && Array.isArray(props.k) && Array.isArray(props.v)
    && props.k.length === props.v.length && props.k.every(key => typeof key === 'string')
    && props.v.every(item => plainNode(item, ids, depth + 1))
}

// All of this app's RPC inputs use Start's plain object envelope. Reject
// malformed wire input before the framework logs a deserialization exception.
async function validEnvelope(request: Request, url: URL) {
  if (request.headers.get('x-tsr-serverfn') !== 'true') return false
  try {
    const get = request.method === 'GET'
    const raw = get ? url.searchParams.get('payload') : await request.clone().text()
    if (!raw) return true
    if (raw.length > 16384 || (!get && !request.headers.get('content-type')?.includes('application/json'))) return false
    const value = JSON.parse(raw)
    return value?.t?.t === 10 && Number.isInteger(value.f) && Array.isArray(value.m)
      && value.m.length === 0 && plainNode(value.t, new Set())
  } catch {
    return false
  }
}

export default createServerEntry({
  async fetch(request, options) {
    const url = new URL(request.url)
    if (import.meta.env.PROD && url.pathname.startsWith('/_serverFn/')) {
      if (!functions.has(url.pathname)) return new Response('Not found', { status: 404 })
      if (!await validEnvelope(request, url)) return new Response('Invalid request', { status: 400 })
    }
    return handle(request, options)
  },
})
