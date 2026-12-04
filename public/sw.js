/*
 * Service worker de Ruta Saber.
 *
 * Objetivo unico: que la app sea instalable (PWA) y sobreviva una caida de
 * conexion breve. A proposito NO usa estrategia "cache-first" para
 * index.html / js/app.js / css/styles.css: el servidor ya fuerza
 * "Cache-Control: no-cache" en esos archivos justamente para que un usuario
 * siempre reciba el ultimo despliegue sin tener que hacer refresco forzado
 * (ver el comentario en src/server.js). Un service worker que sirviera esos
 * archivos desde cache reintroduciria ese mismo problema a otro nivel.
 *
 * Por eso: red primero para todo lo que no sea un icono/manifest; la cache
 * solo se usa como respaldo si la red falla (sin conexion), nunca como
 * primera opcion mientras hay conexion.
 */

const CACHE_VERSION = 'rs-shell-v1';
const OFFLINE_URL = '/offline.html';

// Solo activos realmente estaticos: iconos, manifest y la pagina de
// respaldo sin conexion. Nunca index.html / app.js / styles.css aqui.
const PRECACHE_URLS = [
  OFFLINE_URL,
  '/manifest.json',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-192-maskable.png',
  '/icons/icon-512-maskable.png',
  '/icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Solo GET, y solo mismo origen. Deja pasar la API, POST/PUT/DELETE, y
  // cualquier dominio externo (fuentes de Google, etc.) sin tocarlos.
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  // Navegacion (cargar/recargar la pagina): red primero; si falla, cache de
  // la pagina de respaldo sin conexion.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => caches.match(OFFLINE_URL))
    );
    return;
  }

  // Iconos y manifest: red primero (para que un cambio de icono se note sin
  // esperar), con la copia precacheada como respaldo sin conexion.
  if (url.pathname.startsWith('/icons/') || url.pathname === '/manifest.json') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy));
          return res;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  // Todo lo demas (app.js, styles.css, fuentes, etc.): red primero, sin
  // guardar nada en cache. Si no hay red, no hay nada que mostrar (igual que
  // hoy sin service worker), salvo que sea tambien una de las precacheadas.
  event.respondWith(
    fetch(request).catch(() => caches.match(request))
  );
});
