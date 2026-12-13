import { createCanvas, GlobalFonts, loadImage, Path2D, type SKRSContext2D } from '@napi-rs/canvas'
import newsreader from '@fontsource-variable/newsreader/files/newsreader-latin-standard-normal.woff2?inline'
import sans from '@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2?inline'
import oscars from '../assets/oscar.webp?inline'
import globes from '../assets/globe.webp?inline'
import emmys from '../assets/emmy.webp?inline'
import { isDate, LAUNCH, latestDate, SHOWS, type PublicPuzzle } from '../game/rules'
import { publicPuzzle } from './puzzles.server'

const ink = '#241a15'
const red = '#c3341f'
const assets = { oscars, globes, emmys }
const bytes = (data: string) => Buffer.from(data.slice(data.indexOf(',') + 1), 'base64')
GlobalFonts.register(bytes(newsreader), 'Newsreader')
GlobalFonts.register(bytes(sans), 'DM Sans')

type Pen = SKRSContext2D
const ticket = new Path2D('M24 0 H898 a24 24 0 0 0 48 0 H1046 Q1070 0 1070 24 V434 Q1070 458 1046 458 H946 a24 24 0 0 0 -48 0 H24 Q0 458 0 434 V24 Q0 0 24 0Z')
const mark = new Path2D('M39 1l3.1 13.1 13.6 2-12.2 8.4.3 14.7-10.6-8.6-14.5 6 6.1-13.2L17 13.1l14.5.7Z M2 5l28 4.7-1.5 2.4L2 6ZM0 15l16.4 1.3 2.6 3.4L0 15.9Zm2 10 19.3-2.1-1.6 3.8L2 26Z')
const sparkle = new Path2D('M0 -28 Q3 -3 20 0 Q3 3 0 28 Q-3 3 -20 0 Q-3 -3 0 -28Z')

function type(c: Pen, size: number, face = 'DM Sans', weight = 750) {
  c.font = `${weight} ${size}px "${face}"`
  c.letterSpacing = face === 'Newsreader' ? -size * .027 + 'px' : '0px'
}

function logo(c: Pen, x: number, y: number, scale: number) {
  c.save()
  c.translate(x, y)
  c.scale(scale, scale)
  c.fillStyle = red
  c.fill(mark)
  c.restore()
}

function stub(c: Pen, p?: PublicPuzzle) {
  c.save()
  c.lineWidth = 2.5
  c.setLineDash([10, 9])
  c.stroke(new Path2D('M922 26 V432'))
  c.fillStyle = ink
  c.textAlign = 'center'
  type(c, 20)
  c.letterSpacing = '2px'
  c.fillText(p ? 'GAME' : 'ADMIT', 996, 61)
  type(c, p && p.number > 999 ? 32 : 41)
  c.fillText(p ? '#' + String(p.number).padStart(3, '0') : 'ONE', 996, 108)
  for (let y = 137; y < 348;) {
    const thickness = [1, 5, 3, 6, 2, 2, 4][y % 7]
    c.fillRect(959, y, 74, thickness)
    y += thickness + (y % 4) + 2
  }
  if (p) {
    type(c, 21)
    const date = new Date(p.date)
    c.fillText(date.toLocaleString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).toUpperCase(), 996, 389)
    c.fillText(String(date.getUTCFullYear()), 996, 416)
  } else logo(c, 961, 371, 1.2)
  c.restore()
}

export function fitHeadline(c: Pen, title: string) {
  for (let size = 94; size >= 34; size -= 2) {
    type(c, size, 'Newsreader', 760)
    const lines = ['']
    for (const word of title.split(' ')) {
      const line = (lines.at(-1) + ' ' + word).trim()
      if (c.measureText(line).width > 565) lines.push(word)
      else lines[lines.length - 1] = line
    }
    if (lines.length * size > 186 || lines.some(line => c.measureText(line).width > 565)) continue
    return { lines, size }
  }
  throw new Error('Category does not fit the share card')
}

