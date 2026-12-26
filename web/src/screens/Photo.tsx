import type { ImgHTMLAttributes } from 'react'
import { sizesOf } from '../lib/photos'

/** A photo that says nothing the words around it don't. width is how wide it is shown, like "50vw". */
export const Photo = ({ src, width, ...more }: { src: string; width: string } & Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'width' | 'alt'>) => (
  <img alt="" sizes={width} srcSet={sizesOf(src)} src={src} decoding="async" {...more} />
)
