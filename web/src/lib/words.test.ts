import { INDONESIAN } from './indonesian'
import { TEMPLATES, ideaFor, type Topic } from './ideas'
import { readNumber, written } from './progress'
import { fromServer, setLanguage, t } from './words'

const server = Object.values(import.meta.glob<string>('../../../internal/**/*.go', { eager: true, import: 'default', query: '?raw' })).join('\n')

afterEach(() => setLanguage('en'))

describe('Indonesian', () => {
  it('has every message the server shows to people', () => {
    const messages = [...server.matchAll(/(?:Message: |InvalidError\{"\w+", |writeError\(w, [\w.]+, "\w+", )"([^"]+)"/g)].map((m) => m[1]!)
      .filter((m) => /^[A-Z]/.test(m)) // the others are for programs that call the API wrongly
    expect(messages.length).toBeGreaterThan(20)
    expect(messages.filter((m) => !(m in INDONESIAN) && m !== 'The answer must be done, low or later.')).toEqual([])
  })

  it('fills in the same values as in English', () => {
    const names = (text: string) => [...text.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort()
    for (const [english, indonesian] of Object.entries(INDONESIAN)) expect(names(indonesian), english).toEqual(names(english))
  })

  it('leaves an unknown message as it is', () => {
    setLanguage('id')
    expect(t('{n} steps', { n: 3 })).toBe('3 langkah')
    expect(fromServer('Something new.')).toBe('Something new.')
  })

  it('writes numbers so that they are read back as the same', () => {
    setLanguage('id')
    expect(written(1500000)).toBe('1.500.000')
    for (const n of [0.5, 12.25, 1000, 1234.5, 1500000]) expect(readNumber(written(n))).toBe(n)
  })
})

it.each(['en', 'id'] as const)('recognizes its own ideas by name: %s', (language) => {
  setLanguage(language)
  for (const topic of TEMPLATES as Topic[]) {
    const idea = ideaFor({ title: '', topic })
    expect(ideaFor({ title: idea.title }).title).toBe(idea.title)
    for (const text of [idea.title, idea.line, idea.low, idea.medium, idea.full]) expect(text).toBeTruthy()
    expect(idea.line.length).toBeLessThanOrEqual(60)
  }
})

it('starts in Indonesian on the front page for people who search in it, unless another language was chosen', async () => {
  localStorage.removeItem('dimmer-language')
  window.history.replaceState(null, '', '/id')
  try {
    vi.resetModules()
    expect((await import('./words')).language()).toBe('id')
    localStorage.setItem('dimmer-language', 'en')
    vi.resetModules()
    expect((await import('./words')).language()).toBe('en')
  } finally {
    localStorage.removeItem('dimmer-language')
    window.history.replaceState(null, '', '/')
    document.documentElement.lang = 'en'
  }
})
