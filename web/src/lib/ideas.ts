/** What a goal's words suggest: pictures, an icon and first steps, so nobody starts from an empty form. */
export interface Idea {
  photos: string[] // file names in src/photos, best first
  icon: 'heart' | 'bow' | 'star' | 'wave' | 'up' | 'book'
  line: string
  low: string
  medium: string
  full: string
  unit?: string // set when a number fits this goal best
  pieces: string // one per line, smaller ones start with "- "
}

const IDEAS: [RegExp, Idea][] = [
  [/\b(sav(e|ing|ings)|tabung(an)?|nabung|menabung|money|uang|dana|invest\w*|gaji|hemat|emas|debt|utang)\b/i, {
    photos: ['bw', 'view', 'desk', 'shelf', 'dusk'], icon: 'wave', unit: 'IDR',
    line: 'My savings grow every week.', low: 'Look at my balance', medium: 'Move a little into savings', full: 'Save, and check this week’s spending',
    pieces: 'Know where my money goes\n- List my fixed costs\n- Find one cost to cut\nMake saving automatic\n- Open a separate account\n- Set up a transfer on payday\nReach one month of costs',
  }],
  [/\b(run|running|lari|berlari|5k|10k|marathon|jog\w*)\b/i, {
    photos: ['sun', 'shoes', 'cove', 'lift', 'gym'], icon: 'up', unit: 'km',
    line: 'I run far and enjoy it.', low: 'Walk for 10 minutes', medium: 'Run 3 km, slowly', full: 'Run 5 km',
    pieces: 'Run 3 km without stopping\n- Run and walk for 20 minutes\n- Run 2 km slowly\n- Run 3 km slowly\nRun 5 km\n- Run 4 km\n- Run 5 km slowly\nRun a race\n- Pick a race\n- Sign up',
  }],
  [/\b(makan|masak|memasak|eat\w*|cook\w*|food|sayur|minum|water)\b/i, {
    photos: ['salad', 'latte', 'lily', 'cocoa', 'desk'], icon: 'bow',
    line: 'I eat well, most days.', low: 'Drink a glass of water', medium: 'Cook one simple meal', full: 'Cook for two days',
    pieces: 'Find easy meals\n- List 5 meals I can cook\n- Shop for two of them\nCook at home more\n- Pick two cooking days\n- Freeze one meal',
  }],
  [/\b(gym|olahraga|workout|exercise|sehat|healthy|fit|fitness|yoga|pilates|jalan kaki|walk\w*|diet|kurus|weight|berat badan)\b/i, {
    photos: ['lift', 'gym', 'shoes', 'salad', 'sun'], icon: 'up',
    line: 'My body is strong.', low: 'Stretch for 5 minutes', medium: 'Work out for 20 minutes', full: 'Do a full workout',
    pieces: 'Find what I like\n- Try one class\n- Try one workout at home\nMake it normal\n- Pick fixed days\n- Pack my bag the night before\nGet stronger\n- Write down my weights\n- Add a little each week',
  }],
  [/\b(read|reading|baca|membaca|buku|books?)\b/i, {
    photos: ['page', 'cocoa', 'bed', 'shelf', 'latte'], icon: 'book', unit: 'books',
    line: 'I read before I scroll.', low: 'Read 2 pages', medium: 'Read 10 pages', full: 'Read a chapter',
    pieces: 'Choose what to read\n- List 5 books I want\n- Get the first one\nFinish the first book\n- Read half\n- Read the rest\nKeep the next one ready',
  }],
  [/\b(travel\w*|jalan-jalan|liburan|holiday|trip|japan|jepang|korea|umroh|umrah|haji|terbang)\b/i, {
    photos: ['wing', 'window', 'cove', 'arch', 'dusk'], icon: 'star',
    line: 'I see more of the world.', low: 'Save one place I want to see', medium: 'Plan one part of the trip', full: 'Book something',
    pieces: 'Decide where and when\n- Pick the place\n- Pick the dates\nPay for it\n- Write a budget\n- Put the first part aside\nBook it\n- Check my passport\n- Book the flight\n- Book a place to stay',
  }],
  [/\b(work|kerja|job|karir|karier|career|cod(e|ing)|ngoding|projects?|proyek|belajar|study|studying|learn\w*|kursus|course|english|inggris|sertif\w*|certif\w*|exam|content|konten|bisnis|business|write|writing|nulis|menulis)\b/i, {
    photos: ['latte', 'desk', 'view', 'shelf', 'cocoa'], icon: 'up',
    line: 'I finish what I start.', low: 'Open it for 5 minutes', medium: 'Work on it for 25 minutes', full: 'Work on it for an hour',
    pieces: 'Know what finished looks like\n- Write down the result I want\n- List the parts\nMake the first part\n- Do the smallest part\n- Show it to someone\nFinish it',
  }],
  [/\b(skin\w*|kulit|cantik|beauty|glow|rawat|merawat|me time|self[- ]?(care|love)?)\b/i, {
    photos: ['peony', 'satin', 'roses', 'night', 'lily'], icon: 'bow',
    line: 'I take care of myself.', low: 'Wash my face', medium: 'Do my whole routine', full: 'Take an evening for myself',
    pieces: 'Keep it simple\n- Use up what I have\n- Pick 3 products to keep\nMake time for it\n- Pick one evening a week',
  }],
  [/\b(sholat|salat|shalat|ngaji|mengaji|quran|doa|pray\w*|ibadah|syukur|tidur|sleep\w*|tenang|calm|medit\w*|journal\w*)\b/i, {
    photos: ['arch', 'night', 'window', 'bed', 'rose'], icon: 'heart',
    line: 'My days have quiet in them.', low: 'Sit still for 2 minutes', medium: 'Take 10 quiet minutes', full: 'Take half an hour, phone away',
    pieces: 'Make room for it\n- Pick a time of day\n- Pick a place\nMake it easy\n- Leave my phone in another room',
  }],
  [/\b(keluarga|family|mama|papa|ibu|ayah|nikah|wedding|teman|friends?|love|cinta)\b/i, {
    photos: ['bouquet', 'cocoa', 'roses', 'peony', 'view'], icon: 'heart',
    line: 'I make time for my people.', low: 'Send one kind message', medium: 'Call someone I love', full: 'Spend an afternoon together',
    pieces: 'Stay in touch\n- Write down birthdays\n- Pick a day to call\nMake a memory\n- Plan one day out',
  }],
]

const ANY: Idea = {
  photos: ['bouquet', 'desk', 'dusk', 'satin', 'arch'], icon: 'star',
  line: '', low: 'Give it 2 minutes', medium: 'Give it 25 minutes', full: 'Give it an hour',
  pieces: 'Know what finished looks like\n- Write down the result I want\n- List the parts\nDo the first part\n- Do the smallest part\nFinish it',
}

/** What the board says for a goal that has no sentence yet. */
export const sentenceFor = (title: string) => {
  const idea = ideaFor(title)
  return idea === ANY ? title : idea.line
}

export const ideaFor = (title: string): Idea => IDEAS.find(([words]) => words.test(title))?.[1] ?? ANY
