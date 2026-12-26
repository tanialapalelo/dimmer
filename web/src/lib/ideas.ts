import { IDEAS_ID } from './ideas.id'
import type { Goal } from './api'
import { language } from './words'

export type Topic = 'money' | 'run' | 'food' | 'move' | 'read' | 'travel' | 'work' | 'care' | 'calm' | 'people'

/** The part of an idea that is written in the person's language. */
export interface Written {
  title: string // a goal to start from
  line: string
  low: string
  medium: string
  full: string
  pieces: string // one per line, smaller ones start with "- "
}

/** What a goal's words suggest: pictures, an icon and first steps, so nobody starts from an empty form. */
export interface Idea extends Written {
  color: string // dark enough for cream words
  photos: string[] // file names in src/photos, best first
  icon: 'heart' | 'bow' | 'star' | 'wave' | 'up' | 'book'
  unit?: string // set when a number fits this goal best
}

const IDEAS: [Topic, RegExp, Idea][] = [
  ['money', /\b(sav(e|ing|ings)|tabung(an)?|nabung|menabung|money|uang|dana|invest\w*|gaji|hemat|emas|debt|utang)\b/i, {
    color: '#1f4a3c',
    photos: ['bw', 'view', 'desk', 'shelf', 'dusk'], icon: 'wave', unit: 'IDR',
    title: 'Save money',
    line: 'My savings grow every week.', low: 'Look at my balance', medium: 'Move a little into savings', full: 'Save, and check this week’s spending',
    pieces: 'Know where my money goes\n- List my fixed costs\n- Find one cost to cut\nMake saving automatic\n- Open a separate account\n- Set up a transfer on payday\nReach one month of costs',
  }],
  ['run', /\b(run|running|lari|berlari|5k|10k|marathon|jog\w*)\b/i, {
    color: '#9a3b2e',
    photos: ['sun', 'shoes', 'cove', 'lift', 'gym'], icon: 'up', unit: 'km',
    title: 'Run 5 km',
    line: 'I run far and enjoy it.', low: 'Walk for 10 minutes', medium: 'Run 3 km, slowly', full: 'Run 5 km',
    pieces: 'Run 3 km without stopping\n- Run and walk for 20 minutes\n- Run 2 km slowly\n- Run 3 km slowly\nRun 5 km\n- Run 4 km\n- Run 5 km slowly\nRun a race\n- Pick a race\n- Sign up',
  }],
  ['food', /\b(makan|masak|memasak|eat\w*|cook\w*|food|sayur|minum|water)\b/i, {
    color: '#4d5a1f',
    photos: ['salad', 'latte', 'lily', 'cocoa', 'desk'], icon: 'bow',
    title: 'Cook at home more',
    line: 'I eat well, most days.', low: 'Drink a glass of water', medium: 'Cook one simple meal', full: 'Cook for two days',
    pieces: 'Find easy meals\n- List 5 meals I can cook\n- Shop for two of them\nCook at home more\n- Pick two cooking days\n- Freeze one meal',
  }],
  ['move', /\b(gym|olahraga|workout|exercise|work out|sehat|healthy|fit|fitness|yoga|pilates|jalan kaki|walk\w*|diet|kurus|weight|berat badan)\b/i, {
    color: '#8a2a52',
    photos: ['lift', 'gym', 'shoes', 'salad', 'sun'], icon: 'up',
    title: 'Work out every week',
    line: 'My body is strong.', low: 'Stretch for 5 minutes', medium: 'Work out for 20 minutes', full: 'Do a full workout',
    pieces: 'Find what I like\n- Try one class\n- Try one workout at home\nMake it normal\n- Pick fixed days\n- Pack my bag the night before\nGet stronger\n- Write down my weights\n- Add a little each week',
  }],
  ['read', /\b(read|reading|baca|membaca|buku|books?)\b/i, {
    color: '#5b2a5e',
    photos: ['page', 'cocoa', 'bed', 'shelf', 'latte'], icon: 'book', unit: 'books',
    title: 'Read more books',
    line: 'I read before I scroll.', low: 'Read 2 pages', medium: 'Read 10 pages', full: 'Read a chapter',
    pieces: 'Choose what to read\n- List 5 books I want\n- Get the first one\nFinish the first book\n- Read half\n- Read the rest\nKeep the next one ready',
  }],
  ['travel', /\b(travel\w*|jalan-jalan|liburan|holiday|trip|japan|jepang|korea|umroh|umrah|haji|terbang)\b/i, {
    color: '#0f5c6c',
    photos: ['wing', 'window', 'cove', 'arch', 'dusk'], icon: 'star',
    title: 'Travel somewhere new',
    line: 'I see more of the world.', low: 'Save one place I want to see', medium: 'Plan one part of the trip', full: 'Book something',
    pieces: 'Decide where and when\n- Pick the place\n- Pick the dates\nPay for it\n- Write a budget\n- Put the first part aside\nBook it\n- Check my passport\n- Book the flight\n- Book a place to stay',
  }],
  ['work', /\b(work|kerja|job|karir|karier|career|cod(e|ing)|ngoding|projects?|proyek|belajar|study|studying|learn\w*|skills?|kursus|course|english|inggris|sertif\w*|certif\w*|exam|content|konten|bisnis|business|write|writing|nulis|menulis)\b/i, {
    color: '#2c4a78',
    photos: ['latte', 'desk', 'view', 'shelf', 'cocoa'], icon: 'up',
    title: 'Learn a new skill',
    line: 'I finish what I start.', low: 'Open it for 5 minutes', medium: 'Work on it for 25 minutes', full: 'Work on it for an hour',
    pieces: 'Know what finished looks like\n- Write down the result I want\n- List the parts\nMake the first part\n- Do the smallest part\n- Show it to someone\nFinish it',
  }],
  ['care', /\b(skin\w*|kulit|cantik|beauty|glow|rawat|merawat|me time|self[- ]?(care|love)?)\b/i, {
    color: '#94405b',
    photos: ['peony', 'satin', 'roses', 'night', 'lily'], icon: 'bow',
    title: 'Take care of my skin',
    line: 'I take care of myself.', low: 'Wash my face', medium: 'Do my whole routine', full: 'Take an evening for myself',
    pieces: 'Keep it simple\n- Use up what I have\n- Pick 3 products to keep\nMake time for it\n- Pick one evening a week',
  }],
  ['calm', /\b(sholat|salat|shalat|ngaji|mengaji|quran|doa|pray\w*|ibadah|syukur|tidur|sleep\w*|tenang|calm|medit\w*|journal\w*)\b/i, {
    color: '#41407a',
    photos: ['arch', 'night', 'window', 'bed', 'rose'], icon: 'heart',
    title: 'More calm in my day',
    line: 'My days have quiet in them.', low: 'Sit still for 2 minutes', medium: 'Take 10 quiet minutes', full: 'Take half an hour, phone away',
    pieces: 'Make room for it\n- Pick a time of day\n- Pick a place\nMake it easy\n- Leave my phone in another room',
  }],
  ['people', /\b(keluarga|family|mama|papa|ibu|ayah|nikah|wedding|teman|friends?|love|cinta)\b/i, {
    color: '#7a3048',
    photos: ['bouquet', 'cocoa', 'roses', 'peony', 'view'], icon: 'heart',
    title: 'More time with family',
    line: 'I make time for my people.', low: 'Send one kind message', medium: 'Call someone I love', full: 'Spend an afternoon together',
    pieces: 'Stay in touch\n- Write down birthdays\n- Pick a day to call\nMake a memory\n- Plan one day out',
  }],
]

