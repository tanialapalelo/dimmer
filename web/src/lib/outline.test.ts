import { firstOpen } from './outline'

it('finds the step that Dimmer gives next', () => {
  const step = (title: string, done: boolean) => ({ id: title, title, done, pieces: [] })
  const old = [{ ...step('Start', false), pieces: [step('Buy shoes', true), step('Run 1 km', false)] }, step('Run 5 km', false)]
  const text = 'Start\n- Buy shoes\n- Run 1 km\nRun 5 km'
  expect(firstOpen(text, [])).toBe('Buy shoes')
  expect(firstOpen(text, old)).toBe('Run 1 km')
  expect(firstOpen('', old)).toBeUndefined()
})
