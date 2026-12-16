/* 싹다새겨 서버: 국립중앙도서관 ISBN 서지 정보로 책 찾기만 대신 해 준다.
   인증키(NL_KEY)는 Worker 비밀값으로만 두고 앱에는 내보내지 않는다. 기록은 받지 않는다. */
const NL = 'https://www.nl.go.kr/seoji/SearchApi.do';
const DAY = 86400;

const json = (data, status = 200, maxAge = 0) => new Response(JSON.stringify(data), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': maxAge ? `public, max-age=${maxAge}` : 'no-store' },
});
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const isbn13 = (s) => String(s ?? '').replace(/[^0-9Xx]/g, '').toUpperCase();

// 국립중앙도서관 응답 한 건을 앱이 쓰는 모양으로 바꾼다
function toBook(d) {
  const isbn = isbn13(d.EA_ISBN) || isbn13(d.SET_ISBN);
  return {
    isbn,
    title: clean(d.TITLE),
    author: clean(d.AUTHOR).replace(/\s*(지음|저|글|지은이)\s*;?.*$/, '').replace(/^(지은이|저자)\s*:\s*/, ''),
    publisher: clean(d.PUBLISHER),
    pages: parseInt(d.PAGE, 10) || null,
    cover: d.TITLE_URL ? `/api/cover?isbn=${isbn}` : '',
    year: clean(d.PUBLISH_PREDATE).slice(0, 4),
  };
}

async function nl(env, params) {
  if (!env.NL_KEY) throw new Error('nokey');
  const u = new URL(NL);
  u.search = new URLSearchParams({ cert_key: env.NL_KEY, result_style: 'json', page_no: '1', page_size: '20', ...params });
  const r = await fetch(u, { headers: { accept: 'application/json' }, cf: { cacheTtl: DAY, cacheEverything: true } });
  if (!r.ok) throw new Error('nl ' + r.status);
  const j = await r.json();
  return { total: +j.TOTAL_COUNT || 0, docs: Array.isArray(j.docs) ? j.docs : [] };
}

async function findIsbn(env, isbn) {
  const { docs } = await nl(env, { isbn });
  return docs.find((d) => isbn13(d.EA_ISBN) === isbn) || docs[0] || null;
}

async function handle(req, env) {
  const url = new URL(req.url);
  const p = url.pathname.replace(/^\/api/, '');
  if (req.method !== 'GET') return json({ error: 'method' }, 405);

  if (p === '/ping') return json({ ok: true, key: !!env.NL_KEY });

  if (p === '/book') {
    const isbn = isbn13(url.searchParams.get('isbn'));
    if (!/^(97[89])?\d{9}[\dX]$/.test(isbn)) return json({ error: 'isbn' }, 400);
    const d = await findIsbn(env, isbn);
    return d ? json({ book: toBook(d) }, 200, 7 * DAY) : json({ book: null }, 200, DAY);
  }

  if (p === '/search') {
    const q = clean(url.searchParams.get('q')).slice(0, 60);
    if (q.length < 2) return json({ error: 'q' }, 400);
    const { total, docs } = await nl(env, { title: q, sort: 'PUBLISH_PREDATE', order_by: 'DESC' });
    const seen = new Set();
    const books = docs.map(toBook).filter((b) => b.title && b.isbn && !seen.has(b.isbn) && seen.add(b.isbn));
    return json({ total, books }, 200, DAY);
  }

  // 표지 그림: 앱이 표지에서 책등 색을 뽑을 수 있게 같은 주소로 내려 준다(아무 주소나 받지 않고 ISBN으로만)
  if (p === '/cover') {
    const isbn = isbn13(url.searchParams.get('isbn'));
    if (!/^\d{10,13}X?$/.test(isbn)) return json({ error: 'isbn' }, 400);
    const d = await findIsbn(env, isbn);
    const src = d?.TITLE_URL && new URL(d.TITLE_URL, 'https://www.nl.go.kr');
    if (!src || !/^https?:$/.test(src.protocol)) return new Response(null, { status: 404 });
    const r = await fetch(src.href, { cf: { cacheTtl: 30 * DAY, cacheEverything: true } });
    const type = r.headers.get('content-type') || '';
    if (!r.ok || !type.startsWith('image/')) return new Response(null, { status: 404 });
    return new Response(r.body, { headers: { 'content-type': type, 'cache-control': `public, max-age=${30 * DAY}` } });
  }

  return json({ error: 'not found' }, 404);
}

export default {
  async fetch(req, env, ctx) {
    // 같은 요청은 Cloudflare 캐시에서 바로 돌려준다
    const cache = caches.default;
    if (req.method === 'GET') {
      const hit = await cache.match(req);
      if (hit) return hit;
    }
    let res;
    try { res = await handle(req, env); } catch (e) {
      res = json({ error: e.message === 'nokey' ? 'nokey' : 'upstream' }, e.message === 'nokey' ? 503 : 502);
    }
    if (req.method === 'GET' && res.ok && /max-age=\d+/.test(res.headers.get('cache-control') || '')) ctx.waitUntil(cache.put(req, res.clone()));
    return res;
  },
};
