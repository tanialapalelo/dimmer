import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { Safe } from './Safe'

it('shows a way back instead of an empty screen', () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const Broken = () => { throw new Error('broken') }
  render(<Safe><Broken /></Safe>)
  expect(screen.getByRole('alert')).toHaveTextContent('What you saved is still there')
  expect(screen.getByRole('button', { name: 'Open Dimmer again' })).toBeVisible()
  log.mockRestore()
})
