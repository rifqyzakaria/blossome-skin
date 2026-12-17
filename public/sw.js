// Blossomé Clinic PWA Service Worker
// Strategy:
// - Cache-First for static assets (/icons/, /fonts/, /_next/static/)
// - STRICT Network-Only for all API, Auth, RPC, and Supabase endpoints (ISO 27001 data safety)

const STATIC_CACHE = 'blossome-static-v3';
const IS_LOCALHOST =
  self.location.hostname === 'localhost' || self.location.hostname === '127.0.0.1';
const STATIC_PREFIXES = ['/icons/', '/images/', '/fonts/', '/_next/static/'];
const NETWORK_ONLY_PATTERNS = [
  '/api/',
  '/rest/v1/',
  '/auth/v1/',
  '/realtime/v1/',
  '/rpc/',
  'supabase',
];

self.addEventListener('install', (event) => {
  if (IS_LOCALHOST) {
    event.waitUntil(self.skipWaiting());
    return;
  }
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) =>
        cache.addAll([
          '/manifest.webmanifest',
          '/icons/icon-192.png',
          '/icons/icon-512.png',
        ]),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => IS_LOCALHOST ? key.startsWith('blossome-static-') : key !== STATIC_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  if (IS_LOCALHOST) return;
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  const fullHref = url.href.toLowerCase();

  // Never cache medical, patient, financial, or Supabase requests
  if (NETWORK_ONLY_PATTERNS.some((pattern) => fullHref.includes(pattern))) {
    event.respondWith(fetch(request));
    return;
  }

  // Cache-First strictly for static assets
  if (
    url.origin === self.location.origin &&
    STATIC_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            void caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        });
      }),
    );
    return;
  }

  // Default: Network-First for HTML pages without caching sensitive dynamic payloads
  event.respondWith(fetch(request));
});