const ANY: Idea = {
  color: '#2f4f5c',
  photos: ['bouquet', 'desk', 'dusk', 'satin', 'arch'], icon: 'star',
  title: '', line: '', low: 'Give it 2 minutes', medium: 'Give it 25 minutes', full: 'Give it an hour',
  pieces: 'Know what finished looks like\n- Write down the result I want\n- List the parts\nDo the first part\n- Do the smallest part\nFinish it',
}

/** What a goal is about: the topic AI chose, or else the words in its name. */
type About = { title: string; topic?: string }

const topicOf = ({ title, topic }: About) => (IDEAS.find(([id]) => id === topic) ?? IDEAS.find(([, words]) => words.test(title)))?.[0]

export function ideaFor(goal: About): Idea {
  const topic = topicOf(goal)
  const idea = IDEAS.find(([id]) => id === topic)?.[2] ?? ANY
  return language() === 'id' ? { ...idea, ...IDEAS_ID[topic ?? 'any'] } : idea
}

/** Whether Dimmer knows something about this goal. */
export const known = (goal: About) => topicOf(goal) !== undefined

/** What the board says for a goal that has no sentence yet. */
export const sentenceFor = (goal: About) => (known(goal) ? ideaFor(goal).line : goal.title)

/** Goals to start from, one for each topic. */
export const TEMPLATES: Topic[] = ['money', 'move', 'read', 'travel', 'work', 'people', 'calm', 'run', 'food', 'care']

const COLORS = [ANY.color, ...IDEAS.map(([, , idea]) => idea.color)]

/** A color for each goal. Two goals never share one while there are others left. */
export function colorsOf(goals: (About & { id: string })[]): Map<string, string> {
  const colors = new Map<string, string>()
  for (const goal of goals) {
    const own = ideaFor(goal).color
    const used = [...colors.values()]
    colors.set(goal.id, used.includes(own) ? COLORS.find((c) => !used.includes(c)) ?? own : own)
  }
  return colors
}

/** The sentence a goal has on the board. */
export const sayingOf = (goal: Goal) => goal.line || sentenceFor(goal)
