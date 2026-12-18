import type { MetadataRoute } from 'next';

/**
 * Manifest PWA KABARLOKA.
 *
 * Warna mengikuti tema gelap situs (`--background: 222 18% 6%`), sehingga
 * splash screen dan status bar tidak berkedip putih saat aplikasi dibuka
 * dalam mode standalone.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'KABARLOKA',
    short_name: 'KABARLOKA',
    description:
      'Portal berita Indonesia dengan liputan terkini, akurat, dan mendalam seputar nasional, ekonomi, olahraga, teknologi, dan hiburan.',
    id: '/',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait-primary',
    lang: 'id',
    dir: 'ltr',
    background_color: '#0b0e14',
    theme_color: '#0b0e14',
    categories: ['news', 'magazines'],
    icons: [
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
