/*
 * KABARLOKA Service Worker
 * ---------------------------------------------------------------------------
 * Strategi caching yang aman:
 *  - Pre-cache: aset inti + halaman fallback /offline beserta chunk JS/CSS
 *    yang direferensikan halaman offline (agar banner status ikut aktif).
 *  - Navigasi publik: halaman yang belum tersimpan diambil dari jaringan;
 *    salinan halaman yang pernah dikunjungi langsung ditampilkan dan
 *    diperbarui di latar belakang, lalu /offline saat jaringan putus.
 *  - Aset statis same-origin (JS/CSS/font/gambar): stale-while-revalidate.
 *  - Halaman berita yang dibuka lewat navigasi client-side disimpan dokumen
 *    HTML-nya beserta chunk /_next/static yang direferensikan.
 *
 * Yang TIDAK PERNAH disentuh/di-cache:
 *  - /api/*, /admin/*, /newsletter/* dan sub-path-nya
 *  - route autentikasi (login, logout, auth, callback, signin, signout,
 *    verify, unsubscribe)
 *  - request lintas origin (mis. Supabase / gambar eksternal)
 *  - request non-GET, request ber-Authorization, header RSC, query _rsc,
 *    payload text/x-component, prefetch router Next.js
 *  - query sensitif (token, jwt, code, password, secret, signature, session,
 *    api key, auth, unsubscribe, verify, email, key)
 *  - response no-store/private untuk aset; HTML ber-Set-Cookie ditolak
 */

const VERSION = 'v3';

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
  'verify',
  'unsubscribe',
]);

const STATIC_ASSET_PATTERN =
  /\.(?:css|js|mjs|woff2?|ttf|otf|eot|png|jpe?g|webp|avif|gif|svg|ico|txt|xml)$/i;

/**
 * Normalisasi pathname: decode berlapis, samakan garis miring, dan selesaikan
 * segmen relatif agar varian seperti /API%2Fnews atau //api/news tetap terblokir.
 */
function normalizePath(pathname) {
  let path = String(pathname || '').toLowerCase();

  for (let i = 0; i < 2; i += 1) {
    try {
      const decoded = decodeURIComponent(path);
      if (decoded === path) break;
      path = decoded;
    } catch {
      break;
    }
  }

  path = path.replace(/\\/g, '/').replace(/\/{2,}/g, '/');

  try {
    path = new URL(path, self.location.origin).pathname.toLowerCase();
  } catch {
    // Path tidak valid: gunakan hasil normalisasi sebelumnya.
  }

  return path;
}

/** Route yang dilarang keras masuk cache offline. */
function isBlockedPath(pathname) {
  const path = normalizePath(pathname);

  if (path === '/api' || path.startsWith('/api/')) return true;
  if (path === '/admin' || path.startsWith('/admin/')) return true;
  if (path === '/newsletter' || path.startsWith('/newsletter/')) return true;

  const segments = path.split('/').filter(Boolean);
  if (segments.some((segment) => AUTH_SEGMENTS.has(segment))) return true;

  return false;
}

function hasSensitiveQuery(search) {
  return /token|jwt|code=|password|passwd|secret|signature|session|api[_-]?key|auth|unsubscribe|verify|email=|key=/i.test(
    search
  );
}

