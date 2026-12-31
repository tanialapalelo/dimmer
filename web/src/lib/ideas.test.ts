import { ideaFor, known, TEMPLATES, type Topic } from './ideas'
import { readOutline } from './outline'

const about = (title: string) => {
  const idea = ideaFor({ title })
  return ALL.find((topic) => ideaFor({ title: '', topic }).title === idea.title) ?? 'any'
}
const ALL: Topic[] = ['money', 'run', 'food', 'move', 'read', 'travel', 'work', 'care', 'calm', 'people', 'phone', 'quit', 'debt', 'home', 'wedding', 'kids', 'sleep', 'weight', 'faith', 'language', 'job', 'business', 'content', 'code', 'write', 'study', 'tidy', 'music', 'art', 'drive']

it.each([
  ['Save 24 million', 'money'], ['Nabung dana darurat', 'money'], ['Lunasi utang paylater', 'debt'], ['Beli rumah pertama', 'home'], ['Olahraga di rumah', 'move'], ['Masak di rumah', 'food'],
  ['Lulus S2', 'study'], ['Selesaikan skripsi', 'study'], ['IELTS 7', 'language'], ['Learn piano', 'music'], ['Liburan ke Jepang', 'travel'], ['Dapat kerja baru', 'job'], ['Mulai bisnis kue', 'business'],
  ['Post on TikTok weekly', 'content'], ['Kurangi main TikTok', 'phone'], ['Less screen time', 'phone'], ['Write a book', 'write'], ['Read 20 books', 'read'], ['Launch my app', 'code'], ['Berhenti merokok', 'quit'],
  ['Tidur sebelum jam 11', 'sleep'], ['Turun berat badan', 'weight'], ['Khatam Quran', 'faith'], ['Menikah tahun ini', 'wedding'], ['Waktu untuk anak', 'kids'], ['Declutter my room', 'tidy'], ['Belajar menggambar', 'art'],
  ['Bisa nyetir mobil', 'drive'], ['Run 10K', 'run'], ['More time with family', 'people'], ['Learn a new skill', 'work'], ['Something else entirely', 'any'],
])('%s is about %s', (title, topic) => expect(about(title)).toBe(topic))

it('knows every idea to start from by its own name', () => {
  for (const topic of TEMPLATES) expect(about(ideaFor({ title: '', topic }).title)).toBe(topic)
  expect(known({ title: 'Something else entirely' })).toBe(false)
})

it('has steps for every topic', () => {
  for (const topic of ALL) {
    const pieces = readOutline(ideaFor({ title: '', topic }).pieces)
    expect(pieces.length, topic).toBeGreaterThan(1)
  }
})