async function card(p?: PublicPuzzle, archive = false) {
  const canvas = createCanvas(1200, 630)
  const c = canvas.getContext('2d')
  const show = p?.show ?? (archive ? 'emmys' : 'oscars')
  const trophy = await loadImage(bytes(assets[show]))
  c.fillStyle = '#c53924'
  c.fillRect(0, 0, 1200, 630)
  c.translate(600, 315)
  c.rotate(-.056)
  c.translate(-535, -229)
  c.fillStyle = ink
  c.save()
  c.translate(4, 12)
  c.fill(ticket)
  c.restore()
  const gold = c.createLinearGradient(0, 0, 1070, 452)
  gold.addColorStop(0, '#ffe4a4')
  gold.addColorStop(1, '#ffca62')
  c.fillStyle = gold
  c.fill(ticket)
  c.strokeStyle = ink
  c.lineWidth = 4
  c.stroke(ticket)
  c.save()
  c.clip(ticket)
  c.clip(new Path2D('M0 0H922V458H0Z'))
  const rays = c.createLinearGradient(345, 0, 880, 0)
  rays.addColorStop(0, '#fff5cd00')
  rays.addColorStop(1, '#fff5cd88')
  c.fillStyle = rays
  for (let i = 0; i < 26; i++) {
    c.beginPath()
    c.moveTo(775, 264)
    const angle = i * Math.PI / 13
    c.arc(775, 264, 800, angle, angle + .113)
    c.fill()
  }
  c.save()
  c.translate(show === 'emmys' ? 800 : 792, 45)
  c.rotate(.13)
  const h = { oscars: 753, emmys: 557, globes: 646 }[show]
  const w = h * trophy.width / trophy.height
  c.globalCompositeOperation = 'multiply'
  c.filter = 'grayscale(1) contrast(1.65)'
  c.drawImage(trophy, -w * .5, 0, w, h)
  c.restore()
  c.fillStyle = ink
  const sparkles = show === 'oscars' ? [[682, 110, .8], [858, 58, .48], [866, 307, 1], [672, 365, .5]]
    : show === 'emmys' ? [[590, 90, .8], [830, 90, .45], [866, 307, 1], [662, 373, .5]]
      : [[620, 105, .8], [882, 39, .5], [874, 255, .8], [631, 354, .5]]
  for (const [x, y, scale] of sparkles) {
    c.save()
    c.translate(x, y)
    c.scale(scale, scale)
    c.fill(sparkle)
    c.restore()
  }
  c.restore()
  c.fillStyle = ink
  stub(c, p)
  if (p || archive) {
    logo(c, 50, 32, 1.3)
    type(c, 62, 'Newsreader', 800)
    c.fillText('Snubbed', 132, 78)
    type(c, 25, 'DM Sans', 800)
    c.letterSpacing = '3px'
    c.fillStyle = '#a02717'
    c.fillText(p ? `${p.year} ${SHOWS[p.show].name.toUpperCase()}` : 'DAILY AWARDS TRIVIA', 55, 152)
    c.fillStyle = ink
    const { lines, size } = fitHeadline(c, p?.category ?? 'Game archive')
    lines.forEach((line, i) => c.fillText(line, 52, 268 + size * (.34 + (i - (lines.length - 1) / 2) * .96)))
    type(c, 32, 'DM Sans', 650)
    c.fillText(p ? `Can you name all ${p.rows.length} nominees?` : 'Play a past awards night.', 55, 402)
  } else {
    type(c, 27, 'DM Sans', 800)
    c.letterSpacing = '3.5px'
    c.fillText('THE DAILY AWARDS GAME', 58, 94)
    logo(c, 39, 134, 2.6)
    type(c, 112, 'Newsreader', 800)
    c.fillText('Snubbed', 192, 228)
    type(c, 51, 'Newsreader', 650)
    c.fillText('Name the nominees.', 54, 327)
    c.fillText('Pick the winner.', 54, 381)
  }

  // A fixed grain keeps the print texture stable when an image is regenerated.
  const pixels = c.getImageData(0, 0, 1200, 630)
  let seed = 402
  for (let i = 0; i < pixels.data.length; i += 4) {
    seed = Math.imul(seed, 1664525) + 1013904223 | 0
    const noise = (seed >>> 28) - 7
    for (let k = 0; k < 3; k++) pixels.data[i + k] += noise
  }
  c.resetTransform()
  c.putImageData(pixels, 0, 0)
  return canvas.encode('jpeg', 91)
}

const cards = new Map<string, ReturnType<typeof card>>()
export async function cardResponse(file: string) {
  const id = file.endsWith('.jpg') ? file.slice(0, -4) : ''
  const valid = isDate(id) && id >= LAUNCH && id <= latestDate()
  if (id !== 'home' && id !== 'archive' && !valid) return new Response('Not found', { status: 404 })
  let image = cards.get(id)
  if (image) {
    cards.delete(id)
    cards.set(id, image)
  } else {
    if (cards.size >= 32) cards.delete(cards.keys().next().value!)
    image = card(valid ? publicPuzzle(id) : undefined, id === 'archive')
    cards.set(id, image)
    image.catch(() => { if (cards.get(id) === image) cards.delete(id) })
  }
  return new Response(new Uint8Array(await image), {
    headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800' },
  })
}
