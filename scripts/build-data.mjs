import fs from 'node:fs'
import * as cheerio from 'cheerio'
import { page, qids, sparql, text } from './wiki.mjs'

const OUT = new URL('../src/data/', import.meta.url).pathname
const FIRST_YEAR = 1980
const LAST_YEAR = new Date().getFullYear()

const norm = (s) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').trim()
const slug = (s) => norm(s).replace(/ /g, '-')

// One name for each person and title. Without this both spellings turn up in the search, and only one is right.
const ALIASES = {
  'Alejandro G. Iñárritu': 'Alejandro González Iñárritu',
  'American Horror Story: Asylum': 'American Horror Story',
  'American Horror Story: Coven': 'American Horror Story',
  'American Horror Story: Freak Show': 'American Horror Story',
  'Aunjanue Ellis': 'Aunjanue Ellis-Taylor',
  'Beatrice Arthur': 'Bea Arthur',
  'Birdman or (The Unexpected Virtue of Ignorance)': 'Birdman',
  'Constantin Costa-Gavras': 'Costa-Gavras',
  'Days of Glory (Indigènes)': 'Days of Glory',
  'Francis Coppola': 'Francis Ford Coppola',
  'Genius: Picasso': 'Genius',
  'Good Fellas': 'Goodfellas',
  MASH: 'M*A*S*H',
  "Marvel's The Avengers": 'The Avengers',
  "Precious: Based on the Novel 'Push' by Sapphire": 'Precious',
  'Nine To Five': '9 to 5 (Nine to Five)',
  'Sir Laurence Olivier': 'Laurence Olivier',
  'The Daily Show with Jon Stewart': 'The Daily Show',
  'The Daily Show with Trevor Noah': 'The Daily Show',
  'The Diving Bell and the Butterfly (Le scaphandre et le papillon)': 'The Diving Bell and the Butterfly',
  'True Detective: Night Country': 'True Detective',
}
const alias = (s) => ALIASES[s] ?? s

// Listed on the category's page, but ruled out of it on the night.
const NOT_NOMINATED = new Set(['emmys|Limited Series|1988|Rumpole of the Bailey'])

