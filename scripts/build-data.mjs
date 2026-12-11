import fs from 'node:fs'
import * as cheerio from 'cheerio'
import { page, qids, sparql, text } from './wiki.mjs'

const OUT = new URL('../src/data/', import.meta.url).pathname
const FIRST_YEAR = 1980
const LAST_YEAR = 2026

const norm = (s) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').trim()
const slug = (s) => norm(s).replace(/ /g, '-')
const ordinalYear = { oscars: 1928, globes: 1943, emmys: 1948 }

const OSCARS = [
  ['BEST PICTURE', 'Best Picture', 'work'],
  ['DIRECTING', 'Best Director', 'director'],
  ['ACTOR IN A LEADING ROLE', 'Best Actor', 'actor'],
  ['ACTRESS IN A LEADING ROLE', 'Best Actress', 'actor'],
  ['ACTOR IN A SUPPORTING ROLE', 'Best Supporting Actor', 'actor'],
  ['ACTRESS IN A SUPPORTING ROLE', 'Best Supporting Actress', 'actor'],
  ['WRITING (Original Screenplay)', 'Best Original Screenplay', 'work'],
  ['WRITING (Adapted Screenplay)', 'Best Adapted Screenplay', 'work'],
  ['ANIMATED FEATURE FILM', 'Best Animated Feature', 'work'],
  ['INTERNATIONAL FEATURE FILM', 'Best International Feature', 'work'],
  ['MUSIC (Original Song)', 'Best Original Song', 'song'],
  ['CINEMATOGRAPHY', 'Best Cinematography', 'work'],
  ['VISUAL EFFECTS', 'Best Visual Effects', 'work'],
]
const G = 'Golden Globe Award for '
const E = 'Primetime Emmy Award for Outstanding '
const PAGES = [
  ['globes', G + 'Best Motion Picture – Drama', 'Best Drama Film', 'work', 'film'],
  ['globes', G + 'Best Motion Picture – Musical or Comedy', 'Best Musical or Comedy Film', 'work', 'film'],
  ['globes', G + 'Best Director', 'Best Director', 'director', 'film'],
  ['globes', G + 'Best Screenplay', 'Best Screenplay', 'work', 'film'],
  ['globes', G + 'Best Actor in a Motion Picture – Drama', 'Best Actor, Drama Film', 'actor', 'film'],
  ['globes', G + 'Best Actress in a Motion Picture – Drama', 'Best Actress, Drama Film', 'actor', 'film'],
  ['globes', G + 'Best Actor in a Motion Picture – Musical or Comedy', 'Best Actor, Musical or Comedy Film', 'actor', 'film'],
  ['globes', G + 'Best Actress in a Motion Picture – Musical or Comedy', 'Best Actress, Musical or Comedy Film', 'actor', 'film'],
  ['globes', G + 'Best Supporting Actor – Motion Picture', 'Best Supporting Actor', 'actor', 'film'],
  ['globes', G + 'Best Supporting Actress – Motion Picture', 'Best Supporting Actress', 'actor', 'film'],
  ['globes', G + 'Best Animated Feature Film', 'Best Animated Film', 'work', 'film'],
  ['globes', G + 'Best Television Series – Drama', 'Best Drama Series', 'work', 'tv'],
  ['globes', G + 'Best Television Series – Musical or Comedy', 'Best Comedy Series', 'work', 'tv'],
  ['globes', G + 'Best Actor – Television Series Drama', 'Best Actor, Drama Series', 'actor', 'tv'],
  ['globes', G + 'Best Actress – Television Series Drama', 'Best Actress, Drama Series', 'actor', 'tv'],
  ['globes', G + 'Best Actor – Television Series Musical or Comedy', 'Best Actor, Comedy Series', 'actor', 'tv'],
  ['globes', G + 'Best Actress – Television Series Musical or Comedy', 'Best Actress, Comedy Series', 'actor', 'tv'],
  ['emmys', E + 'Drama Series', 'Drama Series', 'work', 'tv'],
  ['emmys', E + 'Comedy Series', 'Comedy Series', 'work', 'tv'],
  ['emmys', E + 'Limited or Anthology Series', 'Limited Series', 'work', 'tv'],
  ['emmys', E + 'Reality Competition Program', 'Reality Competition', 'work', 'tv'],
  ['emmys', E + 'Talk Series', 'Talk Series', 'work', 'tv'],
  ['emmys', E + 'Lead Actor in a Drama Series', 'Lead Actor, Drama', 'actor', 'tv'],
  ['emmys', E + 'Lead Actress in a Drama Series', 'Lead Actress, Drama', 'actor', 'tv'],
  ['emmys', E + 'Lead Actor in a Comedy Series', 'Lead Actor, Comedy', 'actor', 'tv'],
  ['emmys', E + 'Lead Actress in a Comedy Series', 'Lead Actress, Comedy', 'actor', 'tv'],
  ['emmys', E + 'Supporting Actor in a Drama Series', 'Supporting Actor, Drama', 'actor', 'tv'],
  ['emmys', E + 'Supporting Actress in a Drama Series', 'Supporting Actress, Drama', 'actor', 'tv'],
  ['emmys', E + 'Supporting Actor in a Comedy Series', 'Supporting Actor, Comedy', 'actor', 'tv'],
  ['emmys', E + 'Supporting Actress in a Comedy Series', 'Supporting Actress, Comedy', 'actor', 'tv'],
  ['emmys', E + 'Lead Actor in a Limited or Anthology Series or Movie', 'Lead Actor, Limited Series', 'actor', 'tv'],
  ['emmys', E + 'Lead Actress in a Limited or Anthology Series or Movie', 'Lead Actress, Limited Series', 'actor', 'tv'],
]

