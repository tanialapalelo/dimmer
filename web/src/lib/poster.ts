import { ideaFor, sayingOf } from './ideas'
import { inColumns, type Pin } from './pins'
import { fromServer } from './words'

/** What the picture is for: a lock screen or story, a post, a square, or a wide screen. */
export const SHAPES = {
  phone: { width: 1080, height: 1920, columns: 3, least: 1, most: 4 },
  post: { width: 1080, height: 1350, columns: 3, least: 1, most: 4 },
  square: { width: 1080, height: 1080, columns: 3, least: 1, most: 4 },
  laptop: { width: 1920, height: 1080, columns: 5, least: 2, most: 7 },
} as const
export type Shape = keyof typeof SHAPES
const GAP = 14
export const HEART = 'M17 23C8 16 4 12 5 7c1-4 8-5 12 1 4-6 11-5 12-1 1 5-4 9-12 16z'

export interface Tile { pin: Pin; x: number; y: number; width: number; height: number }
export interface Frame { shape: Shape; columns: number; year: boolean }

const columnWidth = ({ shape, columns }: Frame) => (SHAPES[shape].width - GAP * (columns + 1)) / columns
/** Room for the year, above the first column. */
const yearRoom = (frame: Frame) => (frame.year ? Math.round(Math.min(columnWidth(frame), 526) * 0.62) : 0)

/** How many of these pins fill the picture without being squeezed or stretched much. */
export function fitting(pins: Pin[], frame: Frame): number {
  const width = columnWidth(frame)
  const room = (SHAPES[frame.shape].height * frame.columns - yearRoom(frame)) / width
  let used = 0
  for (const [i, pin] of pins.entries()) {
    const next = used + pin.height + GAP / width
    if (i >= frame.columns && next - room > room - used) return i
    used = next
  }
  return pins.length
}

/** What to start with: sentences and own photos first, in the order of the board. */
export function firstPins(pins: Pin[], frame: Frame): { shown: Pin[]; spare: Pin[] } {
  const matters = (pin: Pin) => (pin.kind === 'say' ? 0 : pin.id.startsWith('own-') || pin.kind === 'words' ? 1 : 2)
  const sorted = [...pins].sort((a, b) => matters(a) - matters(b))
  const chosen = new Set(sorted.slice(0, fitting(sorted, frame)))
  return { shown: pins.filter((p) => chosen.has(p)), spare: pins.filter((p) => !chosen.has(p)) }
}

/** The same pictures in another shape: with more room others join, with less the least important ones leave. */
export function refit({ shown, spare }: { shown: Pin[]; spare: Pin[] }, frame: Frame, same: boolean): { shown: Pin[]; spare: Pin[] } {
  if (same) return { shown, spare }
  const smaller = firstPins(shown, frame)
  if (smaller.spare.length > 0) return { shown: smaller.shown, spare: [...smaller.spare, ...spare] }
  const all = [...shown, ...spare]
  const n = Math.max(shown.length, fitting(all, frame))
  return { shown: all.slice(0, n), spare: all.slice(n) }
}

/** Where everything goes: columns that fill the whole picture. */
export function tilesFor(pins: Pin[], wanted: Frame): Tile[] {
  if (pins.length === 0) return []
  const frame = { ...wanted, columns: Math.min(wanted.columns, pins.length) }
  const width = columnWidth(frame)
  const year = yearRoom(frame)
  const place = (start: number) => inColumns(pins, frame.columns, start)
  let columns = place(year / width)
  if (columns.some((c) => c.length === 0)) columns = place(0) // no part of the picture stays empty
  return columns.flatMap((column, i) => {
    const top = i === 0 && year ? year : GAP
    const room = SHAPES[frame.shape].height - top - GAP * column.length
    const total = column.reduce((sum, pin) => sum + pin.height, 0)
    let y = top
    return column.map((pin): Tile => {
      const height = (room * pin.height) / total
      const tile = { pin, x: GAP + i * (width + GAP), y, width, height }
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

/** Photos that were loaded before, so a change is drawn at once. */
export type Loaded = Map<string, Promise<ImageBitmap | undefined>>

/** Draws the board as one picture. It happens on the phone; nothing is sent. */
export async function drawPoster(pins: Pin[], frame: Frame, year: number, loaded: Loaded = new Map()): Promise<Blob> {
  const tiles = tilesFor(pins, frame)
  const load = (src: string) => {
    const photo = loaded.get(src) ?? photoOf(src)
    loaded.set(src, photo)
    void photo.then((p) => { if (!p) loaded.delete(src) }) // tried again the next time
    return photo
  }
  const [photos] = await Promise.all([
    Promise.all(tiles.map(({ pin }) => ('src' in pin ? load(pin.src) : undefined))),
    document.fonts.load('italic 40px "EB Garamond Variable"'),
    document.fonts.load('500 40px "EB Garamond Variable"'),
  ])
  const { width, height } = SHAPES[frame.shape]
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas is not available')
  ctx.fillStyle = '#170a12'
  ctx.fillRect(0, 0, width, height)
  if (frame.year) {
    const room = Math.min(tiles[0]?.width ?? width, 526)
    ctx.textAlign = 'center'
    ctx.fillStyle = '#f7ece4'
    ctx.font = `500 ${Math.round(room * 0.46)}px "EB Garamond Variable", serif`
    ctx.fillText(String(year), GAP + (tiles[0]?.width ?? width - 2 * GAP) / 2, room * 0.485, room)
  }
  tiles.forEach((tile, i) => paint(ctx, tile, photos[i]))
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('could not make the picture'))), 'image/jpeg', 0.9)
  })
}

