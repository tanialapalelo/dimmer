/** The screen of this device, so a picture can fit it exactly. */
export interface Screen { kind: 'phone' | 'tablet' | 'laptop'; short: number; long: number } // in real pixels

export function screenFrom(width: number, height: number, density: number, finger: boolean): Screen {
  const [short, long] = [Math.min(width, height), Math.max(width, height)] // some phones turn these around, others don't
  const kind = !finger ? 'laptop' : short < 600 ? 'phone' : 'tablet'
  return { kind, short: Math.round(short * density), long: Math.round(long * density) }
}

export function thisScreen(): Screen | undefined {
  if (!(window.screen?.width > 0 && window.screen.height > 0) || typeof window.matchMedia !== 'function') return undefined
  return screenFrom(window.screen.width, window.screen.height, window.devicePixelRatio || 1, window.matchMedia('(pointer: coarse)').matches)
}
