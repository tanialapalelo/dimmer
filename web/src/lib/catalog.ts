import type { Goal, Kind } from './api'
import type { Topic } from './ideas'
import type { Ask } from './fit'
import { t, type Text, language } from './words'

export type Group = 'health' | 'calm' | 'money' | 'work' | 'learning' | 'faith' | 'love' | 'travel' | 'home' | 'creative'

export const GROUPS: [Group, Text][] = [
  ['health', 'Health'], ['calm', 'Calm'], ['money', 'Money'], ['work', 'Work and business'], ['learning', 'Learning'],
  ['faith', 'Faith and giving'], ['love', 'Love and family'], ['travel', 'Travel'], ['home', 'Home and life'], ['creative', 'Creative and me'],
]

/**
 * The words of a goal in one language. "one|two" are suggestions for the same
 * line: the first one is used, and "Try another" goes on to the next.
 */
interface Words {
  tile?: string // on its tile, where the number is still a question
  title: string // {n} is the amount, {d} the days a week
  line: string // on the board
  medium?: string // a habit: what they do
  low?: string
  full?: string
  steps?: string[] // a project, in order
  unit?: string // a number
}

/** One goal to choose from. */
export interface Choice {
  id: string
  group: Group
  topic: Topic // its photos, color and icon
  photo: string // on its tile
  kind: Kind
  perWeek: number
  amount?: number // a number, before anyone answered a question
  counts?: number[] // the amounts to choose from
  asks: Ask[] // at most two
  en: Words
  id_: Words
}

type Extra = Partial<Pick<Choice, 'amount' | 'counts' | 'asks'>>
const habit = (id: string, topic: Topic, photo: string, perWeek: number, en: Words, id_: Words, extra: Extra = {}): Omit<Choice, 'group'> => ({
  id, topic, photo, kind: 'habit', perWeek, asks: perWeek === 7 ? ['often'] : perWeek === 1 ? ['days'] : ['often', 'days'], en, id_, ...extra,
})
const project = (id: string, topic: Topic, photo: string, en: Words, id_: Words, extra: Extra = {}): Omit<Choice, 'group'> => ({
  id, topic, photo, kind: 'project', perWeek: 1, asks: ['when', 'start'], en, id_, ...extra,
})
const saving = (id: string, topic: Topic, photo: string, en: Words, id_: Words, extra: Extra = {}): Omit<Choice, 'group'> => ({
  id, topic, photo, kind: 'number', perWeek: 1, amount: 6e6, asks: ['monthly', 'when'], en: { unit: 'IDR', ...en }, id_: { unit: 'IDR', ...id_ }, ...extra,
})
const count = (id: string, topic: Topic, photo: string, perWeek: number, counts: number[], en: Words, id_: Words, extra: Extra = {}): Omit<Choice, 'group'> => ({
  id, topic, photo, kind: 'number', perWeek, amount: counts[1]!, counts, asks: ['count', 'when'], en, id_, ...extra,
})

