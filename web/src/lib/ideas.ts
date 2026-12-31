import { IDEAS_ID } from './ideas.id'
import type { Goal, Kind } from './api'
import { language } from './words'

export type Topic = 'money' | 'run' | 'food' | 'move' | 'read' | 'travel' | 'work' | 'care' | 'calm' | 'people'
  | 'phone' | 'quit' | 'debt' | 'home' | 'wedding' | 'kids' | 'sleep' | 'weight' | 'faith' | 'language' | 'job' | 'business' | 'content' | 'code' | 'write' | 'study' | 'tidy' | 'music' | 'art' | 'drive'

/** The part of an idea that is written in the person's language. */
export interface Written {
  title: string // a goal to start from
  line: string
  low: string
  medium: string
  full: string
  steps: string[] // to finish it, in order
}

/** What a goal's words suggest: pictures, an icon and first steps, so nobody starts from an empty form. */
export interface Idea extends Written {
  kind: Kind // what it is when its name doesn't say
  color: string // dark enough for cream words
  photos: string[] // file names in src/photos, best first
  icon: 'heart' | 'bow' | 'star' | 'wave' | 'up' | 'book'
  unit?: string // set when a number fits this goal best
}

// The first one that fits a name wins, so what is more specific comes first.
const IDEAS: [Topic, RegExp, Idea][] = [
  ['phone', /\b(screen time|scroll\w*|doomscroll\w*)\b|(?=.*\b(less|quit|stop|detox|limit|cut|reduce|delete|kurang\w*|mengurangi|sedikit|berhenti|batasi|puasa|hapus)\b)(?=.*\b(phone|hp|gadget|social media|medsos|sosmed|instagram|ig|tiktok|twitter)\b)/i, {
    color: '#41407a',
    photos: ['cocoa', 'night', 'bed', 'lily', 'arch'], kind: 'habit', icon: 'heart',
    title: 'Less time on my phone',
    line: 'My time is mine.', low: 'Put my phone away for 10 minutes', medium: 'Keep an hour without my phone', full: 'Have an evening without my phone',
    steps: ['Look up my screen time', 'Pick the app that takes most', 'Turn off its notifications', 'Move it off my home screen', 'Pick what I do instead'],
  }],
  ['quit', /\b(smok\w*|vap(e|ing)|rokok|merokok|ngerokok)\b/i, {
    color: '#1f4a3c',
    photos: ['sun', 'lily', 'view', 'cove', 'dusk'], kind: 'habit', icon: 'up',
    title: 'Stop smoking',
    line: 'I breathe easily.', low: 'Wait 10 minutes before the next one', medium: 'Skip one I would normally have', full: 'Have a day without one',
    steps: ['Write down why I want this', 'Notice when I reach for one', 'Ask a doctor or pharmacist what helps', 'Pick the day', 'Tell one person', 'Clear them out of my home', 'Plan for a hard moment'],
  }],
  ['debt', /\b(debts?|utang\w*|hutang\w*|cicilan|loans?|pinjaman|lunas\w*|melunasi|kartu kredit|credit cards?|paylater)\b/i, {
    color: '#1f4a3c',
    photos: ['bw', 'desk', 'view', 'shelf', 'dusk'], kind: 'number', icon: 'wave', unit: 'IDR',
    title: 'Pay off my debt',
    line: 'I owe less every month.', low: 'Look at what I still owe', medium: 'Put a little extra aside for it', full: 'Pay a part and update my list',
    steps: ['List every debt and its interest', 'Pick the one to pay first', 'Find one cost to cut', 'Set a fixed amount for each month', 'Make the first extra payment', 'Finish the first one'],
  }],
  ['home', /\b(kpr|mortgage)\b|\b((buy|build|renovat\w*|(?<!at my )own)( \w+){0,2}|(beli|membeli|punya|bangun|membangun|renovasi|merenovasi)( \w+)?) (house|home|apartment|rumah|apartemen)\b(?! (gym|office|tangga))/i, {
    color: '#0f5c6c',
    photos: ['view', 'window', 'shelf', 'desk', 'dusk'], kind: 'project', icon: 'star',
    title: 'A home of my own',
    line: 'I am building a home.', low: 'Look at one place', medium: 'Work on the plan for 25 minutes', full: 'Visit a place',
    steps: ['Write down what matters most', 'Pick two areas', 'Work out a monthly amount', 'Ask a bank what is possible', 'Start the down payment', 'Visit three places'],
  }],
  ['wedding', /\b(weddings?|get(ting)? married|marry|nikah\w*|menikah|pernikahan|lamaran)\b/i, {
    color: '#94405b',
    photos: ['roses', 'bouquet', 'satin', 'peony', 'lily'], kind: 'project', icon: 'heart',
    title: 'Our wedding',
    line: 'We plan it together, calmly.', low: 'Save one idea we both like', medium: 'Work on one decision', full: 'Visit or call one vendor',
    steps: ['Talk about what we both want', 'Set the budget', 'Write the guest list', 'Pick the date', 'Book the place', 'Pick the food', 'Pick the photographer', 'Send the invitations'],
  }],
  ['sleep', /\b(sleep\w*|tidur|begadang|insomnia|bangun (lebih )?pagi|wake up|early bird)\b/i, {
    color: '#41407a',
    photos: ['bed', 'night', 'satin', 'window', 'lily'], kind: 'habit', icon: 'heart',
    title: 'Sleep better',
    line: 'I wake up rested.', low: 'Put my phone away before bed', medium: 'Be in bed on time', full: 'Have a calm evening and an early night',
    steps: ['Pick a time to go to bed', 'Pick a time to get up', 'Charge my phone outside the bedroom', 'Pick one quiet thing to do before bed', 'Stop coffee after lunch for a week'],
  }],
  ['weight', /\b(diet|kurus\w*|langsing|berat badan|(lose|losing|gain|gaining)\b.*\bweight|weight loss|weigh)\b/i, {
    color: '#4d5a1f',
    photos: ['salad', 'shoes', 'gym', 'lift', 'sun'], kind: 'habit', icon: 'up', unit: 'kg',
    title: 'Feel good in my body',
    line: 'I take good care of my body.', low: 'Drink a glass of water', medium: 'Take a 20 minute walk', full: 'Cook a good meal and take a walk',
    steps: ['Write down how I want to feel', 'Ask a doctor if a big change is right for me', 'List 5 meals that are good for me', 'Shop for two of them', 'Find a walk I like', 'Pick fixed days'],
  }],
  ['faith', /\b(sholat|salat|shalat|tahajud|ngaji|mengaji|qur'?an|khatam|puasa|doa|pray\w*|ibadah|church|gereja|bible|alkitab|saat teduh)\b/i, {
    color: '#41407a',
    photos: ['arch', 'night', 'dusk', 'window', 'lily'], kind: 'habit', icon: 'heart',
    title: 'Closer to my faith',
    line: 'I make time for what I believe.', low: 'Say one short prayer', medium: 'Take 10 quiet minutes for it', full: 'Take half an hour for it',
    steps: ['Pick a time of day', 'Get the place ready', 'Pick what to read', 'Finish the first part', 'Go together with someone'],
  }],
  ['language', /\b(bahasa|languages?|english|inggris|ielts|toefl|jlpt|topik|vocabulary|kosakata)\b|\b(spanish|french|german|italian|dutch|portuguese|russian|turkish|mandarin|chinese|japanese|korean|arabic)\b(?! (cook\w*|cuisine|food|bak\w*|recipes?|history|art|skin\w*|drama\w*))|\bbelajar (jepang|korea|arab|jerman|prancis|perancis|spanyol|belanda|turki)\b/i, {
    color: '#2c4a78',
    photos: ['view', 'window', 'desk', 'page', 'latte'], kind: 'habit', icon: 'book',
    title: 'Learn a language',
    line: 'I say a little more every week.', low: 'Repeat 5 words', medium: 'Practice for 25 minutes', full: 'Talk with someone, or watch something in it',
    steps: ['Pick one course or app', 'Learn to introduce myself', 'Learn the 100 most used words', 'Watch one episode in it', 'Write a short message', 'Have a first conversation', 'Take a practice test'],
  }],
  ['job', /\b(jobs?|kerja baru|pekerjaan|(cari|dapat|pindah) kerja|career|kari(r|er)|promot\w*|promosi|(naik|kenaikan) (jabatan|gaji)|resign|cv|resume|interviews?)\b/i, {
    color: '#2c4a78',
    photos: ['desk', 'view', 'latte', 'shelf', 'window'], kind: 'project', icon: 'up',
    title: 'Find a new job',
    line: 'I am ready for the next step.', low: 'Look at one opening', medium: 'Work on my CV or an application', full: 'Send an application',
    steps: ['Write down what matters in a job', 'List 10 companies', 'Update my CV', 'Ask someone to read it', 'Practice three interview questions', 'Send the first application', 'Talk to someone who works there'],
  }],
  ['business', /\b(business|bisnis|usaha|jualan|berjualan|umkm|(open|start|run|my|own|online|coffee) (\w+ )?shop|toko|side hustle|freelanc\w*|clients?|klien)\b/i, {
    color: '#9a3b2e',
    photos: ['desk', 'latte', 'bw', 'view', 'shelf'], kind: 'project', icon: 'up',
    title: 'Start my business',
    line: 'I build something of my own.', low: 'Write down one idea', medium: 'Work on it for 25 minutes', full: 'Work on it for two hours',
    steps: ['Write down who I help and how', 'Ask 5 people if they would buy it', 'Do the smallest thing I can sell', 'Set a price', 'Tell 10 people about it', 'Get the first customer', 'Ask what to improve'],
  }],
  ['content', /\b(content|konten|youtube|tiktok|instagram|podcast|creator|followers?|vlog)\b/i, {
    color: '#8a2a52',
    photos: ['latte', 'peony', 'desk', 'satin', 'view'], kind: 'habit', icon: 'star',
    title: 'Make my own content',
    line: 'I share what I make.', low: 'Write down one idea', medium: 'Make one part of a post', full: 'Finish and share a post',
    steps: ['Write down 10 ideas', 'Pick who I make it for', 'Write the first script', 'Record or write it', 'Share it', 'Pick a fixed day', 'Look at what people liked'],
  }],
  ['code', /\b(cod(e|ing)|ngoding|programming|pemrograman|apps?|aplikasi|websites?|github|side projects?)\b/i, {
    color: '#2f4f5c',
    photos: ['desk', 'latte', 'cocoa', 'shelf', 'dusk'], kind: 'project', icon: 'up',
    title: 'Build my own project',
    line: 'I finish what I build.', low: 'Open the project for 5 minutes', medium: 'Build for 25 minutes', full: 'Build for two hours',
    steps: ['Write what it does in one sentence', 'Pick the 3 things it needs first', 'Build the first part', 'Build the second part', 'Try it like a new user', 'Put it online', 'Ask 3 people to try it'],
  }],
  ['study', /\b(exams?|ujian|skripsi|thesis|tesis|disertasi|dissertation|kuliah|s[123]|master'?s|degree|beasiswa|scholarships?|lpdp|utbk|snbt|cpns|ipk|gpa|lulus|graduat\w*|sertif\w*|certif\w*)\b/i, {
    color: '#2c4a78',
    photos: ['shelf', 'page', 'desk', 'latte', 'cocoa'], kind: 'project', icon: 'book',
    title: 'Pass my exam',
    line: 'I am ready when it counts.', low: 'Read one page of my notes', medium: 'Study for 25 minutes', full: 'Do a practice test',
    steps: ['Write down the date and the rules', 'List the subjects', 'Get the material', 'Finish the first subject', 'Finish the hardest subject', 'Do a practice test', 'Repeat what went wrong', 'Get my papers ready'],
  }],
  ['write', /\b(writ(e|ing)|nulis|menulis|tulis|novel|blog\w*|poems?|puisi|cerpen)\b/i, {
    color: '#5b2a5e',
    photos: ['page', 'desk', 'shelf', 'rose', 'cocoa'], kind: 'project', icon: 'book',
    title: 'Write something of my own',
    line: 'I write, even when it is one line.', low: 'Write one sentence', medium: 'Write for 25 minutes', full: 'Write a whole page',
    steps: ['Write the idea in one sentence', 'List the chapters', 'Write the first page', 'Write the middle', 'Write the end', 'Read it again after a week', 'Let one person read it'],
  }],
  ['tidy', /^(?!.*\b(financ\w*|keuangan|uang|money)\b).*\b(tidy\w*|declutter\w*|clean(ing)? (up|out|the|my)|rapi\w*|merapikan|beres\w*|bersih-bersih|membersihkan|organi[sz](e|ing))\b/i, {
    color: '#4d5a1f',
    photos: ['satin', 'bed', 'shelf', 'lily', 'window'], kind: 'project', icon: 'bow',
    title: 'A tidy home',
    line: 'There is room to breathe here.', low: 'Put away 5 things', medium: 'Tidy one shelf or drawer', full: 'Tidy a whole room',
    steps: ['Do one drawer', 'Do my clothes', 'Give away one bag', 'Pick a spot for keys and papers', 'Do the kitchen', 'Pick ten minutes a day'],
  }],
  ['music', /\b(piano|guitars?|gitar|music|musik|sing(ing)?|nyanyi|menyanyi|bernyanyi|drums?|violin|biola|ukulele)\b/i, {
    color: '#5b2a5e',
    photos: ['rose', 'satin', 'night', 'roses', 'dusk'], kind: 'habit', icon: 'star',
    title: 'Play my first song',
    line: 'I play because I enjoy it.', low: 'Play for 5 minutes', medium: 'Practice for 25 minutes', full: 'Practice, then play something I love',
    steps: ['Get an instrument or borrow one', 'Pick one course or teacher', 'Learn the first notes', 'Pick an easy song', 'Play the first half', 'Play all of it slowly', 'Record myself', 'Play it for a friend'],
  }],
  ['art', /\b(draw(ing)?|paint(ing)?|gambar|menggambar|lukis|melukis|crafts?|knit(ting)?|merajut|rajut|sew(ing)?|menjahit|jahit|photography|fotografi|pottery|keramik)\b/i, {
    color: '#8a2a52',
    photos: ['peony', 'lily', 'satin', 'roses', 'rose'], kind: 'habit', icon: 'bow',
    title: 'Make more art',
    line: 'I make things with my hands.', low: 'Make something small in 5 minutes', medium: 'Work on it for 25 minutes', full: 'Take an afternoon for it',
    steps: ['Get the basics together', 'Pick one thing to try', 'Finish something small', 'Follow one lesson', 'Make the same thing three times', 'Hang one up or give one away'],
  }],
  ['drive', /\b(learn to drive|driving|driver'?s licen[cs]e|nyetir|menyetir|sim [abc]|(belajar|latihan) (mobil|motor))\b/i, {
    color: '#0f5c6c',
    photos: ['dusk', 'view', 'wing', 'cove', 'sun'], kind: 'project', icon: 'star',
    title: 'Learn to drive',
    line: 'I go where I want.', low: 'Learn 5 traffic signs', medium: 'Practice for 25 minutes', full: 'Take a driving lesson',
    steps: ['Find a driving school or teacher', 'Learn the rules', 'Take the first lesson', 'Practice parking', 'Drive on a busy road with someone', 'Gather my papers', 'Take the test'],
  }],
  ['money', /\b(sav(e|ing|ings)|tabung(an)?|nabung|menabung|money|uang|keuangan|financ\w*|dana|invest\w*|stocks?|saham|reksa ?dana|gaji|hemat|emas|debt|utang|shop(ping)? less|less shopping|belanja)\b/i, {
    color: '#1f4a3c',
    photos: ['bw', 'view', 'desk', 'shelf', 'dusk'], kind: 'number', icon: 'wave', unit: 'IDR',
    title: 'Save money',
    line: 'My savings grow every week.', low: 'Look at my balance', medium: 'Move a little into savings', full: 'Save, and check this week’s spending',
    steps: ['List my fixed costs', 'Find one cost to cut', 'Open a separate account', 'Set up a transfer on payday', 'Reach one month of costs'],
  }],
  ['run', /\b(run|running|lari|berlari|5k|10k|marathon|jog\w*)\b/i, {
    color: '#9a3b2e',
    photos: ['sun', 'shoes', 'cove', 'lift', 'gym'], kind: 'project', icon: 'up', unit: 'km',
    title: 'Run 5 km',
    line: 'I run far and enjoy it.', low: 'Walk for 10 minutes', medium: 'Run 3 km, slowly', full: 'Run 5 km',
    steps: ['Run and walk for 20 minutes', 'Run 2 km slowly', 'Run 3 km slowly', 'Run 4 km', 'Run 5 km slowly', 'Pick a race', 'Sign up'],
  }],
  ['food', /\b(makan|masak|memasak|eat\w*|cook\w*|food|sayur|minum|water)\b/i, {
    color: '#4d5a1f',
    photos: ['salad', 'latte', 'lily', 'cocoa', 'desk'], kind: 'habit', icon: 'bow',
    title: 'Cook at home more',
    line: 'I eat well, most days.', low: 'Drink a glass of water', medium: 'Cook one simple meal', full: 'Cook for two days',
    steps: ['List 5 meals I can cook', 'Shop for two of them', 'Pick two cooking days', 'Freeze one meal'],
  }],
  ['move', /\b(gym|olahraga|workout|exercise|work out|sehat|healthy|fit|fitness|yoga|pilates|jalan kaki|walk\w*|diet|kurus|weight|berat badan)\b/i, {
    color: '#8a2a52',
    photos: ['lift', 'gym', 'shoes', 'salad', 'sun'], kind: 'habit', icon: 'up',
    title: 'Work out every week',
    line: 'My body is strong.', low: 'Stretch for 5 minutes', medium: 'Work out for 20 minutes', full: 'Do a full workout',
    steps: ['Try one class', 'Try one workout at home', 'Pick fixed days', 'Pack my bag the night before', 'Write down my weights', 'Add a little each week'],
  }],
  ['read', /\b(read|reading|baca|membaca|buku|books?)\b/i, {
    color: '#5b2a5e',
    photos: ['page', 'cocoa', 'bed', 'shelf', 'latte'], kind: 'number', icon: 'book', unit: 'books',
    title: 'Read more books',
    line: 'I read before I scroll.', low: 'Read 2 pages', medium: 'Read 10 pages', full: 'Read a chapter',
    steps: ['List 5 books I want', 'Get the first one', 'Read half', 'Read the rest', 'Keep the next one ready'],
  }],
  ['travel', /\b(travel\w*|jalan-jalan|liburan|holiday|trip|japan|jepang|korea|umroh|umrah|haji|terbang)\b/i, {
    color: '#0f5c6c',
    photos: ['wing', 'window', 'cove', 'arch', 'dusk'], kind: 'project', icon: 'star',
    title: 'Travel somewhere new',
    line: 'I see more of the world.', low: 'Save one place I want to see', medium: 'Plan one part of the trip', full: 'Book something',
    steps: ['Pick the place', 'Pick the dates', 'Write a budget', 'Put the first part aside', 'Check my passport', 'Book the flight', 'Book a place to stay'],
  }],
  ['kids', /\bparent(ing)?\b|\b(time|play\w*|with|there for|waktu|main|bermain|dengan|bareng|bersama|sama|untuk|buat)\b.*\b(kids?|child(ren)?|anak(ku|-anak)?|daughters?|sons?)\b/i, {
    color: '#7a3048',
    photos: ['bouquet', 'cocoa', 'sun', 'bed', 'page'], kind: 'habit', icon: 'heart',
    title: 'More time with my kids',
    line: 'I am there for my kids.', low: 'Listen for 5 minutes without my phone', medium: 'Play or read together', full: 'Do something they pick',
    steps: ['Ask what they like doing with me', 'Pick a fixed moment each day', 'Read one book together', 'Plan one day out', 'Make a photo of us'],
  }],
  ['work', /\b(work|kerja|job|karir|karier|career|cod(e|ing)|ngoding|projects?|proyek|portfolio|portofolio|belajar|study|studying|learn\w*|skills?|kursus|course|english|inggris|sertif\w*|certif\w*|exam|content|konten|bisnis|business|write|writing|nulis|menulis)\b/i, {
    color: '#2c4a78',
    photos: ['latte', 'desk', 'view', 'shelf', 'cocoa'], kind: 'project', icon: 'up',
    title: 'Learn a new skill',
    line: 'I finish what I start.', low: 'Open it for 5 minutes', medium: 'Work on it for 25 minutes', full: 'Work on it for an hour',
    steps: ['Write down the result I want', 'List what I have to learn', 'Do the smallest thing on that list', 'Show it to someone', 'Finish it'],
  }],
  ['care', /\b(skin\w*|kulit|cantik|beauty|glow|rawat|merawat|me time|self[- ]?(care|love)?)\b/i, {
    color: '#94405b',
    photos: ['peony', 'satin', 'roses', 'night', 'lily'], kind: 'habit', icon: 'bow',
    title: 'Take care of my skin',
    line: 'I take care of myself.', low: 'Wash my face', medium: 'Do my whole routine', full: 'Take an evening for myself',
    steps: ['Use up what I have', 'Pick 3 products to keep', 'Pick one evening a week'],
  }],
  ['calm', /\b(sholat|salat|shalat|ngaji|mengaji|quran|doa|pray\w*|ibadah|syukur|tidur|sleep\w*|tenang|calm|medit\w*|journal\w*)\b/i, {
    color: '#41407a',
    photos: ['arch', 'night', 'window', 'bed', 'rose'], kind: 'habit', icon: 'heart',
    title: 'More calm in my day',
    line: 'My days have quiet in them.', low: 'Sit still for 2 minutes', medium: 'Take 10 quiet minutes', full: 'Take half an hour, phone away',
    steps: ['Pick a time of day', 'Pick a place', 'Leave my phone in another room'],
  }],
  ['people', /\b(keluarga|family|mama|papa|ibu|ayah|nikah|wedding|teman|friends?|love|cinta|rumah tangga|pasangan|suami|istri|husband|wife|partner)\b/i, {
    color: '#7a3048',
    photos: ['bouquet', 'cocoa', 'roses', 'peony', 'view'], kind: 'habit', icon: 'heart',
    title: 'More time with family',
    line: 'I make time for my people.', low: 'Send one kind message', medium: 'Call someone I love', full: 'Spend an afternoon together',
    steps: ['Write down birthdays', 'Pick a day to call', 'Plan one day out'],
  }],
]

