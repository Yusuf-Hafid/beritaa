/*
 * KABARLOKA Service Worker
 * ---------------------------------------------------------------------------
 * Strategi caching yang aman:
 *  - Pre-cache: aset inti + halaman fallback /offline.
 *  - Navigasi publik: network-first, fallback ke salinan halaman yang pernah
 *    dikunjungi, lalu ke /offline saat jaringan benar-benar putus.
 *  - Aset statis same-origin (JS/CSS/font/gambar): stale-while-revalidate.
 *
 * Yang TIDAK PERNAH disentuh/di-cache:
 *  - /api/* dan /admin/* (termasuk sub-path-nya)
 *  - route autentikasi (login, logout, auth, callback, signin, signout)
 *  - request lintas origin (mis. Supabase / gambar eksternal)
 *  - request non-GET, request ber-Authorization, payload RSC Next.js
 *  - response no-store/private untuk aset; HTML navigasi publik tetap
 *    disimpan karena route privat sudah difilter lebih dulu
 */

const VERSION = 'v2';

const PRECACHE = `kabarloka-precache-${VERSION}`;
const PAGES = `kabarloka-pages-${VERSION}`;
const ASSETS = `kabarloka-assets-${VERSION}`;

const ALL_CACHES = new Set([PRECACHE, PAGES, ASSETS]);

const OFFLINE_URL = '/offline';

const PRECACHE_URLS = [
  OFFLINE_URL,
  '/kabarloka.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/manifest.webmanifest',
];

/** Batas jumlah entri agar cache tidak tumbuh tanpa kendali. */
const PAGE_CACHE_LIMIT = 24;
const ASSET_CACHE_LIMIT = 80;

const AUTH_SEGMENTS = new Set([
  'login',
  'logout',
  'signin',
  'signout',
  'auth',
  'callback',
]);

const STATIC_ASSET_PATTERN =
  /\.(?:css|js|mjs|woff2?|ttf|otf|eot|png|jpe?g|webp|avif|gif|svg|ico|txt|xml)$/i;

/** Route yang dilarang keras masuk cache offline. */
function isBlockedPath(pathname) {
  let path = pathname.toLowerCase();

  // Normalisasi encoded slash agar /api%2Fnews tidak lolos filter.
  try {
    path = decodeURIComponent(path);
  } catch {
    // Path tidak valid: biarkan apa adanya.
  }

  if (path === '/api' || path.startsWith('/api/')) return true;
  if (path === '/admin' || path.startsWith('/admin/')) return true;

  const segments = path.split('/').filter(Boolean);
  if (segments.some((segment) => AUTH_SEGMENTS.has(segment))) return true;

  return false;
}

function hasSensitiveQuery(search) {
  return /token|jwt|code=|password|passwd|secret|signature|session|api[_-]?key|auth/i.test(
    search
  );
}

function isStaticAsset(pathname) {
  if (pathname.startsWith('/_next/static/')) return true;
  return STATIC_ASSET_PATTERN.test(pathname);
}

function isSameOriginResponse(response) {
  if (!response.url) return true;
  try {
    return new URL(response.url).origin === self.location.origin;
  } catch {
    return false;
  }
}

/** Hanya response publik yang layak disimpan sebagai aset. */
function isCacheableResponse(response) {
  if (!response || !response.ok) return false;
  if (response.type === 'opaque' || response.type === 'opaqueredirect') {
    return false;
  }
  if (!isSameOriginResponse(response)) return false;

  const cacheControl = response.headers.get('Cache-Control') || '';
  if (/no-store|private/i.test(cacheControl)) return false;
  if (response.headers.has('Set-Cookie')) return false;

  return true;
}

function isHtmlResponse(response) {
  const contentType = response.headers.get('Content-Type') || '';
  return contentType.includes('text/html');
}

/**
 * Navigasi ke route publik tetap boleh disimpan walau Next.js mengirim
 * `private, no-store` untuk halaman dinamis (beranda, kategori, artikel).
 * Route privat/API/admin/autentikasi sudah difilter di fetch handler, jadi
 * yang masuk cache hanya HTML publik.
 */
function isCacheableNavigationResponse(response) {
  if (!response || !response.ok) return false;
  if (response.type === 'opaque' || response.type === 'opaqueredirect') {
    return false;
  }
  // Redirect lintas origin atau respons bersesi tidak boleh masuk cache.
  if (!isSameOriginResponse(response)) return false;
  if (response.headers.has('Set-Cookie')) return false;
  return isHtmlResponse(response);
}

async function trimCache(cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length <= maxEntries) return;

  const excess = keys.slice(0, keys.length - maxEntries);
  await Promise.all(excess.map((key) => cache.delete(key)));
}

async function precache() {
  const cache = await caches.open(PRECACHE);

  // Satu aset gagal tidak menggagalkan seluruh instalasi SW.
  await Promise.all(
    PRECACHE_URLS.map(async (url) => {
      try {
        const absoluteUrl = new URL(url, self.location.origin).href;
        const response = await fetch(
          new Request(absoluteUrl, { cache: 'reload' })
        );
        if (!isCacheableResponse(response)) return;
        await cache.put(new Request(absoluteUrl), response);
      } catch {
        // Abaikan aset yang gagal diunduh; akan diambil saat runtime.
      }
    })
  );
}