const LIST: Record<Group, Omit<Choice, 'group'>[]> = {
  health: [
    habit('exercise', 'move', 'lift', 3,
      { tile: 'Exercise every week', title: 'Exercise {d} times a week', line: 'I move, and I feel it.', medium: 'Work out for 20 minutes|Follow a workout video|Go to a class', low: 'Stretch for 5 minutes|Do 10 squats', full: 'Do a full workout|Work out for 45 minutes' },
      { tile: 'Olahraga rutin', title: 'Olahraga {d}x seminggu', line: 'Aku bergerak, dan aku merasakannya.', medium: 'Olahraga 20 menit|Ikuti satu video latihan|Ikut satu kelas', low: 'Peregangan 5 menit|Squat 10 kali', full: 'Olahraga lengkap|Olahraga 45 menit' }, { asks: ['times', 'days'] }),
    habit('eat-well', 'food', 'salad', 7,
      { title: 'Eat a healthy meal every day', line: 'I eat well, most days.', medium: 'Eat one meal with plenty of vegetables|Cook one healthy meal|Bring my own lunch', low: 'Eat a piece of fruit|Drink a glass of water', full: 'Cook healthy meals for two days|Eat three good meals' },
      { title: 'Makan sehat tiap hari', line: 'Aku makan dengan baik hampir setiap hari.', medium: 'Makan sekali dengan banyak sayur|Masak satu menu sehat|Bawa bekal makan siang', low: 'Makan satu buah|Minum segelas air', full: 'Masak menu sehat untuk dua hari|Makan baik tiga kali' }),
    habit('body', 'weight', 'shoes', 3,
      { title: 'Feel good in my body', line: 'I take good care of my body.', medium: 'Take a 20 minute walk|Stretch and breathe for 15 minutes|Dance to five songs', low: 'Stand up and stretch|Drink a glass of water', full: 'Walk, then cook something good|Take an hour for my body' },
      { title: 'Nyaman dengan badanku', line: 'Aku menjaga tubuhku dengan baik.', medium: 'Jalan kaki 20 menit|Peregangan dan tarik napas 15 menit|Menari lima lagu', low: 'Berdiri dan peregangan|Minum segelas air', full: 'Jalan kaki, lalu masak yang enak|Satu jam untuk tubuhku' }),
    habit('walk', 'move', 'sun', 5,
      { title: 'Walk 8,000 steps', line: 'I walk, and my head gets lighter.', medium: 'Walk 8,000 steps|Walk for 30 minutes in two parts|Walk after dinner', low: 'Walk around the block|Take the stairs once', full: 'Walk 10,000 steps|Take a long walk somewhere green' },
      { title: 'Jalan 8.000 langkah', line: 'Aku berjalan, dan pikiranku ringan.', medium: 'Jalan 8.000 langkah|Jalan 30 menit, dibagi dua kali|Jalan kaki setelah makan malam', low: 'Jalan keliling blok|Naik tangga sekali', full: 'Jalan 10.000 langkah|Jalan jauh di tempat yang hijau' }),
    habit('sleep-early', 'sleep', 'night', 5,
      { title: 'Sleep before 11', line: 'I wake up rested.', medium: 'Be in bed before 11|Put my phone away at 10|Turn off the lights at 10:45', low: 'Put my phone away before bed|Dim the lights in the evening', full: 'Have a calm evening and sleep at 10|Read in bed instead of scrolling' },
      { title: 'Tidur sebelum jam 11', line: 'Aku bangun dengan segar.', medium: 'Sudah di kasur sebelum jam 11|Simpan HP jam 10|Matikan lampu jam 10.45', low: 'Simpan HP sebelum tidur|Redupkan lampu di malam hari', full: 'Malam yang tenang dan tidur jam 10|Baca di kasur, bukan main HP' }, { asks: ['days'] }),
    project('first-5k', 'run', 'cove',
      { title: 'Finish my first 5K', line: 'I run far and enjoy it.', steps: ['Run and walk for 20 minutes', 'Run 2 km slowly', 'Run 3 km slowly', 'Pick a race and sign up', 'Run 4 km', 'Run 5 km slowly', 'Run the race'] },
      { title: 'Selesaikan lari 5K pertama', line: 'Aku lari jauh dan menikmatinya.', steps: ['Lari dan jalan 20 menit', 'Lari pelan 2 km', 'Lari pelan 3 km', 'Pilih lomba dan daftar', 'Lari 4 km', 'Lari pelan 5 km', 'Ikut lombanya'] }),
    project('check-up', 'weight', 'window',
      { title: 'Get a full check-up', line: 'I look after myself in time.', steps: ['Ask what my insurance covers', 'Pick a clinic', 'Book the day', 'Write down my questions', 'Go to the check-up', 'Talk about the results'] },
      { title: 'Medical check-up lengkap', line: 'Aku menjaga diriku sejak awal.', steps: ['Tanya apa yang ditanggung asuransi atau BPJS', 'Pilih klinik atau rumah sakit', 'Buat janji', 'Tulis pertanyaanku', 'Datang untuk check-up', 'Bicarakan hasilnya'] }),
  ],
  calm: [
    habit('journal', 'calm', 'rose', 3,
      { title: 'Write a journal', line: 'I listen to myself.', medium: 'Write for 10 minutes|Write three things about today|Answer one question about my week', low: 'Write one sentence|Write one word for today', full: 'Write a whole page|Write, then read an old page' },
      { title: 'Menulis jurnal', line: 'Aku mendengarkan diriku.', medium: 'Menulis 10 menit|Tulis tiga hal tentang hari ini|Jawab satu pertanyaan tentang mingguku', low: 'Tulis satu kalimat|Tulis satu kata untuk hari ini', full: 'Tulis satu halaman|Menulis, lalu baca halaman lama' }),
    habit('happy', 'calm', 'peony', 1,
      { title: 'One thing that makes me happy each week', line: 'There is joy in my week.', medium: 'Do one thing just because I like it|Go somewhere I love|Make time for an old hobby', low: 'Listen to a song I love|Look at a photo that makes me smile', full: 'Take half a day for it|Invite someone to join' },
      { title: 'Satu hal yang bikin bahagia tiap minggu', line: 'Ada yang membahagiakan di mingguku.', medium: 'Lakukan satu hal karena aku suka|Pergi ke tempat yang kusuka|Luangkan waktu untuk hobi lama', low: 'Dengarkan lagu yang kusuka|Lihat foto yang bikin senyum', full: 'Luangkan setengah hari|Ajak seseorang ikut' }),
    habit('mind', 'calm', 'arch', 3,
      { title: 'Take care of my mind', line: 'I am kind to myself.', medium: 'Take 15 minutes of rest without a screen|Talk to someone about how I am|Write down what is on my mind', low: 'Take five slow breaths|Look out of the window for a minute', full: 'Take an evening for myself|Go outside for an hour' },
      { title: 'Rawat kesehatan mental', line: 'Aku baik pada diriku sendiri.', medium: 'Istirahat 15 menit tanpa layar|Cerita ke seseorang tentang keadaanku|Tulis apa yang ada di pikiranku', low: 'Tarik napas pelan lima kali|Lihat ke luar jendela satu menit', full: 'Satu malam untuk diriku|Satu jam di luar rumah' }),
    habit('less-social', 'phone', 'sun', 5,
      { title: 'More life, less social media', line: 'My time is mine.', medium: 'Do something else for the hour I would scroll|Open social media only after dinner|Call someone instead of scrolling', low: 'Put my phone in another room for 10 minutes|Do one thing before I open an app', full: 'Have a day without social media|Meet someone in real life' },
      { title: 'Lebih banyak hidup, lebih sedikit medsos', line: 'Waktuku milikku.', medium: 'Isi satu jam scroll dengan kegiatan lain|Buka medsos hanya setelah makan malam|Telepon seseorang daripada scroll', low: 'Taruh HP di ruangan lain 10 menit|Lakukan satu hal sebelum buka aplikasi', full: 'Satu hari tanpa medsos|Bertemu seseorang langsung' }, { asks: ['days'] }),
    habit('phone-free', 'phone', 'cocoa', 3,
      { title: 'Evenings without my phone', line: 'My evenings are quiet.', medium: 'Put my phone away from 8 to 9|Read or cook with my phone in a drawer|Charge my phone outside the bedroom', low: 'Put my phone away for 10 minutes|Eat dinner without it', full: 'Have a whole evening without it|Play a game with someone instead' },
      { title: 'Malam tanpa HP', line: 'Malamku tenang.', medium: 'Simpan HP dari jam 8 sampai 9|Baca atau masak, HP di laci|Isi daya HP di luar kamar', low: 'Simpan HP 10 menit|Makan malam tanpa HP', full: 'Semalaman tanpa HP|Main bersama seseorang' }),
    habit('meditate', 'calm', 'dusk', 5,
      { title: 'Meditate 5 minutes', line: 'I start from a quiet place.', medium: 'Meditate for 5 minutes|Follow one guided meditation|Sit still and count my breath', low: 'Take three slow breaths|Sit still for one minute', full: 'Meditate for 15 minutes|Meditate outside' },
      { title: 'Meditasi 5 menit', line: 'Aku mulai dari tempat yang tenang.', medium: 'Meditasi 5 menit|Ikuti satu meditasi terpandu|Duduk diam dan hitung napas', low: 'Tarik napas pelan tiga kali|Duduk diam satu menit', full: 'Meditasi 15 menit|Meditasi di luar rumah' }, { asks: ['days'] }),
    project('counsellor', 'calm', 'view',
      { title: 'Talk to a counsellor', line: 'I don’t have to carry it alone.', steps: ['Write down what I want to talk about', 'Ask a doctor or friend for a name', 'Look at three counsellors', 'Book a first talk', 'Go to the first talk', 'Decide how to go on'] },
      { title: 'Mulai konseling', line: 'Aku tidak harus menanggungnya sendiri.', steps: ['Tulis yang ingin kubicarakan', 'Minta saran nama dari dokter atau teman', 'Lihat tiga konselor atau psikolog', 'Buat janji pertama', 'Datang ke pertemuan pertama', 'Putuskan cara melanjutkannya'] }),
  ],
  money: [
    saving('emergency', 'money', 'bw', { title: 'Emergency fund', line: 'I am ready for a rainy day.' }, { title: 'Dana darurat', line: 'Aku siap kalau ada apa-apa.' }),
    saving('payday', 'money', 'desk', { title: 'Save every payday', line: 'I pay myself first.' }, { title: 'Menabung tiap gajian', line: 'Aku menabung dulu, baru belanja.' }),
    habit('spending', 'money', 'page', 3,
      { title: 'Write down what I spend', line: 'I know where my money goes.', medium: 'Write down what I spent|Sort this week’s receipts|Add up one kind of cost', low: 'Write down one purchase|Look at my balance', full: 'Look back on the whole week|Plan next week’s spending' },
      { title: 'Catat pengeluaran', line: 'Aku tahu ke mana uangku pergi.', medium: 'Catat pengeluaranku|Rapikan struk minggu ini|Jumlahkan satu jenis pengeluaran', low: 'Catat satu pembelian|Cek saldo', full: 'Lihat lagi satu minggu penuh|Rencanakan belanja minggu depan' }),
    habit('cook', 'food', 'salad', 3,
      { title: 'Cook instead of ordering', line: 'My kitchen smells good.', medium: 'Cook one simple meal|Cook with what is in the fridge|Try one new recipe', low: 'Make one snack myself|Pick a recipe for tomorrow', full: 'Cook for two days|Cook for someone' },
      { title: 'Masak sendiri', line: 'Dapurku wangi.', medium: 'Masak satu menu sederhana|Masak dari isi kulkas|Coba satu resep baru', low: 'Buat satu camilan sendiri|Pilih resep untuk besok', full: 'Masak untuk dua hari|Masak untuk seseorang' }),
    saving('debt', 'debt', 'view', { title: 'Pay off my debt or paylater', line: 'I owe less every month.' }, { title: 'Lunasi utang atau paylater', line: 'Utangku berkurang setiap bulan.' }, { asks: ['owe', 'when'], amount: 5e6 }),
    project('investing', 'money', 'shelf',
      { title: 'Learn about investing', line: 'I understand what I do with money.', steps: ['Write down what I want to know', 'Read one beginner’s guide', 'Learn what risk means for me', 'Check which providers are licensed', 'Compare the costs of two', 'Write my own rules', 'Decide if and how I start'] },
      { title: 'Belajar investasi', line: 'Aku paham apa yang kulakukan dengan uangku.', steps: ['Tulis yang ingin kuketahui', 'Baca satu panduan pemula', 'Pelajari arti risiko untukku', 'Cek penyedia yang berizin OJK', 'Bandingkan biaya dua penyedia', 'Tulis aturanku sendiri', 'Putuskan apakah dan bagaimana aku mulai'] }),
    saving('down-payment', 'home', 'window', { title: 'Down payment for a home', line: 'I am building a home.' }, { title: 'DP rumah', line: 'Aku sedang mewujudkan rumahku.' }, { amount: 24e6 }),
  ],
  work: [
    project('new-job', 'job', 'desk',
      { title: 'Find a new job', line: 'I am ready for the next step.', steps: ['Write down what matters in a job', 'List 10 companies', 'Update my CV', 'Ask someone to read it', 'Send the first application', 'Practise three interview questions', 'Send five more applications', 'Go to an interview'] },
      { title: 'Dapat kerja baru', line: 'Aku siap untuk langkah berikutnya.', steps: ['Tulis yang penting dalam pekerjaan', 'Tulis 10 perusahaan', 'Perbarui CV', 'Minta seseorang membacanya', 'Kirim lamaran pertama', 'Latih tiga pertanyaan wawancara', 'Kirim lima lamaran lagi', 'Datang ke wawancara'] }),
    project('first-job', 'job', 'view',
      { title: 'Get my first job', line: 'I have something to offer.', steps: ['List what I am good at', 'Write my CV on one page', 'Ask a teacher or friend to read it', 'Make a list of 10 places', 'Send the first three applications', 'Practise an interview with a friend', 'Send five more applications', 'Go to an interview'] },
      { title: 'Dapat kerja pertama', line: 'Aku punya sesuatu untuk diberikan.', steps: ['Tulis kemampuanku', 'Tulis CV satu halaman', 'Minta dosen atau teman membacanya', 'Buat daftar 10 tempat', 'Kirim tiga lamaran pertama', 'Latihan wawancara dengan teman', 'Kirim lima lamaran lagi', 'Datang ke wawancara'] }),
    saving('income', 'business', 'bw', { title: 'Raise my income', line: 'My work is worth more.' }, { title: 'Naikkan penghasilan', line: 'Kerjaku bernilai lebih.' }, { asks: ['extra', 'when'], amount: 6e6 }),
    project('side-business', 'business', 'latte',
      { title: 'Start a side business', line: 'I build something of my own.', steps: ['Write down who I help and how', 'Ask 5 people if they would buy it', 'Make the smallest thing I can sell', 'Set a price', 'Tell 10 people about it', 'Get the first customer', 'Ask what to improve'] },
      { title: 'Mulai usaha sampingan', line: 'Aku membangun sesuatu milikku.', steps: ['Tulis siapa yang kubantu dan caranya', 'Tanya 5 orang apakah mereka mau membeli', 'Buat hal terkecil yang bisa dijual', 'Tentukan harga', 'Ceritakan ke 10 orang', 'Dapatkan pelanggan pertama', 'Tanya apa yang bisa diperbaiki'] }),
    project('cpns', 'study', 'shelf',
      { title: 'Prepare for the CPNS exam', line: 'I am ready when it counts.', steps: ['Read the official rules and dates', 'Get my documents ready', 'Do one practice test to see where I am', 'Study the national insight part (TWK)', 'Study the general intelligence part (TIU)', 'Study the personality part (TKP)', 'Do a full practice test on time', 'Repeat what went wrong'] },
      { title: 'Persiapan tes CPNS', line: 'Aku siap saat waktunya tiba.', steps: ['Baca aturan dan tanggal resminya', 'Siapkan dokumenku', 'Kerjakan satu tryout untuk tahu posisiku', 'Pelajari TWK', 'Pelajari TIU', 'Pelajari TKP', 'Kerjakan tryout lengkap dengan waktu', 'Ulangi yang masih salah'] }, { asks: ['exam', 'start'] }),
    project('portfolio', 'code', 'cocoa',
      { title: 'Build a portfolio', line: 'My work can be seen.', steps: ['Pick my three best pieces', 'Write what I did for each', 'Pick a place to show them', 'Put the first one online', 'Put the other two online', 'Ask two people what they think', 'Send it to someone who hires'] },
      { title: 'Buat portofolio', line: 'Karyaku bisa dilihat.', steps: ['Pilih tiga karya terbaikku', 'Tulis peranku di setiap karya', 'Pilih tempat untuk memajangnya', 'Unggah yang pertama', 'Unggah dua yang lain', 'Tanya pendapat dua orang', 'Kirim ke orang yang mencari karyawan'] }),
    project('cv', 'job', 'window',
      { title: 'Refresh my CV and LinkedIn', line: 'I show who I am today.', steps: ['Write down what I did since last time', 'Shorten my CV to one page', 'Take a clear photo', 'Update my LinkedIn headline', 'Update my LinkedIn experience', 'Ask someone to look at both'] },
      { title: 'Perbarui CV dan LinkedIn', line: 'Aku menunjukkan siapa aku sekarang.', steps: ['Tulis yang kulakukan sejak terakhir', 'Ringkas CV jadi satu halaman', 'Ambil foto yang jelas', 'Perbarui judul LinkedIn', 'Perbarui pengalaman di LinkedIn', 'Minta seseorang melihat keduanya'] }),
  ],
  learning: [
    project('new-skill', 'work', 'latte',
      { title: 'Learn a new skill', line: 'I finish what I start.', steps: ['Write down the result I want', 'Pick one course or teacher', 'Finish the first lesson', 'Make something small with it', 'Show it to someone', 'Make something bigger'] },
      { title: 'Belajar skill baru', line: 'Aku menyelesaikan yang kumulai.', steps: ['Tulis hasil yang kuinginkan', 'Pilih satu kursus atau guru', 'Selesaikan pelajaran pertama', 'Buat hal kecil dengannya', 'Tunjukkan ke seseorang', 'Buat hal yang lebih besar'] }),
    project('ielts', 'language', 'desk',
      { title: 'Reach my IELTS or TOEFL score', line: 'I say what I mean.', steps: ['Look up the score I need', 'Do a practice test to see where I am', 'Practise reading', 'Practise listening', 'Practise writing one essay', 'Practise speaking with someone', 'Book the test', 'Do a full practice test on time'] },
      { title: 'Capai skor IELTS atau TOEFL', line: 'Aku bisa bilang yang kumaksud.', steps: ['Cari tahu skor yang kubutuhkan', 'Kerjakan tes latihan untuk tahu posisiku', 'Latihan reading', 'Latihan listening', 'Latihan menulis satu esai', 'Latihan speaking dengan seseorang', 'Daftar tesnya', 'Kerjakan tes latihan lengkap dengan waktu'] }, { asks: ['exam', 'start'] }),
    project('scholarship', 'study', 'window',
      { title: 'Apply for a scholarship', line: 'I give myself this chance.', steps: ['List three scholarships', 'Write down their dates and rules', 'Gather my papers', 'Ask for two letters', 'Write the first draft of my essay', 'Ask someone to read it', 'Send the application'] },
      { title: 'Daftar beasiswa', line: 'Aku memberi diriku kesempatan ini.', steps: ['Tulis tiga beasiswa', 'Catat tanggal dan syaratnya', 'Kumpulkan dokumenku', 'Minta dua surat rekomendasi', 'Tulis draf pertama esaiku', 'Minta seseorang membacanya', 'Kirim pendaftarannya'] }, { asks: ['exam', 'start'] }),
    project('thesis', 'study', 'shelf',
      { title: 'Finish my thesis', line: 'Page by page, it gets done.', steps: ['Write my question in one sentence', 'Agree on the plan with my supervisor', 'Read and note ten sources', 'Write the introduction', 'Write the method', 'Collect the data', 'Write the results', 'Write the conclusion', 'Fix the comments', 'Hand it in'] },
      { title: 'Selesaikan skripsi', line: 'Halaman demi halaman, akhirnya selesai.', steps: ['Tulis pertanyaannya dalam satu kalimat', 'Sepakati rencana dengan pembimbing', 'Baca dan catat sepuluh sumber', 'Tulis pendahuluan', 'Tulis metode', 'Kumpulkan data', 'Tulis hasil', 'Tulis kesimpulan', 'Perbaiki catatan pembimbing', 'Kumpulkan'] }),
    count('books', 'read', 'page', 3, [6, 12, 24],
      { tile: 'Read more books', title: 'Read {n} books', line: 'I read before I scroll.', unit: 'books', medium: 'Read for 20 minutes|Read 10 pages', low: 'Read 2 pages|Read for 5 minutes', full: 'Read a whole chapter|Read for an hour' },
      { tile: 'Baca lebih banyak buku', title: 'Baca {n} buku', line: 'Aku membaca sebelum membuka HP.', unit: 'buku', medium: 'Baca 20 menit|Baca 10 halaman', low: 'Baca 2 halaman|Baca 5 menit', full: 'Baca satu bab|Baca satu jam' }, { asks: ['count'] }),
    habit('language', 'language', 'view', 3,
      { title: 'Practise a language', line: 'I say a little more every week.', medium: 'Practise for 20 minutes|Listen to one episode in it|Write five sentences in it', low: 'Repeat 5 words|Say one sentence out loud', full: 'Talk with someone in it|Watch a film in it' },
      { title: 'Latihan bahasa', line: 'Setiap minggu aku bisa bilang lebih banyak.', medium: 'Latihan 20 menit|Dengarkan satu episode|Tulis lima kalimat', low: 'Ulangi 5 kata|Ucapkan satu kalimat', full: 'Ngobrol dengan seseorang|Tonton satu film dalam bahasa itu' }),
    project('certificate', 'study', 'cocoa',
      { title: 'Earn a certificate', line: 'I can show what I know.', steps: ['Pick the certificate that helps me most', 'Look up the price and the dates', 'Get the material', 'Finish the first half', 'Finish the second half', 'Do a practice test', 'Take the exam'] },
      { title: 'Dapat sertifikasi', line: 'Aku bisa menunjukkan yang kutahu.', steps: ['Pilih sertifikasi yang paling berguna', 'Cek biaya dan tanggalnya', 'Siapkan bahan belajar', 'Selesaikan setengah pertama', 'Selesaikan setengah kedua', 'Kerjakan tes latihan', 'Ikut ujiannya'] }, { asks: ['exam', 'start'] }),
  ],
  faith: [
    habit('pray', 'faith', 'arch', 7,
      { title: 'Pray on time', line: 'I stop for what matters.', medium: 'Pray on time today|Get ready before the call|Pray, then stay for two minutes', low: 'Pray one prayer on time|Set one alarm', full: 'Pray every prayer on time|Pray together with someone' },
      { title: 'Salat tepat waktu', line: 'Aku berhenti untuk yang penting.', medium: 'Salat tepat waktu hari ini|Siap-siap sebelum azan|Salat, lalu duduk dua menit', low: 'Satu salat tepat waktu|Pasang satu alarm', full: 'Semua salat tepat waktu|Salat berjamaah' }),
    count('quran', 'faith', 'night', 5, [10, 30, 60],
      { title: 'Finish reading the Qur’an', line: 'A little every day, with my heart.', unit: 'juz', medium: 'Read for 15 minutes|Read four pages', low: 'Read one page|Read a few verses', full: 'Read half a juz|Read for 45 minutes' },
      { title: 'Khatam Al-Qur’an', line: 'Sedikit setiap hari, dengan hati.', unit: 'juz', medium: 'Mengaji 15 menit|Baca empat halaman', low: 'Baca satu halaman|Baca beberapa ayat', full: 'Baca setengah juz|Mengaji 45 menit' }, { counts: undefined, amount: 30, asks: ['when'] }),
    saving('umrah', 'travel', 'wing', { title: 'Save for umrah', line: 'I am on my way.' }, { title: 'Nabung umrah', line: 'Aku sedang menuju ke sana.' }, { amount: 30e6 }),
    project('hajj', 'faith', 'dusk',
      { title: 'Open hajj savings', line: 'I take the first step.', steps: ['Look up the official rules', 'Compare two banks', 'Get my papers ready', 'Open the account', 'Make the first deposit', 'Set a fixed amount for each month'] },
      { title: 'Buka tabungan haji', line: 'Aku mengambil langkah pertama.', steps: ['Baca aturan resminya', 'Bandingkan dua bank', 'Siapkan dokumenku', 'Buka rekeningnya', 'Lakukan setoran pertama', 'Tentukan jumlah tetap setiap bulan'] }),
    habit('worship', 'faith', 'window', 1,
      { title: 'Weekly worship', line: 'I belong here.', medium: 'Go to the service|Join a small group|Go with my family', low: 'Say one short prayer|Listen to one song of praise', full: 'Go, and help afterwards|Go, and talk with someone new' },
      { title: 'Ibadah mingguan', line: 'Di sini tempatku.', medium: 'Datang ke ibadah|Ikut kelompok kecil|Datang bersama keluarga', low: 'Berdoa sebentar|Dengarkan satu lagu pujian', full: 'Datang, dan bantu sesudahnya|Datang, dan ngobrol dengan orang baru' }),
    habit('scripture', 'faith', 'page', 5,
      { title: 'Read scripture', line: 'Words that carry me.', medium: 'Read one chapter|Read for 10 minutes|Read, and write down one line', low: 'Read one verse|Listen to one verse', full: 'Read and talk about it with someone|Read for half an hour' },
      { title: 'Baca kitab suci', line: 'Kata-kata yang menguatkanku.', medium: 'Baca satu pasal|Baca 10 menit|Baca, lalu tulis satu kalimat', low: 'Baca satu ayat|Dengarkan satu ayat', full: 'Baca dan bahas dengan seseorang|Baca setengah jam' }, { asks: ['days'] }),
    saving('give', 'people', 'bouquet', { title: 'Give every month', line: 'What I have, I share.' }, { title: 'Berbagi tiap bulan', line: 'Yang kupunya, kubagi.' }, { asks: ['give', 'when'], amount: 1.2e6 }),
    project('volunteer', 'people', 'sun',
      { title: 'Volunteer', line: 'My time helps someone.', steps: ['Write down what I like to do for others', 'Find three groups near me', 'Ask one of them what they need', 'Go once to look', 'Pick a fixed moment', 'Help three times'] },
      { title: 'Jadi relawan', line: 'Waktuku membantu seseorang.', steps: ['Tulis yang suka kulakukan untuk orang lain', 'Cari tiga komunitas di dekatku', 'Tanya apa yang mereka butuhkan', 'Datang sekali untuk melihat', 'Pilih waktu tetap', 'Bantu tiga kali'] }),
  ],
  love: [
    habit('family-time', 'people', 'bouquet', 1,
      { title: 'Weekly time with family', line: 'I make time for my people.', medium: 'Eat together without phones|Do something at home together|Visit someone in the family', low: 'Send one kind message|Ask how someone’s day was', full: 'Spend an afternoon together|Plan a day out together' },
      { title: 'Waktu keluarga tiap minggu', line: 'Aku meluangkan waktu untuk orang-orangku.', medium: 'Makan bersama tanpa HP|Lakukan sesuatu bersama di rumah|Kunjungi satu keluarga', low: 'Kirim satu pesan hangat|Tanya bagaimana harinya', full: 'Habiskan satu sore bersama|Rencanakan jalan-jalan bersama' }),
    habit('call-parents', 'people', 'cocoa', 1,
      { title: 'Call my parents', line: 'They hear from me.', medium: 'Call them for 10 minutes|Have a video call|Ask about something from when they were young', low: 'Send them a photo|Send them a voice message', full: 'Visit them|Call, and plan when we meet' },
      { title: 'Telepon orang tua', line: 'Mereka mendengar kabarku.', medium: 'Telepon 10 menit|Video call|Tanya cerita masa muda mereka', low: 'Kirim satu foto|Kirim pesan suara', full: 'Kunjungi mereka|Telepon, dan atur kapan bertemu' }),
    project('wedding', 'wedding', 'roses',
      { title: 'Prepare for our wedding', line: 'We plan it together, calmly.', steps: ['Talk about what we both want', 'Set the budget', 'Write the guest list', 'Pick the date', 'Book the place', 'Arrange the papers', 'Pick the food', 'Pick the photographer', 'Send the invitations'] },
      { title: 'Persiapan menikah', line: 'Kami menyiapkannya bersama dengan tenang.', steps: ['Bicarakan keinginan kami berdua', 'Tentukan anggaran', 'Tulis daftar tamu', 'Pilih tanggal', 'Pesan tempat', 'Urus dokumen nikah', 'Pilih katering', 'Pilih fotografer', 'Kirim undangan'] }, { asks: ['exam', 'start'] }),
    saving('wedding-fund', 'wedding', 'satin', { title: 'Save for the wedding', line: 'We save for our day.' }, { title: 'Nabung biaya nikah', line: 'Kami menabung untuk hari kami.' }, { amount: 24e6 }),
    count('meet-friends', 'people', 'latte', 1, [12, 24, 52],
      { tile: 'Meet friends more often', title: 'Meet friends {n} times', line: 'Good company, more often.', unit: 'times' },
      { tile: 'Lebih sering ketemu teman', title: 'Ketemu teman {n} kali', line: 'Lebih sering bersama teman.', unit: 'kali' }, { asks: ['count'] }),
    count('new-friends', 'people', 'peony', 1, [3, 5, 10],
      { tile: 'Make new friends', title: 'Make {n} new friends', line: 'I say hello first.', unit: 'friends' },
      { tile: 'Tambah teman baru', title: 'Tambah {n} teman baru', line: 'Aku menyapa lebih dulu.', unit: 'teman' }, { asks: ['count'] }),
    habit('date-night', 'people', 'rose', 1,
      { title: 'Regular date night', line: 'We still date.', medium: 'Have an evening for the two of us|Cook dinner together|Take a walk and talk', low: 'Have tea together without phones|Say one thing I like about you', full: 'Go somewhere new together|Plan a surprise' },
      { title: 'Kencan rutin', line: 'Kami tetap berkencan.', medium: 'Satu malam untuk berdua|Masak makan malam bersama|Jalan kaki sambil ngobrol', low: 'Minum teh berdua tanpa HP|Bilang satu hal yang kusuka darimu', full: 'Pergi ke tempat baru berdua|Siapkan kejutan' }),
    habit('kids', 'kids', 'bed', 3,
      { title: 'More time with my kids', line: 'I am there for my kids.', medium: 'Play or read together|Let them pick what we do for 20 minutes|Cook something with them', low: 'Listen for 5 minutes without my phone|Ask what was fun today', full: 'Do something they pick, all afternoon|Take them somewhere new' },
      { title: 'Lebih banyak waktu dengan anak', line: 'Aku hadir untuk anakku.', medium: 'Main atau membaca bersama|Biarkan mereka memilih kegiatan 20 menit|Masak sesuatu bersama', low: 'Dengarkan 5 menit tanpa HP|Tanya apa yang seru hari ini', full: 'Satu sore dengan kegiatan pilihan mereka|Ajak ke tempat baru' }),
  ],
  travel: [
    project('dream-trip', 'travel', 'wing',
      { title: 'Take a dream trip', line: 'I see more of the world.', steps: ['Pick the place', 'Pick the dates', 'Write a budget', 'Check my passport and visa', 'Book the tickets', 'Book a place to stay', 'Make a list of what I want to see', 'Pack'] },
      { title: 'Liburan impian', line: 'Aku melihat lebih banyak dunia.', steps: ['Pilih tempatnya', 'Pilih tanggalnya', 'Tulis anggaran', 'Cek paspor dan visa', 'Pesan tiket', 'Pesan penginapan', 'Tulis yang ingin kulihat', 'Berkemas'] }),
    saving('trip-fund', 'travel', 'cove', { title: 'Save for a trip', line: 'Every bit brings me closer.' }, { title: 'Nabung liburan', line: 'Setiap tabungan membawaku lebih dekat.' }),
    count('new-places', 'travel', 'view', 1, [3, 5, 10],
      { tile: 'Visit new places', title: 'Visit {n} new places', line: 'There is always somewhere new.', unit: 'places' },
      { tile: 'Kunjungi tempat baru', title: 'Kunjungi {n} tempat baru', line: 'Selalu ada tempat baru.', unit: 'tempat' }, { amount: 3, asks: ['count'] }),
    project('passport', 'travel', 'window',
      { title: 'Get a passport', line: 'The door is open.', steps: ['Look up what I need', 'Collect the documents', 'Book an appointment', 'Go to the office', 'Pick it up'] },
      { title: 'Bikin paspor', line: 'Pintunya terbuka.', steps: ['Cek syarat resminya', 'Kumpulkan dokumen', 'Buat janji di aplikasi resmi', 'Datang ke kantor imigrasi', 'Ambil paspornya'] }),
    project('hike', 'travel', 'sun',
      { title: 'Hike a mountain', line: 'One foot, then the other.', steps: ['Pick a mountain that fits me', 'Find someone who has done it', 'Walk two hours to practise', 'Borrow or buy good shoes', 'Check the permit and the weather', 'Walk with a full bag once', 'Go up, and come down safely'] },
      { title: 'Naik gunung', line: 'Selangkah, lalu selangkah lagi.', steps: ['Pilih gunung yang cocok untukku', 'Cari teman yang pernah ke sana', 'Latihan jalan dua jam', 'Pinjam atau beli sepatu yang baik', 'Cek izin dan cuaca', 'Latihan jalan dengan tas penuh', 'Naik, dan turun dengan selamat'] }),
    project('solo-trip', 'travel', 'arch',
      { title: 'First solo trip', line: 'I am good company.', steps: ['Pick a place that feels safe', 'Pick two or three days', 'Write a budget', 'Book the ticket', 'Book a place to stay', 'Share my plan with someone', 'Go'] },
      { title: 'Solo trip pertama', line: 'Aku teman yang baik untuk diriku.', steps: ['Pilih tempat yang terasa aman', 'Pilih dua atau tiga hari', 'Tulis anggaran', 'Pesan tiket', 'Pesan penginapan', 'Bagikan rencanaku ke seseorang', 'Berangkat'] }),
    project('parents-trip', 'travel', 'dusk',
      { title: 'A trip with my parents', line: 'We make this memory together.', steps: ['Ask where they would like to go', 'Pick dates that suit everyone', 'Write a budget', 'Pick a place that is easy to walk', 'Book the tickets', 'Book a place to stay', 'Make a slow plan for each day'] },
      { title: 'Liburan bareng orang tua', line: 'Kami membuat kenangan ini bersama.', steps: ['Tanya mereka ingin ke mana', 'Pilih tanggal yang cocok untuk semua', 'Tulis anggaran', 'Pilih tempat yang mudah dilalui', 'Pesan tiket', 'Pesan penginapan', 'Buat rencana santai untuk setiap hari'] }),
  ],
  home: [
    project('clear-room', 'tidy', 'bed',
      { title: 'Clear out my room', line: 'There is room to breathe here.', steps: ['Do one drawer', 'Go through my clothes', 'Give away one bag', 'Do my desk', 'Do under the bed', 'Give everything a place'] },
      { title: 'Beres-beres kamar', line: 'Ada ruang untuk bernapas di sini.', steps: ['Bereskan satu laci', 'Pilah pakaianku', 'Berikan satu tas barang', 'Bereskan meja', 'Bereskan kolong tempat tidur', 'Beri tempat untuk setiap barang'] }),
    project('own-place', 'home', 'view',
      { title: 'Move into my own place', line: 'This is mine.', steps: ['Write down what I need', 'Work out what I can pay each month', 'Look at five places', 'Visit three', 'Read the contract with someone', 'List what I need to buy', 'Move in'] },
      { title: 'Pindah ke tempat sendiri', line: 'Ini tempatku.', steps: ['Tulis yang kubutuhkan', 'Hitung yang sanggup kubayar per bulan', 'Lihat lima tempat', 'Kunjungi tiga tempat', 'Baca kontraknya bersama seseorang', 'Tulis yang perlu dibeli', 'Pindah'] }),
    habit('reset', 'tidy', 'satin', 1,
      { title: 'Weekly home reset', line: 'My week starts fresh.', medium: 'Tidy for 30 minutes|Change the sheets and do the laundry|Clean the kitchen with music on', low: 'Put away 5 things|Wash the dishes', full: 'Do the whole home|Tidy, then put flowers on the table' },
      { title: 'Bersih-bersih mingguan', line: 'Mingguku mulai dengan segar.', medium: 'Beres-beres 30 menit|Ganti seprai dan cuci baju|Bersihkan dapur sambil dengar musik', low: 'Simpan 5 barang|Cuci piring', full: 'Bersihkan seluruh rumah|Beres-beres, lalu taruh bunga di meja' }),
    project('licence', 'drive', 'dusk',
      { title: 'Get my driving licence', line: 'I go where I want.', steps: ['Look up what I need', 'Find a driving school or teacher', 'Learn the rules', 'Take the first lesson', 'Practise parking', 'Drive on a busy road with someone', 'Take the test'] },
      { title: 'Bikin SIM', line: 'Aku pergi ke mana pun aku mau.', steps: ['Cek syarat resminya', 'Cari tempat kursus atau guru', 'Pelajari aturannya', 'Ikut kelas pertama', 'Latihan parkir', 'Menyetir di jalan ramai dengan seseorang', 'Ikut ujiannya'] }),
    project('papers', 'tidy', 'shelf',
      { title: 'Sort my important papers', line: 'I can find everything.', steps: ['Put all papers in one box', 'List what I should have', 'Make a folder for each kind', 'Make copies of the most important ones', 'Renew what has run out', 'Tell one person where they are'] },
      { title: 'Rapikan dokumen penting', line: 'Aku bisa menemukan semuanya.', steps: ['Kumpulkan semua dokumen di satu kotak', 'Tulis dokumen yang harus kupunya', 'Buat map untuk setiap jenis', 'Buat salinan yang paling penting', 'Perpanjang yang sudah habis', 'Beri tahu satu orang tempatnya'] }),
    habit('buy-less', 'money', 'desk', 3,
      { title: 'Buy less, choose better', line: 'I own what I love.', medium: 'Use something I already have|Wait a day before I buy|Repair one thing', low: 'Take one thing out of my cart|Write down what I want, and wait', full: 'Give away or sell three things|Plan what I really need this month' },
      { title: 'Belanja lebih bijak', line: 'Aku punya yang kusuka.', medium: 'Pakai yang sudah kupunya|Tunggu sehari sebelum membeli|Perbaiki satu barang', low: 'Keluarkan satu barang dari keranjang|Tulis yang kuinginkan, lalu tunggu', full: 'Berikan atau jual tiga barang|Rencanakan kebutuhan bulan ini' }),
    habit('wake-early', 'sleep', 'latte', 5,
      { title: 'Wake up earlier', line: 'The morning is mine.', medium: 'Get up when the alarm goes|Get up 15 minutes earlier|Open the curtains right away', low: 'Put the alarm away from my bed|Drink a glass of water when I wake up', full: 'Get up early and take a walk|Have breakfast without hurry' },
      { title: 'Bangun lebih pagi', line: 'Pagi ini milikku.', medium: 'Bangun saat alarm bunyi|Bangun 15 menit lebih awal|Langsung buka gorden', low: 'Taruh alarm jauh dari kasur|Minum segelas air saat bangun', full: 'Bangun pagi dan jalan kaki|Sarapan tanpa buru-buru' }, { asks: ['days'] }),
  ],
  creative: [
    project('hobby', 'art', 'lily',
      { title: 'Try a new hobby', line: 'I make things with my hands.', steps: ['List three things I am curious about', 'Pick one', 'Borrow or buy the basics', 'Follow one lesson', 'Do it three times', 'Show it to someone', 'Decide if I go on'] },
      { title: 'Coba hobi baru', line: 'Aku membuat sesuatu dengan tanganku.', steps: ['Tulis tiga hal yang bikin penasaran', 'Pilih satu', 'Pinjam atau beli alat dasarnya', 'Ikuti satu pelajaran', 'Lakukan tiga kali', 'Tunjukkan ke seseorang', 'Putuskan apakah kulanjutkan'] }),
    habit('post', 'content', 'latte', 1,
      { title: 'Post content every week', line: 'I share what I make.', medium: 'Finish and share one post|Turn an old idea into a post|Show how I make something', low: 'Write down one idea|Take one photo', full: 'Make two posts at once|Try a new kind of post' },
      { title: 'Posting konten tiap minggu', line: 'Aku membagikan karyaku.', medium: 'Selesaikan dan bagikan satu konten|Ubah ide lama jadi konten|Tunjukkan caraku membuat sesuatu', low: 'Tulis satu ide|Ambil satu foto', full: 'Buat dua konten sekaligus|Coba jenis konten baru' }),
    habit('instrument', 'music', 'rose', 3,
      { title: 'Play an instrument', line: 'I play because I enjoy it.', medium: 'Practise for 20 minutes|Practise one part of a song|Play along with a song I love', low: 'Play for 5 minutes|Play one song I know', full: 'Practise, then play for someone|Record a song' },
      { title: 'Main alat musik', line: 'Aku bermain karena aku menikmatinya.', medium: 'Latihan 20 menit|Latihan satu bagian lagu|Main mengikuti lagu yang kusuka', low: 'Main 5 menit|Mainkan satu lagu yang kubisa', full: 'Latihan, lalu main untuk seseorang|Rekam satu lagu' }),
    project('creative', 'write', 'page',
      { title: 'Finish one creative project', line: 'I finish what I make.', steps: ['Write the idea in one sentence', 'Decide what finished means', 'Make a rough first version', 'Work out the middle', 'Work out the end', 'Look at it again after a week', 'Show it to one person'] },
      { title: 'Selesaikan satu karya', line: 'Aku menyelesaikan yang kubuat.', steps: ['Tulis idenya dalam satu kalimat', 'Tentukan arti selesai', 'Buat versi kasar pertama', 'Kerjakan bagian tengah', 'Kerjakan bagian akhir', 'Lihat lagi setelah seminggu', 'Tunjukkan ke satu orang'] }),
    project('own-project', 'code', 'desk',
      { title: 'Build my own project', line: 'It started as an idea.', steps: ['Write what it does in one sentence', 'Pick the 3 things it needs first', 'Build the first one', 'Build the other two', 'Try it like a new user', 'Put it online', 'Ask 3 people to try it'] },
      { title: 'Bangun proyek sendiri', line: 'Semua ini dimulai dari satu ide.', steps: ['Tulis fungsinya dalam satu kalimat', 'Pilih 3 hal yang perlu lebih dulu', 'Buat yang pertama', 'Buat dua yang lain', 'Coba seperti pengguna baru', 'Buat bisa dibuka online', 'Minta 3 orang mencobanya'] }),
    habit('skincare', 'care', 'satin', 7,
      { title: 'Skincare routine', line: 'I take care of myself.', medium: 'Do my evening routine|Do my morning routine and put on sunscreen|Wash, moisturise, and sleep', low: 'Wash my face|Put on sunscreen', full: 'Take an evening for myself|Do my routine with a mask' },
      { title: 'Skincare rutin', line: 'Aku merawat diriku.', medium: 'Lakukan rutinitas malam|Lakukan rutinitas pagi dan pakai sunscreen|Cuci muka, pakai pelembap, lalu tidur', low: 'Cuci muka|Pakai sunscreen', full: 'Satu malam untuk diriku|Rutinitas lengkap dengan masker' }),
    project('style', 'care', 'peony',
      { title: 'Find my style', line: 'I look like me.', steps: ['Save 10 looks I like', 'Write down what they share', 'Try on what I already have', 'Give away what isn’t me', 'Make three outfits', 'Buy one thing that is missing'] },
      { title: 'Temukan gayaku', line: 'Aku tampil sebagai diriku.', steps: ['Simpan 10 gaya yang kusuka', 'Tulis kesamaannya', 'Coba pakaian yang sudah ada', 'Berikan yang bukan gayaku', 'Buat tiga paduan', 'Beli satu barang yang kurang'] }),
    count('smoke-free', 'quit', 'cove', 7, [30, 100, 300],
      { tile: 'Stop smoking', title: '{n} smoke-free days', line: 'I breathe easily.', unit: 'days' },
      { tile: 'Berhenti merokok', title: '{n} hari bebas rokok', line: 'Napasku lega.', unit: 'hari' }, { asks: ['count'] }),
  ],
}