function isRscRequest(request, url) {
  if (request.headers.has('rsc')) return true;
  if (url.searchParams.has('_rsc')) return true;
  const accept = request.headers.get('accept') || '';
  return accept.includes('text/x-component');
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
 * Route privat/API/admin/autentikasi/newsletter sudah difilter di fetch
 * handler, jadi yang masuk cache hanya HTML publik.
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

/**
 * Simpan chunk /_next/static yang direferensikan sebuah dokumen HTML publik.
 * Hanya aset same-origin yang lolos isCacheableResponse yang disimpan, dengan
 * batas jumlah agar satu halaman tidak memicu unduhan tanpa kendali.
 */
async function cacheHtmlAssets(html) {
  if (!html || typeof html !== 'string') return;

  const assetPaths = new Set();
  const assetPattern =
    /(?:src|href)\s*=\s*["'](\/_next\/static\/[^"'#?]+)["']/gi;
  let match;

  while ((match = assetPattern.exec(html)) !== null) {
    const assetPath = match[1].replace(/&amp;/g, '&');
    if (!assetPath.startsWith('/_next/static/')) continue;
    assetPaths.add(assetPath);
    if (assetPaths.size >= 40) break;
  }

  if (assetPaths.size === 0) return;

  const cache = await caches.open(ASSETS);
  await Promise.all(
    Array.from(assetPaths).map(async (assetPath) => {
      try {
        const assetUrl = new URL(assetPath, self.location.origin);
        if (assetUrl.origin !== self.location.origin) return;
        if (isBlockedPath(assetUrl.pathname)) return;

        const assetRequest = new Request(assetUrl.href);
        if (await cache.match(assetRequest)) return;

        const response = await fetch(
          new Request(assetUrl.href, { cache: 'reload' })
        );
        if (!isCacheableResponse(response)) return;
        await cache.put(assetRequest, response);
      } catch {
        // Aset gagal diunduh: abaikan, halaman tetap tersimpan.
      }
    })
  );

  try {
    await trimCache(ASSETS, ASSET_CACHE_LIMIT);
  } catch {
    // Trim cache gagal tidak boleh menggagalkan penyimpanan halaman.
  }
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
        await cache.put(new Request(absoluteUrl), response.clone());

        if (url === OFFLINE_URL) {
          const html = await response.text();
          await cacheHtmlAssets(html);
        }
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
  const cached = await cache.match(request, { ignoreSearch: true });

  if (cached) {
    // Halaman publik yang sudah tersimpan langsung ditampilkan agar navigasi
    // ulang cepat, lalu salinannya diperbarui di latar belakang.
    const revalidate = fetch(request)
      .then((response) => {
        if (!isCacheableNavigationResponse(response)) return;
        return cache
          .put(request, response.clone())
          .then(() => trimCache(PAGES, PAGE_CACHE_LIMIT));
      })
      .catch(() => {
        // Offline / gagal: salinan cache tetap dipakai.
      });
    event.waitUntil(revalidate);
    return cached;
  }

  try {
    return await fetch(request);
  } catch {
    return offlineFallbackResponse();
  }
}

async function staleWhileRevalidate(event, request) {
  const cache = await caches.open(ASSETS);
  const cached = await cache.match(request);
  const networkPromise = fetch(request);

  const cacheWrite = networkPromise
    .then((response) => {
      if (!isCacheableResponse(response)) return;
      return cache
        .put(request, response.clone())
        .then(() => trimCache(ASSETS, ASSET_CACHE_LIMIT));
    })
    .catch(() => {
      // Penulisan cache gagal tidak boleh menggagalkan response jaringan.
    });
  event.waitUntil(cacheWrite);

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
  if (url.searchParams.has('_rsc')) return;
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
    await cache.put(request, response.clone());
    const html = await response.text();
    await cacheHtmlAssets(html).catch(() => undefined);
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

  // Jangan pernah meng-cache route privat/API/admin/autentikasi/newsletter.
  if (isBlockedPath(url.pathname)) return;
  if (url.pathname === '/sw.js') return;

  // Jangan cache permintaan dengan kredensial eksplisit, payload RSC, atau prefetch router.
  if (request.headers.has('authorization')) return;
  if (isRscRequest(request, url)) return;
  if (request.headers.has('next-router-prefetch')) return;
  if (hasSensitiveQuery(url.search)) return;

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstNavigation(event, request));
    return;
  }

  if (isStaticAsset(url.pathname)) {
    event.respondWith(staleWhileRevalidate(event, request));
  }
});
