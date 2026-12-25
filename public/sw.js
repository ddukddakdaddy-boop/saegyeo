// 싹다새겨 서비스 워커: 화면은 네트워크 우선(배포가 바로 보이게), 끊기면 캐시. /api는 캐시하지 않는다.
const CACHE = 'saegyeo-v13', KEEP = 'saegyeo-fonts', LIB = 'saegyeo-lib-183';
const CORE = ['/', '/fonts/pretendard.css', '/manifest.webmanifest', '/icon-print-192.png', '/privacy.html'];
// 이름이 바뀌지 않는 파일(책장을 그리는 도구와 종이·천 그림). 바코드 인식기(/lib/zxing-*)는 처음 쓸 때 받아 같은 곳에 둔다
const FIXED = ['/lib/three-183/three.module.min.js', '/lib/three-183/three.core.min.js', '/t/cloth.webp', '/t/cloth_n.webp', '/t/paper_n.webp'];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(Promise.allSettled([caches.open(CACHE).then((c) => c.addAll(CORE)), caches.open(LIB).then((c) => c.addAll(FIXED))]));
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (![CACHE, KEEP, LIB].includes(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});

const cacheFirst = async (name, req) => {
  const c = await caches.open(name), hit = await c.match(req); if (hit) return hit;
  const res = await fetch(req); if (res.ok) c.put(req, res.clone()); return res;
};
self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api')) return;
  if (url.pathname.endsWith('.woff2')) { e.respondWith(cacheFirst(KEEP, req)); return; }
  if (FIXED.includes(url.pathname) || url.pathname.startsWith('/lib/zxing-')) { e.respondWith(cacheFirst(LIB, req)); return; }
  const key = url.pathname === '/index.html' ? '/' : url.pathname;
  // 다른 앱에서 공유로 들어온 글은 주소에 실려 온다. 그 주소는 서버로 보내지 않고 기기에 있는 화면으로 연다
  if (req.mode === 'navigate' && (url.searchParams.has('text') || url.searchParams.has('title'))) {
    e.respondWith(caches.match('/').then((hit) => hit || fetch('/')));
    return;
  }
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
