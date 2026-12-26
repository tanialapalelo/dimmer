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
  any: {
    title: '', line: '', low: 'Luangkan 2 menit', medium: 'Luangkan 25 menit', full: 'Luangkan satu jam',
    pieces: 'Tahu seperti apa hasil akhirnya\n- Tulis hasil yang kuinginkan\n- Tulis bagian-bagiannya\nKerjakan bagian pertama\n- Kerjakan bagian terkecil\nSelesaikan',
  },
}