// One record per nomination: { show, category, type, medium, nth, year, name, work, role, network, winner, wikiTitle, imdb }
const noms = []
const filmNoms = new Map()
const titleNoms = new Map()

async function loadOscars() {
  const tsv = await text('https://raw.githubusercontent.com/DLu/oscar_data/main/oscars.csv')
  const [head, ...lines] = tsv.trim().split(/\r?\n/)
  const cols = head.split('\t')
  const rows = lines.map((l) => (() => { const v = l.split('\t'); return Object.fromEntries(cols.map((c, i) => [c, v[i] ?? ''])) })())
  for (const r of rows) {
    if (r.Class === 'SciTech') continue
    for (const id of new Set(r.FilmId.split('|').filter(Boolean))) {
      const key = `${r.Ceremony}:${id}`
      filmNoms.set(key, (filmNoms.get(key) ?? 0) + 1)
    }
    for (const title of new Set(r.Film.split('|').filter(Boolean))) {
      const key = `${norm(title)}:${r.Ceremony}`
      titleNoms.set(key, (titleNoms.get(key) ?? 0) + 1)
    }
  }
  for (const [canon, category, type] of OSCARS) {
    for (const r of rows.filter((x) => x.CanonicalCategory === canon)) {
      const film = r.Film.split('|')[0]
      const imdb = r.FilmId.split('|')[0]
      const song = r.Detail.split('|')[0]
      const name = type === 'work' ? film : type === 'song' ? song : r.Nominees.split('|')[0] || r.Name
      if (!name) continue
      noms.push({
        show: 'oscars', category, type, medium: 'film', nth: +r.Ceremony, year: 1928 + +r.Ceremony, name,
        work: film, works: r.Film, role: type === 'actor' ? r.Detail.split('|')[0] : '', imdb, network: '',
        people: r.Nominees.split('|').length, country: canon === 'INTERNATIONAL FEATURE FILM' ? r.Name : '', winner: r.Winner === 'True', filmNoms: filmNoms.get(`${r.Ceremony}:${imdb}`) ?? 0,
      })
    }
  }
}

function grid($, table) {
  const out = []
  $(table).find('tr').each((y, tr) => {
    out[y] ??= []
    const rowStyle = ($(tr).attr('style') ?? '') + ($(tr).attr('bgcolor') ?? '')
    let x = 0
    $(tr).children('th,td').each((_, cell) => {
      while (out[y][x]) x++
      const rs = Math.min(parseInt($(cell).attr('rowspan')) || 1, 40)
      const cs = parseInt($(cell).attr('colspan')) || 1
      for (let dy = 0; dy < rs; dy++) {
        out[y + dy] ??= []
        for (let dx = 0; dx < cs; dx++) out[y + dy][x + dx] = { cell, own: dy === 0, cs, rowStyle: dy === 0 ? rowStyle : '' }
      }
      x += cs
    })
  })
  return out
}