function paint(ctx: CanvasRenderingContext2D, { pin, x, y, width, height }: Tile, photo?: ImageBitmap): void {
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(x, y, width, height, 26)
  ctx.clip()
  ctx.fillStyle = pin.kind === 'words' ? '#fbeedd' : 'goal' in pin && pin.goal ? ideaFor(pin.goal).color : '#3a1f2b'
  ctx.fillRect(x, y, width, height)
  if (photo) {
    const scale = Math.max(width / photo.width, height / photo.height)
    ctx.drawImage(photo, x + (width - photo.width * scale) / 2, y + (height - photo.height * scale) / 2, photo.width * scale, photo.height * scale)
  }
  if (pin.kind === 'words') {
    const { lines, size } = fit(ctx, fromServer(pin.text), width - 48, height - 100, Math.min(width * 0.125, 60))
    const top = y + (height - lines.length * size * 1.1 - 46) / 2
    ctx.fillStyle = ctx.strokeStyle = '#6b1f38'
    ctx.textAlign = 'center'
    lines.forEach((line, i) => ctx.fillText(line, x + width / 2, top + size * (0.85 + i * 1.1), width - 48))
    ctx.translate(x + width / 2 - 23, top + lines.length * size * 1.1 + 10)
    ctx.scale(1.35, 1.35)
    ctx.lineWidth = 1.25
    ctx.stroke(new Path2D(HEART))
  }
  if (pin.kind === 'say' && pin.goal) {
    const shade = ctx.createLinearGradient(0, y + height * 0.3, 0, y + height)
    shade.addColorStop(0, 'rgb(20 7 12 / 0)')
    shade.addColorStop(1, 'rgb(20 7 12 / 0.88)')
    ctx.fillStyle = shade
    ctx.fillRect(x, y, width, height)
    const { lines, size } = fit(ctx, sayingOf(pin.goal), width - 56, height - 60, Math.min(width * 0.115, 60))
    ctx.fillStyle = '#f7ece4'
    ctx.textAlign = 'left'
    lines.forEach((line, i) => ctx.fillText(line, x + 28, y + height - 34 - (lines.length - 1 - i) * size * 1.1, width - 56))
  }
  ctx.restore()
}

/** The largest text that fits, at most as large as asked. */
function fit(ctx: CanvasRenderingContext2D, text: string, width: number, height: number, largest: number): { lines: string[]; size: number } {
  for (let size = Math.round(largest); ; size -= 2) {
    ctx.font = `italic ${size}px "EB Garamond Variable", serif`
    const measure = (part: string) => ctx.measureText(part).width
    const lines = wrap(text, measure, width)
    if (size <= 22 || (lines.length * size * 1.1 <= height && lines.every((line) => measure(line) <= width))) return { lines: balanced(text, measure, width), size }
  }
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

/** The same number of lines, about as long as each other, so no word is left alone on the last one. */
export function balanced(text: string, measure: (part: string) => number, room: number): string[] {
  let best = wrap(text, measure, room)
  for (let part = 0.95; part > 0.4; part -= 0.05) {
    const narrower = wrap(text, measure, room * part)
    if (narrower.length > best.length || narrower.some((line) => measure(line) > room * part)) break
    best = narrower
  }
  return best
}
