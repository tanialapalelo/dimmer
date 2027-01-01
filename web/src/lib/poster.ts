import { stepFor } from './api'
import { YEAR_ON_BOARD, inColumns, sayOf, type Pin } from './pins'
import { percentOf, progressOf, wayOf } from './progress'
import { thisScreen, type Screen } from './screen'
import { fromServer, t } from './words'

/** What the picture is for. The first three are for a screen: these are common sizes, and sizeOf fits them to this device. */
export const SHAPES = {
  phone: { width: 1080, height: 2340, columns: 3, least: 1, most: 4 },
  tablet: { width: 1440, height: 1920, columns: 4, least: 2, most: 5 },
  laptop: { width: 1920, height: 1200, columns: 5, least: 2, most: 7 },
  story: { width: 1080, height: 1920, columns: 3, least: 1, most: 4 },
  post: { width: 1080, height: 1350, columns: 3, least: 1, most: 4 },
  square: { width: 1080, height: 1080, columns: 3, least: 1, most: 4 },
} as const
export type Shape = 'board' | keyof typeof SHAPES // 'board' is all of it, as high as it gets

/** The picture is laid out on `width` by `height`, and drawn `scale` times as large. */
export function sizeOf(shape: keyof typeof SHAPES, screen: Screen | undefined = thisScreen()): { width: number; height: number; scale: number } {
  const { width, height } = SHAPES[shape]
  if (!screen || screen.kind !== shape) return { width, height, scale: 1 }
  const [wide, high] = shape === 'laptop' ? [screen.long, screen.short] : [screen.short, screen.long]
  return { width, height: Math.round((width * high) / wide), scale: Math.max(1, wide / width) }
}

const GAP = 14
export const HEART = 'M17 23C8 16 4 12 5 7c1-4 8-5 12 1 4-6 11-5 12-1 1 5-4 9-12 16z'

export interface Tile { pin: Pin; x: number; y: number; width: number; height: number }
export interface Frame { shape: Shape; columns: number; year: boolean }

const BOARD_COLUMN = 420
const MOST_PIXELS = 12_000_000 // more than this, and some phones draw nothing
const MOST_SIDE = 8000

const widthOf = ({ shape, columns }: Frame) => (shape === 'board' ? columns * (BOARD_COLUMN + GAP) + GAP : SHAPES[shape].width)
const columnWidth = (frame: Frame) => (widthOf(frame) - GAP * (frame.columns + 1)) / frame.columns
/** Room for the year, above the first column. */
const yearRoom = (frame: Frame) => (frame.year ? Math.round(Math.min(columnWidth(frame), 526) * 0.62) : 0)

/** How many of these pins, from the top, fill the picture without being squeezed or stretched much. */
export function fitting(pins: Pin[], frame: Frame): number {
  if (frame.shape === 'board') return pins.length
  const width = columnWidth(frame)
  const room = (sizeOf(frame.shape).height * frame.columns - yearRoom(frame)) / width
  let used = 0
  for (const [i, pin] of pins.entries()) {
    const next = used + pin.height + GAP / width
    if (i >= frame.columns && next - room > room - used) return i
    used = next
  }
  return pins.length
}

