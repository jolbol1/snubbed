import { randomUUID } from 'node:crypto'
import { linkSync, lstatSync, writeFileSync, renameSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// Publish the single reader-facing bundle last. A normal error restores
// the preceding metadata files too. They must be safe prefixes after a crash.
export function publishFiles(entries, replace = renameSync) {
  const staged = []
  try {
    for (const [file, contents] of entries) {
      const path = typeof file === 'string' ? file : fileURLToPath(file)
      const tmp = path + '.' + randomUUID() + '.tmp'
      const prior = lstatSync(path, { throwIfNoEntry: false })
      if (prior && !prior.isFile()) throw new Error('Expected a regular file: ' + path)
      const row = { path, tmp, backup: prior && tmp + '.bak' }
      staged.push(row)
      writeFileSync(tmp, contents, { flag: 'wx', flush: true })
      if (row.backup) linkSync(path, row.backup)
    }
    for (const row of staged) {
      replace(row.tmp, row.path)
      row.published = true
    }
  } catch (error) {
    for (const row of staged.reverse()) {
      if (!row.published) continue
      if (row.backup) {
        const backup = row.backup
        row.backup = undefined
        renameSync(backup, row.path)
      } else rmSync(row.path)
    }
    throw error
  } finally {
    for (const row of staged) {
      rmSync(row.tmp, { force: true })
      if (row.backup) rmSync(row.backup, { force: true })
    }
  }
}
