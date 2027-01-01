package reminder

// indonesian has the words of the notifications. Their buttons are in sw.js.
var indonesian = map[string]string{
	"This is a test":                       "Ini tes",
	"If there are buttons below, try one.": "Kalau ada tombol di bawah, coba salah satu.",
	"Low energy works":                     "Energi rendah berfungsi",
	"Now try Done.":                        "Sekarang coba Selesai.",
	"Done works":                           "Selesai berfungsi",
	"You're all set.":                      "Semuanya sudah siap.",
	"Your week is ready to look back on in Dimmer.": "Minggumu siap dilihat lagi di Dimmer.",
	"Also today: %s.":            "Hari ini juga: %s.",
	"A quiet week is fine":       "Minggu yang tenang juga tidak apa-apa",
	"A new one starts tomorrow.": "Minggu baru mulai besok.",
	"Your week: 1 step":          "Minggumu: 1 langkah",
	"Your week: %d steps":        "Minggumu: %d langkah",
	"Look back: are you closer?": "Lihat lagi: apakah kamu makin dekat?",
}

// say returns the text in the person's language.
func say(language, english string) string {
	if text, ok := indonesian[english]; ok && language == "id" {
		return text
	}
	return english
}