async function cleanupOldCaches() {
  const keys = await caches.keys();
  await Promise.all(
    keys.map((key) => {
      if (key.startsWith('kabarloka-') && !ALL_CACHES.has(key)) {
        return caches.delete(key);
      }
      return Promise.resolve(false);
    })
  );
}

async function offlineFallbackResponse() {
  const offline = await caches.match(OFFLINE_URL);
  if (offline) return offline;

  return new Response(
    '<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline | KABARLOKA</title></head><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0b0e14;color:#f4f6fa;font-family:system-ui,sans-serif;text-align:center;padding:24px"><div><h1 style="margin:0 0 8px;font-size:22px">Anda sedang offline</h1><p style="margin:0 0 20px;color:#9aa4b5">Koneksi internet tidak tersedia. Coba lagi setelah tersambung.</p><a href="/" style="display:inline-block;padding:10px 18px;border-radius:999px;background:#2878e8;color:#fff;text-decoration:none;font-weight:700">Coba lagi</a></div></body></html>',
    {
      status: 503,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    }
  );
}

async function networkFirstNavigation(event, request) {
  const cache = await caches.open(PAGES);

  const networkPromise = fetch(request).then(async (response) => {
    if (isCacheableNavigationResponse(response)) {
      try {
        await cache.put(request, response.clone());
        await trimCache(PAGES, PAGE_CACHE_LIMIT);
      } catch {
        // Kuota cache penuh / penulisan gagal: response jaringan tetap dipakai.
      }
    }
    return response;
  });

  const cached = await cache.match(request, { ignoreSearch: true });

  if (cached) {
    // Beri jaringan waktu singkat; bila lambat, tampilkan salinan cache.
    const timeout = new Promise((resolve) => {
      setTimeout(() => resolve(null), 4000);
    });

    const fresh = await Promise.race([
      networkPromise.catch(() => null),
      timeout,
    ]);

    if (fresh) return fresh;

    event.waitUntil(networkPromise.catch(() => undefined));
    return cached;
  }

  try {
    return await networkPromise;
  } catch {
    return offlineFallbackResponse();
  }
}

async function staleWhileRevalidate(event, request) {
  const cache = await caches.open(ASSETS);
  const cached = await cache.match(request);

  const networkPromise = fetch(request).then(async (response) => {
    if (isCacheableResponse(response)) {
      try {
        await cache.put(request, response.clone());
        await trimCache(ASSETS, ASSET_CACHE_LIMIT);
      } catch {
        // Penulisan cache gagal tidak boleh menggagalkan response jaringan.
      }
    }
    return response;
  });

  if (cached) {
    event.waitUntil(networkPromise.catch(() => undefined));
    return cached;
  }

  try {
    return await networkPromise;
  } catch {
    return new Response('', { status: 504, statusText: 'Offline' });
  }
}

/**
 * Menyimpan dokumen HTML satu halaman publik yang baru dikunjungi.
 * Dipanggil lewat postMessage dari client setelah navigasi client-side,
 * karena navigasi Next.js hanya mengambil payload RSC (bukan HTML).
 */
async function cacheDocument(rawUrl) {
  let url;
  try {
    url = new URL(rawUrl, self.location.origin);
  } catch {
    return;
  }

  if (url.origin !== self.location.origin) return;
  if (isBlockedPath(url.pathname)) return;
  if (hasSensitiveQuery(url.search)) return;

  url.hash = '';
  url.searchParams.delete('_rsc');

  const cache = await caches.open(PAGES);
  const request = new Request(url.href);

  // Sudah tersimpan (mis. hasil navigasi dokumen biasa): tidak perlu render ulang.
  if (await cache.match(request)) return;

  try {
    const response = await fetch(
      new Request(url.href, {
        headers: { Accept: 'text/html' },
        credentials: 'same-origin',
        cache: 'no-store',
      })
    );
    if (!isCacheableNavigationResponse(response)) return;
    await cache.put(request, response);
    await trimCache(PAGES, PAGE_CACHE_LIMIT);
  } catch {
    // Offline atau gagal: lewati tanpa mengganggu halaman.
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    precache().then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    Promise.all([cleanupOldCaches(), self.clients.claim()])
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || data.type !== 'CACHE_PAGE' || typeof data.url !== 'string') {
    return;
  }
  event.waitUntil(cacheDocument(data.url));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Hanya same-origin; Supabase, CDN, dan gambar eksternal tidak disentuh.
  if (url.origin !== self.location.origin) return;

  // Jangan pernah meng-cache route privat/API/admin/autentikasi.
  if (isBlockedPath(url.pathname)) return;
  if (url.pathname === '/sw.js') return;

  // Jangan cache permintaan dengan kredensial eksplisit atau payload RSC.
  if (request.headers.get('authorization')) return;
  if (request.headers.get('RSC') === '1') return;
  if (url.searchParams.has('_rsc')) return;
  if (hasSensitiveQuery(url.search)) return;

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstNavigation(event, request));
    return;
  }

  if (isStaticAsset(url.pathname)) {
    event.respondWith(staleWhileRevalidate(event, request));
  }
});
