import { randomUUID } from 'node:crypto'
import { writeFileSync, renameSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// Stage every file before replacing any of them. Rename on the same filesystem.
export function publishFiles(entries) {
  const staged = []
  try {
    for (const [file, contents] of entries) {
      const path = typeof file === 'string' ? file : fileURLToPath(file)
      const tmp = path + '.' + randomUUID() + '.tmp'
      staged.push([tmp, path])
      writeFileSync(tmp, contents, { flag: 'wx', flush: true })
    }
    for (const [tmp, path] of staged) renameSync(tmp, path)
  } finally {
    for (const [tmp] of staged) rmSync(tmp, { force: true })
  }
}
