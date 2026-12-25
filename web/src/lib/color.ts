// White words stay readable on all of these.
const COLORS = ['#c2410c', '#0f766e', '#1d4ed8', '#a21caf', '#b91c1c', '#4d7c0f']

/** A goal without a photo gets a color of its own, the same one every time. */
export function goalColor(id: string): string {
  let sum = 0
  for (const letter of id) sum += letter.charCodeAt(0)
  return COLORS[sum % COLORS.length]!
}