const clean = (s) =>
  s.replace(/\[[^\]]*\]/g, ' ').replace(/[†‡§*]/g, '').replace(/\s+/g, ' ').trim()

function cellText($, cell) {
  const c = $(cell).clone()
  c.find('sup, small, style, .sortkey, [style*="display:none"], [style*="display: none"]').remove()
  c.find('br').replaceWith(' ')
  return clean(c.text()).replace(/\s*\((season|series) [^)]*\)/i, '').replace(/^["“](.*)["”]$/, '$1').trim()
}
const cellLink = ($, cell) => {
  const a = $(cell).find('a[href^="/wiki/"]').filter((_, el) => !/^\/wiki\/(File|Category|Help):/.test($(el).attr('href'))).first()
  return a.length ? decodeURIComponent(a.attr('href').slice(6).split('#')[0]).replace(/_/g, ' ') : ''
}

async function loadPage([show, title, category, type, medium]) {
  const p = await page(title)
  const $ = cheerio.load(p.html)
  $('table.wikitable').each((_, table) => {
    const g = grid($, table)
    const header = (g.find((r) => r?.length > 1 && /^year/i.test(cellText($, r[0]?.cell))) ?? []).map((c) => cellText($, c.cell).toLowerCase())
    if (!header.length || !/^year/.test(header[0])) return
    const col = (re) => header.findIndex((h, i) => i > 0 && re.test(h))
    const workCol = col(/^(film|program|show|series|title)/)
    const nameCol = type === 'work' ? workCol : col(/^(actor|actress|name|performer|director)/)
    const roleCol = col(/^role/)
    const netCol = col(/^network/)
    if (nameCol < 0 || workCol < 0) return
    for (const row of g) {
      const yearCell = row?.[0]
      const main = row?.[nameCol]
      if (!yearCell || !main || main.cell === yearCell.cell || main.cs > 1 || /^year/i.test(cellText($, yearCell.cell))) continue
      if (!main.own && type !== 'work') continue
      const yearHtml = $(yearCell.cell).html() ?? ''
      const nth = +(yearHtml.match(/(\d+)(?:st|nd|rd|th)[_ ](?:Annual[_ ])?(?:Golden|Primetime)/)?.[1] ?? $(yearCell.cell).text().match(/\((\d+)(?:st|nd|rd|th)\)/)?.[1] ?? 0)
      if (!nth) continue
      const name = cellText($, main.cell)
      if (!name || $(main.cell).is('th') && /^(year|film|actor)/i.test(name)) continue
      const style = main.rowStyle + ($(main.cell).attr('style') ?? '')
      const bg = /background|#[0-9a-f]{3,6}/i.test(style) && !/background(-color)?:\s*(#fff|white|none|transparent)/i.test(style)
      const winner = bg || $(main.cell).find('b').length > 0
      const workCell = row[workCol]?.cell
      noms.push({
        show, category, type, medium, nth, year: ordinalYear[show] + nth, name,
        work: cellText($, workCell), role: roleCol > 0 && row[roleCol] ? cellText($, row[roleCol].cell) : '',
        network: netCol > 0 && row[netCol] ? cellText($, row[netCol].cell) : '',
        wikiTitle: cellLink($, workCell), winner, bold: $(main.cell).find('b').length > 0, bg,
      })
    }
  })
}

await loadOscars()
for (const p of PAGES) await loadPage(p)

const titleOf = new Map()
for (const n of noms) if (n.wikiTitle) titleOf.set(n.show + norm(n.work), titleOf.get(n.show + norm(n.work)) ?? n.wikiTitle)
for (const n of noms) if (!n.wikiTitle && !n.imdb) n.wikiTitle = titleOf.get(n.show + norm(n.work)) ?? ''

const groups = new Map()
for (const n of noms) {
  const key = `${n.show}|${n.category}|${n.nth}`
  if (!groups.has(key)) groups.set(key, [])
  groups.get(key).push(n)
}

