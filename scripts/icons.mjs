import { readFileSync, writeFileSync } from 'node:fs'
import { createCanvas, loadImage } from '@napi-rs/canvas'

const source = readFileSync('public/favicon.svg', 'utf8')
async function icon(size) {
  const svg = source.replace('<svg ', `<svg width="${size * 4}" height="${size * 4}" `)
  const canvas = createCanvas(size, size)
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(await loadImage(Buffer.from(svg)), 0, 0, size, size)
  return canvas.encode('png')
}

writeFileSync('public/icon-96.png', await icon(96))
const sizes = [16, 32, 48]
const images = await Promise.all(sizes.map(icon))
const header = Buffer.alloc(6 + sizes.length * 16)
header.writeUInt16LE(1, 2)
header.writeUInt16LE(sizes.length, 4)
let offset = header.length
for (const [i, size] of sizes.entries()) {
  const base = 6 + i * 16
  header[base] = header[base + 1] = size
  header.writeUInt16LE(1, base + 4)
  header.writeUInt16LE(32, base + 6)
  header.writeUInt32LE(images[i].length, base + 8)
  header.writeUInt32LE(offset, base + 12)
  offset += images[i].length
}
writeFileSync('public/favicon.ico', Buffer.concat([header, ...images]))
