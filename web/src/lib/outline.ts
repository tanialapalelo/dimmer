import type { Piece, PieceInput } from './api'

/** Reads pieces from plain text: one per line, and smaller ones start with a dash. */
export function readOutline(text: string): PieceInput[] {
  const pieces: PieceInput[] = []
  for (const line of text.split('\n')) {
    const small = /^\s*[-*•]/.test(line)
    const title = line.replace(/^\s*[-*•]*\s*/, '').trim()
    if (!title) continue
    const last = pieces[pieces.length - 1]
    if (small && last) last.pieces.push(title)
    else pieces.push({ title, pieces: [] })
  }
  return pieces
}

export const writeOutline = (pieces: Piece[]) =>
  pieces.map((p) => [p.title, ...p.pieces.map((s) => `- ${s.title}`)].join('\n')).join('\n')
