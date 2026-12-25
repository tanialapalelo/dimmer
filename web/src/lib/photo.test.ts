import { fitWithin } from './photo'

it('scales the long side to the limit and never enlarges', () => {
  expect(fitWithin(4000, 3000, 1080)).toEqual({ width: 1080, height: 810 })
  expect(fitWithin(3000, 4000, 1080)).toEqual({ width: 810, height: 1080 })
  expect(fitWithin(800, 600, 1080)).toEqual({ width: 800, height: 600 })
  expect(fitWithin(5000, 1, 1080)).toEqual({ width: 1080, height: 1 })
})
