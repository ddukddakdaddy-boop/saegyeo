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
const norm = (s) => clean(s).toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');

// "지은이: 가 ;옮긴이: 나", "저자 : 가;역자 : 나;", "가 / 나", "가 지음" 을 지은이·옮긴이로 나눈다
const TRANS = /옮긴이|옮김|역자|번역|^역$/;
const SKIP = /낭독|감수|엮은이|기획|편집|사진/;
function people(raw) {
  const by = [], tr = [];
  for (let part of clean(raw).split(/\s*[;/]\s*/)) {
    if (!part) continue;
    let role = '';
    const m = part.match(/^([^:]{1,12}?)\s*:\s*(.+)$/);
    if (m) [, role, part] = m;
    const t = part.match(/^(.+?)\s+(지음|지은이|저|글|옮김|역|그림)$/);
    if (t) { part = t[1]; role ||= t[2]; }
    if (SKIP.test(role)) continue;
    (TRANS.test(role) ? tr : by).push(part.trim());
  }
  return { author: by.slice(0, 3).join(', '), translator: tr.slice(0, 2).join(', ') };
}

// 국립중앙도서관 응답 한 건을 앱이 쓰는 모양으로 바꾼다
function toBook(d) {
  const isbn = isbn13(d.EA_ISBN) || isbn13(d.SET_ISBN);
  return {
    isbn,
    title: clean(d.TITLE),
    ...people(d.AUTHOR),
    publisher: clean(d.PUBLISHER).split(/\s*:\s*/)[0],
    pages: parseInt(d.PAGE, 10) > 1 ? parseInt(d.PAGE, 10) : null,
    form: clean(d.FORM),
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

// 제목 찾기: 국립중앙도서관은 "제목에 들어감"으로 찾고 정렬이 날짜뿐이라, 받은 뒤 우리가 다시 줄 세운다
function rank(q, b) {
  const t = norm(b.title), k = norm(q);
  let s = t === k ? 100 : t.startsWith(k) ? 50 : 0;
  s += b.form === '종이책' ? 30 : b.form === '전자책' ? 5 : 0;
  if (b.author) s += 10;
  return s - t.length / 10;
}
function search(q, docs) {
  const best = new Map();
  for (const d of docs) {
    const b = toBook(d);
    if (!b.title || !b.isbn || /오디오|CD|DVD/.test(b.form + d.FORM_DETAIL)) continue;
    b.score = rank(q, b);
    const key = norm(b.title) + '|' + norm(b.publisher);
    const had = best.get(key);
    if (!had || b.score > had.score || (b.score === had.score && b.year > had.year)) best.set(key, b);
  }
  return [...best.values()].sort((a, b) => b.score - a.score || b.year.localeCompare(a.year)).slice(0, 20)
    .map(({ score, ...b }) => b);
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
    const { total, docs } = await nl(env, { title: q, page_size: '100' });
    return json({ total, books: search(q, docs) }, 200, DAY);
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
