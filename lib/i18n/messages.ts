import { translateTexts } from '@/lib/translate';
import { DEFAULT_LANGUAGE } from '@/lib/i18n/languages';

/**
 * Kamus UI portal.
 *
 * Sumber kebenaran adalah teks Bahasa Indonesia. Bahasa Inggris ditulis
 * manual; bahasa lain diterjemahkan otomatis dari teks Indonesia lalu
 * di-cache selama 24 jam.
 */

export const SOURCE_MESSAGES: string[] = [
  'Beranda',
  'Navigasi utama',
  'Navigasi kategori',
  'Navigasi mobile',
  'Navigasi halaman',
  'Tautan layanan',
  'Buka pencarian',
  'Tutup pencarian',
  'Cari berita...',
  'Cari berita',
  'Hasil pencarian',
  'Semua berita',
  'Tidak ada berita yang cocok dengan',
  'Belum ada berita untuk ditampilkan.',
  'Berita breaking',
  'Breaking',
  'Berita utama',
  'Terbaru',
  'berita',
  'Lihat semua berita terbaru',
  'Lihat semua',
  'Kategori',
  'Lainnya di',
  'mnt baca',
  'Pilih bahasa',
  'Ganti bahasa',
  'Cari bahasa...',
  'Tidak ada bahasa yang cocok.',
  'Tutup',
  'Nasional',
  'Internasional',
  'Ekonomi',
  'Olahraga',
  'Teknologi',
  'Hiburan',
  'Hukum',
  'Gaya Hidup',
  'NEWSLETTER',
  'Kontak Redaksi',
  'Tentang Kami',
  'Tentang KABARLOKA',
  'Layanan',
  'Pedoman Media',
  'Pedoman Media Siber',
  'Redaksi',
  'Karier',
  'Iklan',
  'Arsip',
  'Topik',
  'Kebijakan Privasi',
  'Syarat & Ketentuan',
  'Media. Hak cipta dilindungi undang-undang.',
  'KABARLOKA — portal berita Indonesia yang tajam mengawal fakta, dengan liputan mendalam dan terpercaya dari Sabang sampai Merauke.',
  'Sidebar',
  'Terpopuler',
  'Paling dibaca',
  'Rekomendasi',
  'Pilihan redaksi',
  'Topik Populer',
  'Alamat email',
  'Halaman sebelumnya',
  'Halaman berikutnya',
  'Halaman',
  'Terbit:',
  'Tag:',
  'Berita Terkait',
  'Berita terkait',
  'Baca juga',
  'Download PDF',
  'Kategori Berita',
  'Filter sub-topik',
  'Belum ada artikel di kategori ini. Silakan kembali nanti.',
  'Belum ada artikel di kategori ini.',
  'Belum ada berita yang bisa ditampilkan saat ini. Silakan muat ulang beberapa saat lagi.',
  'Kabar terkini dari sepenjuru negeri, politik, pemerintahan, dan isu nasional.',
  'Berita dan analisis peristiwa dunia, diplomasi, dan geopolitik global.',
  'Pasar, bisnis, keuangan, dan dinamika ekonomi dalam dan luar negeri.',
  'Skor, transfer, dan sorotan dunia olahraga nasional dan internasional.',
  'Inovasi, gawai, internet, dan tren teknologi yang membentuk masa depan.',
  'Film, musik, selebritas, dan khazanah industri hiburan tanah air.',
  'Kesehatan, kuliner, travel, dan inspirasi kehidupan sehari-hari.',
  'Putusan pengadilan, regulasi, dan perkembangan dunia hukum.',
  'Baca selengkapnya',
  'Semua ekonomi',
  'Pilih slide ekonomi',
  'Slide',
  'dari',
  'Beralih ke mode terang',
  'Beralih ke mode gelap',
  'Memuat tombol tema',
  'Terang',
  'Gelap',
  // Newsletter
  'Surat dari Redaksi',
  'Newsletter',
  'Kami merangkum yang penting, menjelaskan konteksnya, dan tidak mengirim lebih dari yang bisa Anda baca.',
  'Daftar newsletter',
  '134.000+ pembaca sudah berlangganan',
  'Pilih edisi yang Anda inginkan. Kami tidak membagikan alamat email ke pihak ketiga dan tidak mengirim email di luar jadwal edisi.',
  'Edisi yang tersedia',
  'Ringkasan Harian',
  'Setiap hari, 06.00 WIB',
  'Sepuluh berita paling penting dalam satu email singkat — cocok dibaca sambil sarapan.',
  '84.200 pembaca',
  'Ekonomi & Pasar',
  'Senin–Jumat, 07.30 WIB',
  'Pergerakan indeks, kebijakan fiskal, dan konteks data yang jarang dijelaskan media lain.',
  '31.700 pembaca',
  'Analisis Mingguan',
  'Sabtu, 09.00 WIB',
  'Satu tulisan panjang dari meja redaksi: liputan mendalam, wawancara, dan data terbuka.',
  '18.900 pembaca',
  'Mengapa berlangganan',
  'Diringkas redaksi',
  'Bukan tautan acak: setiap item dipilih dan diberi konteks oleh editor.',
  'Tanpa spam',
  'Satu email per edisi, tanpa promosi terselubung atau email susulan.',
  'Mudah dikelola',
  'Ubah preferensi atau berhenti kapan saja melalui tautan di footer email.',
  'Pilih edisi',
  'Teknologi',
  'Berlangganan',
  'Gratis. Berhenti kapan saja lewat tautan di setiap email.',
  'Terima kasih! Anda telah berlangganan newsletter KABARLOKA.',
  'Alamat email tidak valid.',
  'Pilih minimal satu edisi.',
  'Terlalu banyak permintaan. Coba lagi nanti.',
  'Terlalu banyak permintaan. Coba lagi dalam {detik} detik.',
  'Layanan newsletter belum tersedia. Coba lagi nanti.',
  'Terjadi kesalahan. Coba lagi.',
  'Terjadi kesalahan jaringan. Coba lagi.',
  'Memproses...',
  'Berlangganan newsletter KABARLOKA',
  'email@anda.com',
  'Berlangganan Gratis',
  'Terima kasih! Anda telah berlangganan newsletter KABARLOKA.',
  'Langganan Newsletter',
  'Jadwal pengiriman edisi',
  'Jadwal pengiriman semua edisi berpatokan pada WIB (UTC+7).',
  'Indonesia:',
  'WIB (UTC+7) sesuai jam terbit, WITA (UTC+8) +1 jam, WIT (UTC+9) +2 jam.',
  'Luar negeri:',
  'waktu terima di kotak masuk mengikuti konversi zona waktu setempat/perangkat masing-masing dari jadwal WIB (UTC+7). Tanggal dan hari setempat bisa berbeda jika selisih zona waktu melewati pergantian hari WIB.',
  'Pengiriman otomatis dapat berlangsung kapan saja dalam jam jadwal WIB: Harian 06.00–06.59, Ekonomi & Pasar 07.00–07.59, Analisis Mingguan 09.00–09.59. Penjadwal platform dapat menunda eksekusi hingga akhir jam.',
  'Waktu setempat Anda (perkiraan):',
  'Gratis. Langganan aktif setelah verifikasi email. Berhenti kapan saja lewat tautan di setiap email.',
  'Jadwal mengikuti WIB (UTC+7). Di luar WIB, waktu terima menyesuaikan zona waktu setempat. Pengiriman otomatis dapat berlangsung dalam jam jadwal WIB.',
  'Ringkasan Harian · setiap hari, 06.00–06.59 WIB. Pilih edisi lain di halaman Newsletter.',
  'Setiap hari, 06.00–06.59 WIB',
  'Senin–Jumat, 07.00–07.59 WIB · tidak terbit Sabtu–Minggu',
  'Setiap Sabtu, 09.00–09.59 WIB',
  'Pengiriman otomatis dapat berlangsung kapan saja dalam jendela jadwal WIB: Harian setiap hari 06.00–06.59, Ekonomi & Pasar Senin–Jumat 07.00–07.59 (tidak terbit Sabtu–Minggu), Analisis Mingguan setiap Sabtu 09.00–09.59. Penjadwal platform dapat menunda eksekusi hingga akhir jam.',
  'Jadwal mengikuti WIB (UTC+7). Di luar WIB, waktu terima menyesuaikan zona waktu setempat. Pengiriman otomatis dapat berlangsung dalam jendela jadwal WIB yang tertera pada tiap edisi.',
  'Ringkasan Harian · setiap hari, 06.00–06.59 WIB. Di luar WIB, waktu terima menyesuaikan zona waktu setempat. Pilih edisi lain di halaman Newsletter.',
];