const rejected = {}
const reject = (why, key) => ((rejected[why] ??= []).push(key), false)
const valid = [...groups.entries()].filter(([key, list]) => {
  const { year } = list[0]
  if (year < FIRST_YEAR || year > LAST_YEAR) return false
  if (list.length < 5 || list.length > 8) return reject('size', `${key}:${list.length}`)
  if (new Set(list.map((n) => norm(n.name))).size !== list.length) return reject('duplicate nominee', key)
  let winners = list.filter((n) => n.winner)
  if (winners.length !== 1) winners = list.filter((n) => n.bold)
  if (winners.length !== 1) return reject('winners', `${key}:${winners.length}`)
  for (const n of list) n.winner = n === winners[0]
  if (list[0].type === 'director' && list.some((n) => n.people > 1)) return reject('shared nomination', key)
  if (list.some((n) => !n.work || n.name.length > 70)) return reject('messy', key)
  return true
})

const used = valid.flatMap(([, l]) => l)
const qidByTitle = await qids([...new Set(used.map((n) => n.wikiTitle).filter(Boolean))])
const imdbs = [...new Set([...filmNoms.keys()].filter((k) => +k.split(':')[0] >= 52).map((k) => k.split(':')[1]))]
const qidByImdb = {}
for (let i = 0; i < imdbs.length; i += 300) {
  const rows = await sparql(`SELECT ?item ?id WHERE { VALUES ?id { ${imdbs.slice(i, i + 300).map((x) => `"${x}"`).join(' ')} } ?item wdt:P345 ?id }`)
  for (const r of rows) qidByImdb[r.id.value] = r.item.value.split('/').pop()
}
for (const n of used) n.qid = qidByImdb[n.imdb] ?? qidByTitle[n.wikiTitle] ?? ''
const oscarNods = new Map()
for (const [key, count] of filmNoms) {
  const q = qidByImdb[key.split(':')[1]]
  if (q) oscarNods.set(q, Math.max(count, oscarNods.get(q) ?? 0))
}
for (const n of used) if (n.show === 'globes' && n.medium === 'film' && n.year <= 2026) n.oscarNods = Math.max(oscarNods.get(n.qid) ?? 0, ...[n.nth + 14, n.nth + 15, n.nth + 16].map((c) => titleNoms.get(`${norm(n.work)}:${c}`) ?? 0))
const tvTitles = used.filter((n) => n.medium === 'tv').map((n) => n.work + ' (TV series)')
const tvQids = await qids([...new Set(tvTitles)])
const kinds = {}
const everyQ = [...new Set([...used.map((n) => n.qid), ...Object.values(tvQids)].filter(Boolean))]
for (let i = 0; i < everyQ.length; i += 300) {
  for (const r of await sparql(`SELECT ?item ?label WHERE { VALUES ?item { ${everyQ.slice(i, i + 300).map((q) => 'wd:' + q).join(' ')} } ?item wdt:P31 ?k . ?k rdfs:label ?label FILTER(LANG(?label)="en") }`))
    (kinds[r.item.value.split('/').pop()] ??= []).push(r.label.value)
}
const isKind = (q, medium) => (kinds[q] ?? []).some((k) => (medium === 'tv' ? /television|series|sitcom|program|show|special/i : /film|movie/i).test(k))
for (const n of used) {
  if (isKind(n.qid, n.medium)) continue
  const alt = tvQids[n.work + ' (TV series)']
  n.qid = n.medium === 'tv' && isKind(alt, 'tv') ? alt : ''
}
const allQ = [...new Set(used.map((n) => n.qid).filter(Boolean))]
const facts = {}
const diedIn = new Map()
for (const [prop, key] of [['P57', 'director'], ['P136', 'genre'], ['P161', 'cast'], ['P170', 'creator']]) {
  for (let i = 0; i < allQ.length; i += 200) {
    const rows = await sparql(
      `SELECT ?item ?label ?ord ?died WHERE { VALUES ?item { ${allQ.slice(i, i + 200).map((q) => 'wd:' + q).join(' ')} } ?item p:${prop} ?st . ?st ps:${prop} ?v . OPTIONAL { ?st pq:P1545 ?ord } ${key === 'cast' ? 'FILTER EXISTS { VALUES ?job { wd:Q33999 wd:Q10800557 wd:Q10798782 wd:Q2405480 wd:Q2259451 } ?v wdt:P106 ?job } FILTER NOT EXISTS { ?v wdt:P106 wd:Q82955 . ?v wdt:P570 ?died FILTER(YEAR(?died) < 1970) }' : ''} OPTIONAL { ?v wdt:P570 ?died } ?v rdfs:label ?label FILTER(LANG(?label)="en") }`,
    )
    for (const r of rows) {
      const q = r.item.value.split('/').pop()
      const list = ((facts[q] ??= {})[key] ??= [])
      if (!list.some((x) => x[0] === r.label.value)) list.push([r.label.value, +(r.ord?.value ?? 999)]), key === 'cast' && r.died && diedIn.set(r.label.value, +r.died.value.slice(0, 4))
    }
  }
}
for (const f of Object.values(facts)) for (const k in f) f[k] = f[k].sort((a, b) => a[1] - b[1]).map((x) => x[0])

