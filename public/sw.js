/*
 * KABARLOKA Service Worker (dukungan instalasi PWA Android).
 * ---------------------------------------------------------------------------
 * Tidak menyimpan cache apa pun. Tugasnya hanya:
 *  1. Menyediakan fetch handler yang dibutuhkan browser Android untuk alur
 *     instalasi PWA.
 *  2. Membersihkan cache milik service worker lama saat pertama kali aktif.
 * Semua permintaan jaringan diteruskan langsung ke browser tanpa intersepsi.
 */

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith('kabarloka-'))
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

// Listener fetch kosong: tidak ada caching atau intersepsi response.
self.addEventListener('fetch', () => {
  // Biarkan browser menangani request secara normal.
});
