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
  'Lewati ke konten utama',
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
  'Home',
  'Nasional',
  'Internasional',
  'Ekonomi',
  'Olahraga',
  'Teknologi',
  'Hiburan',
  'Gaya Hidup',
  'Hukum',
  'Langganan',
  'Kontak Redaksi',
  'Tentang Kami',
  'Tentang INDONEWS',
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
  'Portal berita terkini Indonesia yang menyajikan liputan mendalam, akurat, dan terpercaya dari Sabang sampai Merauke.',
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
];

/** Terjemahan Inggris (manual). */
export const ENGLISH_MESSAGES: Record<string, string> = {
  'Lewati ke konten utama': 'Skip to main content',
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
  Home: 'Home',
  Nasional: 'National',
  Internasional: 'International',
  Ekonomi: 'Business',
  Olahraga: 'Sports',
  Teknologi: 'Technology',
  Hiburan: 'Entertainment',
  'Gaya Hidup': 'Lifestyle',
  Hukum: 'Law',
  Langganan: 'Subscribe',
  'Kontak Redaksi': 'Newsroom Contact',
  'Tentang Kami': 'About Us',
  'Tentang INDONEWS': 'About INDONEWS',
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
  'Portal berita terkini Indonesia yang menyajikan liputan mendalam, akurat, dan terpercaya dari Sabang sampai Merauke.':
    'Indonesian news portal delivering in-depth, accurate and trusted reporting from Sabang to Merauke.',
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