const genreOf = (f) => {
  const list = (f?.genre ?? []).map((g) => g.replace(/ (film|television series|television program|TV series|fiction film|series|television)$/i, '').toLowerCase())
  const dull = /^(based on|film$|feature|live-action|television$|lgbt|independent|3d|adaptation|literary|flashback|melodrama$|serial)/
  return [...new Set(list.filter((g) => !dull.test(g)))].slice(0, 2).join(', ')
}

fs.mkdirSync(OUT, { recursive: true })
const people = new Map()
const works = new Map()
const songs = new Map()
for (const n of noms) {
  const pool = n.type === 'song' ? songs : n.type === 'work' ? works : people
  const id = slug(n.name)
  if (id && n.name.length < 70 && !pool.has(id)) pool.set(id, n.name)
}
// Every year a name was nominated, by show and category, for the near-miss messages.
const history = {}
for (const n of noms) {
  const byName = (history[`${n.show}|${n.category}`] ??= {})
  const list = (byName[slug(n.name)] ??= [])
  if (!list.includes(n.year)) list.push(n.year)
}

const initials = (s) => s.split(/\s+/).map((w) => w[0]).filter((c) => /[\p{L}\p{N}]/u.test(c)).join('. ') + '.'
const letters = (s) => s.split(' ').map((w) => w.replace(/[\p{L}\p{N}]/gu, (c, i) => (i === 0 || (i === 1 && !/[\p{L}\p{N}]/u.test(w[0])) ? c : '_'))).join(' ')
const same = (a, b) => norm(a) === norm(b)

const coNominees = new Map()
for (const n of noms) {
  if (n.type !== 'actor') continue
  const key = n.medium + norm(n.work)
  if (!coNominees.has(key)) coNominees.set(key, [])
  if (!coNominees.get(key).includes(n.name)) coNominees.get(key).push(n.name)
}

const puzzles = valid.map(([, list]) => {
  const { show, category, type, medium, nth, year } = list[0]
  const past = history[`${show}|${category}`]
  return {
    id: slug(`${show} ${category} ${year}`), show, category, type, medium, nth, year,
    nominees: list
      .map((n) => {
        const f = facts[n.qid] ?? {}
        const known = (c) => (people.has(slug(c)) ? 0 : 1)
        const answers = new Set(list.map((x) => slug(x.name)))
        const inCast = new Set((f.cast ?? []).map(slug))
        const billed = (coNominees.get(medium + norm(n.work)) ?? []).filter((c) => !f.cast || inCast.has(slug(c)))
        const cast = [...billed, ...(f.cast ?? []).slice(0, 8).sort((a, b) => known(a) - known(b))]
          .filter((c) => !answers.has(slug(c)) && !same(c, n.role) && (diedIn.get(c) ?? 9999) > year - 5)
        const maker = [(f.creator ?? []).length && medium === 'tv' ? f.creator[0] : f.director?.[0]].filter((m) => m && !same(m, n.name))[0]
        const role = /^various|^himself|^herself|^self/i.test(n.role) || n.role.length > 60 ? '' : n.role.replace(/\s*\[.*?\]/g, '')
        const makerKey = medium === 'tv' && (f.creator ?? []).length ? 'creator' : 'director'
        const hints = Object.entries({
          genre: genreOf(f),
          [makerKey]: type === 'director' ? '' : maker,
          costar: type === 'song' ? '' : cast[0],
          role: type === 'actor' ? role : '',
          letters: type === 'actor' || type === 'director' ? initials(n.name) : letters(n.name),
          work: type === 'work' || (type === 'song' && same(n.name, n.work)) ? '' : n.work,
        }).filter(([, v]) => v)
        const before = past[slug(n.name)].filter((y) => y < year).length
        const clues = n.country ? [`Submitted by ${n.country}`] : []
        if (n.filmNoms) clues.push(type === 'work' ? `Up for ${n.filmNoms} ${n.filmNoms === 1 ? 'award' : 'awards'}` : `Film up for ${n.filmNoms} ${n.filmNoms === 1 ? 'award' : 'awards'}`)
        if (n.oscarNods !== undefined) clues.push(n.oscarNods ? `${type === 'work' ? 'Got' : 'Film got'} ${n.oscarNods} Oscar ${n.oscarNods === 1 ? 'nod' : 'nods'}` : `No Oscar nominations${type === 'work' ? '' : ' for the film'}`)
        if (n.network) clues.push(`On ${n.network}`)
        const nthTime = (k) => k + (['th', 'st', 'nd', 'rd'][k % 100 >> 3 ^ 1 && k % 10] ?? 'th')
        if (type === 'actor' || type === 'director' || (type === 'work' && medium === 'tv')) clues.push(before ? `${nthTime(before + 1)} nod in category` : 'First nod in category')
        return { id: slug(n.name), name: n.name, work: type === 'work' ? '' : n.work, winner: n.winner, weight: n.filmNoms ?? n.oscarNods ?? before, clues, hints }
      })
      .sort((a, b) => b.weight - a.weight || (slug(a.id + year) < slug(b.id + year) ? -1 : 1))
      .map(({ weight, ...n }) => n),
  }
})