// Where Wikipedia or Wikidata is wrong, or finds something else of the same name.
const FIXES = {
  1941: { cast: ['John Belushi'] },
  'American Horror Story 2013': { cast: ['Sarah Paulson', 'James Cromwell'] },
  'A Fish Called Wanda': { director: ['Charles Crichton'] },
  'All about My Mother': { cast: ['Cecilia Roth'] },
  'Anna Karenina 2013': { genre: ['drama', 'romance'] },
  'August Rush': { genre: ['drama', 'musical'] },
  'Brideshead Revisited': { creator: [], director: ['Charles Sturridge'] },
  Brubaker: { director: ['Stuart Rosenberg'] },
  'Chariots of Fire': { cast: ['Ben Cross'] },
  'CSI: Crime Scene Investigation': { creator: ['Anthony E. Zuiker'] },
  Cyrano: { cast: ['Haley Bennett'] },
  Dunkirk: { cast: ['Kenneth Branagh'] },
  'E.T. The Extra-Terrestrial': { cast: ['Drew Barrymore'] },
  Ed: { creator: ['Rob Burnett'] },
  'Enchanted April': { genre: ['comedy drama'] },
  Fame: { cast: ['Irene Cara'] },
  'Fargo 2016': { cast: ['Patrick Wilson'] },
  'Fargo 2017': { cast: ['Carrie Coon'] },
  'Genius 2017': { cast: ['Johnny Flynn'] },
  'Genius 2018': { director: [], cast: ['Clémence Poésy'] },
  'Genius: Aretha': { genre: ['drama', 'biographical'], director: [] },
  Genius: { genre: ['drama', 'biographical'] },
  Godless: { creator: ['Scott Frank'] },
  'In Bruges': { cast: ['Ralph Fiennes'] },
  Jesus: { director: ['Roger Young'], cast: ['Jeremy Sisto'] },
  'Key & Peele': { genre: ['sketch comedy'] },
  'Jane the Virgin': { creator: ['Jennie Snyder Urman'] },
  'King Lear 1999': { director: ['Richard Eyre'], cast: [] },
  'Law & Order 1994': { cast: ['Jerry Orbach'] },
  'Law & Order 1995': { cast: ['Jerry Orbach'] },
  Memento: { genre: ['mystery', 'thriller'] },
  'No Time to Die': { director: ['Cary Joji Fukunaga'] },
  'NYPD Blue 1994': { cast: ['Dennis Franz', 'James McDaniel'] },
  'NYPD Blue 1995': { cast: ['Dennis Franz', 'James McDaniel'] },
  'Once Upon a Time in America': { genre: ['drama', 'crime'] },
  'Pam & Tommy': { creator: ['Robert Siegel'] },
  Reba: { creator: ['Allison M. Gibson'] },
  'Round Midnight': { cast: ['Herbie Hancock'] },
  Rushmore: { cast: ['Jason Schwartzman'] },
  'She-Devil': { genre: ['comedy'] },
  'Terminator 2: Judgment Day': { genre: ['action', 'science fiction'] },
  Testament: { cast: ['William Devane'], role: 'Carol Wetherly' },
  'The Barbarian Invasions': { cast: ['Rémy Girard'] },
  'The Boys': { creator: ['Eric Kripke'] },
  'The Flight Attendant': { creator: ['Steve Yockey'] },
  'The Good Dinosaur': { director: ['Peter Sohn'] },
  'The Jacksons: An American Dream': { genre: ['drama', 'biographical'], creator: [], director: ['Karen Arthur'] },
  'The White Lotus 2022': { cast: ['Jennifer Coolidge'] },
  'Toy Story 4': { director: ['Josh Cooley'] },
  'Training Day': { genre: ['drama', 'crime'] },
  'We Need to Talk About Kevin': { genre: ['drama'] },
}
const NETWORKS = { Medium: 'NBC', Vega$: 'ABC' }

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
  const rows = lines
    .map((l) => (() => { const v = l.split('\t'); return Object.fromEntries(cols.map((c, i) => [c, v[i] ?? ''])) })())
    // Nominations that were later taken back.
    .filter((r) => !r.Note.includes('NOT AN OFFICIAL NOMINATION'))
  for (const r of rows) {
    if (r.Class === 'SciTech' || r.Class === 'Special') continue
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
  s.replace(/\[[^\]]*\]/g, ' ').replace(/[†‡§*]/g, '').replace(/\s+/g, ' ').replace(/(\s*#|\s*\(posthumously\))*\s*$/, '').trim()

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

for (const n of noms) {
  n.name = alias(n.name)
  n.work = alias(n.work)
  n.network = NETWORKS[n.work] ?? n.network
}
for (const n of [...noms]) if (NOT_NOMINATED.has(`${n.show}|${n.category}|${n.year}|${n.name}`)) noms.splice(noms.indexOf(n), 1)

// A title without a link borrows the one from the nearest year, because remakes share their names.
const linked = new Map()
const titleKey = (n) => n.show + n.medium + norm(n.work)
for (const n of noms) if (n.wikiTitle) linked.set(titleKey(n), [...(linked.get(titleKey(n)) ?? []), { year: n.year, title: n.wikiTitle }])
for (const n of noms) {
  if (n.wikiTitle || n.imdb) continue
  const near = (linked.get(titleKey(n)) ?? []).sort((a, b) => Math.abs(a.year - n.year) - Math.abs(b.year - n.year))[0]
  n.wikiTitle = near?.title ?? ''
}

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
  if (list[0].type === 'director' && list.some((n) => n.people > 1 || / and /.test(n.name))) return reject('shared nomination', key)
  if (list.some((n) => !n.work || n.name.length > 70)) return reject('messy', key)
  return true
})

