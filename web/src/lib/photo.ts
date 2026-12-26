const LONG_SIDE = 1080
const QUALITY = 0.8

export function fitWithin(width: number, height: number, limit: number): { width: number; height: number } {
  const scale = Math.min(1, limit / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

const light = (r: number, g: number, b: number) => r * 0.3 + g * 0.59 + b * 0.11
const between = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n))

/** Brings any photo to the look of the board: the same darkness, calmer colors and a warm tone. */
export function matchBoard(data: Uint8ClampedArray): void {
  const counts = new Uint32Array(256)
  const total = data.length / 4
  let saturation = 0
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = [data[i]!, data[i + 1]!, data[i + 2]!]
    counts[Math.floor(light(r, g, b))]!++
    saturation += (Math.max(r, g, b) - Math.min(r, g, b)) / 255 / total
  }
  const darkerThan = (share: number) => {
    let seen = 0
    return counts.findIndex((n) => (seen += n) >= total * share)
  }
  const black = darkerThan(0.01)
  const white = Math.max(darkerThan(0.995), black + 40)
  const stretch = (l: number) => between((l - black) / (white - black), 0, 1)
  const middle = counts.reduce((sum, n, l) => sum + (stretch(l) * n) / total, 0)
  const curve = between(Math.log(0.33) / Math.log(between(middle, 0.04, 0.96)), 0.75, 3.2)
  const color = Math.min(0.86, 0.2 / Math.max(saturation, 0.01))
  const top = middle > 0.7 ? 0.8 : 0.94 // a page or a screenshot must not shine
  const warm = [1.05, 0.985, 0.92]
  const lift = [9, 5, 4]
  for (let i = 0; i < data.length; i += 4) {
    const l = light(data[i]!, data[i + 1]!, data[i + 2]!)
    const y = stretch(l) ** curve * top
    for (let j = 0; j < 3; j++) {
      const own = l > 1 ? (data[i + j]! * y * 255) / l : 0
      data[i + j] = (y * 255 + (own - y * 255) * color) * warm[j]! + lift[j]! * (1 - y)
    }
  }
}

/** Redraws a photo as a small JPEG. Only pixels survive, so its location data doesn't leave the phone. */
export async function shrinkPhoto(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const canvas = document.createElement('canvas')
  Object.assign(canvas, fitWithin(bitmap.width, bitmap.height, LONG_SIDE))
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('canvas is not available')
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
  matchBoard(image.data)
  ctx.putImageData(image, 0, 0)
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('could not encode the photo'))), 'image/jpeg', QUALITY)
  })
}