/** Where everything goes: columns that all end at the bottom of the picture. */
export function layOut(pins: Pin[], wanted: Frame): { width: number; height: number; tiles: Tile[] } {
  const frame = { ...wanted, columns: Math.max(1, Math.min(wanted.columns, pins.length)) }
  const width = columnWidth(frame)
  const year = yearRoom(frame)
  // The whole board has each pin in the column where it is on the screen.
  const start = frame.shape === 'board' ? YEAR_ON_BOARD : year / width
  let columns = inColumns(pins, frame.columns, frame.year ? start : 0)
  if (columns.some((c) => c.length === 0)) columns = inColumns(pins, frame.columns, 0) // no part of the picture stays empty
  const used = pins.reduce((sum, pin) => sum + pin.height * width + GAP, 0) + (year || GAP) + GAP * (frame.columns - 1)
  const height = frame.shape === 'board' ? Math.round(used / frame.columns) : sizeOf(frame.shape).height
  const tiles = columns.flatMap((column, i) => {
    const top = i === 0 && year ? year : GAP
    const room = height - top - GAP * column.length
    const total = column.reduce((sum, pin) => sum + pin.height, 0)
    let y = top
    return column.map((pin): Tile => {
      const height = (room * pin.height) / total
      const tile = { pin, x: GAP + i * (width + GAP), y, width, height }
      y += height + GAP
      return tile
    })
  })
  return { width: widthOf(frame), height, tiles }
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
export async function drawPoster(pins: Pin[], frame: Frame, year: number, colors: Map<string, string>, loaded: Loaded = new Map()): Promise<Blob> {
  const { width, height, tiles } = layOut(pins, frame)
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
  const canvas = document.createElement('canvas')
  const wanted = frame.shape === 'board' ? 1 : sizeOf(frame.shape).scale
  const scale = Math.min(wanted, MOST_SIDE / Math.max(width, height), Math.sqrt(MOST_PIXELS / (width * height)))
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas is not available')
  ctx.scale(scale, scale)
  ctx.fillStyle = '#170a12'
  ctx.fillRect(0, 0, width, height)
  if (frame.year) {
    const room = Math.min(tiles[0]?.width ?? width, 526)
    ctx.textAlign = 'center'
    ctx.fillStyle = '#f7ece4'
    ctx.font = `500 ${Math.round(room * 0.46)}px "EB Garamond Variable", serif`
    ctx.fillText(String(year), GAP + (tiles[0]?.width ?? width - 2 * GAP) / 2, room * 0.485, room)
  }
  tiles.forEach((tile, i) => paint(ctx, tile, 'goal' in tile.pin && tile.pin.goal ? colors.get(tile.pin.goal.id) : undefined, photos[i]))
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('could not make the picture'))), 'image/jpeg', 0.9)
  })
}

function paint(ctx: CanvasRenderingContext2D, { pin, x, y, width, height }: Tile, color?: string, photo?: ImageBitmap): void {
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(x, y, width, height, 26)
  ctx.clip()
  ctx.fillStyle = pin.kind === 'words' ? '#fbeedd' : color ?? '#3a1f2b'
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
  if (pin.kind === 'way') {
    const { goal } = pin
    const line = progressOf(goal) !== undefined
    const [left, room] = [x + 28, width - 56]
    ctx.fillStyle = ctx.strokeStyle = '#fbeedd'
    ctx.textAlign = 'left'
    const title = fit(ctx, goal.title, room, height * 0.42, Math.min(width * 0.115, 60))
    const small = Math.max(20, Math.round(title.size * 0.68))
    const measured = (text: string) => { ctx.font = `${small}px "EB Garamond Variable", serif`; return wrap(text, (part) => ctx.measureText(part).width, room) }
    const texts = [...measured(wayOf(goal)), ...(goal.reached ? [] : measured(t('Next: {step}', { step: stepFor(goal, 'medium') })))]
    const above = title.lines.length * title.size * 1.1 + (line ? 44 : 14)
    const lines = texts.slice(0, Math.max(1, Math.floor((height - 40 - above) / (small * 1.35))))
    if (lines.length < texts.length) lines[lines.length - 1] += '…'
    let at = y + Math.max(16, (height - above - lines.length * small * 1.35) / 2)
    ctx.font = `italic ${title.size}px "EB Garamond Variable", serif`
    title.lines.forEach((text, i) => ctx.fillText(text, left, at + title.size * (0.85 + i * 1.1), room))
    at += above
    if (line) {
      const walked = left + (room * percentOf(goal)) / 100
      ctx.lineWidth = 2
      ctx.globalAlpha = 0.5
      ctx.stroke(new Path2D(`M${left} ${at - 20}H${left + room}`))
      ctx.globalAlpha = 1
      ctx.lineWidth = 4
      ctx.stroke(new Path2D(`M${left} ${at - 20}H${walked}`))
      ctx.beginPath()
      ctx.arc(Math.min(left + room - 8, Math.max(left + 8, walked)), at - 20, 8, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.font = `${small}px "EB Garamond Variable", serif`
    lines.forEach((text, i) => ctx.fillText(text, left, at + small * (0.9 + i * 1.35), room))
  }
  const say = sayOf(pin)
  if (say) {
    const shade = ctx.createLinearGradient(0, y + height * 0.3, 0, y + height)
    shade.addColorStop(0, 'rgb(20 7 12 / 0)')
    shade.addColorStop(1, 'rgb(20 7 12 / 0.88)')
    ctx.fillStyle = shade
    ctx.fillRect(x, y, width, height)
    const { lines, size } = fit(ctx, say, width - 56, height - 60, Math.min(width * 0.115, 60))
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
