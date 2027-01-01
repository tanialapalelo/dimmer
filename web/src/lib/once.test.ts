import { expect, test } from 'vitest'
import { once } from './once'

test('a try after a lost answer has the same ID, and the next tap a new one', async () => {
  const seen: string[] = []
  const save = (lost: boolean) => (id: string) => { seen.push(id); return lost ? Promise.reject(new Error('offline')) : Promise.resolve() }
  await expect(once('read 2027-01-01', save(true))).rejects.toThrow('offline')
  await once('read 2027-01-01', save(false))
  await once('read 2027-01-01', save(false))
  await once('run 2027-01-01', save(false))
  expect(seen[1]).toBe(seen[0])
  expect(new Set(seen).size).toBe(3)
})