/** Terjemahan Inggris (manual). */
export const ENGLISH_MESSAGES: Record<string, string> = {
  Beranda: 'Home',
  'Navigasi utama': 'Main navigation',
  'Navigasi kategori': 'Category navigation',
  'Navigasi mobile': 'Mobile navigation',
  'Navigasi halaman': 'Pagination',
  'Tautan layanan': 'Service links',
  'Buka pencarian': 'Open search',
  'Tutup pencarian': 'Close search',
  'Cari berita...': 'Search news...',
  'Cari berita': 'Search news',
  'Hasil pencarian': 'Search results',
  'Semua berita': 'All news',
  'Tidak ada berita yang cocok dengan': 'No news matches',
  'Belum ada berita untuk ditampilkan.': 'No news to show yet.',
  'Berita breaking': 'Breaking news',
  Breaking: 'Breaking',
  'Berita utama': 'Top stories',
  Terbaru: 'Latest',
  berita: 'stories',
  'Lihat semua berita terbaru': 'View all latest stories',
  'Lihat semua': 'View all',
  Kategori: 'Category',
  'Lainnya di': 'More in',
  'mnt baca': 'min read',
  'Pilih bahasa': 'Choose language',
  'Ganti bahasa': 'Change language',
  'Cari bahasa...': 'Search language...',
  'Tidak ada bahasa yang cocok.': 'No matching language.',
  Tutup: 'Close',
  Nasional: 'National',
  Internasional: 'International',
  Ekonomi: 'Business',
  Olahraga: 'Sports',
  Teknologi: 'Technology',
  Hiburan: 'Entertainment',
  Hukum: 'Law',
  'Gaya Hidup': 'Lifestyle',
  NEWSLETTER: 'NEWSLETTER',
  'Kontak Redaksi': 'Newsroom Contact',
  'Tentang Kami': 'About Us',
  'Tentang KABARLOKA': 'About KABARLOKA',
  Layanan: 'Services',
  'Pedoman Media': 'Media Guidelines',
  'Pedoman Media Siber': 'Online Media Guidelines',
  Redaksi: 'Editorial Team',
  Karier: 'Careers',
  Iklan: 'Advertise',
  Arsip: 'Archive',
  Topik: 'Topics',
  'Kebijakan Privasi': 'Privacy Policy',
  'Syarat & Ketentuan': 'Terms & Conditions',
  'Media. Hak cipta dilindungi undang-undang.': 'Media. All rights reserved.',
  'KABARLOKA — portal berita Indonesia yang tajam mengawal fakta, dengan liputan mendalam dan terpercaya dari Sabang sampai Merauke.':
    'KABARLOKA — an Indonesian news portal that sharply guards the facts, with in-depth and trustworthy coverage from Sabang to Merauke.',
  Sidebar: 'Sidebar',
  Terpopuler: 'Most Popular',
  'Paling dibaca': 'Most read',
  Rekomendasi: 'Recommended',
  'Pilihan redaksi': 'Editors picks',
  'Topik Populer': 'Popular Topics',
  'Alamat email': 'Email address',
  'Halaman sebelumnya': 'Previous page',
  'Halaman berikutnya': 'Next page',
  Halaman: 'Page',
  'Terbit:': 'Published:',
  'Tag:': 'Tags:',
  'Berita Terkait': 'Related News',
  'Berita terkait': 'Related news',
  'Baca juga': 'Read also',
  'Download PDF': 'Download PDF',
  'Kategori Berita': 'News Category',
  'Filter sub-topik': 'Sub-topic filter',
  'Belum ada artikel di kategori ini. Silakan kembali nanti.':
    'No articles in this category yet. Please check back later.',
  'Belum ada artikel di kategori ini.': 'No articles in this category yet.',
  'Belum ada berita yang bisa ditampilkan saat ini. Silakan muat ulang beberapa saat lagi.':
    'No news to show right now. Please reload in a moment.',
  'Kabar terkini dari sepenjuru negeri, politik, pemerintahan, dan isu nasional.':
    'The latest from across the nation: politics, government and national affairs.',
  'Berita dan analisis peristiwa dunia, diplomasi, dan geopolitik global.':
    'News and analysis of world events, diplomacy and global geopolitics.',
  'Pasar, bisnis, keuangan, dan dinamika ekonomi dalam dan luar negeri.':
    'Markets, business, finance and economic trends at home and abroad.',
  'Skor, transfer, dan sorotan dunia olahraga nasional dan internasional.':
    'Scores, transfers and highlights from national and international sport.',
  'Inovasi, gawai, internet, dan tren teknologi yang membentuk masa depan.':
    'Innovation, devices, the internet and the technology trends shaping tomorrow.',
  'Film, musik, selebritas, dan khazanah industri hiburan tanah air.':
    'Film, music, celebrities and the Indonesian entertainment industry.',
  'Kesehatan, kuliner, travel, dan inspirasi kehidupan sehari-hari.':
    'Health, food, travel and everyday inspiration.',
  'Putusan pengadilan, regulasi, dan perkembangan dunia hukum.':
    'Court rulings, regulation and developments in the legal world.',
  'Baca selengkapnya': 'Read more',
  'Semua ekonomi': 'All business',
  'Pilih slide ekonomi': 'Choose an economy slide',
  Slide: 'Slide',
  dari: 'of',
  'Beralih ke mode terang': 'Switch to light mode',
  'Beralih ke mode gelap': 'Switch to dark mode',
  'Memuat tombol tema': 'Loading theme button',
  Terang: 'Light',
  Gelap: 'Dark',
  // Newsletter
  'Surat dari Redaksi': 'Letters from the Editor',
  'Newsletter': 'Newsletter',
  'Kami merangkum yang penting, menjelaskan konteksnya, dan tidak mengirim lebih dari yang bisa Anda baca.': 'We summarize what matters, explain the context, and never send more than you can read.',
  'Daftar newsletter': 'Subscribe to newsletter',
  '134.000+ pembaca sudah berlangganan': '134,000+ readers already subscribed',
  'Pilih edisi yang Anda inginkan. Kami tidak membagikan alamat email ke pihak ketiga dan tidak mengirim email di luar jadwal edisi.': 'Choose the editions you want. We never share your email with third parties and never send emails outside the edition schedule.',
  'Edisi yang tersedia': 'Available editions',
  'Ringkasan Harian': 'Daily Briefing',
  'Setiap hari, 06.00 WIB': 'Every day, 06.00 WIB',
  'Sepuluh berita paling penting dalam satu email singkat — cocok dibaca sambil sarapan.': 'The ten most important stories in one concise email — perfect for breakfast reading.',
  '84.200 pembaca': '84,200 readers',
  'Ekonomi & Pasar': 'Economy & Markets',
  'Senin–Jumat, 07.30 WIB': 'Mon–Fri, 07.30 WIB',
  'Pergerakan indeks, kebijakan fiskal, dan konteks data yang jarang dijelaskan media lain.': 'Index movements, fiscal policy, and data context rarely explained by other media.',
  '31.700 pembaca': '31,700 readers',
  'Analisis Mingguan': 'Weekly Analysis',
  'Sabtu, 09.00 WIB': 'Saturday, 09.00 WIB',
  'Satu tulisan panjang dari meja redaksi: liputan mendalam, wawancara, dan data terbuka.': 'One long-form piece from the editorial desk: deep reporting, interviews, and open data.',
  '18.900 pembaca': '18,900 readers',
  'Mengapa berlangganan': 'Why subscribe',
  'Diringkas redaksi': 'Curated by editors',
  'Bukan tautan acak: setiap item dipilih dan diberi konteks oleh editor.': 'Not random links: every item is selected and contextualized by editors.',
  'Tanpa spam': 'No spam',
  'Satu email per edisi, tanpa promosi terselubung atau email susulan.': 'One email per edition, no hidden promotions or follow-up emails.',
  'Mudah dikelola': 'Easy to manage',
  'Ubah preferensi atau berhenti kapan saja melalui tautan di footer email.': 'Change preferences or unsubscribe anytime via the link in the email footer.',
  'Pilih edisi': 'Choose editions',
  'Gratis. Berhenti kapan saja lewat tautan di setiap email.': 'Free. Unsubscribe anytime via the link in every email.',
  'Alamat email tidak valid.': 'Invalid email address.',
  'Pilih minimal satu edisi.': 'Choose at least one edition.',
  'Terlalu banyak permintaan. Coba lagi nanti.': 'Too many requests. Please try again later.',
  'Terlalu banyak permintaan. Coba lagi dalam {detik} detik.':
    'Too many requests. Please try again in {detik} seconds.',
  'Layanan newsletter belum tersedia. Coba lagi nanti.': 'Newsletter service is not available yet. Please try again later.',
  'Terjadi kesalahan. Coba lagi.': 'Something went wrong. Please try again.',
  'Terjadi kesalahan jaringan. Coba lagi.': 'Network error. Please try again.',
  'Memproses...': 'Processing...',
  'Berlangganan newsletter KABARLOKA': 'Subscribe to KABARLOKA newsletter',
  'email@anda.com': 'your@email.com',
  'Berlangganan Gratis': 'Subscribe Free',
  'Terima kasih! Anda telah berlangganan newsletter KABARLOKA.': 'Thank you! You have subscribed to the KABARLOKA newsletter.',
  'Langganan Newsletter': 'Newsletter Subscription',
  'Jadwal pengiriman edisi': 'Edition delivery schedule',
  'Jadwal pengiriman semua edisi berpatokan pada WIB (UTC+7).':
    'All edition schedules are based on WIB (UTC+7).',
  'Indonesia:': 'Indonesia:',
  'WIB (UTC+7) sesuai jam terbit, WITA (UTC+8) +1 jam, WIT (UTC+9) +2 jam.':
    'WIB (UTC+7) follows the published time; WITA (UTC+8) +1 hour, WIT (UTC+9) +2 hours.',
  'Luar negeri:': 'Outside Indonesia:',
  'waktu terima di kotak masuk mengikuti konversi zona waktu setempat/perangkat masing-masing dari jadwal WIB (UTC+7). Tanggal dan hari setempat bisa berbeda jika selisih zona waktu melewati pergantian hari WIB.':
    'delivery time in your inbox follows the conversion of the WIB (UTC+7) schedule to your local/device time zone. Local dates and days may differ when the time difference crosses the WIB date line.',
  'Pengiriman otomatis dapat berlangsung kapan saja dalam jam jadwal WIB: Harian 06.00–06.59, Ekonomi & Pasar 07.00–07.59, Analisis Mingguan 09.00–09.59. Penjadwal platform dapat menunda eksekusi hingga akhir jam.':
    'Automatic delivery may occur at any time within the WIB schedule hour: Daily 06.00–06.59, Economy & Markets 07.00–07.59, Weekly Analysis 09.00–09.59. The platform scheduler may delay execution until the end of the hour.',
  'Waktu setempat Anda (perkiraan):': 'Your local time (estimated):',
  'Gratis. Langganan aktif setelah verifikasi email. Berhenti kapan saja lewat tautan di setiap email.':
    'Free. Subscription activates after email verification. Unsubscribe anytime via the link in every email.',
  'Jadwal mengikuti WIB (UTC+7). Di luar WIB, waktu terima menyesuaikan zona waktu setempat. Pengiriman otomatis dapat berlangsung dalam jam jadwal WIB.':
    'Schedules follow WIB (UTC+7). Outside WIB, delivery time adjusts to your local time zone. Automatic delivery may occur at any time within the scheduled WIB hour.',
  'Ringkasan Harian · setiap hari, 06.00–06.59 WIB. Pilih edisi lain di halaman Newsletter.':
    'Daily Briefing · every day, 06.00–06.59 WIB. Choose other editions on the Newsletter page.',
  'Setiap hari, 06.00–06.59 WIB': 'Every day, 06.00–06.59 WIB',
  'Senin–Jumat, 07.00–07.59 WIB · tidak terbit Sabtu–Minggu':
    'Mon–Fri, 07.00–07.59 WIB · not published Sat–Sun',
  'Setiap Sabtu, 09.00–09.59 WIB': 'Every Saturday, 09.00–09.59 WIB',
  'Pengiriman otomatis dapat berlangsung kapan saja dalam jendela jadwal WIB: Harian setiap hari 06.00–06.59, Ekonomi & Pasar Senin–Jumat 07.00–07.59 (tidak terbit Sabtu–Minggu), Analisis Mingguan setiap Sabtu 09.00–09.59. Penjadwal platform dapat menunda eksekusi hingga akhir jam.':
    'Automatic delivery may occur at any time within the WIB schedule window: Daily every day 06.00–06.59, Economy & Markets Mon–Fri 07.00–07.59 (not published Sat–Sun), Weekly Analysis every Saturday 09.00–09.59. The platform scheduler may delay execution until the end of the hour.',
  'Jadwal mengikuti WIB (UTC+7). Di luar WIB, waktu terima menyesuaikan zona waktu setempat. Pengiriman otomatis dapat berlangsung dalam jendela jadwal WIB yang tertera pada tiap edisi.':
    'Schedules follow WIB (UTC+7). Outside WIB, delivery time adjusts to your local time zone. Automatic delivery may occur within the WIB schedule window shown for each edition.',
  'Ringkasan Harian · setiap hari, 06.00–06.59 WIB. Di luar WIB, waktu terima menyesuaikan zona waktu setempat. Pilih edisi lain di halaman Newsletter.':
    'Daily Briefing · every day, 06.00–06.59 WIB. Outside WIB, delivery time adjusts to your local time zone. Choose other editions on the Newsletter page.',
};

