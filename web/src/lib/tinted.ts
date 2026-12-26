import type { CSSProperties } from 'react'

/** Gives an element and everything in it the color of a goal. */
export const tinted = (color?: string) => (color ? { '--goal': color } as CSSProperties : undefined)
