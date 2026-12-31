import { setCurrency } from './currency'
import { guess } from './kinds'

beforeEach(() => setCurrency('IDR'))

it.each([
  ['Exercise 3 times a week', { kind: 'habit', perWeek: 3 }], ['Olahraga 3x seminggu', { kind: 'habit', perWeek: 3 }], ['Tidur sebelum jam 11', { kind: 'habit' }], ['Sleep before 11', { kind: 'habit' }],
  ['Meditate 5 minutes', { kind: 'habit' }], ['Read scripture every day', { kind: 'habit' }], ['Menabung tiap gajian', { kind: 'habit' }],
  ['Save 24 million', { kind: 'number', amount: 24e6, unit: 'IDR' }], ['Nabung 10 juta', { kind: 'number', amount: 10e6, unit: 'IDR' }], ['Dana darurat Rp 15.000.000', { kind: 'number', amount: 15e6, unit: 'IDR' }],
  ['Save $5,000', { kind: 'number', amount: 5000, unit: 'USD' }], ['Nabung 500rb', { kind: 'number', amount: 5e5, unit: 'IDR' }], ['Read 12 books', { kind: 'number', amount: 12, unit: 'books' }], ['Baca 12 buku', { kind: 'number', amount: 12, unit: 'buku' }],
  ['Kunjungi 3 tempat baru', { kind: 'number', amount: 3, unit: 'tempat' }], ['Tabungan 1,5 juta', { kind: 'number', amount: 15e5, unit: 'IDR' }],
  ['Run 10K', { kind: 'project' }], ['Lari 5 km', { kind: 'project' }], ['IELTS 7', { kind: 'habit' }], ['Get a passport', { kind: 'project' }], ['Bikin paspor', { kind: 'project' }], ['Selesaikan skripsi', { kind: 'project' }],
  ['Pindah ke tempat sendiri 2027', { kind: 'project' }], ['Something else entirely', { kind: 'habit' }], ['', { kind: 'habit' }], ['9'.repeat(80), { kind: 'habit' }],
])('%s', (title, want) => expect(guess(title)).toEqual(want))

it('takes the money of the person, unless the name says another', () => {
  setCurrency('USD')
  expect(guess('Save 24 million').unit).toBe('USD')
  expect(guess('Nabung 10 juta').unit).toBe('IDR')
  expect(guess('Save €500').unit).toBe('EUR')
  setCurrency('IDR')
})
