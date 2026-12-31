import type { Topic, Written } from './ideas'

/** What Dimmer suggests, in Indonesian. */
export const IDEAS_ID: Record<Topic | 'any', Written> = {
  money: {
    title: 'Menabung', line: 'Tabunganku bertambah setiap minggu.', low: 'Cek saldo', medium: 'Pindahkan sedikit uang ke tabungan', full: 'Menabung, lalu cek pengeluaran minggu ini',
    pieces: 'Tahu ke mana uangku pergi\n- Tulis pengeluaran tetap\n- Pilih satu pengeluaran untuk dikurangi\nMenabung otomatis\n- Buka rekening terpisah\n- Atur transfer di hari gajian\nPunya tabungan untuk satu bulan biaya hidup',
  },
  run: {
    title: 'Lari 5 km', line: 'Aku lari jauh dan menikmatinya.', low: 'Jalan kaki 10 menit', medium: 'Lari pelan 3 km', full: 'Lari 5 km',
    pieces: 'Lari 3 km tanpa berhenti\n- Lari dan jalan 20 menit\n- Lari pelan 2 km\n- Lari pelan 3 km\nLari 5 km\n- Lari 4 km\n- Lari pelan 5 km\nIkut lomba lari\n- Pilih lombanya\n- Daftar',
  },
  food: {
    title: 'Lebih sering masak sendiri', line: 'Aku makan dengan baik hampir setiap hari.', low: 'Minum segelas air', medium: 'Masak satu menu sederhana', full: 'Masak untuk dua hari',
    pieces: 'Cari menu yang mudah\n- Tulis 5 menu yang bisa kumasak\n- Belanja untuk dua menu\nLebih sering masak di rumah\n- Pilih dua hari untuk masak\n- Bekukan satu porsi',
  },
  move: {
    title: 'Olahraga rutin', line: 'Tubuhku kuat.', low: 'Peregangan 5 menit', medium: 'Olahraga 20 menit', full: 'Olahraga lengkap',
    pieces: 'Cari yang aku suka\n- Coba satu kelas\n- Coba satu latihan di rumah\nJadikan kebiasaan\n- Pilih hari tetap\n- Siapkan tas malam sebelumnya\nJadi lebih kuat\n- Catat beban latihanku\n- Tambah sedikit setiap minggu',
  },
  read: {
    title: 'Lebih banyak membaca buku', line: 'Aku membaca sebelum membuka HP.', low: 'Baca 2 halaman', medium: 'Baca 10 halaman', full: 'Baca satu bab',
    pieces: 'Pilih bacaan\n- Tulis 5 buku yang ingin kubaca\n- Dapatkan buku pertama\nSelesaikan buku pertama\n- Baca setengahnya\n- Baca sisanya\nSiapkan buku berikutnya',
  },
  travel: {
    title: 'Liburan ke tempat baru', line: 'Aku melihat lebih banyak dunia.', low: 'Simpan satu tempat yang ingin kulihat', medium: 'Rencanakan satu bagian perjalanan', full: 'Pesan sesuatu untuk perjalanan',
    pieces: 'Tentukan tempat dan waktunya\n- Pilih tempatnya\n- Pilih tanggalnya\nSiapkan uangnya\n- Tulis anggaran\n- Sisihkan bagian pertama\nPesan semuanya\n- Cek paspor\n- Pesan tiket\n- Pesan penginapan',
  },
  work: {
    title: 'Belajar keahlian baru', line: 'Aku menyelesaikan yang kumulai.', low: 'Buka selama 5 menit', medium: 'Kerjakan 25 menit', full: 'Kerjakan satu jam',
    pieces: 'Tahu seperti apa hasil akhirnya\n- Tulis hasil yang kuinginkan\n- Tulis bagian-bagiannya\nBuat bagian pertama\n- Kerjakan bagian terkecil\n- Tunjukkan ke seseorang\nSelesaikan',
  },
  care: {
    title: 'Merawat diri', line: 'Aku merawat diriku.', low: 'Cuci muka', medium: 'Lakukan seluruh rutinitas', full: 'Satu malam untuk diri sendiri',
    pieces: 'Buat sederhana\n- Habiskan yang sudah ada\n- Pilih 3 produk untuk dipakai terus\nLuangkan waktu\n- Pilih satu malam setiap minggu',
  },
  calm: {
    title: 'Lebih banyak waktu tenang', line: 'Ada waktu tenang di hari-hariku.', low: 'Duduk diam 2 menit', medium: 'Ambil 10 menit yang tenang', full: 'Setengah jam tanpa HP',
    pieces: 'Sediakan tempatnya\n- Pilih waktunya\n- Pilih tempatnya\nBuat jadi mudah\n- Tinggalkan HP di ruangan lain',
  },
  people: {
    title: 'Lebih banyak waktu untuk keluarga', line: 'Aku meluangkan waktu untuk orang-orangku.', low: 'Kirim satu pesan yang hangat', medium: 'Telepon orang yang kusayang', full: 'Habiskan satu sore bersama',
    pieces: 'Tetap terhubung\n- Tulis tanggal ulang tahun\n- Pilih hari untuk menelepon\nBuat kenangan\n- Rencanakan satu hari bersama',
  },
  phone: {
    title: 'Lebih jarang main HP', line: 'Waktuku milikku.', low: 'Simpan HP selama 10 menit', medium: 'Satu jam tanpa HP', full: 'Satu malam tanpa HP',
    pieces: 'Lihat ke mana waktuku pergi\n- Cek durasi pemakaian layar\n- Pilih aplikasi yang paling menyita waktu\nBuat lebih susah dibuka\n- Matikan notifikasinya\n- Pindahkan dari layar utama\nIsi dengan hal lain\n- Pilih kegiatan penggantinya',
  },
  quit: {
    title: 'Berhenti merokok', line: 'Napasku lega.', low: 'Tunggu 10 menit sebelum yang berikutnya', medium: 'Lewatkan satu batang hari ini', full: 'Satu hari penuh tanpa rokok',
    pieces: 'Bersiap\n- Tulis alasanku\n- Perhatikan kapan aku ingin merokok\n- Tanya dokter atau apoteker apa yang membantu\nMulai\n- Pilih harinya\n- Cerita ke satu orang\n- Singkirkan rokok dari rumah\nBertahan\n- Siapkan rencana untuk saat sulit',
  },
  debt: {
    title: 'Melunasi utang', line: 'Utangku berkurang setiap bulan.', low: 'Lihat sisa utangku', medium: 'Sisihkan sedikit uang tambahan', full: 'Bayar sebagian dan perbarui daftarku',
    pieces: 'Lihat semuanya\n- Tulis semua utang dan bunganya\n- Pilih yang dilunasi lebih dulu\nBayar lebih cepat\n- Pilih satu pengeluaran untuk dikurangi\n- Tentukan jumlah tetap setiap bulan\n- Lakukan pembayaran tambahan pertama\nLunasi yang pertama',
  },
  home: {
    title: 'Rumah sendiri', line: 'Aku sedang mewujudkan rumahku.', low: 'Lihat satu rumah', medium: 'Kerjakan rencananya 25 menit', full: 'Kunjungi satu tempat',
    pieces: 'Tahu yang kubutuhkan\n- Tulis yang paling penting\n- Pilih dua daerah\nTahu kemampuanku\n- Hitung jumlah per bulan\n- Tanya bank apa yang mungkin\n- Mulai kumpulkan uang muka\nTemukan rumahnya\n- Kunjungi tiga tempat',
  },
  wedding: {
    title: 'Pernikahan kami', line: 'Kami menyiapkannya bersama dengan tenang.', low: 'Simpan satu ide yang kami suka', medium: 'Bahas satu keputusan', full: 'Kunjungi atau hubungi satu vendor',
    pieces: 'Sepakati hal besarnya\n- Bicarakan keinginan kami berdua\n- Tentukan anggaran\n- Tulis daftar tamu\nPastikan tanggalnya\n- Pilih tanggal\n- Pesan tempat\nSiapkan harinya\n- Pilih katering\n- Pilih fotografer\n- Kirim undangan',
  },
  kids: {
    title: 'Lebih banyak waktu dengan anak', line: 'Aku hadir untuk anakku.', low: 'Dengarkan 5 menit tanpa HP', medium: 'Main atau membaca bersama', full: 'Lakukan kegiatan pilihan mereka',
    pieces: 'Temukan waktu kami\n- Tanya kegiatan yang mereka suka\n- Pilih satu waktu tetap setiap hari\nJadikan milik kami\n- Baca satu buku bersama\n- Rencanakan satu hari jalan-jalan\n- Buat foto bersama',
  },
  sleep: {
    title: 'Tidur lebih baik', line: 'Aku bangun dengan segar.', low: 'Simpan HP sebelum tidur', medium: 'Tidur tepat waktu', full: 'Malam yang tenang dan tidur lebih awal',
    pieces: 'Temukan ritmeku\n- Pilih jam tidur\n- Pilih jam bangun\nBuat malam lebih tenang\n- Isi daya HP di luar kamar\n- Pilih satu kegiatan tenang sebelum tidur\n- Coba seminggu tanpa kopi setelah siang',
  },
  weight: {
    title: 'Nyaman dengan tubuhku', line: 'Aku menjaga tubuhku dengan baik.', low: 'Minum segelas air', medium: 'Jalan kaki 20 menit', full: 'Masak makanan sehat dan jalan kaki',
    pieces: 'Mulai pelan-pelan\n- Tulis apa yang ingin kurasakan\n- Tanya dokter kalau ingin perubahan besar\nMakan baik hampir setiap hari\n- Tulis 5 menu yang baik untukku\n- Belanja untuk dua menu\nLebih banyak bergerak\n- Cari rute jalan yang kusuka\n- Pilih hari tetap',
  },
  faith: {
    title: 'Lebih dekat dalam ibadah', line: 'Aku meluangkan waktu untuk ibadah.', low: 'Berdoa sebentar', medium: 'Luangkan 10 menit untuk ibadah', full: 'Luangkan setengah jam untuk ibadah',
    pieces: 'Sediakan waktunya\n- Pilih waktu tetap\n- Siapkan tempatnya\nJaga terus\n- Pilih bacaan\n- Selesaikan bagian pertama\n- Ajak seseorang',
  },
  language: {
    title: 'Belajar bahasa', line: 'Setiap minggu aku bisa bilang lebih banyak.', low: 'Ulangi 5 kata', medium: 'Latihan 25 menit', full: 'Ngobrol atau menonton dalam bahasa itu',
    pieces: 'Kuasai dasarnya\n- Pilih satu kursus atau aplikasi\n- Belajar memperkenalkan diri\n- Belajar 100 kata yang paling sering dipakai\nPakai bahasanya\n- Tonton satu episode\n- Tulis pesan pendek\n- Lakukan percakapan pertama\nCek kemampuanku\n- Kerjakan satu tes latihan',
  },
  job: {
    title: 'Pekerjaan baru', line: 'Aku siap untuk langkah berikutnya.', low: 'Lihat satu lowongan', medium: 'Kerjakan CV atau satu lamaran', full: 'Kirim satu lamaran',
    pieces: 'Tahu yang kumau\n- Tulis yang penting dalam pekerjaan\n- Tulis 10 perusahaan\nBersiap\n- Perbarui CV\n- Minta seseorang membacanya\n- Latih tiga pertanyaan wawancara\nMulai melamar\n- Kirim lamaran pertama\n- Ngobrol dengan orang yang bekerja di sana',
  },
  business: {
    title: 'Memulai bisnis', line: 'Aku membangun sesuatu milikku.', low: 'Tulis satu ide', medium: 'Kerjakan 25 menit', full: 'Kerjakan dua jam',
    pieces: 'Temukan yang mau dijual\n- Tulis siapa yang kubantu dan caranya\n- Tanya 5 orang apakah mereka mau membeli\nBuat versi pertama\n- Buat hal terkecil yang bisa dijual\n- Tentukan harga\nJual\n- Ceritakan ke 10 orang\n- Dapatkan pelanggan pertama\n- Tanya apa yang bisa diperbaiki',
  },
  content: {
    title: 'Membuat konten', line: 'Aku membagikan karyaku.', low: 'Tulis satu ide', medium: 'Buat satu bagian konten', full: 'Selesaikan dan bagikan satu konten',
    pieces: 'Temukan temaku\n- Tulis 10 ide\n- Pilih untuk siapa kontennya\nBuat yang pertama\n- Tulis naskah pertama\n- Rekam atau tulis\n- Bagikan\nJaga terus\n- Pilih hari tetap\n- Lihat yang disukai orang',
  },
  code: {
    title: 'Membuat proyekku sendiri', line: 'Aku menyelesaikan yang kubuat.', low: 'Buka proyeknya 5 menit', medium: 'Kerjakan 25 menit', full: 'Kerjakan dua jam',
    pieces: 'Buat tetap kecil\n- Tulis fungsinya dalam satu kalimat\n- Pilih 3 hal yang perlu lebih dulu\nBuat sampai jalan\n- Buat bagian pertama\n- Buat bagian kedua\n- Coba seperti pengguna baru\nTunjukkan\n- Buat bisa dibuka online\n- Minta 3 orang mencobanya',
  },
  write: {
    title: 'Menulis karyaku sendiri', line: 'Aku menulis, walau hanya satu baris.', low: 'Tulis satu kalimat', medium: 'Menulis 25 menit', full: 'Tulis satu halaman penuh',
    pieces: 'Tahu isinya\n- Tulis idenya dalam satu kalimat\n- Tulis bagian-bagiannya\nTulis versi pertama\n- Tulis halaman pertama\n- Tulis bagian tengah\n- Tulis bagian akhir\nBagikan\n- Baca lagi setelah seminggu\n- Minta satu orang membacanya',
  },
  study: {
    title: 'Lulus ujian', line: 'Aku siap saat waktunya tiba.', low: 'Baca satu halaman catatan', medium: 'Belajar 25 menit', full: 'Kerjakan satu tes latihan',
    pieces: 'Tahu yang diminta\n- Tulis tanggal dan syaratnya\n- Tulis semua materinya\n- Siapkan bahan belajar\nPelajari\n- Selesaikan materi pertama\n- Selesaikan materi tersulit\n- Kerjakan tes latihan\nSiap\n- Ulangi yang masih salah\n- Siapkan berkasku',
  },
  tidy: {
    title: 'Rumah yang rapi', line: 'Ada ruang untuk bernapas di sini.', low: 'Simpan 5 barang', medium: 'Rapikan satu rak atau laci', full: 'Rapikan satu ruangan',
    pieces: 'Lepaskan barang\n- Bereskan satu laci\n- Bereskan pakaianku\n- Berikan satu tas barang\nBeri tempat untuk sisanya\n- Pilih tempat untuk kunci dan surat\n- Bereskan dapur\nJaga tetap rapi\n- Pilih sepuluh menit setiap hari',
  },
  music: {
    title: 'Memainkan lagu pertamaku', line: 'Aku bermain karena aku menikmatinya.', low: 'Main 5 menit', medium: 'Latihan 25 menit', full: 'Latihan, lalu mainkan yang kusuka',
    pieces: 'Mulai\n- Beli atau pinjam alat musik\n- Pilih satu kursus atau guru\n- Pelajari nada pertama\nMainkan satu lagu\n- Pilih lagu yang mudah\n- Mainkan setengahnya\n- Mainkan seluruhnya pelan-pelan\nPerdengarkan\n- Rekam permainanku\n- Mainkan untuk teman',
  },
  art: {
    title: 'Lebih sering berkarya', line: 'Aku membuat sesuatu dengan tanganku.', low: 'Buat hal kecil dalam 5 menit', medium: 'Kerjakan 25 menit', full: 'Luangkan satu sore',
    pieces: 'Mulai\n- Siapkan alat dasarnya\n- Pilih satu hal untuk dicoba\n- Selesaikan satu karya kecil\nJadi lebih baik\n- Ikuti satu pelajaran\n- Buat hal yang sama tiga kali\nTunjukkan\n- Pajang atau hadiahkan satu karya',
  },
  drive: {
    title: 'Bisa menyetir', line: 'Aku pergi ke mana pun aku mau.', low: 'Hafalkan 5 rambu', medium: 'Latihan 25 menit', full: 'Ikut satu kelas menyetir',
    pieces: 'Mulai\n- Cari tempat kursus atau guru\n- Pelajari aturannya\n- Ikut kelas pertama\nJadi terbiasa\n- Latihan parkir\n- Menyetir di jalan ramai dengan teman\nDapatkan SIM\n- Siapkan berkasnya\n- Ikut ujiannya',
  },
  any: {
    title: '', line: '', low: 'Luangkan 2 menit', medium: 'Luangkan 25 menit', full: 'Luangkan satu jam',
    pieces: 'Tahu seperti apa hasil akhirnya\n- Tulis hasil yang kuinginkan\n- Tulis bagian-bagiannya\nKerjakan bagian pertama\n- Kerjakan bagian terkecil\nSelesaikan',
  },
}