const DICTIONARY_TTL = 24 * 60 * 60_000;

interface DictionaryEntry {
  expiresAt: number;
  promise: Promise<Record<string, string>>;
}

const dictionaries = new Map<string, DictionaryEntry>();

async function buildMessages(lang: string): Promise<Record<string, string>> {
  const base: Record<string, string> = {};
  for (const message of SOURCE_MESSAGES) base[message] = message;

  if (lang === DEFAULT_LANGUAGE) return base;
  if (lang === 'en') return { ...base, ...ENGLISH_MESSAGES };

  const translated = await translateTexts(SOURCE_MESSAGES, lang, 'id');
  const messages: Record<string, string> = { ...base };

  SOURCE_MESSAGES.forEach((source, index) => {
    const value = translated[index]?.trim();
    if (value) messages[source] = value;
  });

  return messages;
}

/** Kamus lengkap untuk satu bahasa (di-cache per proses). */
export function loadMessages(lang: string): Promise<Record<string, string>> {
  const cached = dictionaries.get(lang);
  if (cached && cached.expiresAt > Date.now()) return cached.promise;

  const promise = buildMessages(lang);
  const entry: DictionaryEntry = {
    expiresAt: Date.now() + DICTIONARY_TTL,
    promise,
  };
  dictionaries.set(lang, entry);

  void promise.catch(() => {
    if (dictionaries.get(lang) === entry) dictionaries.delete(lang);
  });

  return promise;
}