const ANY: Idea = {
  color: '#2f4f5c',
  photos: ['bouquet', 'desk', 'dusk', 'satin', 'arch'], kind: 'habit', icon: 'star',
  title: '', line: '', low: 'Give it 2 minutes', medium: 'Give it 25 minutes', full: 'Give it an hour',
  steps: ['Write down the result I want', 'List what has to happen', 'Do the smallest thing on that list', 'Finish it'],
}

/** What a goal is about: the topic AI chose, or else the words in its name. */
type About = { title: string; topic?: string }

const topicOf = ({ title, topic }: About) => (IDEAS.find(([id]) => id === topic) ?? IDEAS.find(([, words]) => words.test(title.replace(/’/g, "'"))))?.[0]

export function ideaFor(goal: About): Idea {
  const topic = topicOf(goal)
  const idea = IDEAS.find(([id]) => id === topic)?.[2] ?? ANY
  return language() === 'id' ? { ...idea, ...IDEAS_ID[topic ?? 'any'] } : idea
}

/** Whether Dimmer knows something about this goal. */
export const known = (goal: About) => topicOf(goal) !== undefined

/** What the board says for a goal that has no sentence yet. */
export const sentenceFor = (goal: About) => (known(goal) ? ideaFor(goal).line : goal.title)

/** Goals to start from. Each has its own picture, so the other topics are only found by name. */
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
