import { existsSync, readdirSync, realpathSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export function prune(base, expected, previous, now = Date.now()) {
  base = realpathSync(base)
  previous = realpathSync(previous)
  const current = realpathSync(base + '/current')
  if (current !== realpathSync(expected)) throw new Error('Release changed during activation')
  const day = 86400000
  const archived = readdirSync(base + '/releases', { withFileTypes: true })
    .filter(d => d.isDirectory() && /^\d{8}-\d{2,6}$/.test(d.name))
    .map(d => join(base, 'releases', d.name))
    .filter(dir => dir !== current && dir !== previous && existsSync(dir + '/dist/client/assets'))
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)
  // Keep at least three known releases and give every new release a day of grace.
  for (const dir of archived.slice(1)) {
    if (now - statSync(dir).mtimeMs > day) rmSync(dir, { recursive: true })
  }
  const assets = base + '/static/assets'
  for (const file of readdirSync(assets, { withFileTypes: true })) {
    if (!file.isFile() || !/^[\w.-]+-[\w-]{8}\.[\w]+$/.test(file.name)) continue
    const path = join(assets, file.name)
    if (now - statSync(path).ctimeMs < 30 * day) continue
    if (![current, previous].some(dir => existsSync(join(dir, 'dist/client/assets', file.name)))) rmSync(path)
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) prune('/opt/snubbed', process.argv[2], process.argv[3])
