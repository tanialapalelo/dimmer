import { goal } from '../test/server'
import { inputOf, keepFinished, readSteps, stepsFrom, stepsOf, withDates } from './steps'

const piece = (title: string, more = {}) => ({ id: title, title, heading: false, done: false, doneOn: null, due: null, own: false, ...more })

it('reads a list that was made somewhere else', () => {
  expect(readSteps('1. Collect the documents\n2) Book an appointment\n\n - Pick it up\n• Done\n2027 plan')).toEqual(['Collect the documents', 'Book an appointment', 'Pick it up', 'Done', '2027 plan'])
})

it('saves only what someone chose', () => {
  const steps = stepsFrom([piece('Learn', { heading: true }), piece('A', { due: '2027-01-01' }), piece('B', { due: '2027-02-01', own: true }), piece('C', { own: true })])
  expect(inputOf([...steps, ...stepsOf([' New ', ' '])])).toEqual([{ id: 'Learn', title: 'Learn', heading: true }, { id: 'A', title: 'A' }, { id: 'B', title: 'B', due: '2027-02-01', own: true }, { id: 'C', title: 'C', due: null, own: true }, { title: 'New' }])
})

it('keeps finished steps in front of a new plan', () => {
  expect(keepFinished(stepsFrom([piece('A', { done: true }), piece('B')]), stepsOf(['A', 'C'])).map((s) => s.title)).toEqual(['A', 'C'])
})

it('goes around full days, a break and what is finished', () => {
  vi.useFakeTimers({ now: new Date(2027, 0, 4, 9) })
  const other = goal('x', 'X', { kind: 'project', pieces: ['1', '2', '3'].map((t) => piece(t, { due: '2027-01-09' })) })
  const dated = withDates([...stepsFrom([piece('Old', { done: true }), piece('Part', { heading: true })]), ...stepsOf(['A', 'B'])], { deadline: '2027-01-20', others: [other], breakUntil: '2027-01-08' })
  expect(dated.map((s) => s.due)).toEqual([null, null, '2027-01-10', '2027-01-20'])
  vi.useRealTimers()
})
