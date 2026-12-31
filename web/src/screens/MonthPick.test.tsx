import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { DateInput } from './DatePick'
import { MonthPick } from './MonthPick'

it('opens under its button, and gives the button back after a choice or Escape', async () => {
  const user = userEvent.setup()
  const onPick = vi.fn()
  render(<DateInput label="Trip" value="2027-01-31" min="2027-01-15" onPick={onPick} />)
  const button = screen.getByRole('button', { name: 'Trip: 31 January 2027' })
  await user.click(button)
  expect(screen.getByRole('button', { name: '31 January 2027' })).toHaveFocus()
  await user.keyboard('{Escape}')
  expect(button).toHaveFocus()
  await user.click(button)
  await user.click(screen.getByRole('button', { name: 'Next month' }))
  await user.click(screen.getByRole('button', { name: '14 February 2027' }))
  expect(onPick).toHaveBeenCalledWith('2027-02-14')
  expect(screen.queryByRole('group', { name: 'Trip' })).toBeNull()
})

it('is walked with the keyboard, and stops at the first and last day', async () => {
  const user = userEvent.setup()
  const onPick = vi.fn()
  render(<MonthPick label="Trip" value="" min="2027-01-29" max="2028-03-10" onPick={onPick} />)
  expect(screen.getByRole('button', { name: '28 January 2027' })).toBeDisabled()
  await user.keyboard('{ArrowLeft}')
  expect(screen.getByRole('button', { name: '29 January 2027' })).toHaveFocus()
  await user.keyboard('{PageDown}') // February has no 29th
  expect(screen.getByRole('button', { name: '28 February 2027' })).toHaveFocus()
  await user.keyboard('{ArrowRight}{Shift>}{PageDown}{/Shift}{PageDown}')
  expect(screen.getByRole('button', { name: '10 March 2028' })).toHaveFocus()
  await user.keyboard('{Enter}')
  expect(onPick).toHaveBeenCalledWith('2028-03-10')
  await user.click(screen.getByRole('button', { name: '2027' }))
  expect(screen.getByText('March 2027')).toBeVisible()
})
