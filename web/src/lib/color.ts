/** How colorful a goal's photo is: nearly grey at first, full color at 100 steps. */
export function saturation(steps: number): number {
  return Math.min(1, 0.05 + 0.95 * Math.sqrt(steps / 100))
}
