import { saturation } from './color'

it('starts nearly grey, moves fast early, and is full at 100 steps', () => {
  expect(saturation(0)).toBeCloseTo(0.05)
  expect(saturation(25)).toBeCloseTo(0.525)
  expect(saturation(100)).toBe(1)
  expect(saturation(300)).toBe(1)
})
