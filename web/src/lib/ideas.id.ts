import type { Topic, Written } from './ideas'

/** What Dimmer suggests, in Indonesian. */
export const IDEAS_ID: Record<Topic | 'any', Written> = {
  money: {
    title: 'Menabung', line: 'Tabunganku bertambah setiap minggu.', low: 'Cek saldo', medium: 'Pindahkan sedikit uang ke tabungan', full: 'Menabung, lalu cek pengeluaran minggu ini',
    steps: ['Tulis pengeluaran tetap', 'Pilih satu pengeluaran untuk dikurangi', 'Buka rekening terpisah', 'Atur transfer di hari gajian', 'Punya tabungan untuk satu bulan biaya hidup'],
  },
  run: {
    title: 'Lari 5 km', line: 'Aku lari jauh dan menikmatinya.', low: 'Jalan kaki 10 menit', medium: 'Lari pelan 3 km', full: 'Lari 5 km',
    steps: ['Lari dan jalan 20 menit', 'Lari pelan 2 km', 'Lari pelan 3 km', 'Lari 4 km', 'Lari pelan 5 km', 'Pilih lombanya', 'Daftar'],
  },
  food: {
    title: 'Lebih sering masak sendiri', line: 'Aku makan dengan baik hampir setiap hari.', low: 'Minum segelas air', medium: 'Masak satu menu sederhana', full: 'Masak untuk dua hari',
    steps: ['Tulis 5 menu yang bisa kumasak', 'Belanja untuk dua menu', 'Pilih dua hari untuk masak', 'Bekukan satu porsi'],
  },
  move: {
    title: 'Olahraga rutin', line: 'Tubuhku kuat.', low: 'Peregangan 5 menit', medium: 'Olahraga 20 menit', full: 'Olahraga lengkap',
    steps: ['Coba satu kelas', 'Coba satu latihan di rumah', 'Pilih hari tetap', 'Siapkan tas malam sebelumnya', 'Catat beban latihanku', 'Tambah sedikit setiap minggu'],
  },
  read: {
    title: 'Lebih banyak membaca buku', line: 'Aku membaca sebelum membuka HP.', low: 'Baca 2 halaman', medium: 'Baca 10 halaman', full: 'Baca satu bab',
    steps: ['Tulis 5 buku yang ingin kubaca', 'Dapatkan buku pertama', 'Baca setengahnya', 'Baca sisanya', 'Siapkan buku berikutnya'],
  },
  travel: {
    title: 'Liburan ke tempat baru', line: 'Aku melihat lebih banyak dunia.', low: 'Simpan satu tempat yang ingin kulihat', medium: 'Rencanakan satu bagian perjalanan', full: 'Pesan sesuatu untuk perjalanan',
    steps: ['Pilih tempatnya', 'Pilih tanggalnya', 'Tulis anggaran', 'Sisihkan bagian pertama', 'Cek paspor', 'Pesan tiket', 'Pesan penginapan'],
  },
  work: {
    title: 'Belajar keahlian baru', line: 'Aku menyelesaikan yang kumulai.', low: 'Buka selama 5 menit', medium: 'Kerjakan 25 menit', full: 'Kerjakan satu jam',
    steps: ['Tulis hasil yang kuinginkan', 'Tulis apa yang harus kupelajari', 'Kerjakan hal terkecil dari daftar itu', 'Tunjukkan ke seseorang', 'Selesaikan'],
  },
  care: {
    title: 'Merawat diri', line: 'Aku merawat diriku.', low: 'Cuci muka', medium: 'Lakukan seluruh rutinitas', full: 'Satu malam untuk diri sendiri',
    steps: ['Habiskan yang sudah ada', 'Pilih 3 produk untuk dipakai terus', 'Pilih satu malam setiap minggu'],
  },
  calm: {
    title: 'Lebih banyak waktu tenang', line: 'Ada waktu tenang di hari-hariku.', low: 'Duduk diam 2 menit', medium: 'Ambil 10 menit yang tenang', full: 'Setengah jam tanpa HP',
    steps: ['Pilih waktunya', 'Pilih tempatnya', 'Tinggalkan HP di ruangan lain'],
  },
  people: {
    title: 'Lebih banyak waktu untuk keluarga', line: 'Aku meluangkan waktu untuk orang-orangku.', low: 'Kirim satu pesan yang hangat', medium: 'Telepon orang yang kusayang', full: 'Habiskan satu sore bersama',
    steps: ['Tulis tanggal ulang tahun', 'Pilih hari untuk menelepon', 'Rencanakan satu hari bersama'],
  },
  phone: {
    title: 'Lebih jarang main HP', line: 'Waktuku milikku.', low: 'Simpan HP selama 10 menit', medium: 'Satu jam tanpa HP', full: 'Satu malam tanpa HP',
    steps: ['Cek durasi pemakaian layar', 'Pilih aplikasi yang paling menyita waktu', 'Matikan notifikasinya', 'Pindahkan dari layar utama', 'Pilih kegiatan penggantinya'],
  },
  quit: {
    title: 'Berhenti merokok', line: 'Napasku lega.', low: 'Tunggu 10 menit sebelum yang berikutnya', medium: 'Lewatkan satu batang hari ini', full: 'Satu hari penuh tanpa rokok',
    steps: ['Tulis alasanku', 'Perhatikan kapan aku ingin merokok', 'Tanya dokter atau apoteker apa yang membantu', 'Pilih harinya', 'Cerita ke satu orang', 'Singkirkan rokok dari rumah', 'Siapkan rencana untuk saat sulit'],
  },
  debt: {
    title: 'Melunasi utang', line: 'Utangku berkurang setiap bulan.', low: 'Lihat sisa utangku', medium: 'Sisihkan sedikit uang tambahan', full: 'Bayar sebagian dan perbarui daftarku',
    steps: ['Tulis semua utang dan bunganya', 'Pilih yang dilunasi lebih dulu', 'Pilih satu pengeluaran untuk dikurangi', 'Tentukan jumlah tetap setiap bulan', 'Lakukan pembayaran tambahan pertama', 'Lunasi yang pertama'],
  },
  home: {
    title: 'Rumah sendiri', line: 'Aku sedang mewujudkan rumahku.', low: 'Lihat satu rumah', medium: 'Kerjakan rencananya 25 menit', full: 'Kunjungi satu tempat',
    steps: ['Tulis yang paling penting', 'Pilih dua daerah', 'Hitung jumlah per bulan', 'Tanya bank apa yang mungkin', 'Mulai kumpulkan uang muka', 'Kunjungi tiga tempat'],
  },
  wedding: {
    title: 'Pernikahan kami', line: 'Kami menyiapkannya bersama dengan tenang.', low: 'Simpan satu ide yang kami suka', medium: 'Bahas satu keputusan', full: 'Kunjungi atau hubungi satu vendor',
    steps: ['Bicarakan keinginan kami berdua', 'Tentukan anggaran', 'Tulis daftar tamu', 'Pilih tanggal', 'Pesan tempat', 'Pilih katering', 'Pilih fotografer', 'Kirim undangan'],
  },
  kids: {
    title: 'Lebih banyak waktu dengan anak', line: 'Aku hadir untuk anakku.', low: 'Dengarkan 5 menit tanpa HP', medium: 'Main atau membaca bersama', full: 'Lakukan kegiatan pilihan mereka',
    steps: ['Tanya kegiatan yang mereka suka', 'Pilih satu waktu tetap setiap hari', 'Baca satu buku bersama', 'Rencanakan satu hari jalan-jalan', 'Buat foto bersama'],
  },
  sleep: {
    title: 'Tidur lebih baik', line: 'Aku bangun dengan segar.', low: 'Simpan HP sebelum tidur', medium: 'Tidur tepat waktu', full: 'Malam yang tenang dan tidur lebih awal',
    steps: ['Pilih jam tidur', 'Pilih jam bangun', 'Isi daya HP di luar kamar', 'Pilih satu kegiatan tenang sebelum tidur', 'Coba seminggu tanpa kopi setelah siang'],
  },
  weight: {
    title: 'Nyaman dengan tubuhku', line: 'Aku menjaga tubuhku dengan baik.', low: 'Minum segelas air', medium: 'Jalan kaki 20 menit', full: 'Masak makanan sehat dan jalan kaki',
    steps: ['Tulis apa yang ingin kurasakan', 'Tanya dokter kalau ingin perubahan besar', 'Tulis 5 menu yang baik untukku', 'Belanja untuk dua menu', 'Cari rute jalan yang kusuka', 'Pilih hari tetap'],
  },
  faith: {
    title: 'Lebih dekat dalam ibadah', line: 'Aku meluangkan waktu untuk ibadah.', low: 'Berdoa sebentar', medium: 'Luangkan 10 menit untuk ibadah', full: 'Luangkan setengah jam untuk ibadah',
    steps: ['Pilih waktu tetap', 'Siapkan tempatnya', 'Pilih bacaan', 'Selesaikan bagian pertama', 'Ajak seseorang'],
  },
  language: {
    title: 'Belajar bahasa', line: 'Setiap minggu aku bisa bilang lebih banyak.', low: 'Ulangi 5 kata', medium: 'Latihan 25 menit', full: 'Ngobrol atau menonton dalam bahasa itu',
    steps: ['Pilih satu kursus atau aplikasi', 'Belajar memperkenalkan diri', 'Belajar 100 kata yang paling sering dipakai', 'Tonton satu episode', 'Tulis pesan pendek', 'Lakukan percakapan pertama', 'Kerjakan satu tes latihan'],
  },
  job: {
    title: 'Pekerjaan baru', line: 'Aku siap untuk langkah berikutnya.', low: 'Lihat satu lowongan', medium: 'Kerjakan CV atau satu lamaran', full: 'Kirim satu lamaran',
    steps: ['Tulis yang penting dalam pekerjaan', 'Tulis 10 perusahaan', 'Perbarui CV', 'Minta seseorang membacanya', 'Latih tiga pertanyaan wawancara', 'Kirim lamaran pertama', 'Ngobrol dengan orang yang bekerja di sana'],
  },
  business: {
    title: 'Memulai bisnis', line: 'Aku membangun sesuatu milikku.', low: 'Tulis satu ide', medium: 'Kerjakan 25 menit', full: 'Kerjakan dua jam',
    steps: ['Tulis siapa yang kubantu dan caranya', 'Tanya 5 orang apakah mereka mau membeli', 'Buat hal terkecil yang bisa dijual', 'Tentukan harga', 'Ceritakan ke 10 orang', 'Dapatkan pelanggan pertama', 'Tanya apa yang bisa diperbaiki'],
  },
  content: {
    title: 'Membuat konten', line: 'Aku membagikan karyaku.', low: 'Tulis satu ide', medium: 'Buat satu bagian konten', full: 'Selesaikan dan bagikan satu konten',
    steps: ['Tulis 10 ide', 'Pilih untuk siapa kontennya', 'Tulis naskah pertama', 'Rekam atau tulis', 'Bagikan', 'Pilih hari tetap', 'Lihat yang disukai orang'],
  },
  code: {
    title: 'Membuat proyekku sendiri', line: 'Aku menyelesaikan yang kubuat.', low: 'Buka proyeknya 5 menit', medium: 'Kerjakan 25 menit', full: 'Kerjakan dua jam',
    steps: ['Tulis fungsinya dalam satu kalimat', 'Pilih 3 hal yang perlu lebih dulu', 'Buat bagian pertama', 'Buat bagian kedua', 'Coba seperti pengguna baru', 'Buat bisa dibuka online', 'Minta 3 orang mencobanya'],
  },
  write: {
    title: 'Menulis karyaku sendiri', line: 'Aku menulis, walau hanya satu baris.', low: 'Tulis satu kalimat', medium: 'Menulis 25 menit', full: 'Tulis satu halaman penuh',
    steps: ['Tulis idenya dalam satu kalimat', 'Tulis daftar babnya', 'Tulis halaman pertama', 'Tulis bagian tengah', 'Tulis bagian akhir', 'Baca lagi setelah seminggu', 'Minta satu orang membacanya'],
  },
  study: {
    title: 'Lulus ujian', line: 'Aku siap saat waktunya tiba.', low: 'Baca satu halaman catatan', medium: 'Belajar 25 menit', full: 'Kerjakan satu tes latihan',
    steps: ['Tulis tanggal dan syaratnya', 'Tulis semua materinya', 'Siapkan bahan belajar', 'Selesaikan materi pertama', 'Selesaikan materi tersulit', 'Kerjakan tes latihan', 'Ulangi yang masih salah', 'Siapkan berkasku'],
  },
  tidy: {
    title: 'Rumah yang rapi', line: 'Ada ruang untuk bernapas di sini.', low: 'Simpan 5 barang', medium: 'Rapikan satu rak atau laci', full: 'Rapikan satu ruangan',
    steps: ['Bereskan satu laci', 'Bereskan pakaianku', 'Berikan satu tas barang', 'Pilih tempat untuk kunci dan surat', 'Bereskan dapur', 'Pilih sepuluh menit setiap hari'],
  },
  music: {
    title: 'Memainkan lagu pertamaku', line: 'Aku bermain karena aku menikmatinya.', low: 'Main 5 menit', medium: 'Latihan 25 menit', full: 'Latihan, lalu mainkan yang kusuka',
    steps: ['Beli atau pinjam alat musik', 'Pilih satu kursus atau guru', 'Pelajari nada pertama', 'Pilih lagu yang mudah', 'Mainkan setengahnya', 'Mainkan seluruhnya pelan-pelan', 'Rekam permainanku', 'Mainkan untuk teman'],
  },
  art: {
    title: 'Lebih sering berkarya', line: 'Aku membuat sesuatu dengan tanganku.', low: 'Buat hal kecil dalam 5 menit', medium: 'Kerjakan 25 menit', full: 'Luangkan satu sore',
    steps: ['Siapkan alat dasarnya', 'Pilih satu hal untuk dicoba', 'Selesaikan satu karya kecil', 'Ikuti satu pelajaran', 'Buat hal yang sama tiga kali', 'Pajang atau hadiahkan satu karya'],
  },
  drive: {
    title: 'Bisa menyetir', line: 'Aku pergi ke mana pun aku mau.', low: 'Hafalkan 5 rambu', medium: 'Latihan 25 menit', full: 'Ikut satu kelas menyetir',
    steps: ['Cari tempat kursus atau guru', 'Pelajari aturannya', 'Ikut kelas pertama', 'Latihan parkir', 'Menyetir di jalan ramai dengan teman', 'Siapkan berkasnya', 'Ikut ujiannya'],
  },
  any: {
    title: '', line: '', low: 'Luangkan 2 menit', medium: 'Luangkan 25 menit', full: 'Luangkan satu jam',
    steps: ['Tulis hasil yang kuinginkan', 'Tulis apa saja yang harus dilakukan', 'Kerjakan hal terkecil dari daftar itu', 'Selesaikan'],
  },
}
