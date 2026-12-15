// 싹다새겨 서비스 워커: 화면은 네트워크 우선(배포가 바로 보이게), 끊기면 캐시. /api는 캐시하지 않는다.
const CACHE = 'saegyeo-v1';
const CORE = ['/', '/app.js', '/db.js', '/app.css', '/fonts/pretendard.css', '/manifest.webmanifest', '/icon-192.png'];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).catch(() => {}));
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE && k !== 'saegyeo-fonts') await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api')) return;
  // 글꼴 조각은 바뀌지 않으니 캐시 우선
  if (url.pathname.endsWith('.woff2')) {
    e.respondWith(caches.open('saegyeo-fonts').then(async (c) => {
      const hit = await c.match(req); if (hit) return hit;
      const res = await fetch(req); if (res.ok) c.put(req, res.clone()); return res;
    }));
    return;
  }
  const key = url.pathname === '/index.html' ? '/' : url.pathname;
  e.respondWith((async () => {
    try {
      const res = await fetch(req);
      if (res.ok) (await caches.open(CACHE)).put(key, res.clone());
      return res;
    } catch {
      const hit = await caches.match(key);
      if (hit) return hit;
      throw new Error('offline');
    }
  })());
});