export const CHOICES: Choice[] = GROUPS.flatMap(([group]) => LIST[group].map((c) => ({ ...c, group })))

/** The first screen: something from every group, the ones people name most often. */
const MIX = ['exercise', 'emergency', 'family-time', 'dream-trip', 'books', 'pray', 'less-social', 'new-job', 'clear-room', 'eat-well', 'side-business', 'hobby', 'worship', 'sleep-early', 'journal']
export const mix = (): Choice[] => MIX.map((id) => CHOICES.find((c) => c.id === id)!)

export const wordsOf = (c: Choice): Words => (language() === 'id' ? c.id_ : c.en)
export const titleOf = (c: Choice, amount = c.amount, days = c.perWeek): string => wordsOf(c).title.replace('{n}', String(amount ?? '')).replace('{d}', String(days)).replace(' 1 times', ' once')

/** Its name before the questions, without a number nobody chose yet. */
export const tileOf = (c: Choice): string => wordsOf(c).tile ?? titleOf(c)

const plain = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
/** Whether two names are the same to a person. */
export const sameTitle = (a: string, b: string) => plain(a) === plain(b)
/** The goal someone has from this choice already, in either language and with any number. One that is reached may come again. */
export function has(c: Choice, goals: Goal[]): boolean {
  const names = [c.en.title, c.id_.title].map((title) => {
    const any = plain(title.replaceAll('{n}', '0').replaceAll('{d}', '0')).replace(/\b0 times\b/, '(?:\\d+ times|once)').replace(/\b0(?=x?\b)/, '\\d[\\d ]*')
    return new RegExp(`^${any}$`)
  })
  return goals.some((g) => !g.reached && names.some((name) => name.test(plain(g.title))))
}
/** Goals with all of these words, in either language, in their name or group. */
export function search(text: string): Choice[] {
  const words = plain(text).split(' ').filter(Boolean)
  return CHOICES.filter((c) => {
    const group = GROUPS.find(([g]) => g === c.group)![1]
    const all = plain([c.en.title, c.id_.title, c.en.tile ?? '', c.id_.tile ?? '', c.en.medium ?? '', c.id_.medium ?? '', group, t(group)].join(' ').replaceAll('{n}', String(c.amount)).replaceAll('{d}', String(c.perWeek)))
    return words.every((w) => all.includes(w))
  })
}
