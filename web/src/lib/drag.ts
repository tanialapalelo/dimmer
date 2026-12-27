import { useRef, type HTMLAttributes } from 'react'

/** Dragging one thing onto another with a mouse. On a phone, tapping does the same. */
export function useDrag(choose: (id?: string) => void, place: (from: string, to: string) => void) {
  const dragged = useRef<string>(undefined)
  return (id: string): HTMLAttributes<HTMLElement> => ({
    draggable: true,
    onDragStart: (e) => { dragged.current = id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); choose(id) },
    onDragOver: (e) => { if (dragged.current) e.preventDefault() },
    onDrop: (e) => { e.preventDefault(); const from = dragged.current; dragged.current = undefined; if (from && from !== id) place(from, id) },
    onDragEnd: () => { if (dragged.current) choose(); dragged.current = undefined }, // dropped nowhere
  })
}
