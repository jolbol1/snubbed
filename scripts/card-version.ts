import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

// Share crawlers and managed edge caches can outlive the origin's cache TTL.
const hash = createHash('sha256')
for (const file of ['src/server/card.server.ts', 'src/game/rules.ts', 'src/assets/oscar.webp',
  'src/assets/globe.webp', 'src/assets/emmy.webp', 'package-lock.json']) {
  hash.update(readFileSync(file))
}
export const cardVersion = hash.digest('hex').slice(0, 12)