const dump = (m) => [...m].map(([id, name]) => ({ id, name })).sort((a, b) => (a.name < b.name ? -1 : 1))
fs.writeFileSync(OUT + 'puzzles.json', JSON.stringify(puzzles))
fs.writeFileSync(OUT + 'pools.json', JSON.stringify({ people: dump(people), works: dump(works), songs: dump(songs) }))
fs.writeFileSync(OUT + 'history.json', JSON.stringify(history))

// Play order. Rebuilding keeps the order already published and appends new puzzles.
const file = OUT + 'schedule.json'
const ids = new Set(puzzles.map((p) => p.id))
const order = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).filter((id) => ids.has(id)) : []
const left = new Map(puzzles.map((p) => [p.id, p]))
for (const id of order) left.delete(id)
let seed = 20261201
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const headline = (p) => p.type === 'actor' || p.type === 'director' || /Picture|Drama Film/.test(p.category)
const era = (p) => (p.year >= 2006 ? 0 : p.year >= 1994 ? 1 : 2)
const WEEK = [
  (p) => era(p) === 2,
  (p) => p.show === 'oscars' && headline(p) && era(p) === 0,
  (p) => p.show === 'emmys' && era(p) === 0,
  (p) => p.show === 'globes' && era(p) === 0,
  (p) => p.show === 'oscars' && !headline(p) && era(p) < 2,
  (p) => p.show === 'globes' && p.type === 'work' && era(p) < 2,
  (p) => (p.show === 'emmys' && era(p) === 1) || (p.show === 'oscars' && p.category === 'Best Picture'),
]
const byId = new Map(puzzles.map((p) => [p.id, p]))
while (left.size) {
  const recent = order.slice(-9).map((id) => byId.get(id).category)
  const rule = WEEK[(2 + order.length) % 7]
  const fresh = [...left.values()].filter((p) => !recent.includes(p.category))
  const open = fresh.filter(rule)
  const pick = open.length ? open : fresh.length ? fresh : [...left.values()]
  const p = pick[Math.floor(rnd() * pick.length)]
  order.push(p.id)
  left.delete(p.id)
}
fs.writeFileSync(file, JSON.stringify(order))

const tally = {}
for (const p of puzzles) tally[`${p.show} ${p.category}`] = (tally[`${p.show} ${p.category}`] ?? 0) + 1
console.table(tally)
for (const [why, list] of Object.entries(rejected)) console.log(why, list.length, list.slice(0, 60).join('  '))
const all = puzzles.flatMap((p) => p.nominees.map((n) => n))
console.log('puzzles', puzzles.length, 'people', people.size, 'works', works.size, 'songs', songs.size)
console.log('nominees', all.length, 'with <2 hints', all.filter((n) => n.hints.length < 2).length, 'no clue', all.filter((n) => !n.clues.length).length)
console.log(JSON.stringify(puzzles.find((p) => p.id === 'oscars-best-actor-2015'), null, 1))
