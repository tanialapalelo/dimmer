import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { ApiError, api, messageOf, photoUrl, stepCount, type Goal, type GoalInput } from '../lib/api'
import { shrinkPhoto } from '../lib/photo'
import { Battery } from './Icons'

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const EMPTY: GoalInput = { title: '', why: '', stepLow: '', stepMedium: '', stepFull: '', days: [], remindAt: '19:30' }

const REQUIRED: [keyof GoalInput, string][] = [
  ['title', 'Name your goal.'],
  ['why', 'Add why it matters to you.'],
  ['stepLow', 'Add a low energy step.'],
  ['stepMedium', 'Add a medium energy step.'],
  ['stepFull', 'Add a full energy step.'],
  ['remindAt', 'Pick a time.'],
]

interface Props {
  heading: string
  goal?: Goal
  onSaved: () => Promise<void>
  onCancel?: () => void
}

export function GoalForm({ heading, goal, onSaved, onCancel }: Props) {
  const [input, setInput] = useState<GoalInput>(() => {
    if (!goal) return EMPTY
    const { title, why, stepLow, stepMedium, stepFull, days, remindAt } = goal
    return { title, why, stepLow, stepMedium, stepFull, days, remindAt }
  })
  const [photo, setPhoto] = useState<Blob>()
  const [preview, setPreview] = useState<string>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [preparing, setPreparing] = useState(false)
  const latestPick = useRef(0)
  const [asking, setAsking] = useState(false)
  // Set once the goal exists, so a retry after a failed photo never makes a second goal.
  const savedId = useRef(goal?.id)
  const form = useRef<HTMLFormElement>(null)

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])

  function set<K extends keyof GoalInput>(key: K, value: GoalInput[K]) {
    setInput((old) => ({ ...old, [key]: value }))
  }

  function explain(message: string, field?: string) {
    setError(message)
    if (field) form.current?.querySelector<HTMLElement>(`[name="${field}"]`)?.focus()
  }

  async function choosePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = '' // so the same photo can be picked again
    if (!file) return
    const pick = ++latestPick.current
    setError('')
    setPreparing(true)
    try {
      const small = await shrinkPhoto(file)
      if (pick !== latestPick.current) return // a newer photo was picked meanwhile
      setPhoto(small)
      setPreview(URL.createObjectURL(small))
    } catch {
      if (pick === latestPick.current) setError("That photo couldn't be opened. Try a JPEG or PNG.")
    } finally {
      if (pick === latestPick.current) setPreparing(false)
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy || preparing) return
    const missing = REQUIRED.find(([key]) => !String(input[key]).trim())
    if (missing) return explain(missing[1], missing[0])
    if (input.days.length === 0) return explain('Pick at least one day.')
    await run(async () => {
      if (savedId.current) await api.updateGoal(savedId.current, input)
      else savedId.current = (await api.createGoal(input)).id
      if (photo) await api.setPhoto(savedId.current, photo)
      await onSaved()
    })
  }

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (e) {
      explain(messageOf(e), e instanceof ApiError ? e.field : undefined)
    } finally {
      setBusy(false)
    }
  }

  const shown = preview ?? (goal?.photoVersion ? photoUrl(goal) : undefined)
  const text = (key: 'title' | 'why' | 'stepLow' | 'stepMedium' | 'stepFull', max: number, placeholder: string) => ({
    name: key, value: input[key], maxLength: max, placeholder, onChange: (e: ChangeEvent<HTMLInputElement>) => set(key, e.target.value),
  })

  return (
    <form className="stack" ref={form} onSubmit={submit} noValidate>
      <h1>{heading}</h1>
      <label className="photo-pick">
        {shown && <img src={shown} alt="" />}
        <span>{preparing ? 'Preparing photo…' : shown ? 'Change photo' : 'Add a photo'}</span>
        <input type="file" accept="image/*" aria-label="Photo" onChange={choosePhoto} />
      </label>
      <label className="field">Goal<input {...text('title', 80, 'Run a 10K')} /></label>
      <label className="field">Why it matters<input {...text('why', 200, 'To feel strong again')} /></label>
      <fieldset className="levels">
        <legend>One step for each energy level</legend>
        <label><Battery level="low" /><span>Low</span><input {...text('stepLow', 120, 'Walk for 10 minutes')} /></label>
        <label><Battery level="medium" /><span>Medium</span><input {...text('stepMedium', 120, 'Run 3 km')} /></label>
        <label><Battery level="full" /><span>Full</span><input {...text('stepFull', 120, 'Run 6 km')} /></label>
      </fieldset>
      <fieldset>
        <legend>Remind me on</legend>
        <div className="days">
          {DAYS.map((name, i) => {
            const day = i + 1
            const on = input.days.includes(day)
            return (
              <button key={name} type="button" aria-label={name} aria-pressed={on}
                onClick={() => set('days', on ? input.days.filter((d) => d !== day) : [...input.days, day].sort())}>
                {name[0]}
              </button>
            )
          })}
        </div>
      </fieldset>
      <label className="field">At<input type="time" name="remindAt" value={input.remindAt} onChange={(e) => set('remindAt', e.target.value)} /></label>
      {error && <p role="alert">{error}</p>}
      <button className="primary" disabled={busy || preparing}>Save goal</button>
      {onCancel && <button type="button" className="secondary" onClick={onCancel}>Cancel</button>}
      {goal && !asking && <button type="button" className="plain" onClick={() => setAsking(true)}>Delete goal</button>}
      {goal && asking && (
        <button type="button" className="plain" disabled={busy} onClick={() => run(async () => { await api.deleteGoal(goal.id); await onSaved() })}>
          Delete {goal.title} and its {stepCount(goal.steps)}
        </button>
      )}
    </form>
  )
}
