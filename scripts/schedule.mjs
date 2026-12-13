import { createHash } from 'node:crypto'

const digest = (value) => createHash('sha256').update(value).digest('hex')
export const ballotKey = (p) => digest(JSON.stringify([
  p.id, p.type, p.medium, ...p.nominees.map(n => [n.id, n.winner, n.hints?.map(([key]) => key).sort()]),
])).slice(0, 24)
export const tieBreak = (id, name) => digest(id + ':' + name)

export function schedule(puzzles, locked, previous) {
  const byId = new Map(puzzles.map((p) => [p.id, p]))
  const order = locked.map(([id]) => id)
  if (!order.length || new Set(order).size !== order.length || byId.size !== puzzles.length) throw new Error('Invalid schedule or duplicate puzzle')
  // Only this exact pre-lock release can migrate the nine unpublished dates at the end of the schedule.
  const legacy = digest(JSON.stringify(previous)) === '74750c80aeca77f302390abb07892bb7dcdf8b30ebe94928c9479eb4e3f267a2'
  if (previous.some((id, i) => id !== order[i] && !(legacy && i >= 1861))) {
    throw new Error('The local schedule differs from the release lock. Nothing was saved.')
  }
  for (const [id, key] of locked) {
    const p = byId.get(id)
    if (!p || key !== ballotKey(p)) throw new Error(`Missing or changed ballot: ${id}. Nothing was saved.`)
  }

  const left = new Map(byId)
  for (const id of order) left.delete(id)
  const category = (p) => p.show + '/' + p.category
  const recent = (n) => order.slice(-n).map((id) => byId.get(id))
  const titles = new Map(puzzles.map((p) => [p, p.nominees.map((n) => (n.work || n.name).normalize('NFD').toLowerCase().replace(/[^a-z0-9]+/g, ''))]))
  const indices = new Map(puzzles.map((p) => [p, { names: new Set(p.nominees.map((n) => n.id)), films: new Set(titles.get(p)) }]))
  function overlaps(a, b) {
    const { names, films } = indices.get(b)
    let count = 0
    return a.nominees.some((n, i) => (names.has(n.id) || films.has(titles.get(a)[i])) && ++count === 2)
  }
  let seed = 20261201
  const era = (p) => (p.year >= 2006 ? 0 : p.year >= 1994 ? 1 : 2)
  const headline = (p) => p.type === 'actor' || p.type === 'director' || /Picture|Drama Film/.test(p.category)
  const week = [
    (p) => era(p) === 2,
    (p) => p.show === 'oscars' && headline(p) && era(p) === 0,
    (p) => p.show === 'emmys' && era(p) === 0,
    (p) => p.show === 'globes' && era(p) === 0,
    (p) => p.show === 'oscars' && !headline(p) && era(p) < 2,
    (p) => p.show === 'globes' && p.type === 'work' && era(p) < 2,
    (p) => (p.show === 'emmys' && era(p) === 1) || (p.show === 'oscars' && p.category === 'Best Picture'),
  ]
  while (left.size) {
    const used = new Set(recent(6).map(category))
    for (const id of order.slice(0, Math.max(0, 7 - left.size))) used.add(category(byId.get(id)))
    const eligible = [...left.values()].filter((p) => !used.has(category(p)))
    if (!eligible.length) throw new Error('The new ballots cannot be spaced a week apart in this order. Nothing was saved.')
    const seen = recent(21)
    const fresh = eligible.filter((p) => seen.every((a) => !overlaps(a, p)))
    const preferred = fresh.filter(week[(2 + order.length) % 7])
    const pool = preferred.length ? preferred : fresh.length ? fresh : eligible
    seed = (seed * 16807) % 2147483647
    const p = pool[Math.floor((seed / 2147483647) * pool.length)]
    order.push(p.id)
    left.delete(p.id)
  }
  return order.map((id) => [id, ballotKey(byId.get(id))])
}
