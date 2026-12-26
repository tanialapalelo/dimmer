import { useEffect, useRef, type ClipboardEvent, type KeyboardEvent } from 'react'
import { readLines, writeLines, type Line } from '../lib/outline'
import { t } from '../lib/words'
import { Close } from './Icons'

/** The breakdown of a goal as a list to type in: big parts with small steps under them. */
export function Pieces({ text, onChange }: { text: string; onChange: (text: string) => void }) {
  const lines = readLines(text)
  const list = useRef<HTMLUListElement>(null)
  const focus = useRef<number>(undefined) // the line to type in after the next change

  useEffect(() => {
    if (focus.current === undefined) return
    list.current?.querySelectorAll('textarea')[focus.current]?.focus()
    focus.current = undefined
  })

  function change(next: Line[], line?: number) {
    focus.current = line
    onChange(writeLines(next))
  }
  /** Where the part that starts at this line ends. */
  const endOf = (i: number) => {
    const next = lines.findIndex((l, j) => j > i && !l.small)
    return next < 0 ? lines.length : next
  }
  const put = (i: number, ...added: Line[]) => change(lines.toSpliced(i, 0, ...added), i + added.length - 1)
  const remove = (i: number, to?: number) => change(lines.toSpliced(i, lines[i]!.small ? 1 : endOf(i) - i), to)

  function press(e: KeyboardEvent, i: number) {
    if (e.nativeEvent.isComposing) return
    const { small, title } = lines[i]!
    if (e.key === 'Enter') {
      e.preventDefault() // a new line, not a saved goal
      if (small && !title) change(lines.with(i, { small: false, title: '' }), i)
      else put(i + 1, { small: true, title: '' })
    }
    if (e.key === 'Backspace' && !title && (small || endOf(i) === i + 1)) {
      e.preventDefault()
      remove(i, Math.max(0, i - 1))
    }
  }
  function paste(e: ClipboardEvent, i: number) {
    const pasted = readLines(e.clipboardData.getData('text')).filter((l) => l.title)
    if (pasted.length < 2) return
    e.preventDefault()
    const own = lines[i]!.title ? 1 : 0 // an empty line makes room for what is pasted
    change(lines.toSpliced(i + own, 1 - own, ...pasted), i + own + pasted.length - 1)
  }

  const nameOf = (i: number) => {
    const part = lines.slice(0, i + 1).filter((l) => !l.small).length
    return lines[i]!.small ? t('Step {n} of part {part}', { n: i - lines.slice(0, i).findLastIndex((l) => !l.small), part }) : t('Part {n}', { n: part })
  }
  return (
    <div className="pieces-edit" role="group" aria-label={t('Small steps')}>
      <ul ref={list}>
        {lines.map(({ small, title }, i) => (
          <li key={i} data-small={small}>
            <textarea rows={1} name={i ? undefined : 'pieces'} value={title} maxLength={120} enterKeyHint="next" placeholder={small ? t('A small step') : t('A part of the goal')}
              aria-label={nameOf(i)}
              onChange={(e) => onChange(writeLines(lines.with(i, { small, title: e.target.value.replace(/\n/g, ' ') })))} onKeyDown={(e) => press(e, i)} onPaste={(e) => paste(e, i)} />
            <button type="button" aria-label={t('Remove {name}', { name: title || t('empty line') })} onClick={() => remove(i)}><Close /></button>
          </li>
        ))}
      </ul>
      <div className="row">
        <button type="button" className="word" onClick={() => put(lines.length, { small: true, title: '' })}>{t('Add a step')}</button>
        <button type="button" className="word" onClick={() => put(lines.length, { small: false, title: '' })}>{t('Add a part')}</button>
      </div>
    </div>
  )
}
