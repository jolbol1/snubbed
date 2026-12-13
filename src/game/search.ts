import { rankItem, rankings } from '@tanstack/match-sorter-utils'

/** Lower case, with accents and punctuation gone, so "Schindler’s List" and "schindlers list" match. */
export const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’‘`.*]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

/** How well a folded name matches a folded query: higher is better, 0 is not at all. */
export function matchScore(name: string, query: string) {
  if (!query) return 0
  const { passed, rank } = rankItem(name, query, { threshold: rankings.CONTAINS })
  if (passed) return rank
  // "walle" for "WALL-E", "911" for "9-1-1".
  const squashed = query.replaceAll(' ', '')
  if (squashed.length > 2 && name.replaceAll(' ', '').includes(squashed)) return 1
  // "samuel jackson" for "Samuel L. Jackson".
  const words = ` ${name}`
  return query.includes(' ') && query.split(' ').every((word) => words.includes(` ${word}`)) ? 1 : 0
}
