import { IDEAS_ID } from './ideas.id'
import type { Goal } from './api'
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
  pieces: string // one per line, smaller ones start with "- "
}

/** What a goal's words suggest: pictures, an icon and first steps, so nobody starts from an empty form. */
export interface Idea extends Written {
  color: string // dark enough for cream words
  photos: string[] // file names in src/photos, best first
  icon: 'heart' | 'bow' | 'star' | 'wave' | 'up' | 'book'
  unit?: string // set when a number fits this goal best
}

// The first one that fits a name wins, so what is more specific comes first.
const IDEAS: [Topic, RegExp, Idea][] = [
  ['phone', /\b(screen time|scroll\w*|doomscroll\w*)\b|(?=.*\b(less|quit|stop|detox|limit|cut|reduce|delete|kurang\w*|mengurangi|sedikit|berhenti|batasi|puasa|hapus)\b)(?=.*\b(phone|hp|gadget|social media|medsos|sosmed|instagram|ig|tiktok|twitter)\b)/i, {
    color: '#41407a',
    photos: ['cocoa', 'night', 'bed', 'lily', 'arch'], icon: 'heart',
    title: 'Less time on my phone',
    line: 'My time is mine.', low: 'Put my phone away for 10 minutes', medium: 'Keep an hour without my phone', full: 'Have an evening without my phone',
    pieces: 'See where the time goes\n- Look up my screen time\n- Pick the app that takes most\nMake it harder to open\n- Turn off its notifications\n- Move it off my home screen\nPut something else there\n- Pick what I do instead',
  }],
  ['quit', /\b(smok\w*|vap(e|ing)|rokok|merokok|ngerokok)\b/i, {
    color: '#1f4a3c',
    photos: ['sun', 'lily', 'view', 'cove', 'dusk'], icon: 'up',
    title: 'Stop smoking',
    line: 'I breathe easily.', low: 'Wait 10 minutes before the next one', medium: 'Skip one I would normally have', full: 'Have a day without one',
    pieces: 'Get ready\n- Write down why I want this\n- Notice when I reach for one\n- Ask a doctor or pharmacist what helps\nStart\n- Pick the day\n- Tell one person\n- Clear them out of my home\nStay with it\n- Plan for a hard moment',
  }],
  ['debt', /\b(debts?|utang\w*|hutang\w*|cicilan|loans?|pinjaman|lunas\w*|melunasi|kartu kredit|credit cards?|paylater)\b/i, {
    color: '#1f4a3c',
    photos: ['bw', 'desk', 'view', 'shelf', 'dusk'], icon: 'wave', unit: 'IDR',
    title: 'Pay off my debt',
    line: 'I owe less every month.', low: 'Look at what I still owe', medium: 'Put a little extra aside for it', full: 'Pay a part and update my list',
    pieces: 'See all of it\n- List every debt and its interest\n- Pick the one to pay first\nPay faster\n- Find one cost to cut\n- Set a fixed amount for each month\n- Make the first extra payment\nFinish the first one',
  }],
  ['home', /\b(kpr|mortgage)\b|\b((buy|build|renovat\w*|(?<!at my )own)( \w+){0,2}|(beli|membeli|punya|bangun|membangun|renovasi|merenovasi)( \w+)?) (house|home|apartment|rumah|apartemen)\b(?! (gym|office|tangga))/i, {
    color: '#0f5c6c',
    photos: ['view', 'window', 'shelf', 'desk', 'dusk'], icon: 'star',
    title: 'A home of my own',
    line: 'I am building a home.', low: 'Look at one place', medium: 'Work on the plan for 25 minutes', full: 'Visit a place',
    pieces: 'Know what I need\n- Write down what matters most\n- Pick two areas\nKnow what I can pay\n- Work out a monthly amount\n- Ask a bank what is possible\n- Start the down payment\nFind it\n- Visit three places',
  }],
  ['wedding', /\b(weddings?|get(ting)? married|marry|nikah\w*|menikah|pernikahan|lamaran)\b/i, {
    color: '#94405b',
    photos: ['roses', 'bouquet', 'satin', 'peony', 'lily'], icon: 'heart',
    title: 'Our wedding',
    line: 'We plan it together, calmly.', low: 'Save one idea we both like', medium: 'Work on one decision', full: 'Visit or call one vendor',
    pieces: 'Agree on the big things\n- Talk about what we both want\n- Set the budget\n- Write the guest list\nFix the date\n- Pick the date\n- Book the place\nPlan the day\n- Pick the food\n- Pick the photographer\n- Send the invitations',
  }],
  ['sleep', /\b(sleep\w*|tidur|begadang|insomnia|bangun (lebih )?pagi|wake up|early bird)\b/i, {
    color: '#41407a',
    photos: ['bed', 'night', 'satin', 'window', 'lily'], icon: 'heart',
    title: 'Sleep better',
    line: 'I wake up rested.', low: 'Put my phone away before bed', medium: 'Be in bed on time', full: 'Have a calm evening and an early night',
    pieces: 'Find my rhythm\n- Pick a time to go to bed\n- Pick a time to get up\nMake the evening calm\n- Charge my phone outside the bedroom\n- Pick one quiet thing to do before bed\n- Stop coffee after lunch for a week',
  }],
  ['weight', /\b(diet|kurus\w*|langsing|berat badan|(lose|losing|gain|gaining)\b.*\bweight|weight loss|weigh)\b/i, {
    color: '#4d5a1f',
    photos: ['salad', 'shoes', 'gym', 'lift', 'sun'], icon: 'up', unit: 'kg',
    title: 'Feel good in my body',
    line: 'I take good care of my body.', low: 'Drink a glass of water', medium: 'Take a 20 minute walk', full: 'Cook a good meal and take a walk',
    pieces: 'Start gently\n- Write down how I want to feel\n- Ask a doctor if a big change is right for me\nEat well most days\n- List 5 meals that are good for me\n- Shop for two of them\nMove more\n- Find a walk I like\n- Pick fixed days',
  }],
  ['faith', /\b(sholat|salat|shalat|tahajud|ngaji|mengaji|qur'?an|khatam|puasa|doa|pray\w*|ibadah|church|gereja|bible|alkitab|saat teduh)\b/i, {
    color: '#41407a',
    photos: ['arch', 'night', 'dusk', 'window', 'lily'], icon: 'heart',
    title: 'Closer to my faith',
    line: 'I make time for what I believe.', low: 'Say one short prayer', medium: 'Take 10 quiet minutes for it', full: 'Take half an hour for it',
    pieces: 'Make room for it\n- Pick a time of day\n- Get the place ready\nKeep going\n- Pick what to read\n- Finish the first part\n- Go together with someone',
  }],
  ['language', /\b(bahasa|languages?|english|inggris|ielts|toefl|jlpt|topik|vocabulary|kosakata)\b|\b(spanish|french|german|italian|dutch|portuguese|russian|turkish|mandarin|chinese|japanese|korean|arabic)\b(?! (cook\w*|cuisine|food|bak\w*|recipes?|history|art|skin\w*|drama\w*))|\bbelajar (jepang|korea|arab|jerman|prancis|perancis|spanyol|belanda|turki)\b/i, {
    color: '#2c4a78',
    photos: ['view', 'window', 'desk', 'page', 'latte'], icon: 'book',
    title: 'Learn a language',
    line: 'I say a little more every week.', low: 'Repeat 5 words', medium: 'Practice for 25 minutes', full: 'Talk with someone, or watch something in it',
    pieces: 'Know the basics\n- Pick one course or app\n- Learn to introduce myself\n- Learn the 100 most used words\nUse it\n- Watch one episode in it\n- Write a short message\n- Have a first conversation\nCheck my level\n- Take a practice test',
  }],
  ['job', /\b(jobs?|kerja baru|pekerjaan|(cari|dapat|pindah) kerja|career|kari(r|er)|promot\w*|promosi|(naik|kenaikan) (jabatan|gaji)|resign|cv|resume|interviews?)\b/i, {
    color: '#2c4a78',
    photos: ['desk', 'view', 'latte', 'shelf', 'window'], icon: 'up',
    title: 'Find a new job',
    line: 'I am ready for the next step.', low: 'Look at one opening', medium: 'Work on my CV or an application', full: 'Send an application',
    pieces: 'Know what I want\n- Write down what matters in a job\n- List 10 companies\nGet ready\n- Update my CV\n- Ask someone to read it\n- Practice three interview questions\nGo for it\n- Send the first application\n- Talk to someone who works there',
  }],
  ['business', /\b(business|bisnis|usaha|jualan|berjualan|umkm|(open|start|run|my|own|online|coffee) (\w+ )?shop|toko|side hustle|freelanc\w*|clients?|klien)\b/i, {
    color: '#9a3b2e',
    photos: ['desk', 'latte', 'bw', 'view', 'shelf'], icon: 'up',
    title: 'Start my business',
    line: 'I build something of my own.', low: 'Write down one idea', medium: 'Work on it for 25 minutes', full: 'Work on it for two hours',
    pieces: 'Find what to sell\n- Write down who I help and how\n- Ask 5 people if they would buy it\nMake the first version\n- Do the smallest thing I can sell\n- Set a price\nSell it\n- Tell 10 people about it\n- Get the first customer\n- Ask what to improve',
  }],
  ['content', /\b(content|konten|youtube|tiktok|instagram|podcast|creator|followers?|vlog)\b/i, {
    color: '#8a2a52',
    photos: ['latte', 'peony', 'desk', 'satin', 'view'], icon: 'star',
    title: 'Make my own content',
    line: 'I share what I make.', low: 'Write down one idea', medium: 'Make one part of a post', full: 'Finish and share a post',
    pieces: 'Find my subject\n- Write down 10 ideas\n- Pick who I make it for\nMake the first one\n- Write the first script\n- Record or write it\n- Share it\nKeep going\n- Pick a fixed day\n- Look at what people liked',
  }],
  ['code', /\b(cod(e|ing)|ngoding|programming|pemrograman|apps?|aplikasi|websites?|github|side projects?)\b/i, {
    color: '#2f4f5c',
    photos: ['desk', 'latte', 'cocoa', 'shelf', 'dusk'], icon: 'up',
    title: 'Build my own project',
    line: 'I finish what I build.', low: 'Open the project for 5 minutes', medium: 'Build for 25 minutes', full: 'Build for two hours',
    pieces: 'Keep it small\n- Write what it does in one sentence\n- Pick the 3 things it needs first\nMake it work\n- Build the first part\n- Build the second part\n- Try it like a new user\nShow it\n- Put it online\n- Ask 3 people to try it',
  }],
  ['study', /\b(exams?|ujian|skripsi|thesis|tesis|disertasi|dissertation|kuliah|s[123]|master'?s|degree|beasiswa|scholarships?|lpdp|utbk|snbt|cpns|ipk|gpa|lulus|graduat\w*|sertif\w*|certif\w*)\b/i, {
    color: '#2c4a78',
    photos: ['shelf', 'page', 'desk', 'latte', 'cocoa'], icon: 'book',
    title: 'Pass my exam',
    line: 'I am ready when it counts.', low: 'Read one page of my notes', medium: 'Study for 25 minutes', full: 'Do a practice test',
    pieces: 'Know what is asked\n- Write down the date and the rules\n- List the subjects\n- Get the material\nWork through it\n- Finish the first subject\n- Finish the hardest subject\n- Do a practice test\nBe ready\n- Repeat what went wrong\n- Get my papers ready',
  }],
  ['write', /\b(writ(e|ing)|nulis|menulis|tulis|novel|blog\w*|poems?|puisi|cerpen)\b/i, {
    color: '#5b2a5e',
    photos: ['page', 'desk', 'shelf', 'rose', 'cocoa'], icon: 'book',
    title: 'Write something of my own',
    line: 'I write, even when it is one line.', low: 'Write one sentence', medium: 'Write for 25 minutes', full: 'Write a whole page',
    pieces: 'Know what it is about\n- Write the idea in one sentence\n- List the parts\nWrite the first version\n- Write the first page\n- Write the middle\n- Write the end\nShare it\n- Read it again after a week\n- Let one person read it',
  }],
  ['tidy', /^(?!.*\b(financ\w*|keuangan|uang|money)\b).*\b(tidy\w*|declutter\w*|clean(ing)? (up|out|the|my)|rapi\w*|merapikan|beres\w*|bersih-bersih|membersihkan|organi[sz](e|ing))\b/i, {
    color: '#4d5a1f',
    photos: ['satin', 'bed', 'shelf', 'lily', 'window'], icon: 'bow',
    title: 'A tidy home',
    line: 'There is room to breathe here.', low: 'Put away 5 things', medium: 'Tidy one shelf or drawer', full: 'Tidy a whole room',
    pieces: 'Let go of things\n- Do one drawer\n- Do my clothes\n- Give away one bag\nGive the rest a place\n- Pick a spot for keys and papers\n- Do the kitchen\nKeep it so\n- Pick ten minutes a day',
  }],
  ['music', /\b(piano|guitars?|gitar|music|musik|sing(ing)?|nyanyi|menyanyi|bernyanyi|drums?|violin|biola|ukulele)\b/i, {
    color: '#5b2a5e',
    photos: ['rose', 'satin', 'night', 'roses', 'dusk'], icon: 'star',
    title: 'Play my first song',
    line: 'I play because I enjoy it.', low: 'Play for 5 minutes', medium: 'Practice for 25 minutes', full: 'Practice, then play something I love',
    pieces: 'Start\n- Get an instrument or borrow one\n- Pick one course or teacher\n- Learn the first notes\nPlay a song\n- Pick an easy song\n- Play the first half\n- Play all of it slowly\nLet someone hear it\n- Record myself\n- Play it for a friend',
  }],
  ['art', /\b(draw(ing)?|paint(ing)?|gambar|menggambar|lukis|melukis|crafts?|knit(ting)?|merajut|rajut|sew(ing)?|menjahit|jahit|photography|fotografi|pottery|keramik)\b/i, {
    color: '#8a2a52',
    photos: ['peony', 'lily', 'satin', 'roses', 'rose'], icon: 'bow',
    title: 'Make more art',
    line: 'I make things with my hands.', low: 'Make something small in 5 minutes', medium: 'Work on it for 25 minutes', full: 'Take an afternoon for it',
    pieces: 'Get going\n- Get the basics together\n- Pick one thing to try\n- Finish something small\nGet better\n- Follow one lesson\n- Make the same thing three times\nShow it\n- Hang one up or give one away',
  }],
  ['drive', /\b(learn to drive|driving|driver'?s licen[cs]e|nyetir|menyetir|sim [abc]|(belajar|latihan) (mobil|motor))\b/i, {
    color: '#0f5c6c',
    photos: ['dusk', 'view', 'wing', 'cove', 'sun'], icon: 'star',
    title: 'Learn to drive',
    line: 'I go where I want.', low: 'Learn 5 traffic signs', medium: 'Practice for 25 minutes', full: 'Take a driving lesson',
    pieces: 'Get started\n- Find a driving school or teacher\n- Learn the rules\n- Take the first lesson\nGet used to it\n- Practice parking\n- Drive on a busy road with someone\nGet my license\n- Gather my papers\n- Take the test',
  }],
  ['money', /\b(sav(e|ing|ings)|tabung(an)?|nabung|menabung|money|uang|keuangan|financ\w*|dana|invest\w*|stocks?|saham|reksa ?dana|gaji|hemat|emas|debt|utang|shop(ping)? less|less shopping|belanja)\b/i, {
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
  ['kids', /\bparent(ing)?\b|\b(time|play\w*|with|there for|waktu|main|bermain|dengan|bareng|bersama|sama|untuk|buat)\b.*\b(kids?|child(ren)?|anak(ku|-anak)?|daughters?|sons?)\b/i, {
    color: '#7a3048',
    photos: ['bouquet', 'cocoa', 'sun', 'bed', 'page'], icon: 'heart',
    title: 'More time with my kids',
    line: 'I am there for my kids.', low: 'Listen for 5 minutes without my phone', medium: 'Play or read together', full: 'Do something they pick',
    pieces: 'Find our moments\n- Ask what they like doing with me\n- Pick a fixed moment each day\nMake it ours\n- Read one book together\n- Plan one day out\n- Make a photo of us',
  }],
  ['work', /\b(work|kerja|job|karir|karier|career|cod(e|ing)|ngoding|projects?|proyek|portfolio|portofolio|belajar|study|studying|learn\w*|skills?|kursus|course|english|inggris|sertif\w*|certif\w*|exam|content|konten|bisnis|business|write|writing|nulis|menulis)\b/i, {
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
  ['people', /\b(keluarga|family|mama|papa|ibu|ayah|nikah|wedding|teman|friends?|love|cinta|rumah tangga|pasangan|suami|istri|husband|wife|partner)\b/i, {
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
