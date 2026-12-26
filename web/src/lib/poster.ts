import type { Goal } from './api'
import { photoUrl } from './api'
import { ideaFor, sentenceFor } from './ideas'
import { FILL, ready } from './photos'
import { inColumns, type Pin } from './pins'

/** The size of a phone screen, so the picture is also a wallpaper. */
export const WIDTH = 1080
export const HEIGHT = 1920
const GAP = 14
const YEAR = 330 // room for the year, above the first column

export interface Tile { x: number; y: number; width: number; height: number; src: string; text: string }

/** Where every photo goes: columns of different photos that fill the whole screen. */
export function tilesFor(goals: Goal[], own: string[] = []): Tile[] {
  const count = goals.length > 4 ? 3 : 2
  const least = count === 3 ? 11 : 6
  const used = new Set<string>()
  const take = (names: string[]) => {
    const name = [...names, ...FILL].find((n) => !used.has(n)) ?? names[0]!
    used.add(name)
    return ready(name)
  }
  const says = goals.map((goal): Pin => ({ id: goal.id, kind: 'say', height: 1.35, goal, src: goal.photoVersion ? photoUrl(goal) : take(ideaFor(goal).photos) }))
  const photos: Pin[] = []
  for (let i = 0; says.length + photos.length < least; i++) {
    photos.push({ id: `photo-${i}`, kind: 'photo', height: i % 2 ? 1.05 : 1.3, src: own[i] ?? take(goals.length ? ideaFor(goals[i % goals.length]!).photos : FILL) })
  }
  // Photos with and without words take turns.
  const pins: Pin[] = []
  while (says.length || photos.length) pins.push(...says.splice(0, 1), ...photos.splice(0, 1))

  const width = (WIDTH - GAP * (count + 1)) / count
  return inColumns(pins, count, YEAR / width).flatMap((column, i) => {
    const top = i === 0 ? YEAR : GAP
    const room = HEIGHT - top - GAP * column.length
    const total = column.reduce((sum, pin) => sum + pin.height, 0)
    let y = top
    return column.map((pin): Tile => {
      const height = (room * pin.height) / total
      const tile = { x: GAP + i * (width + GAP), y, width, height, src: 'src' in pin ? pin.src : '', text: pin.kind === 'say' && pin.goal ? pin.goal.line || sentenceFor(pin.goal) : '' }
      y += height + GAP
      return tile
    })
  })
}

async function photoOf(src: string): Promise<ImageBitmap | undefined> {
  try {
    const response = await fetch(src)
    return response.ok ? await createImageBitmap(await response.blob()) : undefined
  } catch {
    return undefined // its colour stays, and the rest of the picture is fine
  }
}

/** Draws the board as one picture. It happens on the phone; nothing is sent. */
export async function drawPoster(goals: Goal[], year: number, own: string[]): Promise<Blob> {
  const tiles = tilesFor(goals, own)
  const [photos] = await Promise.all([
    Promise.all(tiles.map((tile) => photoOf(tile.src))),
    document.fonts.load('italic 40px "EB Garamond Variable"'),
    document.fonts.load('500 40px "EB Garamond Variable"'),
  ])
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas is not available')
  ctx.fillStyle = '#170a12'
  ctx.fillRect(0, 0, WIDTH, HEIGHT)
  ctx.textAlign = 'center'
  ctx.fillStyle = '#f7ece4'
  const { width } = tiles[0]!
  ctx.font = `500 ${Math.round(width * 0.46)}px "EB Garamond Variable", serif`
  ctx.fillText(String(year), GAP + width / 2, YEAR - 70, width)
  tiles.forEach((tile, i) => paint(ctx, tile, photos[i]))
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('could not make the picture'))), 'image/jpeg', 0.9)
  })
}

function paint(ctx: CanvasRenderingContext2D, { x, y, width, height, text }: Tile, photo?: ImageBitmap): void {
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(x, y, width, height, 26)
  ctx.clip()
  ctx.fillStyle = '#3a1f2b'
  ctx.fillRect(x, y, width, height)
  if (photo) {
    const scale = Math.max(width / photo.width, height / photo.height)
    ctx.drawImage(photo, x + (width - photo.width * scale) / 2, y + (height - photo.height * scale) / 2, photo.width * scale, photo.height * scale)
    photo.close()
  }
  if (text) {
    const shade = ctx.createLinearGradient(0, y + height * 0.3, 0, y + height)
    shade.addColorStop(0, 'rgb(20 7 12 / 0)')
    shade.addColorStop(1, 'rgb(20 7 12 / 0.88)')
    ctx.fillStyle = shade
    ctx.fillRect(x, y, width, height)
    const size = Math.round(width * 0.105)
    ctx.font = `italic ${size}px "EB Garamond Variable", serif`
    ctx.fillStyle = '#f7ece4'
    ctx.textAlign = 'left'
    const lines = wrap(text, (part) => ctx.measureText(part).width, width - 56)
    lines.forEach((line, i) => ctx.fillText(line, x + 28, y + height - 34 - (lines.length - 1 - i) * size * 1.1, width - 56))
  }
  ctx.restore()
}

/** Breaks a text into lines that fit. */
export function wrap(text: string, measure: (part: string) => number, room: number): string[] {
  const lines: string[] = []
  for (const word of text.split(/\s+/)) {
    const last = lines[lines.length - 1]
    if (last !== undefined && measure(`${last} ${word}`) <= room) lines[lines.length - 1] = `${last} ${word}`
    else lines.push(word)
  }
  return lines
}
