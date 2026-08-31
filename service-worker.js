const CACHE_NAME = 'uusitavukolmio-v20';
const APP_SHELL = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.webmanifest',
  './favicon-32.png',
  './apple-touch-icon.png',
  './icons/tavukolmio.svg',
  './icons/tavukolmio-32.png',
  './icons/tavukolmio-180.png',
  './icons/tavukolmio-192.png',
  './icons/tavukolmio-512.png',
  './data/tavukolmiot.txt',
  './data/sallitut_sanat.txt'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME && key.startsWith('uusitavukolmio-')).map((key) => caches.delete(key))))
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request, { ignoreSearch: true })
      .then((cached) => cached || fetch(event.request))
  );
});

