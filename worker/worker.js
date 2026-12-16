/* 싹다새겨 서버: 책 찾기만 대신 해 준다. 기록은 받지 않는다.
   - 카카오(다음) 책 검색(KAKAO_KEY): 제목 찾기 목록 보여 주기와 표지 보여 주기에만 쓴다. 하루만 캐시
     (카카오 정책: 최신화 없는 영구 저장 금지). 앱은 카카오 값을 저장하지 않는다.
   - 국립중앙도서관 ISBN 서지(NL_KEY): 앱이 저장하는 책 정보(/book). 카카오가 없거나 실패할 때 제목 찾기도 대신
   키는 Worker 비밀값으로만 두고 앱에는 내보내지 않는다. */
const NL = 'https://www.nl.go.kr/seoji/SearchApi.do';
const KAKAO = 'https://dapi.kakao.com/v3/search/book';
const DAY = 86400;
const IMG_HOST = /(^|\.)(kakaocdn\.net|daumcdn\.net|nl\.go\.kr)$/;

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
    publisher: clean(d.PUBLISHER).split(/\s*:\s*/)[0].replace(/^\((주|株|유)\)\s*|\s*\((주|株|유)\)$/g, ''),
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

async function kakao(env, params) {
  if (!env.KAKAO_KEY) return null;
  const u = new URL(KAKAO);
  u.search = new URLSearchParams(params);
  try {
    const r = await fetch(u, { headers: { authorization: `KakaoAK ${env.KAKAO_KEY}` } });
    if (!r.ok) return null;
    const j = await r.json();
    return Array.isArray(j.documents) ? j.documents : null;
  } catch { return null; }
}
const k13 = (d) => (String(d.isbn || '').split(/\s+/).find((x) => x.length === 13) || isbn13(String(d.isbn || '').split(/\s+/)[0]));
function fromKakao(d) {
  const isbn = k13(d);
  return {
    isbn,
    title: clean(d.title),
    author: (d.authors || []).slice(0, 3).map(clean).join(', '),
    translator: (d.translators || []).slice(0, 2).map(clean).join(', '),
    publisher: clean(d.publisher),
    pages: null,
    form: '종이책',
    cover: d.thumbnail ? `/api/cover?isbn=${isbn}` : '',
    year: String(d.datetime || '').slice(0, 4),
  };
}
const kakaoIsbn = async (env, isbn) => (await kakao(env, { query: isbn, target: 'isbn', size: '1' }))?.find((d) => k13(d) === isbn) || null;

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

  if (p === '/ping') return json({ ok: true, key: !!env.NL_KEY, kakao: !!env.KAKAO_KEY });

  if (p === '/book') {
    const isbn = isbn13(url.searchParams.get('isbn'));
    if (!/^(97[89])?\d{9}[\dX]$/.test(isbn)) return json({ error: 'isbn' }, 400);
    const [d, k] = await Promise.all([findIsbn(env, isbn).catch(() => null), kakaoIsbn(env, isbn)]);
    // 앱이 저장하는 책 정보는 국립중앙도서관 값만 쓴다. 카카오는 표지가 있는지만 본다(표지는 볼 때마다 불러옴)
    const cover = k?.thumbnail || d?.TITLE_URL ? `/api/cover?isbn=${isbn}` : '';
    return json({ book: d ? { ...toBook(d), cover } : null, cover }, 200, DAY);
  }

  if (p === '/search') {
    const q = clean(url.searchParams.get('q')).slice(0, 60);
    if (q.length < 2) return json({ error: 'q' }, 400);
    const ks = await kakao(env, { query: q, target: 'title', size: '20' });
    if (ks) {
      const seen = new Set();
      // 책이 아닌 것(DVD·CD 등, 97로 시작하지 않는 번호)은 뺀다
      const books = ks.map(fromKakao).filter((b) => b.title && /^97[89]\d{10}$/.test(b.isbn) && !/DVD|CD|오디오북/.test(b.title) && !seen.has(b.isbn) && seen.add(b.isbn));
      return json({ total: books.length, books }, 200, DAY);
    }
    const { total, docs } = await nl(env, { title: q, page_size: '100' });
    return json({ total, books: search(q, docs) }, 200, DAY);
  }

  // 표지 그림: 앱이 표지에서 책등 색을 뽑을 수 있게 같은 주소로 내려 준다(ISBN으로만 받고, 표지 그림 주소도 정해진 곳만)
  if (p === '/cover') {
    const isbn = isbn13(url.searchParams.get('isbn'));
    if (!/^\d{10,13}X?$/.test(isbn)) return json({ error: 'isbn' }, 400);
    const k = await kakaoIsbn(env, isbn);
    let raw = k?.thumbnail;
    if (!raw) raw = (await findIsbn(env, isbn).catch(() => null))?.TITLE_URL;
    let src;
    try { src = raw && new URL(raw, 'https://www.nl.go.kr'); } catch {}
    if (!src || src.protocol !== 'https:' && src.protocol !== 'http:' || !IMG_HOST.test(src.hostname)) return new Response(null, { status: 404 });
    const r = await fetch(src.href, { cf: { cacheTtl: DAY, cacheEverything: true } });
    const type = r.headers.get('content-type') || '';
    if (!r.ok || !type.startsWith('image/')) return new Response(null, { status: 404 });
    return new Response(r.body, { headers: { 'content-type': type, 'cache-control': `public, max-age=${DAY}` } });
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