const used = valid.flatMap(([, l]) => l)
const qidByTitle = await qids([...new Set(used.map((n) => n.wikiTitle).filter(Boolean))])
const imdbs = [...new Set([...filmNoms.keys()].filter((k) => +k.split(':')[0] >= 52).map((k) => k.split(':')[1]))]
const qidByImdb = {}
for (let i = 0; i < imdbs.length; i += 300) {
  const rows = await sparql(`SELECT ?item ?id WHERE { VALUES ?id { ${imdbs.slice(i, i + 300).map((x) => `"${x}"`).join(' ')} } ?item wdt:P345 ?id }`)
  for (const r of rows) {
    const q = r.item.value.split('/').pop()
    // Two items can claim one film, and the older is the film itself rather than a re-release.
    const other = qidByImdb[r.id.value]
    if (!other || +q.slice(1) < +other.slice(1)) qidByImdb[r.id.value] = q
  }
}
for (const n of used) n.qid = qidByImdb[n.imdb] ?? qidByTitle[n.wikiTitle] ?? ''
const oscarNods = new Map()
const lastOscars = Math.max(...noms.filter((n) => n.show === 'oscars').map((n) => n.nth))
for (const [key, count] of filmNoms) {
  const q = qidByImdb[key.split(':')[1]]
  if (q) oscarNods.set(q, Math.max(count, oscarNods.get(q) ?? 0))
}
for (const n of used) if (n.show === 'globes' && n.medium === 'film' && n.nth + 15 <= lastOscars) n.oscarNods = Math.max(oscarNods.get(n.qid) ?? 0, ...[n.nth + 14, n.nth + 15, n.nth + 16].map((c) => titleNoms.get(`${norm(n.work)}:${c}`) ?? 0))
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
  if (isKind(n.qid, n.medium) || (/Limited/.test(n.category) && isKind(n.qid, 'film'))) continue
  const alt = tvQids[n.work + ' (TV series)']
  n.qid = n.medium === 'tv' && isKind(alt, 'tv') ? alt : ''
}
// A miniseries often shares its name with an older film or a later series.
const years = {}
const limited = [...new Set(used.filter((n) => /Limited/.test(n.category)).map((n) => n.qid).filter(Boolean))]
for (let i = 0; i < limited.length; i += 300) {
  const rows = await sparql(`SELECT ?item ?p ?date WHERE { VALUES ?item { ${limited.slice(i, i + 300).map((q) => 'wd:' + q).join(' ')} } VALUES ?p { wdt:P577 wdt:P580 wdt:P582 } ?item ?p ?date }`)
  for (const r of rows) {
    const y = (years[r.item.value.split('/').pop()] ??= { from: 9999, to: 0 })
    const year = +r.date.value.slice(0, 4)
    y.from = Math.min(y.from, year)
    y.to = Math.max(y.to, year)
  }
}
for (const n of used) {
  const y = /Limited/.test(n.category) && years[n.qid]
  if (!y) continue
  const series = (kinds[n.qid] ?? []).some((k) => /series|program/.test(k))
  if (y.from > n.year || (y.to < n.year - 3 && !series)) {
    console.log('other production', n.year, n.work, y.from, y.to)
    n.qid = ''
  }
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
// Some people have one name for every language, which the English names above leave out.
for (const [prop, key] of [['P57', 'director'], ['P170', 'creator']]) {
  for (let i = 0; i < allQ.length; i += 200) {
    const rows = await sparql(
      `SELECT ?item ?label WHERE { VALUES ?item { ${allQ.slice(i, i + 200).map((q) => 'wd:' + q).join(' ')} } ?item wdt:${prop} ?v . ?v rdfs:label ?label FILTER(LANG(?label)="mul") FILTER NOT EXISTS { ?v rdfs:label ?en FILTER(LANG(?en)="en") } }`,
    )
    for (const r of rows) {
      const list = ((facts[r.item.value.split('/').pop()] ??= {})[key] ??= [])
      if (!list.some((x) => x[0] === r.label.value)) list.push([r.label.value, 999])
    }
  }
}
for (const f of Object.values(facts)) for (const k in f) f[k] = f[k].sort((a, b) => a[1] - b[1]).map((x) => x[0])

const genreOf = (f) => {
  const list = (f?.genre ?? []).map((g) => g.replace(/ (film|television series|television program|TV series|series)$/i, '').replace(/^westerns on television$/i, 'western').replace(/ television$/i, '').replace(/(?<!science) fiction$/i, '').toLowerCase())
  const dull = /^(based on|film$|feature|live-action|television$|lgbt|independent|3d|adaptation|literary|flashback|melodrama$|serial|fiction$|speculative|limited-run|miniseries|rape)/
  return [...new Set(list.filter((g) => !dull.test(g)))].slice(0, 2).join(', ')
}

fs.mkdirSync(OUT, { recursive: true })
const people = new Map()
const works = new Map()
const songs = new Map()
// Which of film and TV a title belongs to, so the search only offers the right kind.
const mediums = new Map()
const poolOf = (n) => (n.type === 'song' ? songs : n.type === 'work' ? works : people)
const spellings = new Map()
for (const n of noms) {
  const key = n.type + slug(n.name)
  const counts = spellings.get(key) ?? spellings.set(key, new Map()).get(key)
  counts.set(n.name, (counts.get(n.name) ?? 0) + 1)
}
for (const n of noms) {
  n.name = [...spellings.get(n.type + slug(n.name))].sort((a, b) => b[1] - a[1])[0][0]
  const id = slug(n.name)
  if (id && n.name.length < 70 && !(n.type === 'director' && / and /.test(n.name))) poolOf(n).set(id, n.name)
  if (n.type === 'work') mediums.set(id, (mediums.get(id) ?? new Set()).add(n.medium))
}
// Every nomination a name has had, by show and category. Someone up twice in one year counts twice.
const history = {}
for (const n of noms) {
  const byName = (history[`${n.show}|${n.category}`] ??= {})
  const list = (byName[slug(n.name)] ??= [])
  const work = n.type === 'work' ? '' : norm(n.work)
  if (!list.some((x) => x.year === n.year && x.work === work)) list.push({ year: n.year, work })
}

const initials = (s) => s.split(/\s+/).map((w) => w[0]).filter((c) => /[\p{L}\p{N}]/u.test(c)).join('. ') + '.'
const letters = (s) => s.split(' ').map((w) => w.replace(/[\p{L}\p{N}]/gu, (c, i) => (i === 0 || (i === 1 && !/[\p{L}\p{N}]/u.test(w[0])) ? c : '_'))).join(' ')
const same = (a, b) => norm(a) === norm(b)

const coNominees = new Map()
for (const n of noms) {
  if (n.type !== 'actor') continue
  const key = n.medium + norm(n.work)
  coNominees.set(key, [...(coNominees.get(key) ?? []), n])
}
const within = (a, b) => ` ${norm(b)} `.includes(` ${norm(a)} `)
/** Whether a person's name gives away a title named after them, like Seinfeld. */
const namesake = (person, title) => norm(person).split(' ').some((word) => word.length > 3 && within(word, title))

const fixes = new Map(Object.entries(FIXES).map(([title, fix]) => [norm(title), fix]))

const puzzles = valid.map(([, list]) => {
  const { show, category, type, medium, nth, year } = list[0]
  const past = history[`${show}|${category}`]
  return {
    id: slug(`${show} ${category} ${year}`), show, category, type, medium, nth, year,
    nominees: list
      .map((n) => {
        const f = { ...facts[n.qid], ...fixes.get(norm(n.work)), ...fixes.get(norm(`${n.work} ${n.year}`)) }
        n.role = f.role ?? n.role
        const known = (c) => (people.has(slug(c)) ? 0 : 1)
        const answers = new Set(list.map((x) => slug(x.name)))
        const spoils = (who) => answers.has(slug(who)) || same(who, n.name) || (type === 'work' && namesake(who, n.name))
        // Shows change their cast, and titles get reused, so only someone nominated around the same time will do.
        const billed = fixes.get(norm(`${n.work} ${n.year}`))?.cast ?? (coNominees.get(medium + norm(n.work)) ?? []).filter((c) => Math.abs(c.year - year) <= 1).map((c) => c.name)
        const credited = medium === 'tv' ? [] : (f.cast ?? []).slice(0, 8).sort((a, b) => known(a) - known(b))
        // A running show has many directors, so naming one would mislead.
        const maker = [medium === 'tv' && ((f.creator ?? []).length || !/Limited/.test(category)) ? f.creator?.[0] : f.director?.[0]].filter((m) => m && !spoils(m))[0]
        const cast = [...billed, ...credited].filter((c) => !spoils(c) && !same(c, n.role) && !(maker && same(c, maker)) && (diedIn.get(c) ?? 9999) > year - 5)
        const role = /^various|^himself|^herself|^self/i.test(n.role) || n.role.length > 60 || within(n.name, n.role) ? '' : n.role.replace(/\s*\[.*?\]/g, '')
        const makerKey = medium === 'tv' && (f.creator ?? []).length && !(/Limited/.test(category) && f.director?.includes(f.creator[0])) ? 'creator' : 'director'
        const hints = Object.entries({
          genre: genreOf(f),
          [makerKey]: type === 'director' ? '' : maker,
          costar: type === 'song' ? '' : cast[0],
          role: type === 'actor' ? role : '',
          letters: type === 'actor' || type === 'director' ? initials(n.name) : letters(n.name),
          work: type === 'work' || within(n.name, n.work) ? '' : n.work,
        }).filter(([, v]) => v)
        // Past 20 years, it's a remake of the same name.
        const before = past[slug(n.name)].filter((x) => x.year < year && (type !== 'work' || x.year > year - 20)).length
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

// Play order. Rebuilding keeps the order already published and appends new puzzles.
const file = OUT + 'schedule.json'
const byId = new Map(puzzles.map((p) => [p.id, p]))
const order = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : []
const gone = order.filter((id) => !byId.has(id))
if (gone.length) {
  // Dropping these would move every later day, including ones already played, so nothing is written.
  throw new Error(`These scheduled puzzles are missing from this build:\n${gone.join('\n')}\nA source page has probably changed. Nothing was saved.`)
}

const dump = (m) => [...m].map(([id, name]) => ({ id, name })).sort((a, b) => (a.name < b.name ? -1 : 1))
fs.writeFileSync(OUT + 'puzzles.json', JSON.stringify(puzzles))
fs.writeFileSync(OUT + 'pools.json', JSON.stringify({ people: dump(people), works: dump(works).map((w) => ({ ...w, on: [...mediums.get(w.id)].sort() })), songs: dump(songs) }))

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
const filmOf = (n) => norm(n.work || n.name)
const shared = (a, b) => a.nominees.filter((n) => b.nominees.some((x) => x.id === n.id || filmOf(x) === filmOf(n))).length
while (left.size) {
  const recent = order.slice(-9).map((id) => byId.get(id).category)
  const answered = order.slice(-21).map((id) => byId.get(id))
  const rule = WEEK[(2 + order.length) % 7]
  const fresh = [...left.values()].filter((p) => !recent.includes(p.category) && answered.every((a) => shared(a, p) < 2))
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
