import type { Piece, PieceInput } from './api'

/** One line of the text while someone is still typing it, so it may be empty. There is always at least one. */
export interface Line { small: boolean; title: string }

export function readLines(text: string): Line[] {
  return text.split(/\r?\n/).map((line, i) => {
    const small = i > 0 && /^\s*[-*•]/.test(line)
    return { small, title: small ? line.replace(/^\s*[-*•] ?/, '') : line }
  })
}

export const writeLines = (lines: Line[]) => lines.map(({ small, title }) => (small ? `- ${title}` : title)).join('\n')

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

/** The first step in the text that isn't finished: the one Dimmer gives next. */
export function firstOpen(text: string, old: Piece[]): string | undefined {
  const done = new Set(old.flatMap((p) => (p.pieces.length ? p.pieces : [p]).filter((s) => s.done).map((s) => s.title)))
  return readOutline(text).flatMap((p) => (p.pieces.length ? p.pieces : [p.title])).find((title) => !done.has(title))
}

export const writeOutline = (pieces: PieceInput[]) =>
  pieces.map((p) => [p.title, ...p.pieces.map((s) => `- ${s}`)].join('\n')).join('\n')

/** A new plan behind the pieces that are finished already, so their work is never lost. */
export function keepFinished(old: Piece[], plan: PieceInput[]): PieceInput[] {
  const kept = old
    .filter((p) => p.done || p.pieces.some((s) => s.done))
    .map((p) => ({ title: p.title, pieces: p.pieces.filter((s) => s.done).map((s) => s.title) }))
  for (const p of plan) {
    const same = kept.find((k) => k.title === p.title)
    if (same) same.pieces.push(...p.pieces.filter((s) => !same.pieces.includes(s)))
    else kept.push({ title: p.title, pieces: [...p.pieces] })
  }
  return kept
}
