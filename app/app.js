/* 싹다새겨: 읽은 책과 떠오른 생각을 내 말로 새기고, 7일·30일 뒤 다시 꺼내 더 깊이 새기는 앱.
   기록은 이 폰(IndexedDB)에만 저장한다. 서버에는 책 찾기와 알림 구독만 간다.
   화면은 인쇄물처럼: 내 문장이 색종이를 채우고(paper.js), 책장은 화면 높이만 한 책등이 선다(shelf.js). */
import { DB } from './db.js';
import { dress, thumb, CLOTH } from './books.js';
import { Sheet, wrap, width } from './paper.js';
import { World } from './shelf.js';
import { QS, ORDER } from './questions.js';

const VERSION = '0.6.2';

/* ── 작은 도구 ── */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem('sg.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { localStorage.setItem('sg.' + k, JSON.stringify(v)); },
  del(k) { localStorage.removeItem('sg.' + k); },
};
// '첫 생각' 화면은 처음 연 한 번만. 전에 앱을 시작한 폰은 이미 본 것으로 친다
const BOOT = Date.now();
if (store.get('intro') && store.get('first') == null) store.set('first', store.get('intro'));
const pad2 = (n) => String(n).padStart(2, '0');
const dk = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const addDays = (t, n) => { const d = new Date(t); d.setDate(d.getDate() + n); return dk(d); };
const md = (t) => { const d = new Date(t); return `${d.getMonth() + 1}월 ${d.getDate()}일`; };
const daysAgo = (t) => Math.round((new Date(dk() + 'T00:00') - new Date(dk(new Date(t)) + 'T00:00')) / 864e5);
const since = (t) => { const n = daysAgo(t); return n < 1 ? '오늘' : n === 7 ? '일주일 전' : `${n}일 전`; };
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const inOut = (x) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2);
const icon = (id) => `<svg><use href="#i-${id}"/></svg>`;
const buzz = (p) => { try { navigator.userActivation?.hasBeenActive && navigator.vibrate?.(p); } catch {} };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const app = $('#app'), view = $('#view'), idx = $('#idx');
let toastT;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2400);
}
const anim = (ms, step, ease = inOut) => new Promise((ok) => {
  let t0;
  const go = (t) => { t0 ??= t; const k = clamp((t - t0) / (calm ? 1 : ms)); step(ease(k), k); if (k < 1) requestAnimationFrame(go); else ok(); };
  requestAnimationFrame(go);
});
// 화면 넘기기는 한 번에 하나씩. 그동안은 눌러도 반응하지 않는다
let turns = 0, line = Promise.resolve();
const busy = () => turns > 0;
function inTurn(fn) {
  turns++; app.classList.add('busy');
  line = line.then(fn).catch((e) => { console.error(e); view.classList.add('on'); }).then(() => { if (!--turns) app.classList.remove('busy'); });
  return line;
}

/* ── 테마와 글자 크기 ── */
const darkMq = matchMedia('(prefers-color-scheme: dark)');
let GROUND = '#efe8dd', GROUND_INK = '#2a1c15';
function applyLook() {
  const t = store.get('theme', 'system');
  const dark = t === 'dark' || (t === 'system' && darkMq.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.size = store.get('size', 'm');
  [GROUND, GROUND_INK] = dark ? ['#211c19', '#f3e8d8'] : ['#efe8dd', '#2a1c15'];
  $('meta[name="theme-color"]').content = GROUND;
  W?.dark(dark);
}
darkMq.addEventListener('change', () => { applyLook(); route(); });

/* ── 기록 묶음 ── */
let D = { books: [], cards: [], byId: new Map() };
async function load() {
  const [books, cards] = await Promise.all([DB.all('books'), DB.all('cards')]);
  cards.sort((a, b) => b.createdAt - a.createdAt);
  books.sort((a, b) => b.createdAt - a.createdAt);
  return { books, cards, byId: new Map(books.map((b) => [b.id, b])) };
}
const SOURCES = [['none', '없음'], ['book', '책'], ['person', '사람·대화'], ['event', '겪은 일']];
const STATUS = [['reading', '읽는 중'], ['done', '다 읽음'], ['want', '읽고 싶음']];
const SORTS = [['done', '다 읽은 순'], ['title', '제목 순'], ['many', '생각 많은 순']];
const lineNames = (type) => (type === 'book' ? ['뜻', '내 삶에선', '오늘 해 볼 한 가지'] : ['어떤 장면이었나', '내 생각은', '해 볼 한 가지']);
function srcLabel(s = {}, page = true) {
  if (s.type === 'book') return (D.byId.get(s.bookId)?.title || s.title || '책 문장') + (page && s.page ? ` · ${s.page}쪽` : '');
  if (s.type === 'person') return '대화' + (s.who ? ` · ${s.who}` : '');
  if (s.type === 'event') return '겪은 일';
  return '내 생각';
}
const mine = (c) => (c.form === 'three' ? (c.lines || []).filter((l) => l.trim()).join('\n') : (c.text || '').trim());
const homeOf = (c) => (D.byId.has(c.source?.bookId) ? c.source.bookId : 'me'); // 꽂혀 있는 책. 책이 없는 생각은 '내 생각' 책에
const countBy = () => D.cards.reduce((m, c) => m.set(homeOf(c), (m.get(homeOf(c)) || 0) + 1), new Map());
const seg = (name, cur, opts) => `<div class="seg" role="radiogroup">${opts.map(([v, l]) => `<button type="button" role="radio" aria-checked="${v === cur}" class="${v === cur ? 'on' : ''}" data-${name}="${v}">${l}</button>`).join('')}</div>`;

/* ── 새긴 깊이: 처음 1, 7일 뒤 2, 30일 뒤 3 ── */
const DEPTH = [0, 0.34, 0.66, 1];
const level = (c) => 1 + Math.min(2, (c.deep || []).length);
function nextDay(c) {
  if (!mine(c) || level(c) > 2) return null;
  if (level(c) === 1) return c.r7 || addDays(c.createdAt, 7);
  const a = c.r30 || addDays(c.createdAt, 30), b = addDays(c.deep[0], 7); // 늦게 꺼냈으면 이레는 쉬었다가
  return a > b ? a : b;
}
const due = (c) => { const n = nextDay(c); return !!n && n <= dk(); };
const dots = (c) => { const n = level(c); return `<em class="dp" aria-label="깊이 ${n}">${[1, 2, 3].map((i) => (i <= n ? '●' : '<i>●</i>')).join('')}</em>`; };

/* ── 하루 질문: 다시 꺼낼 생각이 없는 날, 미리 써 둔 목록에서 하나(AI·서버 없음) ──
   날은 새벽 4시에 바뀐다(야간 근무 중 자정에 질문이 바뀌지 않게). 갈래를 번갈아 돌고,
   넘기거나 바꾼 질문은 한 바퀴 뒤에 다시 오고, 답한 질문은 1년 동안 다시 묻지 않는다. */
const qDay = (t = Date.now()) => dk(new Date(t - 4 * 36e5));
const qText = (p) => QS[ORDER[p % ORDER.length]];
// 줄 바꿈: 한 글자 낱말은 뒷말에, 때·적·중·것·수 같은 말은 앞말에 붙여 한 줄에 둔다. 붙인 덩이가 줄보다 길면 다시 뗀다
const BACK = new Set([...'때적중게것건수뒤날둔']), bare = (x) => x.replace(/[?.,!]/g, '');
function glue(t, fs, W0) {
  const w = t.split(' '), U = [[w[0]]];
  for (let i = 1; i < w.length; i++) { const b = w[i], a = w[i - 1]; if ((BACK.has(b[0]) && bare(b).length <= 2) || (bare(a).length === 1 && !BACK.has(a[0]))) U.at(-1).push(b); else U.push([b]); }
  return U.map((u) => (width(u.join(' '), fs) > W0 ? u.join(' ') : u.join('\u00a0'))).join(' ');
}
// 12월 25일 문구를 고친 질문: 옛 문구로 답한 것도 답한 질문으로 친다
const RENAMED = {
  '오늘 마음에 걸린 장면은?': '오늘 마음에 남은 장면은?',
  '오늘 내가 한 말 중에 다시 하고 싶은 말은?': '오늘 내가 한 말 중에 잘했다 싶은 말은?',
  '요즘 누군가에게 배우고 싶어진 점이 있나요?': '요즘 본받고 싶은 사람이 있나요?',
  '내가 먼저 건네고 싶은 말이 있나요?': '누군가에게 먼저 건네고 싶은 말이 있나요?',
  '누군가 나를 한 줄로 말한다면 뭐라고 할까요?': '누군가 나를 한 줄로 소개한다면 뭐라고 할까요?',
  '요즘 일에서 가장 신경 쓰이는 건?': '요즘 일에서 가장 마음 쓰는 건?',
  '요즘 미루고 있는 일이 있나요?': '미뤄 둔 일 중에 먼저 해 보고 싶은 건?',
  '걱정하는 일 중에 내가 할 수 있는 건?': '요즘 걱정되는 일에서 내가 해 볼 수 있는 건?',
  '요즘 나에게 너그러웠나요?': '요즘 나에게 해 주고 싶은 말은?',
  '요즘 새로 생긴 작은 바람은?': '요즘 새로 생긴 작은 소망은?'
};
function qPick(p) {
  const asked = new Set(D.cards.filter((c) => c.q && Date.now() - c.createdAt < 365 * 864e5).map((c) => RENAMED[c.q] || c.q));
  for (let i = 0; i < ORDER.length; i++) if (!asked.has(qText(p + i))) return p + i;
  return p;
}
function qCard() {
  if (D.cards.some(due) || (!D.cards.length && !((store.get('first') || Infinity) < BOOT))) return null; // 처음 연 날 빈 폰엔 '첫 생각'부터
  const day = qDay(); let s = store.get('q');
  if (s?.day !== day) {
    s = { day, p: qPick(s ? s.p + 1 : 0), swap: 0, st: 'open' }; store.set('q', s);
  }
  return s.st === 'open' ? { id: 'q', isQ: true, text: qText(s.p), createdAt: Date.now() } : null;
}

/* ── 책의 생김새: 책마다 늘 같은 종이색과 표지 ── */
const HEX = /^#[0-9A-F]{6}$/i;
const looks = new Map();
function look(b, n = 0) {
  if (!b) return look.me ||= dress({ id: 'me', t: '내 생각', a: '', cloth: 'cream', lay: 0, art: 0 });
  const key = [b.id, b.title, b.author, b.color, b.cover].join('|');
  let v = looks.get(key);
  if (!v) looks.set(key, v = dress({ id: b.id, t: b.title || '책', a: b.author || '', hex: HEX.test(b.color) ? b.color : '', cv: b.cover || '' }));
  v.n = n; return v;
}
function paperOf(s = {}) {
  if (s.type === 'book') { const b = D.byId.get(s.bookId); return b ? look(b).c : s.title ? look({ id: 'gone', title: s.title }).c : CLOTH.cream; }
  return CLOTH[{ person: 'sage', event: 'sky' }[s.type] || 'cream'];
}
const cover = (b, cls = '') => { const c = look(b).c; return `<span class="cv ${cls}" aria-hidden="true" style="background:${c[0]};color:${c[1]}">${b.cover ? `<img src="${esc(b.cover)}" alt="" loading="lazy">` : esc([...(b.title || '책').trim()][0] || '책')}</span>`; };

/* ── 화면 이동: 뒤로 가기는 앱을 닫지 않고 앞 화면(또는 열린 시트)부터 닫는다 ── */
const TABS = ['', 'shelf', 'thoughts', 'review'];
function parse() {
  const h = location.hash.replace(/^#\/?/, '');
  const [path, qs] = h.split('?');
  const parts = path.split('/').filter(Boolean);
  return { name: parts[0] || '', arg: parts[1], q: new URLSearchParams(qs || '') };
}
// 기록마다 오늘 화면에서 몇 칸 위인지(lvl)를 적어 둔다. 오늘(lvl 0)에서만 뒤로 가기가 앱을 닫는다.
const lvl = () => history.state?.lvl || 0;
function push(hash) { history.pushState({ lvl: lvl() + 1 }, '', hash); route(); }
function replace(hash) { history.replaceState({ lvl: lvl() }, '', hash); route(); }
function home() { if (lvl() > 0) history.go(-lvl()); else replace('#/'); }
function back(fallback) { if (lvl() > 0) history.back(); else replace(fallback || '#/'); }
// 시트에서 다른 화면으로 갈 때: 시트 자리를 새 화면으로 바꿔 끼운다(뒤로 가면 시트를 연 화면)
const fromSheet = (hash) => replace(hash);
// 확인 시트에서 지운 뒤: 시트와 그 시트를 연 화면을 함께 닫는다
function leave(fallback) { if (lvl() >= 2) history.go(-2); else { history.replaceState({ lvl: 0 }, '', fallback); route(); } }
// 새긴 뒤: 쓰기 화면까지 온 길을 접고 책장 한 칸만 남긴다(뒤로 가면 오늘)
async function landOnShelf(bookId) {
  into = bookId;
  if (lvl() > 1) { quiet = true; const done = new Promise((ok) => addEventListener('popstate', ok, { once: true })); history.go(1 - lvl()); await done; quiet = false; }
  if (!lvl()) { history.replaceState({ lvl: 0 }, '', '#/'); history.pushState({ lvl: 1 }, '', '#/shelf'); } else history.replaceState({ lvl: 1 }, '', '#/shelf');
  route();
}
let shown = null, into = null, quiet = false, goingBack = false;
addEventListener('popstate', () => {
  if (quiet) return;
  if (scan && !history.state?.scan) stopScan();
  // 같은 화면에서 시트만 닫힌 경우에는 화면을 다시 그리지 않는다
  if (location.hash === shown) syncSheet(); else { goingBack = true; route(); }
});
document.addEventListener('click', (e) => {
  const tab = e.target.closest('#idx a');
  if (tab) {
    e.preventDefault(); if (busy()) return;
    const target = tab.getAttribute('href');
    if (parse().name === tab.dataset.tab) { if (!tab.dataset.tab && di) { di = 0; route(); } return; }
    // 표끼리는 바꿔 끼우고, 오늘로는 뒤로 돌아간다
    if (target === '#/') home(); else if (lvl() === 0) push(target); else replace(target);
    return;
  }
  const go = e.target.closest('[data-push]');
  if (go) { e.preventDefault(); if (!busy()) push(go.dataset.push || go.getAttribute('href')); return; }
  const b = e.target.closest('[data-back]');
  if (b) { back(b.dataset.back); return; }
  if (e.target.closest('[data-close]')) closeSheet();
});
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !busy() && lvl() > 0) history.back(); });

/* ── 무대: 종이 두 장을 번갈아 쓰고, 그 아래에 책장이 있다 ── */
const IX = 38; // 오른쪽 찾아보기 표 너비
let W = null, worldUp = null, papers, cur = null, w = 0, h = 0, top = 0, foot = 0, stage = null, dpr = Math.min(devicePixelRatio || 1, 2);
const vis = (s, on, z) => { s.cv.style.visibility = on ? 'visible' : 'hidden'; if (z) s.cv.style.zIndex = z; };
const tint = (p) => { app.style.setProperty('--p', p.paper); app.style.setProperty('--i', p.ink || GROUND_INK); };
function lay(s, spec) {
  Object.assign(s, { k: spec.k ?? 1, to: spec.to ?? 1, draft: spec.draft ?? 0, pd: 0, flash: 0, turn: 0, la: -2.25, spec });
  s.set({ w, h, blocks: [], dots: [], pad: null, ...spec });
}
const plain = () => ({ paper: GROUND, ink: GROUND_INK });
// 종이 넘기기. spec이 없으면 종이를 걷어 책장이 드러난다
async function flip(spec, dir = 1) {
  const from = cur;
  if (!spec) { if (!from) return; vis(from, 1, 4); await anim(780, (k) => { from.turn = k; from.draw(); }); vis(from, 0); cur = null; return; }
  const to = from === papers[0] ? papers[1] : papers[0];
  lay(to, spec);
  if (from && dir > 0) { vis(to, 1, 3); vis(from, 1, 4); tint(spec); await anim(780, (k) => { from.turn = k; from.draw(); }); vis(from, 0); }
  else { to.turn = 1; to.draw(); vis(to, 1, 4); await anim(780, (k) => { to.turn = 1 - k; to.draw(); }); tint(spec); if (from) vis(from, 0); }
  cur = to;
}
// 종이가 펼친 책의 오른쪽 장에서 커지거나(on) 그 안으로 들어간다
async function morph(on, [x, y, a, c]) {
  const small = `translate(${x}px,${y}px) scale(${a / w},${c / h})`, frames = [{ transform: small, opacity: 0 }, { transform: small, opacity: 1, offset: 0.22 }, { transform: 'none', opacity: 1 }];
  const an = cur.cv.animate(on ? frames : [...frames].reverse().map((f) => (f.offset ? { ...f, offset: 0.78 } : f)), { duration: calm ? 10 : 560, easing: 'cubic-bezier(.45,.05,.25,1)', fill: 'both' });
  await an.finished; if (!on) vis(cur, 0); an.cancel();
}
// 손끝을 따라 빛이 움직여 새겨진 깊이가 드러난다
let lightTo = -2.25, lightRaf = 0;
const glide = () => { lightRaf = 0; if (!cur || busy()) return; const d = lightTo - cur.la; if (Math.abs(d) < 0.004) return; cur.la += d * 0.14; cur.draw(); lightRaf = requestAnimationFrame(glide); };
app.addEventListener('pointermove', (e) => { if (!cur || busy()) return; const r = app.getBoundingClientRect(); lightTo = -2.25 + ((e.clientX - r.left) / w - 0.5) * 1.5 + ((e.clientY - r.top) / h - 0.5) * 0.5; lightRaf ||= requestAnimationFrame(glide); }, { passive: true });
// 캔버스에 쓸 글자의 글꼴 조각을 먼저 받는다
const fonts = (text) => Promise.race([document.fonts.load('800 20px "Pretendard Variable"', text).catch(() => {}), wait(2500)]);
const worldReady = () => worldUp ||= World($('#world'), { tap: () => buzz(10) }).then((x) => { W = window.W = x; W.wake = wake; if (calm) W.wind = 0; W.dark(document.documentElement.dataset.theme === 'dark'); W.size(w, h, dpr); }).catch(() => { W = null; });
let raf = 0, last = 0, rolling = false, hot = 0, slow = [];
function loop(t) {
  raf = 0; if (!rolling || document.hidden) return;
  raf = requestAnimationFrame(loop);
  const dt = (t - last) / 1000;
  if (!W.busy && !hot && dt < 0.03) return; // 가만히 있을 때는 천천히
  last = t; hot = Math.max(0, hot - 1); W.frame(Math.min(dt, 0.05));
  // 느린 폰에서는 해상도를 조금 낮춘다
  if (slow && dt < 0.5 && slow.push(dt) > 45) { const m = slow.sort((a, b) => a - b)[22]; if (m > 0.026 && W.busy && dpr > 1.2) { dpr = Math.max(1.2, dpr - 0.4); W.size(w, h, dpr); } slow = dpr > 1.2 ? [] : null; }
}
function wake() { hot = 12; if (rolling && !raf) { last = performance.now(); raf = requestAnimationFrame(loop); } }
function roll(on) { rolling = on && !!W; $('#world').classList.toggle('on', rolling); if (rolling) wake(); }
document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
function measure() {
  w = app.clientWidth; h = app.clientHeight;
  const cs = getComputedStyle($('#safe')); top = parseFloat(cs.paddingTop) || 0; foot = parseFloat(cs.paddingBottom) || 0;
  for (const c of $$('canvas.st')) c.style.height = h + 'px';
}
let sizeT;
new ResizeObserver(() => {
  $('#write-in')?.fit?.();
  if (!w || document.activeElement?.matches('input,textarea') || (Math.abs(app.clientWidth - w) < 2 && Math.abs(app.clientHeight - h) < 2)) return;
  clearTimeout(sizeT); sizeT = setTimeout(() => { measure(); W?.size(w, h, dpr); if (W?.hero.it) W.pose(W.hero.it); route(); }, 120);
}).observe(app);
visualViewport?.addEventListener('resize', () => $('#write-in')?.fit?.());

/* ── 화면 그리기 ── */
let asked = 0, drawn = 0;
function route() { asked++; return inTurn(async () => { if (drawn !== asked) { drawn = asked; await paint(); } }); }
async function paint() {
  D = await load();
  const r = store.get('intro') ? parse() : { name: 'intro', q: new URLSearchParams() };
  const make = SCENES[r.name];
  if (!make) { history.replaceState({ lvl: lvl() }, '', '#/'); return paint(); }
  const s = make(r);
  if (typeof s === 'string') { history.replaceState({ lvl: lvl() }, '', s); return paint(); } // 없는 기록이면 앞 화면으로
  const from = stage, hash = location.hash, same = from && shown === hash && from.name === r.name, dir = goingBack || (TABS.includes(r.name) && TABS.includes(from?.name) && TABS.indexOf(r.name) < TABS.indexOf(from.name)) ? -1 : 1;
  goingBack = false; s.name = r.name; stage = s; shown = hash; const landing = into; into = null;
  const put = () => { view.className = 'scr' + (s.onp ? ' onp' : ''); view.innerHTML = s.html(); s.bind?.(); };
  if (same) { // 같은 화면에서 내용만 바뀜
    if (s.spec) { await fonts(s.words || ''); lay(cur, s.spec); tint(s.spec); } else await s.world(true);
    put(); view.classList.add('on'); mark(s); await s.after?.(true); syncSheet(); return;
  }
  const tuck = landing && cur && !s.spec;
  view.classList.remove('on'); if (tuck) { idx.classList.add('off'); $('#edge').classList.add('off'); } else mark(s);
  if (from) await wait(120);
  if (s.spec) {
    await fonts(s.words || '');
    if (!from) { cur = papers[0]; lay(cur, s.spec); tint(s.spec); vis(cur, 1, 3); if (s.enter) await s.enter(); }
    else if (s.name === 'write' && from.name === 'book' && W?.hero.it && !cur) { // 책을 펼쳐 그 종이가 화면이 된다
      let grow; cur = papers[0]; lay(cur, s.spec); vis(cur, 0);
      await W.open(() => { vis(cur, 1, 4); tint(s.spec); grow = morph(true, W.pageRect()); }); await grow; W.drop();
    } else await flip(s.spec, dir);
    roll(false); put();
  } else {
    await worldReady(); await fonts(s.words || '');
    if (W && landing) { if (!W.rows || !W.find(landing)) await W.set(rows()); } else await s.world(false);
    put();
    if (cur && landing && W) { // 종이가 책 안으로 들어가고, 책이 덮여 책장에 꽂힌다
      roll(true); shelfDom(); lane(at(landing)); W.frame(0.001); W.hold(W.find(landing)); W.frame(0.001);
      await morph(false, W.pageRect()); cur = null; await W.close(); mark(s); W.grow = W.find(landing); await s.world(false); put();
    } else if (cur || !from) { s.pose?.(); roll(true); W?.frame(0.001); await flip(null); } else { roll(true); await s.move?.(); }
  }
  if (tuck) mark(s);
  view.classList.add('on'); await s.after?.(false);
  if (location.hash === hash) syncSheet();
  worldReady(); // 책장은 첫 화면이 뜬 뒤에 미리 준비한다
}
function mark(s) {
  idx.classList.toggle('off', !TABS.includes(s.name)); $('#edge').classList.toggle('off', s.name !== 'shelf');
  $$('a', idx).forEach((a) => { const on = a.dataset.tab === s.name; a.setAttribute('aria-current', on ? 'page' : 'false'); a.style.background = on ? (s.name ? 'var(--g)' : s.spec.paper) : ''; a.style.color = on && !s.name ? s.spec.ink : ''; });
}

/* ── 포스터 짜기: 자리에 꽉 차는 가장 큰 글자. 아주 긴 글은 자르고 '더 보기'로 ── */
function setType(parts, W0, H, max, min = 19) {
  const extra = parts.reduce((s, p) => s + (p.label ? 26 : 0), 0) + (parts.length - 1) * 16;
  for (let fs = Math.round(max); ; fs--) {
    const lh = Math.round(fs * 1.24);
    if (fs > 32 && parts.some((p) => p.text.split(/\s+/).some((x) => width(x, fs) > W0))) continue;
    const L = parts.map((p) => wrap(p.text, fs, W0)), room = Math.max(1, Math.floor((H - extra) / lh));
    let over = L.reduce((s, x) => s + x.length, 0) - room;
    if (over > 0 && fs > min) continue;
    const cut = over > 0;
    for (let i = L.length - 1; over > 0 && i >= 0; i--) { const n = Math.min(over, L[i].length - (i ? 0 : 1)); L[i].length -= n; over -= n; }
    if (cut) { const l = L.findLast((x) => x.length); l[l.length - 1] = l.at(-1).slice(0, -1) + '…'; }
    let y = 0; const rowsOut = [];
    parts.forEach((p, i) => { if (!L[i].length) return; const ly = y; if (p.label) y += 26; rowsOut.push({ label: p.label, ly, L: L[i], y }); y += L[i].length * lh + 16; });
    return { fs, lh, rows: rowsOut, cut };
  }
}
const quoted = (t) => `“${t.trim()}”`;
const partsOf = (c) => (!mine(c) ? [{ text: quoted(c.source?.quote || '…') }] : c.form === 'three' ? c.lines.map((l, i) => ({ label: lineNames(c.source?.type)[i], text: l.trim() })).filter((p) => p.text) : [{ text: mine(c) }]);
const padAt = (ix = 0) => ({ x: (w - ix) / 2, y: h - foot - Math.max(118, h * 0.15), r: Math.min(46, h * 0.056) });
const padBox = (p) => `left:${p.x}px;top:${p.y}px`;
const under = (p) => `top:${p.y + p.r + 14}px`;
const maxType = () => Math.min(70, w * 0.17);
// 질문 종이: 잉크 없이 종이에 눌린 자국으로만
function qPoster(c, ix, fresh) {
  const dark = document.documentElement.dataset.theme === 'dark', paper = dark ? '#3a302a' : '#e8dfd1', dent = dark ? '#75645a' : '#d3c5b0', p = padAt(ix), y0 = top + 124;
  const W0 = w - ix - 50, H = p.y - p.r - 40 - y0; let t;
  const fit = (top) => { for (let fs = top; ; fs--) { const r = setType([{ text: glue(c.text, fs, W0) }], W0, H, fs); if (r.fs >= fs || fs <= 19) return r; } };
  // 짧은 낱말 하나가 한 줄을 차지하면 조금(0.82배까지) 줄여 뜻대로 끊기게
  const lone = (r) => r.rows[0].L.length > 1 && r.rows[0].L.some((l) => !/\s/.test(l) && bare(l).length <= 2), max = Math.round(maxType());
  t = fit(max); if (lone(t)) for (let f = t.fs - 1; f >= Math.ceil(max * 0.82); f--) { const n = fit(f); if (!lone(n)) { t = n; break; } }
  return { y0, t, p, spec: { paper, ink: GROUND_INK, k: fresh ? 0 : 1, to: 0.7, blocks: t.rows.map((r) => ({ L: r.L, fs: t.fs, lh: t.lh, x: 25, y: y0 + r.y, ink: dent, base: fresh ? 0 : 0.7, live: true })) } };
}
function poster(c, ix, first) {
  if (c.isQ) return qPoster(c, ix, first);
  const p = padAt(ix), now = due(c), yet = !mine(c), [paper, ink] = paperOf(c.source), n = level(c), live = now || first;
  const quote = !yet && c.source?.type === 'book' && c.source.quote, y0 = top + 124 + (quote ? 48 : 0);
  const t = setType(partsOf(c), w - ix - (ix ? 50 : 52), (now ? p.y - p.r - 30 : h - foot - 96) - y0, maxType());
  return { y0, quote, now, yet, t, p, spec: { paper, ink, pad: now ? p : null, k: live ? 0 : 1, to: first ? DEPTH[n] : DEPTH[Math.min(3, n + 1)],
    blocks: t.rows.map((r) => ({ L: r.L, fs: t.fs, lh: t.lh, x: 25, y: y0 + r.y, ink, base: first ? 0 : yet ? 0.2 : DEPTH[n], live })),
    dots: yet ? [] : [1, 2, 3].map((i) => ({ x: 32 + (i - 1) * 18, y: top + 93, r: 5.5, ink: i <= n ? ink : paper, base: i <= n ? 1 : 0.42 })) } };
}
function posterHtml(c, o, inner) {
  if (c.isQ) return `<div class="hd"><b>오늘의 질문</b><span>${md(Date.now())} · 답은 한 줄이면 돼요</span></div><p class="big">${esc(c.text)}</p>
    <div class="qa" role="button" tabindex="0" aria-label="이 질문에 답하기" style="top:${top + 100}px;height:${o.p.y - top - 100}px"></div><p class="hint" style="top:${o.p.y - 12}px">눌러서 내 말로 답해요</p>
    <div class="ft">${store.get('q')?.swap ? '<span></span>' : '<button class="lk" type="button" id="qs">다른 질문</button>'}<button class="lk" type="button" id="qx">오늘은 넘기기</button></div>`;
  const nx = nextDay(c), more = c.adds?.length ? `덧쓴 글 ${c.adds.length}` : '더 보기';
  return `<div class="hd${inner ? ' in' : ''}"><b${c.q ? ' class="qh"' : ''}>${esc(c.q || srcLabel(c.source))}</b><span>${o.now ? `${since(c.createdAt)} 새긴 생각` : c.q ? `${md(c.createdAt)} 질문에 새긴 답` : o.yet ? `${md(c.createdAt)}에 담은 문장` : `${md(c.createdAt)}에 새김`}</span></div>
    ${o.quote ? `<p class="qt" style="top:${top + 112}px">${esc(quoted(o.quote))}</p>` : ''}<p class="big">${esc(mine(c) || c.source?.quote)}</p>
    ${o.t.rows.map((r) => (r.label ? `<span class="pl" style="top:${o.y0 + r.ly}px">${r.label}</span>` : '')).join('')}
    ${o.now ? `<button class="pad" type="button" style="${padBox(o.p)}" aria-label="꾹 눌러 더 깊이 새기기"></button><p class="hint${inner ? ' in' : ''}" style="${under(o.p)}">꾹 누르는 동안 더 깊이 새겨져요</p>`
      : `<div class="ft${inner ? ' in' : ''}">${o.yet ? `<button class="lk" type="button" data-push="#/write/${c.id}">내 말로 새기기</button>` : `<span>${nx ? `${md(nx + 'T00:00')}에 다시 꺼내 드려요` : '세 번 꺼내 다 새긴 생각이에요'}</span>`}<button class="lk" type="button" data-more>${more}</button></div>`}`;
}

/* ── 꾹 누르는 동안만 새겨진다. 떼면 멈추고, 다시 누르면 이어진다 ── */
function holder(btn, { start, hint, done }) {
  let on = false, k = 0, t0 = 0, fin = false, n = 0;
  const T = () => clamp(cur.n * 78, 1500, 4600);
  const step = (t) => {
    if (fin || !cur || !btn.isConnected || !btn.closest('.on')) return;
    const dt = Math.min(50, t - t0); t0 = t;
    if (on) k = Math.min(1, k + dt / T());
    cur.pd += ((on ? 1 : 0) - cur.pd) * 0.25; cur.k = k; cur.la = -2.25 + 0.35 * Math.sin(k * 7);
    const m = Math.floor(k * cur.n); if (on && m !== n) { n = m; buzz(7); }
    cur.draw(); hint.textContent = on ? '새기는 중' : k < 0.05 ? '떼지 말고 꾹 눌러 주세요' : '이어서 꾹 눌러 주세요';
    if (k >= 1) {
      fin = true; buzz([18, 40, 26]); const s = cur;
      inTurn(async () => { await anim(620, (q) => { s.pd = 1 - q; s.flash = Math.sin(q * Math.PI); s.la = -2.25 + Math.sin(q * Math.PI) * 1.1; s.draw(); }); await done(); });
    } else if (on || cur.pd > 0.01) requestAnimationFrame(step); else cur.pd = 0;
  };
  const go = () => { if (on || fin || busy() || start?.() === false) return; on = true; buzz(12); t0 = performance.now(); requestAnimationFrame(step); };
  const stop = () => { on = false; };
  let touched = 0;
  btn.onpointerdown = (e) => { touched = Date.now(); try { btn.setPointerCapture(e.pointerId); } catch {} go(); };
  btn.onpointerup = btn.onpointercancel = stop; btn.oncontextmenu = (e) => e.preventDefault();
  btn.onkeydown = (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); go(); } }; btn.onkeyup = stop;
  btn.onclick = () => { if (Date.now() - touched > 9e3) go(); }; // 화면 낭독기로 누르면 저절로 끝까지
}

/* ── 오늘: 다시 꺼낼 생각부터. 옆으로 넘기면 지난 생각 ── */
let deck = [], di = 0, entered = false;
const GEAR = `<button class="tr" type="button" data-push="#/settings" aria-label="설정">${icon('gear')}</button>`;
function deckScene(inner, first) {
  const ix = inner ? 0 : IX;
  let o = poster(deck[di], ix, first);
  const s = { onp: true, spec: o.spec, words: deck.slice(0, 40).map((c) => partsOf(c).map((p) => p.text).join('')).join(''),
    html: () => (inner ? `<button class="x" type="button" data-back="#/thoughts" aria-label="뒤로">${icon('back')}</button><button class="tr" type="button" data-more aria-label="더 보기">${icon('dots')}</button>` : GEAR) + posterHtml(deck[di], o, inner),
    bind() {
      const c = deck[di]; if (c.isQ) return qBind(s);
      $$('[data-more]', view).forEach((b) => b.onclick = () => openSheet('more', { c, cut: o.t.cut }));
      const btn = $('.pad', view); if (!btn) return;
      const hint = $('.hint', view);
      holder(btn, { hint, done: async () => {
        c.deep = [...(c.deep || []), Date.now()]; await DB.put('cards', c);
        lay(cur, poster(c, ix).spec); hint.textContent = level(c) > 2 ? '가장 깊이 새겼어요' : '두 번째 깊이까지 새겼어요';
        await wait(900); push(`#/write/${c.id}?add=1`);
      } });
    },
    turn(i, fresh) { di = i; o = poster(deck[di], ix, fresh); s.spec = o.spec; return o.spec; }, inner };
  return s;
}
// 질문 종이: 누르면 답 쓰기, 다른 질문은 하루 한 번, 넘기면 아무것도 남지 않는다
function qBind(s) {
  const a = $('.qa', view), redraw = () => { view.innerHTML = s.html(); s.bind(); mark(s); view.classList.add('on'); };
  a.onclick = () => { if (!busy()) push('#/write?kind=free&q=1'); };
  a.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); a.click(); } };
  $('#qs', view)?.addEventListener('click', () => {
    if (busy()) return; const q = store.get('q'), p = qPick(q.p + 1); store.set('q', { ...q, p, swap: 1 }); deck[0] = { ...deck[0], text: qText(p) };
    inTurn(async () => { view.classList.remove('on'); buzz(8); await fonts(deck[0].text); await flip(s.turn(0, true), 1); await anim(1300, (k) => { cur.k = k; cur.la = -2.5 + 0.25 * k; cur.draw(); }, (x) => x); lay(cur, s.turn(0)); redraw(); });
  });
  $('#qx', view).onclick = () => {
    if (busy()) return; store.set('q', { ...store.get('q'), st: 'skip' }); deck.shift();
    if (!deck.length) return route(); // 생각이 없는 폰은 '첫 생각' 화면으로
    inTurn(async () => { view.classList.remove('on'); buzz(8); await flip(s.turn(0), 1); redraw(); toast('넘겼어요. 다음에 다른 질문을 드릴게요'); });
  };
}
function sceneToday() {
  const old = deck[di]?.id, keep = stage?.name === '' || goingBack;
  deck = [...D.cards].sort((a, b) => due(b) - due(a) || b.createdAt - a.createdAt);
  const qc = qCard(); if (qc) deck.unshift(qc);
  di = keep ? Math.max(0, deck.findIndex((c) => c.id === old)) : 0;
  if (!deck.length) return sceneFirst();
  const first = !entered && !stage; entered = true;
  const s = deckScene(false, first);
  if (first) s.enter = async () => {
    if (!calm) await anim(1500, (k) => { cur.k = k; cur.la = -2.6 + 0.35 * k; cur.draw(); }, (x) => x);
    lay(cur, s.turn(di));
    if (deck.length > 1 && !calm) s.after = async () => { await wait(300); await anim(900, (k) => { cur.turn = 0.19 * Math.sin(k * Math.PI); cur.draw(); }); }; // 넘길 수 있다는 걸 살짝 보여 줌
  };
  return s;
}
// 아직 새긴 생각이 없을 때: 첫 새기기를 손으로 겪어 보게
// 읽고, / 떠올리고, / 내 말로 새겨요: 뜻 단위로 세 줄, 셋째 줄이 한 줄에 들어가는 크기로
const MOTTO = '읽고,\n떠올리고,\n내 말로 새겨요', mottoType = (W0, max) => { let fs = Math.round(max); while (fs > 24 && width('내 말로 새겨요', fs) > W0) fs--; return fs; };
function sceneFirst() {
  store.get('first') ?? store.set('first', Date.now());
  const p = padAt(IX), [paper, ink] = CLOTH.brick, t = setType([{ text: MOTTO }], w - IX - 50, p.y - p.r - 30 - top - 124, mottoType(w - IX - 50, maxType()));
  return { onp: true, words: '읽고, 떠올리고, 내 말로 새겨요', spec: { paper, ink, pad: p, k: 0, to: 0.66, draft: 0.5, blocks: [{ L: t.rows[0].L, fs: t.fs, lh: t.lh, x: 25, y: top + 124, ink, base: 0, live: true }] },
    html: () => `${GEAR}<div class="hd"><b>첫 생각</b><span>책 문장이 없어도 괜찮아요</span></div><p class="big">읽고, 떠올리고, 내 말로 새겨요</p><button class="pad" type="button" style="${padBox(p)}" aria-label="꾹 눌러 새겨 보기"></button><p class="hint" style="${under(p)}">꾹 눌러 보세요</p>`,
    bind: () => holder($('.pad', view), { hint: $('.hint', view), done: async () => { await wait(300); push('#/write?kind=free'); } }) };
}
function sceneCard(r) {
  const c = D.cards.find((x) => x.id === r.arg);
  if (!c) return '#/thoughts';
  deck = D.cards; di = deck.indexOf(c);
  return deckScene(true);
}
{ // 손끝을 따라 종이가 넘어간다
  let x0 = null, y0 = 0, mv = 0, base = null, dir = 0, t0 = 0, from = 0;
  const end = () => {
    if (x0 === null) return; x0 = null; if (!dir) return;
    const s = dir > 0 ? cur : base, a = s.turn, quick = performance.now() - t0 < 260;
    const go = dir > 0 ? a > 0.22 || (mv < -28 && quick) : a < 0.78 || (mv > 28 && quick), z = go === (dir > 0) ? 1 : 0, d = dir; dir = 0;
    inTurn(async () => {
      await anim(170 + 420 * Math.abs(z - a), (k) => { s.turn = a + (z - a) * k; s.draw(); }, (q) => 1 - (1 - q) ** 3);
      if (go) {
        vis(cur, 0); cur = base; cur.turn = 0; tint(cur.spec); vis(cur, 1, 3); cur.draw(); buzz(6);
        if (stage.inner) { history.replaceState(history.state, '', '#/card/' + deck[di].id); shown = location.hash; }
        view.innerHTML = stage.html(); stage.bind(); mark(stage);
      } else { stage.turn(from); vis(base, 0); cur.turn = 0; cur.draw(); }
      view.classList.add('on');
    });
  };
  view.addEventListener('pointerdown', (e) => { if (busy() || !stage?.turn || e.target.closest('button, a')) return; x0 = e.clientX; y0 = e.clientY; mv = 0; dir = 0; t0 = performance.now(); });
  addEventListener('pointermove', (e) => {
    if (x0 === null) return; mv = e.clientX - x0;
    if (!dir) {
      if (Math.abs(mv) < 9 || Math.abs(e.clientY - y0) > Math.abs(mv) * 1.2) return;
      dir = mv < 0 ? 1 : -1; from = di; if (di + dir < 0 || di + dir >= deck.length) { dir = 0; x0 = null; return; }
      base = cur === papers[0] ? papers[1] : papers[0]; lay(base, stage.turn(di + dir));
      if (dir > 0) { vis(base, 1, 3); vis(cur, 1, 4); } else { base.turn = 1; base.draw(); vis(base, 1, 4); vis(cur, 1, 3); }
      view.classList.remove('on');
    }
    const r = clamp((mv / w) * -1.05, -1, 1), s = dir > 0 ? cur : base; s.turn = dir > 0 ? clamp(r, 0, 0.98) : 1 - clamp(-r); s.draw();
  });
  addEventListener('pointerup', end); addEventListener('pointercancel', end);
}

/* ── 책장: 한 줄로 선 책등과 책장 바코드 ── */
let shelfX = 0, fresh = null;
function rows() {
  const n = countBy(), v = (b) => look(b, n.get(b.id) || 0), of = (k) => D.books.filter((b) => b.status === k), sort = store.get('shelfSort', 'done'), when = (b) => b.doneAt || b.createdAt;
  look(null).n = n.get('me') || 0;
  const done = of('done').sort(sort === 'title' ? (a, b) => a.title.localeCompare(b.title, 'ko') : sort === 'many' ? (a, b) => (n.get(b.id) || 0) - (n.get(a.id) || 0) || when(b) - when(a) : (a, b) => when(b) - when(a));
  const out = [{ key: 'reading', label: '읽는 중', books: [look(null), ...of('reading').map(v)] }], years = new Map();
  if (sort === 'done') done.forEach((b) => { const y = new Date(when(b)).getFullYear(); years.set(y, [...(years.get(y) || []), v(b)]); }); else if (done.length) years.set('', done.map(v));
  for (const [y, books] of years) out.push({ key: 'done', label: '다 읽음', year: y, books });
  if (of('want').length) out.push({ key: 'want', label: '읽고 싶음', books: of('want').map(v) });
  return out;
}
const at = (id) => { const it = W.find(id); return it ? W.xAt(it.home.p.x) - (w - IX) / 2 : 0; };
function lane(x) { const l = $('.lane', view); if (!l) return; l.scrollLeft = x; shelfX = l.scrollLeft; W?.scrollTo(shelfX); }
function sceneShelf() {
  const R = rows();
  return { words: D.books.map((b) => b.title + b.author).join('') + '내 생각',
    html: () => `<div class="lane"><div class="row0"></div></div><div id="sn"></div>
      <div class="tl"><button class="ib" type="button" data-push="#/find" aria-label="책장에서 찾기">${icon('search')}</button><button class="lk" type="button" id="nb">책 넣기</button></div>
      <div id="bc" role="slider" aria-label="책장 훑기" tabindex="0"></div>`,
    bind() { shelfDom(); $('#nb', view).onclick = () => openSheet('newbook', { status: section?.key || 'reading', done: (b) => { fresh = b.id; route(); } }); },
    async world(same) { if (!W) return; const f = fresh; fresh = null; const p = W.set(R, f); if (f && same) { shelfDom(); lane(at(f)); } await p; },
    async move() { if (W?.hero.it) { const x = at(W.hero.it.b.id); if (Math.abs(x - shelfX) > w * 0.45) lane(x); await W.close(); } },
    pose() { W?.drop(); lane(shelfX); } };
}
let section = null;
function shelfDom() {
  const l = $('.lane', view), box = $('.row0', view), bar = $('#bc', view), R = W ? W.rows : rows(); if (!l) return;
  const u = W ? W.unit() : h * 0.665 / 2.28, y = h - Math.max(150, h * 0.225), list = [];
  if (W) W.rows.forEach((r) => r.books.forEach((b) => { const it = W.find(b.id); list.push([b, it.home.p.x - it.w / 2, it.w]); }));
  else { let x = 0.1; R.forEach((r, i) => { if (i) x += 0.3; r.x0 = x; r.books.forEach((b) => { list.push([b, x, b.W]); x += b.W + 0.014; }); }); R.len = x + 0.1; }
  const len = W ? W.len : R.len;
  box.innerHTML = list.map(([b, x, bw]) => `<button class="hit${W ? '' : ' flat'}" type="button" data-push="#/book/${b.id}" aria-label="${esc(b.t)}, 새긴 생각 ${b.n || 0}개" style="left:${x * u}px;width:${bw * u}px;top:${y - b.H * u}px;height:${b.H * u}px${W ? '' : `;background:${b.c[0]};color:${b.c[1]}`}">${W ? '' : `<span>${esc(b.t)}</span>`}</button>`).join('');
  box.style.width = Math.max(l.clientWidth, len * u + 24) + 'px';
  const bw = bar.clientWidth, sc = Math.min(bw / len, 40);
  bar.innerHTML = list.map(([b, x, v]) => `<i style="left:${x * sc}px;width:${Math.max(1.5, v * sc - 1.6)}px;height:${20 + Math.min(9, b.n || 0) * 4.1}px;background:${b.c[0]}"></i>`).join('') + '<u></u>';
  section = null;
  const sec = () => {
    const x = (l.scrollLeft + l.clientWidth * 0.42) / u, i = Math.max(0, R.findLastIndex((r) => x > r.x0 - 0.2)), r = R[i], m = $('u', bar), k = sc / u;
    m.style.left = l.scrollLeft * k + 'px'; m.style.width = Math.min(bw - l.scrollLeft * k, l.clientWidth * k) + 'px';
    if (section === r) return; if (section) buzz(5); section = r;
    const n = r.books.filter((b) => b.id !== 'me').length;
    $('#sn', view).innerHTML = `<b>${r.label}</b><span>${r.year ? `${r.year}년 · ` : ''}${n ? `${n}권` : '아직 없음'}</span>${r.key === 'done' ? `<label class="sort">${SORTS.find(([q]) => q === store.get('shelfSort', 'done'))[1]}${icon('down')}<select aria-label="정렬">${SORTS.map(([q, t]) => `<option value="${q}"${q === store.get('shelfSort', 'done') ? ' selected' : ''}>${t}</option>`).join('')}</select></label>` : ''}`;
    const sel = $('#sn select', view); if (sel) sel.onchange = () => { store.set('shelfSort', sel.value); route(); };
  };
  l.onscroll = () => { shelfX = l.scrollLeft; W?.scrollTo(shelfX); sec(); };
  lane(shelfX); sec();
  const touch = (e) => { if (W) { W.touch = e.touches[0] ? e.touches[0].clientX - app.getBoundingClientRect().left : null; wake(); } };
  l.ontouchstart = l.ontouchmove = l.ontouchend = l.ontouchcancel = touch;
  l.onwheel = (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) l.scrollLeft += e.deltaY; };
  let on = false; const slide = (e) => { const r = bar.getBoundingClientRect(); lane(((e.clientX - r.left) / sc) * u - l.clientWidth / 2); };
  bar.onpointerdown = (e) => { on = true; try { bar.setPointerCapture(e.pointerId); } catch {} slide(e); }; bar.onpointermove = (e) => on && slide(e); bar.onpointerup = bar.onpointercancel = () => { on = false; };
  bar.onkeydown = (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) lane(l.scrollLeft + d * 110); };
}
let findQ = '';
function sceneFind() {
  const n = countBy(), list = () => { const words = findQ.trim().toLowerCase().split(/\s+/).filter(Boolean); return D.books.filter((b) => words.every((x) => `${b.title} ${b.author || ''}`.toLowerCase().includes(x))); };
  const draw = () => { const L = list(); $('#found', view).innerHTML = L.length ? L.map((b) => { const c = look(b).c; return `<button class="sl slim" type="button" data-push="#/book/${b.id}" style="--p:${c[0]};--i:${c[1]}"><small>${STATUS.find(([k]) => k === b.status)?.[1] || ''}${n.get(b.id) ? ` · 새긴 생각 ${n.get(b.id)}` : ''}</small><span>${esc(b.title)}</span><small>${esc(b.author)}</small></button>`; }).join('') : `<p class="nt">${D.books.length ? '찾는 책이 없어요. 다른 낱말로 찾아보세요.' : '아직 넣은 책이 없어요.'}</p>`; };
  return { spec: plain(), html: () => `<div class="roll full"><div class="fr"><button class="ib" type="button" data-back="#/shelf" aria-label="뒤로">${icon('back')}</button><label class="fd"><input type="search" placeholder="책 찾기" aria-label="제목이나 지은이로 찾기" value="${esc(findQ)}" enterkeyhint="search"></label></div><div id="found"></div></div>`,
    bind() { const q = $('input', view); q.oninput = () => { findQ = q.value; draw(); }; q.onkeydown = (e) => { if (e.key === 'Enter') q.blur(); }; draw(); } };
}

/* ── 책 한 권 ── */
function sceneBook(r) {
  const me = r.arg === 'me', b = D.byId.get(r.arg);
  if (!b && !me) return '#/shelf';
  const v = look(me ? null : b, countBy().get(r.arg) || 0), list = D.cards.filter((c) => homeOf(c) === r.arg);
  return { words: v.t + v.a, tint: v.c,
    html: () => `<div id="spin"></div><button class="x dark" type="button" data-back="#/shelf" aria-label="뒤로">${icon('back')}</button>
      <div class="bt"><h1>${esc(v.t)}</h1><p>${me ? '책 없이 떠오른 생각이 모이는 공책' : `${esc(b.author || '지은이 모름')}${b.translator ? ` · 옮긴이 ${esc(b.translator)}` : ''}`}</p>
      ${me ? '' : seg('status', b.status, STATUS)}<div class="ls">${list.map((c) => `<button type="button" data-push="#/card/${c.id}"><small>${me ? `${esc(c.q ? '하루 질문' : srcLabel(c.source))} · ` : ''}${md(c.createdAt)} ${mine(c) ? dots(c) : ''}</small>${mine(c) ? esc(mine(c)) : esc(quoted(c.source.quote || ''))}</button>`).join('') || `<p>아직 새긴 생각이 없어요.</p>`}${me ? '' : '<button class="rm" type="button" id="delBook">책장에서 빼기</button>'}</div></div>
      <button class="band" type="button" data-push="${me ? '#/write?kind=free' : `#/write?kind=quote&book=${b.id}`}"><span>펼쳐서 새기기</span>${icon('go')}</button>`,
    bind() {
      tint({ paper: v.c[0], ink: v.c[1] });
      const s = $('#spin', view);
      if (!W) { const k = thumb(v, 360); k.className = 'flat-cover'; s.append(k); if (v.cv) { const im = new Image(); im.onload = () => { im.className = 'flat-cover'; k.replaceWith(im); }; im.src = v.cv; } }
      let x = null; s.onpointerdown = (e) => { x = e.clientX; try { s.setPointerCapture(e.pointerId); } catch {} }; s.onpointermove = (e) => { if (x !== null && W) { W.spin((e.clientX - x) * 0.012); x = e.clientX; } }; s.onpointerup = s.onpointercancel = () => { x = null; W?.spinBack(); };
      if (me) return;
      $$('[data-status]', view).forEach((q) => q.onclick = async () => {
        if (b.status === q.dataset.status) return;
        b.status = q.dataset.status;
        if (b.status === 'reading' && !b.startedAt) b.startedAt = Date.now();
        if (b.status === 'done' && !b.doneAt) b.doneAt = Date.now();
        await DB.put('books', b); route();
      });
      $('#delBook', view).onclick = () => openSheet('confirm', {
        title: '이 책을 책장에서 뺄까요?', ok: '빼기', body: list.length ? `이 책에서 담은 생각 ${list.length}개는 지우지 않고 그대로 둬요.` : '빼고 나면 되돌릴 수 없어요.',
        run: async () => {
          // 생각 카드에는 책 이름만 남겨 둔다
          for (const c of list) { c.source = { ...c.source, bookId: null, title: b.title }; await DB.put('cards', c); }
          await DB.del('books', b.id); toast('책장에서 뺐어요'); leave('#/shelf');
        },
      });
    },
    async world() { if (W) await W.set(rows()); },
    async move() { const it = W?.find(r.arg); if (it && W.hero.it !== it) { W.drop(); buzz(8); await W.pull(it, 'book'); } },
    pose() { if (W) { shelfX = Math.max(0, at(r.arg)); W.scrollTo(shelfX); W.pose(W.find(r.arg)); } } };
}

/* ── 생각: 겹쳐 꽂은 색종이. 책·저자·낱말로 찾기 ── */
let thoughtQ = '', thoughtY = 0;
function findCards(q) {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return D.cards;
  return D.cards.filter((c) => {
    const b = D.byId.get(c.source?.bookId);
    const hay = [c.text, ...(c.lines || []), c.source?.quote, c.source?.who, c.source?.title, b?.title, b?.author, ...(c.adds || []).map((a) => a.text)].join(' ').toLowerCase();
    return words.every((x) => hay.includes(x));
  });
}
function sceneThoughts() {
  const draw = () => {
    const L = findCards(thoughtQ);
    $('#found', view).innerHTML = L.length ? L.map((c) => { const p = paperOf(c.source), q = c.source?.type === 'book' && c.source.quote, m = mine(c); return `<button class="sl" type="button" data-push="#/card/${c.id}" style="--p:${p[0]};--i:${p[1]}"><small>${esc(srcLabel(c.source))}${m ? dots(c) : ''}<time>${md(c.createdAt)}</time></small><span>${esc(m || quoted(q || ''))}</span>${m ? (q ? `<q>${esc(q)}</q>` : '') : '<q class="yet">아직 내 말로 새기기 전이에요</q>'}</button>`; }).join('')
      : `<p class="nt">${D.cards.length ? '찾는 생각이 없어요. 다른 낱말로 찾아보세요.' : '아직 새긴 생각이 없어요. 오른쪽 새기기를 눌러 첫 생각을 새겨 보세요.'}</p>`;
  };
  return { spec: plain(), html: () => `<div class="roll"><label class="fd"><input type="search" placeholder="낱말로 찾기" aria-label="책, 저자, 낱말로 찾기" value="${esc(thoughtQ)}" enterkeyhint="search"></label><div id="found"></div></div>`,
    bind() { const q = $('input', view), l = $('.roll', view); q.oninput = () => { thoughtQ = q.value; draw(); }; q.onkeydown = (e) => { if (e.key === 'Enter') q.blur(); }; draw(); l.scrollTop = thoughtY; l.onscroll = () => { thoughtY = l.scrollTop; }; } };
}

/* ── 달력: 새긴 날마다 종이가 눌려 있다 ── */
let mon = 0;
function sceneReview() {
  const now = new Date(), first = new Date(now.getFullYear(), now.getMonth() + mon, 1), y = first.getFullYear(), m = first.getMonth(), n = new Date(y, m + 1, 0).getDate(), s0 = first.getDay(), by = new Map(), ym = `${y}-${pad2(m + 1)}`;
  for (const c of [...D.cards].reverse()) { for (const a of [...(c.deep || []), ...(c.adds || []).map((q) => q.at)]) { const k = dk(new Date(a)); if (!by.has(k)) by.set(k, [c, 1]); } by.set(dk(new Date(c.createdAt)), [c, level(c)]); }
  const X0 = 40, dx = (w - IX - 40 - X0) / 6, big = Math.min(168, h * 0.19), T = top + big + 58, dy = Math.min(56, h * 0.064), marks = []; let days = '', cnt = 0;
  for (let d = 1; d <= n; d++) {
    const q = s0 + d - 1, x = X0 + (q % 7) * dx, yy = T + Math.floor(q / 7) * dy, k = `${ym}-${pad2(d)}`, v = by.get(k), c = v && paperOf(v[0].source)[0]; if (v) cnt++;
    marks.push({ x, y: yy, r: v ? 13.5 : 5, ink: v ? (c === CLOTH.cream[0] ? '#d8b98a' : c) : GROUND, base: v ? [0, 0.8, 0.9, 1][v[1]] : 0.45 });
    const at0 = `style="left:${x}px;top:${yy - 18}px"`, cls = `n${k === dk() ? ' now' : ''}`;
    days += v ? `<button class="${cls}" type="button" ${at0} data-push="#/card/${v[0].id}" aria-label="${m + 1}월 ${d}일에 새긴 생각">${d}</button>` : `<span class="${cls}" ${at0}>${d}</span>`;
  }
  const made = D.cards.filter((c) => dk(new Date(c.createdAt)).startsWith(ym)).length, did = D.cards.filter((c) => c.todo?.status === 'done' && c.todo.at && dk(new Date(c.todo.at)).startsWith(ym)).length;
  const todo = D.cards.filter((c) => c.todo?.text && (c.todo.status !== 'done' || dk(new Date(c.todo.at || 0)).startsWith(ym))).sort((a, b) => (a.todo.status === 'done') - (b.todo.status === 'done'));
  const nx = 26 + big * (m > 8 ? 1.16 : 0.66), ty = T + Math.ceil((s0 + n) / 7) * dy;
  return { words: '0123456789일새김', spec: { ...plain(), dots: marks, blocks: [{ L: [String(m + 1)], fs: big, lh: big, x: 22, y: top + 20, ink: '#b9432a', base: 1 }] },
    html: () => `${GEAR}<h1 class="big">${y}년 ${m + 1}월, ${cnt}일 새김</h1>${days}
      <div class="mo" style="left:${nx}px;top:${top + 20}px;height:${big}px"><div><button class="ib" type="button" data-m="-1" aria-label="앞 달">${icon('back')}</button><button class="ib" type="button" data-m="1" aria-label="다음 달"${mon >= 0 ? ' disabled' : ''}>${icon('next')}</button></div><b>${cnt}일 새김</b><span>생각 ${made}개<br>해 본 일 ${did}개</span></div>
      <div class="td" style="top:${ty}px"><h2>해 볼 한 가지</h2>${todo.map((c) => `<button type="button" data-t="${c.id}" aria-pressed="${c.todo.status === 'done'}"><i></i><span>${esc(c.todo.text)}</span></button>`).join('') || '<p>세 줄로 새기면 셋째 줄이 여기에 모여요.</p>'}</div>`,
    bind() {
      $$('[data-m]', view).forEach((b) => b.onclick = () => { if (busy()) return; const d = +b.dataset.m; mon += d; inTurn(async () => { view.classList.remove('on'); await wait(120); const s = sceneReview(); s.name = 'review'; stage = s; await flip(s.spec, d); view.innerHTML = s.html(); s.bind(); view.classList.add('on'); }); });
      $$('[data-t]', view).forEach((b) => b.onclick = async () => { const c = D.cards.find((q) => q.id === b.dataset.t), on = c.todo.status !== 'done'; c.todo = { ...c.todo, status: on ? 'done' : 'open', at: on ? Date.now() : null }; await DB.put('cards', c); b.setAttribute('aria-pressed', on); buzz(14); });
    } };
}

/* ── 새기기: 생각 바로 쓰기, 책 문장 담기, 고치기, 덧쓰기 ── */
// 쓰던 새 글은 기기에 임시로 남겨 두어, 뒤로 가거나 앱이 닫혀도 이어 쓸 수 있게 한다
let draft = null, restored = false;
const freshDraft = (kind, bookId) => ({
  id: null, kind, form: 'free', text: '', lines: ['', '', ''],
  source: { type: kind === 'quote' ? 'book' : 'none', bookId: bookId || null, title: '', quote: '', page: '', who: '' },
});
const dirty = (d) => !!(d && (d.text.trim() || d.lines.some((l) => l.trim()) || d.source.quote.trim() || d.source.who.trim()));
const keepDraft = () => { if (draft?.add) { if (draft.text.trim()) store.set('addDraft', { id: draft.add, text: draft.text }); else store.del('addDraft'); } else if (draft?.q && !draft.id) { if (dirty(draft)) store.set('qDraft', draft); else store.del('qDraft'); } else if (draft && !draft.id) { if (dirty(draft)) store.set('draft', draft); else store.del('draft'); } };
const blank = () => { const [paper, ink] = paperOf(draft.source); return { paper, ink, pad: padAt() }; };

function sceneWrite(r) {
  const same = stage?.name === 'write' && shown === location.hash && draft; restored = same ? restored : false;
  const past = r.arg && r.q.has('add') ? D.cards.find((x) => x.id === r.arg) : null;
  if (same) { /* 쓰던 글 그대로 */ } else if (r.arg) {
    const c = D.cards.find((x) => x.id === r.arg);
    if (!c) return '#/thoughts';
    const src = { type: 'none', bookId: null, title: '', quote: '', who: '', ...c.source, page: String(c.source?.page || '') }, kept = store.get('addDraft');
    draft = past ? { ...freshDraft('free'), add: c.id, text: kept?.id === c.id ? kept.text : '', source: src }
      : { id: c.id, kind: src.type === 'book' ? 'quote' : 'free', form: c.form || 'free', text: c.text || '', lines: [...(c.lines || []), '', '', ''].slice(0, 3), source: src };
  } else {
    const saved = store.get('draft'), kind = r.q.get('kind') === 'quote' ? 'quote' : 'free', bookId = r.q.get('book');
    const qs = r.q.has('q') && store.get('q'), qd = store.get('qDraft');
    if (qs) draft = qd?.q === qText(qs.p) && dirty(qd) ? qd : { ...freshDraft('free'), q: qText(qs.p) };
    else if (saved?.shared) { delete saved.shared; draft = saved; keepDraft(); }
    else if (dirty(saved)) { draft = saved; restored = true; if (bookId && !saved.source.quote.trim()) draft.source = { ...freshDraft('quote', bookId).source }; }
    else draft = freshDraft(kind, bookId);
  }
  const d = draft; let box;
  // 글 칸 자리: 자유 글은 한 칸, 세 줄은 세 칸
  const slots = (H, y0) => (d.form === 'three' ? [0, 1, 2].map((i) => ({ y: y0 + i * (H / 3) + 24, h: H / 3 - 34 })) : [{ y: y0, h: H }]);
  const values = () => (d.form === 'three' ? d.lines : [d.text]);
  const y0 = () => top + 100 + (past ? 6 : d.q ? 10 : d.source.type === 'book' && d.source.quote.trim() ? 48 : 0);
  const room = () => { const p = padAt(); return p.y - p.r - 62 - y0(); };
  const type = (sl) => Math.min(...values().map((t, i) => setType([{ text: t.trim() || (d.form === 'three' ? '가나다라마' : '떠오른 생각을 내 말로') }], w - 54, sl[i].h, d.form === 'three' ? Math.min(34, w * 0.085) : Math.min(74, w * 0.18)).fs));
  const s = { onp: true, spec: blank(), words: d.text + d.lines.join(''),
    html: () => {
      const p = padAt(), src = d.source, has = src.type === 'book' && src.quote.trim(), picks = [null, ...D.books.filter((b) => b.status === 'reading')].slice(0, 5), chosen = D.byId.get(src.bookId);
      if (src.type === 'book' && chosen && !picks.includes(chosen)) picks.splice(1, picks.length > 4 ? 1 : 0, chosen);
      return `<div id="write-in"><button class="x" type="button" data-back aria-label="그만두기">${icon('x')}</button>
        ${past ? `<p class="wq">${past.q ? `<b>${esc(past.q)}</b>` : ''}<q>${esc(mine(past))}</q>지금은 어떤 생각이 드나요</p>`
        : d.q ? `<p class="wq wqq">${esc(d.q)}</p>` : `<div class="sp">${picks.map((b) => { const on = b ? src.type === 'book' && src.bookId === b.id : src.type === 'none'; return `<button type="button" data-src="${b ? b.id : ''}" aria-pressed="${on}" aria-label="${esc(b ? b.title : '내 생각')}"><i style="--c:${look(b).c[0]}"></i></button>`; }).join('')}<button class="nm" type="button" id="src">${esc(srcLabel(src))}${icon('down')}</button></div>`}
        ${!past && has ? `<p class="qt" style="top:${top + 88}px">${esc(quoted(src.quote))}</p>` : ''}
        ${values().map((t, i) => `${d.form === 'three' ? `<span class="pl" data-l="${i}">${lineNames(src.type)[i]}</span>` : ''}<textarea data-i="${i}" spellcheck="false" aria-label="${d.form === 'three' ? lineNames(src.type)[i] : '내 생각'}" placeholder="${d.form === 'three' ? (i === 2 ? '작게, 오늘 할 수 있는 것으로' : '한 줄이면 돼요') : past ? '지금\n생각을\n내 말로' : d.q ? '한 줄이면\n돼요' : has ? '내게는\n무슨\n뜻인지' : '떠오른\n생각을\n내 말로'}">${esc(t)}</textarea>`).join('')}
        <div class="wl" style="top:${p.y - p.r - 56}px">${past ? '<button class="lk" type="button" id="asis">이대로 덮기</button>' : d.q ? '' : `<button class="lk" type="button" id="qu">${has ? '문장 고치기' : '책 문장 넣기'}</button><button class="lk" type="button" id="form">${d.form === 'three' ? '자유롭게 쓰기' : '세 줄로 쓰기'}</button>${restored ? '<button class="lk" type="button" id="fresh">새로 쓰기</button>' : ''}`}</div>
        <button class="pad" type="button" style="${padBox(p)}" aria-label="꾹 눌러 새기기"></button><p class="hint" style="${under(p)}">${d.id ? '다 고쳤으면 꾹 눌러 새겨요' : '다 쓰면 꾹 눌러 새겨요'}</p><button class="band kb" type="button" hidden><span>다 썼어요</span></button></div>`;
    },
    bind() {
      box = $('#write-in', view); const tx = $$('textarea', box), band = $('.kb', box), redo = () => route();
      box.fit = () => {
        const vh = Math.min(app.clientHeight, visualViewport?.height || 1e4), kb = tx.includes(document.activeElement) && vh < h - 120, H = kb ? vh - y0() - 72 : room();
        band.hidden = !kb; band.style.top = vh - 62 + 'px';
        const sl = slots(H, y0()), fs = type(sl);
        tx.forEach((t, i) => { t.style.cssText = `top:${sl[i].y}px;height:${sl[i].h}px;font-size:${fs}px;line-height:${Math.round(fs * 1.24)}px;overflow-y:${fs <= 19 ? 'auto' : 'hidden'}`; const l = $(`[data-l="${i}"]`, box); if (l) l.style.top = sl[i].y - 25 + 'px'; });
      };
      tx.forEach((t, i) => { t.oninput = () => { if (d.form === 'three') d.lines[i] = t.value; else d.text = t.value; keepDraft(); box.fit(); }; t.onfocus = t.onblur = () => setTimeout(box.fit, 60); });
      band.onclick = () => document.activeElement?.blur(); box.fit();
      $$('[data-src]', box).forEach((b) => b.onclick = () => { if (busy() || b.getAttribute('aria-pressed') === 'true') return; const id = b.dataset.src; Object.assign(d.source, id ? { type: 'book', bookId: id, title: D.byId.get(id).title } : { type: 'none' }); keepDraft(); recolor(); });
      const source = (focus) => openSheet('source', { focus, closed: recolor });
      const on = (id, fn) => { const e = $(id, box); if (e) e.onclick = () => { if (!busy()) fn(); }; };
      on('#src', () => source()); on('#qu', () => { d.source.type = 'book'; source('quote'); });
      on('#form', () => {
        // 자유 글과 세 줄을 오가도 쓴 글은 잃지 않는다
        if (d.form === 'free') { if (d.text.trim() && !d.lines.some((l) => l.trim())) d.lines[1] = d.text.trim(); d.form = 'three'; } else { if (!d.text.trim()) d.text = d.lines.filter((l) => l.trim()).join('\n'); d.form = 'free'; }
        keepDraft(); redo();
      });
      on('#fresh', () => { store.del('draft'); draft = null; redo(); });
      on('#asis', () => { store.del('addDraft'); draft = null; landOnShelf(homeOf(past)); });
      let begun = false;
      holder($('.pad', box), { hint: $('.hint', box),
        start() {
          if (begun) return true;
          let t = values().map((v) => v.trim()); const only = !t.some(Boolean);
          if (only && !(d.source.type === 'book' && d.source.quote.trim())) { toast('한 줄만 적어 주세요'); tx[0].focus(); return false; }
          begun = true; document.activeElement?.blur();
          const sl = only ? [{ y: y0(), h: room() }] : slots(room(), y0()), ink = s.spec.ink; if (only) t = [quoted(d.source.quote)];
          const fs = only ? maxType() : type(sl);
          const blocks = t.map((v, i) => { if (!v) return null; const q = setType([{ text: v }], w - 54, sl[i].h, fs); return { L: q.rows[0].L, fs: q.fs, lh: q.lh, x: 26, y: sl[i].y, ink, base: 0, live: true }; }).filter(Boolean);
          lay(cur, { ...blank(), k: 0, to: d.id ? DEPTH[level(D.cards.find((c) => c.id === d.id))] : 0.5, draft: 1, blocks });
          tx.forEach((e) => { e.style.visibility = 'hidden'; }); box.classList.add('going'); return true;
        },
        async done() {
          const card = await save(past); $('.hint', box).textContent = d.id ? '고쳐 새겼어요' : !mine(card) ? '문장을 담았어요' : nextDay(card) ? `${md(nextDay(card) + 'T00:00')}에 ${d.q ? '이 질문과 함께 ' : '다시 '}꺼내 드려요` : '세 번 꺼내 다 새긴 생각이에요';
          draft = null; await wait(750); if (d.id) back('#/card/' + card.id); else if (d.q) { store.set('q', { ...store.get('q'), st: 'done' }); back('#/'); setTimeout(() => toast('내 생각 공책에 꽂았어요'), 900); } else landOnShelf(D.byId.has(card.source?.bookId) ? card.source.bookId : 'me');
        } });
    } };
  // 책을 바꾸면 그 책의 종이로 넘어간다
  function recolor() {
    if (d.source.type === 'book' && !D.byId.has(d.source.bookId) && !d.source.quote.trim() && !d.source.title) d.source.type = 'none';
    if (!stage || stage.name !== 'write' || draft !== d) return;
    const spec = blank(); if (spec.paper === cur.spec.paper) return route();
    inTurn(async () => { view.classList.remove('on'); await wait(120); s.spec = spec; await flip(spec, 1); view.innerHTML = s.html(); s.bind(); view.classList.add('on'); });
  }
  return s;
}
async function save(past) {
  const d = draft, s = d.source, now = Date.now();
  if (past) { const c = await DB.get('cards', past.id); c.adds = [...(c.adds || []), { at: now, text: d.text.trim() }]; await DB.put('cards', c); store.del('addDraft'); return c; }
  const lines = d.lines.map((l) => l.trim()), text = d.text.trim();
  const old = d.id ? await DB.get('cards', d.id) : null, src = { type: s.type };
  if (s.type === 'book') Object.assign(src, { bookId: s.bookId || null, title: D.byId.get(s.bookId)?.title || s.title || '', quote: s.quote.trim(), page: s.page ? +s.page : '' });
  if (s.type === 'person') src.who = s.who.trim();
  const todoText = d.form === 'three' ? lines[2] : '';
  const card = {
    // 다시 꺼낼 날(7일·30일 뒤)은 처음 담은 날 기준으로 정해 두고 고쳐도 바꾸지 않는다
    ...(old || { id: DB.id(), createdAt: now, adds: [], r7: addDays(now, 7), r30: addDays(now, 30) }),
    ...(d.q && !old ? { q: d.q } : {}),
    form: d.form, text: d.form === 'free' ? text : '', lines: d.form === 'three' ? lines : [], source: src, updatedAt: now,
    // 해 볼 한 가지가 그대로면 했는지 기록을 지키고, 바뀌면 새로 해 볼 일로 둔다
    todo: todoText ? (old?.todo?.text === todoText ? old.todo : { text: todoText, status: 'open', at: null }) : null,
  };
  await DB.put('cards', card);
  if (!d.id) store.del(d.q ? 'qDraft' : 'draft');
  return card;
}

/* ── 처음 안내: 권한을 묻기 전에, 기록이 어디에 남는지 먼저 알린다 ── */
function sceneIntro() {
  const [paper, ink] = CLOTH.brick, t = setType([{ text: MOTTO }], w - 54, h * 0.36, mottoType(w - 54, Math.min(58, w * 0.14)));
  const y = top + 34 + t.rows[0].L.length * t.lh + 26;
  return { onp: true, words: '읽고, 떠올리고, 내 말로 새겨요', spec: { paper, ink, blocks: [{ L: t.rows[0].L, fs: t.fs, lh: t.lh, x: 25, y: top + 34, ink, base: 0.8 }] },
    html: () => `<h1 class="big">읽고, 떠올리고, 내 말로 새겨요</h1><div class="intro" style="top:${y}px"><ul>
      <li><b>기록은 이 폰에만 남아요</b>로그인이 없고, 내가 쓴 생각은 서버로 보내지 않아요. 운영자도 볼 수 없어요.</li>
      <li><b>서버로 가는 건 꼭 필요한 것만</b>책을 찾을 때 검색어, 알림을 켤 때 알림 받을 주소만 보내요.</li></ul>
      <p>시작하면 <a href="/privacy.html">개인정보 처리방침</a>에 따라 처리돼요.</p></div><button class="band inv" type="button" id="start"><span>시작하기</span>${icon('go')}</button>`,
    bind() { $('#start', view).onclick = async () => { store.set('intro', Date.now()); DB.persist(); if (store.get('draft')?.shared) { history.replaceState({ lvl: 0 }, '', '#/'); push('#/write?kind=quote'); } else replace('#/'); }; } };
}

/* ── 설정 ── */
function sceneSettings() {
  return { spec: plain(), html: () => `<div class="roll full set"><div class="fr"><button class="ib" type="button" data-back="#/" aria-label="뒤로">${icon('back')}</button><h1>설정</h1></div>
      <h2>화면</h2><div class="row"><span>화면 모드</span>${seg('theme', store.get('theme', 'system'), [['system', '기기'], ['light', '밝게'], ['dark', '어둡게']])}</div>
      <div class="row"><span>글자 크기</span>${seg('size', store.get('size', 'm'), [['m', '보통'], ['l', '크게']])}</div>
      <h2>기록</h2><div class="row"><span>저장 위치<small id="persist">이 폰 안에만 저장돼요</small></span></div>
      <button class="row" type="button" id="bkSave"><span>백업 파일 받기<small>${store.get('backupAt') ? `${md(store.get('backupAt'))}에 마지막으로 받았어요` : '새 폰으로 옮길 땐 이 파일을 카톡이나 드라이브로 보내 두세요'}</small></span>${icon('down')}</button>
      <button class="row" type="button" id="bkLoad"><span>백업 파일 불러오기<small>폰에 있던 기록은 그대로 두고, 없는 것만 더해요</small></span>${icon('next')}</button><input type="file" id="bkFile" hidden>
      <h2>정보</h2><a class="row" href="/privacy.html"><span>개인정보 처리방침</span>${icon('next')}</a><p class="nt">싹다새겨 ${VERSION} · 뚝딱대디</p></div>`,
    bind() {
      $$('[data-theme]', view).forEach((b) => b.onclick = () => { store.set('theme', b.dataset.theme); applyLook(); route(); });
      $$('[data-size]', view).forEach((b) => b.onclick = () => { store.set('size', b.dataset.size); applyLook(); route(); });
      $('#bkSave', view).onclick = backupSave;
      const file = $('#bkFile', view);
      $('#bkLoad', view).onclick = () => file.click();
      file.onchange = () => { const f = file.files[0]; file.value = ''; if (f) backupAsk(f); };
      navigator.storage?.persisted?.().then((ok) => { const el = $('#persist', view); if (ok && el) el.textContent = '이 폰 안에만 저장돼요 · 지워지지 않게 보호 중'; }).catch(() => {});
    } };
}
/* ── 백업: 기록을 파일 하나로 받고, 불러올 땐 폰에 없는 기록만 더한다(있던 기록은 건드리지 않는다) ── */
const BACKUP = 'saegyeo-backup';
async function backupSave() {
  const [books, cards] = await Promise.all([DB.all('books'), DB.all('cards')]);
  if (!books.length && !cards.length) return toast('아직 받을 기록이 없어요');
  const a = Object.assign(document.createElement('a'), {
    href: URL.createObjectURL(new Blob([JSON.stringify({ kind: BACKUP, v: 1, at: Date.now(), app: VERSION, books, cards })], { type: 'application/json' })),
    download: `싹다새겨-백업-${dk()}.json`,
  });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  store.set('backupAt', Date.now()); toast(`책 ${books.length}권, 생각 ${cards.length}개를 파일로 받았어요`); route();
}
async function backupRead(file) {
  if (file.size > 50e6) return null;
  let d; try { d = JSON.parse(await file.text()); } catch { return null; }
  if (d?.kind !== BACKUP || !Array.isArray(d.books) || !Array.isArray(d.cards)) return null;
  const ok = (x) => x && typeof x.id === 'string' && x.id.length < 80 && typeof x.createdAt === 'number';
  return { at: +d.at || 0, books: d.books.filter(ok), cards: d.cards.filter(ok) };
}
async function backupAsk(file) {
  const b = await backupRead(file);
  if (!b) return toast('싹다새겨 백업 파일이 아니에요');
  openSheet('confirm', {
    title: '이 백업을 불러올까요?', ok: '불러오기', safe: true,
    body: `${b.at ? `${md(b.at)}에 받은 파일이에요. ` : ''}책 ${b.books.length}권, 생각 ${b.cards.length}개가 들어 있어요. 폰에 있던 기록은 그대로 두고, 없는 것만 더해요.`,
    run: async () => { const [nb, nc] = await backupMerge(b); DB.persist(); toast(nb || nc ? `${[nb && `책 ${nb}권`, nc && `생각 ${nc}개`].filter(Boolean).join(', ')}${nc ? '를' : '을'} 더했어요` : '이미 다 들어 있는 기록이에요'); closeSheet(); route(); },
  });
}
async function backupMerge(b) {
  const [books, cards] = await Promise.all([DB.all('books'), DB.all('cards')]);
  const ids = new Set(books.map((x) => x.id)), byIsbn = new Map(books.filter((x) => x.isbn).map((x) => [x.isbn, x.id])), twin = new Map();
  const nb = b.books.filter((x) => {
    if (ids.has(x.id)) return false;
    // 같은 책을 새 폰에서 이미 넣었으면 그 책을 쓰고, 백업 속 생각은 그 책으로 잇는다
    if (x.isbn && byIsbn.has(x.isbn)) { twin.set(x.id, byIsbn.get(x.isbn)); return false; }
    ids.add(x.id); if (x.isbn) byIsbn.set(x.isbn, x.id); return true;
  });
  const have = new Set(cards.map((c) => c.id));
  const nc = b.cards.filter((c) => !have.has(c.id)).map((c) => (twin.has(c.source?.bookId) ? { ...c, source: { ...c.source, bookId: twin.get(c.source.bookId) } } : c));
  await DB.putAll('books', nb); await DB.putAll('cards', nc);
  return [nb.length, nc.length];
}
const SCENES = { '': sceneToday, card: sceneCard, shelf: sceneShelf, find: sceneFind, book: sceneBook, thoughts: sceneThoughts, review: sceneReview, write: sceneWrite, settings: sceneSettings, intro: sceneIntro };

/* ── 시트에 쓰는 책 한 줄 ── */
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const bookRow = (b) => `<button class="bk" type="button" data-pick="${b.id}">${cover(b)}<span class="grow"><b>${esc(b.title)}</b><small>${esc(b.author || '지은이 모름')}</small></span></button>`;

/* ── 시트: 담기, 책 고르기, 책 넣기(찾기·번호·확인), 확인 ── */
let sheetCtx = null, sheetOpen = null;
const SHEETS = {
  source: () => { const s = draft.source, b = D.byId.get(s.bookId); return `<h2 id="sheetT">어디서 떠올랐나요</h2>
    <div class="chips" role="radiogroup" aria-label="출처">${SOURCES.map(([k, l]) => `<button type="button" role="radio" aria-checked="${k === s.type}" data-st="${k}">${l}</button>`).join('')}</div>
    ${s.type === 'book' ? `<button class="field-btn" type="button" id="pickBook">${b ? `${cover(b, 'sm')}<span class="grow"><b>${esc(b.title)}</b><small>${esc(b.author || '다른 책 고르기')}</small></span>` : `<span class="cv sm add">${icon('plus')}</span><span class="grow"><b>${esc(s.title || '책 고르기')}</b><small>책장에서 고르거나 새로 넣어요</small></span>`}${icon('next')}</button>
      <label class="field"><span>마음에 닿은 문장</span><textarea id="quote" rows="3" placeholder="붙여넣거나 직접 적어요"${sheetCtx.focus === 'quote' ? ' autofocus' : ''}>${esc(s.quote)}</textarea></label>
      <label class="field page"><span>쪽</span><input id="page" inputmode="numeric" maxlength="5" placeholder="선택" value="${esc(s.page)}"></label>` : ''}
    ${s.type === 'person' ? `<label class="field"><span>누구와 나눈 말인가요</span><input id="who" maxlength="30" placeholder="예: 아이, 팀장님" value="${esc(s.who)}"></label>` : ''}
    <button class="btn" type="button" data-close>다 됐어요</button>`; },
  more: ({ c, cut }) => { const s = c.source || {}, b = D.byId.get(s.bookId), names = lineNames(s.type), edited = c.updatedAt && dk(new Date(c.updatedAt)) !== dk(new Date(c.createdAt)); return `<h2 id="sheetT">${esc(srcLabel(s))}</h2>
    ${s.type === 'book' && s.quote ? `<blockquote>${esc(s.quote)}</blockquote>` : ''}
    ${cut ? `<div class="all">${c.form === 'three' ? c.lines.map((l, i) => (l ? `<small>${names[i]}</small><p>${esc(l)}</p>` : '')).join('') : `<p>${esc(c.text)}</p>`}</div>` : ''}
    ${(c.adds || []).map((a) => `<div class="add"><small>${md(a.at)}에 덧씀</small><p>${esc(a.text)}</p></div>`).join('')}
    <p class="meta">${md(c.createdAt)} ${WEEK[new Date(c.createdAt).getDay()]}요일에 담음${edited ? ` · ${md(c.updatedAt)}에 고침` : ''}</p>
    <div class="acts">${mine(c) ? `<button type="button" data-go="#/write/${c.id}?add=1">덧쓰기</button>` : ''}<button type="button" data-go="#/write/${c.id}">고치기</button>${b ? `<button type="button" data-go="#/book/${b.id}">책 보기</button>` : ''}<button type="button" class="danger" id="delCard">지우기</button></div>`; },
  pickbook: ({ books }) => `<h2 id="sheetT">어느 책인가요?</h2>
    <div class="group pick-list">${[...books].sort((a, b) => (b.status === 'reading') - (a.status === 'reading')).map((b) => bookRow(b)).join('')}</div>
    <button class="pick slim" type="button" id="toNew"><span class="ic">${icon('plus')}</span><span class="grow"><b>새 책 적기</b></span></button>`,
  newbook: ({ q = '' }) => `<div class="sheet-h"><h2 id="sheetT">책 넣기</h2><button class="icon-btn" type="button" data-close aria-label="닫기">${icon('x')}</button></div>
    <button class="btn scan-btn" type="button" id="nbScan">${icon('barcode')}<span class="grow">바코드 찍기</span><small>가장 빨라요</small></button>
    <p class="or"><span>또는 제목으로 찾기</span></p>
    <label class="search">${icon('search')}<input id="nbQ" type="search" placeholder="제목이나 지은이" aria-label="제목이나 지은이로 찾기" value="${esc(q)}" enterkeyhint="search" autocomplete="off"></label>
    <div id="nbRes" aria-live="polite"></div>
    <button class="link-btn" type="button" id="nbSelf">찾는 책이 없나요? 직접 적기</button>`,
  isbn: () => `<div class="sheet-h"><button class="icon-btn" type="button" data-to="newbook" aria-label="뒤로">${icon('back')}</button><h2 id="sheetT">ISBN 번호로 찾기</h2></div>
    <label class="field"><span>바코드 아래 13자리 숫자</span><input id="ibN" inputmode="numeric" maxlength="17" autocomplete="off" enterkeyhint="search" placeholder="978로 시작해요" autofocus></label>
    <div class="btns"><button class="btn" type="button" id="ibGo">찾기</button></div>`,
  wait: () => `<h2 id="sheetT" class="wait">책 정보를 찾고 있어요</h2>`,
  bookform: ({ f }) => `<div class="sheet-h"><button class="icon-btn" type="button" data-to="newbook" aria-label="뒤로">${icon('back')}</button><h2 id="sheetT">${f.lib ? '이 책이 맞나요?' : '직접 적어 주세요'}</h2></div>
    ${f.lib ? `<div class="bf-head">${cover(f, 'lg')}<div class="grow"><p class="muted">국립중앙도서관에서 가져온 정보예요. 틀린 곳은 눌러서 고쳐 주세요.</p>
      ${f.cover ? `<p class="spc" id="bfSpc" hidden><i></i>책등 색은 표지에서 골랐어요</p>` : ''}</div></div>`
      : `<div class="bf-head"><canvas id="bfLook" width="1" height="1"></canvas><p class="note grow">${f.isbn ? '국립중앙도서관에 아직 없는 책이에요. 찍은 바코드 번호는 채워 뒀어요.' : '책 정보를 적어 주세요. 제목만 있어도 돼요.'}</p></div>`}
    ${f.isbn && !f.lib ? `<label class="field"><span>ISBN</span><input value="${esc(f.isbn)}" readonly></label>` : ''}
    <label class="field"><span>제목${f.lib ? '' : ' <em class="req">꼭 적기</em>'}</span><input id="bfT" maxlength="120" autocomplete="off" value="${esc(f.title)}"${f.lib ? '' : ' autofocus'}></label>
    <label class="field"><span>지은이</span><input id="bfA" maxlength="80" autocomplete="off" value="${esc(f.author)}"></label>
    <button class="chip-btn" type="button" id="bfMove" hidden></button>
    <div class="two"><label class="field"><span>옮긴이</span><input id="bfR" maxlength="60" autocomplete="off" value="${esc(f.translator)}" placeholder="없으면 비워 두세요"></label>
      <label class="field"><span>출판사</span><input id="bfP" maxlength="60" autocomplete="off" value="${esc(f.publisher)}"></label></div>
    <label class="field page"><span>쪽수</span><input id="bfN" inputmode="numeric" maxlength="5" autocomplete="off" value="${f.pages || ''}"></label>
    ${f.cover ? '' : `<p class="lbl">책 색</p><div class="swatches" role="radiogroup" aria-label="책등 색">${SWATCH.map(([c, l]) => `<button type="button" role="radio" aria-checked="${c === f.color}" aria-label="${l}" style="--c:${c}" data-sw="${c}"></button>`).join('')}</div>`}
    <p class="lbl">읽은 상태</p>${seg('nbs', f.status, STATUS)}
    <div class="btns"><button class="btn" type="button" id="bfSave">책장에 넣기</button></div>`,
  confirm: ({ title, body, ok, safe }) => `<h2 id="sheetT">${esc(title)}</h2><p class="muted sheet-p">${esc(body)}</p>
    <div class="btns"><button class="btn ghost" type="button" data-close>그만두기</button><button class="btn${safe ? '' : ' danger'}" type="button" id="okBtn">${esc(ok)}</button></div>`,
};
const SHEET_BIND = {
  source: (el, ctx) => {
    const s = draft.source, on = (sel, fn) => { const e = $(sel, el); if (e) e.oninput = () => { fn(e.value, e); keepDraft(); }; };
    $$('[data-st]', el).forEach((b) => b.onclick = () => { s.type = b.dataset.st; keepDraft(); paintSheet('source'); });
    on('#quote', (v) => { s.quote = v; }); on('#who', (v) => { s.who = v; });
    on('#page', (v, e) => { s.page = v.replace(/\D/g, ''); if (e.value !== s.page) e.value = s.page; });
    const pick = $('#pickBook', el);
    if (pick) pick.onclick = () => {
      ctx.books = D.books; ctx.status = 'reading';
      ctx.choose = (b) => { s.bookId = b.id; s.title = b.title; if (!D.byId.has(b.id)) { D.byId.set(b.id, b); D.books.unshift(b); } keepDraft(); ctx.focus = ''; paintSheet('source'); };
      paintSheet(D.books.length ? 'pickbook' : 'newbook');
    };
  },
  more: (el, { c }) => {
    $$('[data-go]', el).forEach((b) => b.onclick = () => fromSheet(b.dataset.go));
    $('#delCard', el).onclick = () => {
      Object.assign(sheetCtx, { title: '이 생각을 지울까요?', body: '지우면 되돌릴 수 없어요.', ok: '지우기',
        run: async () => { await DB.del('cards', c.id); toast('지웠어요'); if (parse().name === 'card') leave('#/thoughts'); else { closeSheet(); route(); } } });
      paintSheet('confirm');
    };
  },
  pickbook: (el, ctx) => {
    $$('[data-pick]', el).forEach((b) => b.onclick = () => ctx.choose(ctx.books.find((x) => x.id === b.dataset.pick)));
    $('#toNew', el).onclick = () => paintSheet('newbook');
  },
  newbook: (el, ctx) => {
    $('#nbScan', el).onclick = startScan;
    $('#nbSelf', el).onclick = () => openForm({});
    const q = $('#nbQ', el), res = $('#nbRes', el);
    let t, ac;
    const find = async () => {
      const v = (ctx.q = q.value.trim());
      ac?.abort();
      if (v.length < 2) { res.innerHTML = ''; return; }
      if (isIsbn(v.replace(/-/g, ''))) { res.innerHTML = ''; return lookup(v.replace(/-/g, '')); }
      ac = new AbortController();
      res.innerHTML = '<p class="muted pad">찾는 중이에요</p>';
      try {
        const r = await fetch(`/api/search?q=${encodeURIComponent(v)}`, { signal: ac.signal });
        const { books = [] } = await r.json();
        res.innerHTML = books.length
          ? `<p class="res-n">찾은 책 ${books.length}권</p><div class="res">${books.map((b) => `<button class="bk" type="button" data-isbn="${esc(b.isbn)}">${cover(b, 'md')}
              <span class="grow"><b>${esc(b.title)}</b><small>${esc([b.author, b.translator && `옮긴이 ${b.translator}`].filter(Boolean).join(' · ') || '지은이 모름')}</small>
              <small>${esc([b.publisher, b.year].filter(Boolean).join(' · '))}</small></span>${icon('next')}</button>`).join('')}</div>`
          : '<p class="muted pad">찾는 책이 없어요. 다른 낱말로 찾아보거나 직접 적어 주세요.</p>';
        $$('[data-isbn]', res).forEach((x) => x.onclick = () => lookup(x.dataset.isbn));
      } catch (e) {
        if (e.name !== 'AbortError') res.innerHTML = '<p class="muted pad">책을 찾지 못했어요. 인터넷 연결을 확인해 주세요.</p>';
      }
    };
    q.oninput = () => { clearTimeout(t); t = setTimeout(find, 350); };
    q.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(t); q.blur(); find(); } };
    if (ctx.q) find();
  },
  isbn: (el) => {
    const n = $('#ibN', el);
    const go = () => {
      const v = n.value.replace(/[\s-]/g, '');
      if (!isIsbn(v)) { toast('13자리 ISBN을 확인해 주세요'); n.focus(); return; }
      lookup(v);
    };
    $('#ibGo', el).onclick = go;
    n.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } };
  },
  bookform: (el, ctx) => {
    const f = ctx.f, A = $('#bfA', el), R = $('#bfR', el), mv = $('#bfMove', el);
    // 도서관 자료에 옮긴이가 지은이 칸에 섞여 오는 책이 있다: 쉼표 뒤 이름을 옮긴이로 옮기게 한다
    const hint = () => {
      const p = A.value.split(/\s*,\s*/).filter(Boolean);
      const show = p.length > 1 && !R.value.trim();
      mv.hidden = !show;
      if (show) mv.innerHTML = `${icon('next')}${esc(p.at(-1))} 님을 옮긴이로 옮기기`;
    };
    A.oninput = R.oninput = hint; hint();
    mv.onclick = () => { const p = A.value.split(/\s*,\s*/).filter(Boolean); R.value = p.pop(); A.value = p.join(', '); hint(); };
    $$('[data-nbs]', el).forEach((b) => b.onclick = () => {
      f.status = b.dataset.nbs;
      $$('[data-nbs]', el).forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); });
    });
    const T = $('#bfT', el), draw = () => { const k = $('#bfLook', el); if (!k) return; const n = thumb(dress({ t: T.value.trim() || '제목', a: A.value.trim(), hex: f.color }), 264); n.id = 'bfLook'; k.replaceWith(n); };
    $$('[data-sw]', el).forEach((b) => b.onclick = () => { f.color = b.dataset.sw; $$('[data-sw]', el).forEach((x) => x.setAttribute('aria-checked', x === b)); draw(); });
    T.oninput = draw; A.addEventListener('input', draw); draw();
    const img = $('.cv img', el);
    if (img) {
      const take = () => { const c = spineColor(img); if (c) { f.color = c; const p = $('#bfSpc', el); p.hidden = false; $('i', p).style.background = c; } };
      img.complete && img.naturalWidth ? take() : img.addEventListener('load', take, { once: true });
      img.onerror = () => { img.remove(); };
    }
    $('#bfSave', el).onclick = async () => {
      const title = $('#bfT', el).value.trim();
      if (!title) { toast('제목을 적어 주세요'); $('#bfT', el).focus(); return; }
      const now = Date.now(), status = f.status;
      const b = { id: DB.id(), isbn: f.isbn || '', title, author: A.value.trim(), translator: R.value.trim(), publisher: $('#bfP', el).value.trim(),
        cover: f.cover || '', color: HEX.test(f.color) ? f.color : '', status, page: 0, pages: parseInt($('#bfN', el).value, 10) || 0,
        startedAt: status === 'reading' ? now : null, doneAt: status === 'done' ? now : null, oneLine: '', createdAt: now };
      await DB.put('books', b);
      toast('책장에 넣었어요');
      if (ctx.choose) ctx.choose(b);
      else { closeSheet(); ctx.done?.(b); }
    };
  },
  confirm: (el, ctx) => { $('#okBtn', el).onclick = () => ctx.run(); },
};
/* ── 책 넣기: 바코드·ISBN·제목 찾기. 책장에 저장하는 책 정보는 국립중앙도서관 값(/api/book)만 쓴다 ── */
const SWATCH = [['brick', '벽돌색'], ['navy', '남색'], ['mustard', '겨자색'], ['forest', '숲색'], ['rose', '장미색'], ['plum', '자두색'], ['sky', '하늘색'], ['coal', '먹색']].map(([k, l]) => [CLOTH[k][0].toUpperCase(), l]);
const hash = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
function isIsbn(v) {
  if (!/^97[89]\d{10}$/.test(v)) return false;
  const sum = [...v].reduce((t, d, i) => t + d * (i % 2 ? 3 : 1), 0);
  return sum % 10 === 0;
}
function openForm(f) {
  sheetCtx.f = { isbn: '', title: '', author: '', translator: '', publisher: '', pages: 0, cover: '', lib: false, status: sheetCtx.status || 'reading',
    color: SWATCH[hash(f.isbn || Date.now()) % SWATCH.length][0], ...f };
  paintSheet('bookform');
}
async function lookup(isbn) {
  const had = (await DB.all('books')).find((b) => b.isbn === isbn);
  if (had) {
    toast('이미 책장에 있는 책이에요');
    if (sheetCtx.choose) return sheetCtx.choose(had);
    closeSheet(); setTimeout(() => push(`#/book/${had.id}`), 260); return;
  }
  paintSheet('wait');
  try {
    const r = await fetch(`/api/book?isbn=${isbn}`);
    if (!r.ok) throw new Error(r.status);
    const { book } = await r.json();
    if (sheetOpen !== 'wait') return; // 기다리는 사이 시트를 닫았다
    openForm(book ? { ...book, pages: book.pages || 0, lib: true, isbn } : { isbn });
  } catch {
    if (sheetOpen !== 'wait') return;
    toast('책 정보를 받지 못해 직접 적어 주세요');
    openForm({ isbn });
  }
}
// 표지에서 책등 색을 고른다: 많이 쓰인 색 묶음 중 채도가 있는 쪽을 골라, 흰 글씨가 잘 읽히게 어둡게 맞춘다
function spineColor(img) {
  try {
    const W = 24, H = 34, cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, W, H);
    const d = g.getImageData(0, 0, W, H).data, box = new Map();
    for (let i = 0; i < d.length; i += 4) {
      const [r, gg, b] = [d[i], d[i + 1], d[i + 2]], mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
      if (mx > 240 && mn > 225) continue; // 흰 바탕은 뺀다
      const k = (r >> 5) << 6 | (gg >> 5) << 3 | (b >> 5), w = 1 + (mx ? (mx - mn) / mx : 0) * 2;
      const o = box.get(k) || { w: 0, r: 0, g: 0, b: 0 };
      o.w += w; o.r += r * w; o.g += gg * w; o.b += b * w; box.set(k, o);
    }
    const top = [...box.values()].sort((a, b) => b.w - a.w)[0];
    if (!top) return '';
    let c = [top.r, top.g, top.b].map((v) => v / top.w);
    const lum = (x) => x.map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
    for (let i = 0; i < 30 && 1.05 / (lum(c) + 0.05) < 4.6; i++) c = c.map((v) => v * 0.9);
    return '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();
  } catch { return ''; }
}

/* ── 바코드 찍기: 폰에 든 인식기(BarcodeDetector)를 먼저 쓰고, 없거나 2초 넘게 못 읽으면 앱에 든 ZXing으로도 읽는다.
   막히면 화면 아래 한 줄에 카메라·초점·인식기 상태를 보여 줘서, 폰에서 바로 원인이 드러나게 한다 ── */
const ZX = '/lib/zxing-3.1.9/';
let scan = null, zx = null;
// ZXing(약 1MB)은 처음 필요할 때 한 번만 받고, 그 뒤로는 서비스 워커 캐시에서 연다
const loadZx = () => zx ||= new Promise((ok, no) => {
  const s = Object.assign(document.createElement('script'), { src: ZX + 'reader.js' });
  s.onload = () => { ZXingWASM.prepareZXingModule({ overrides: { locateFile: (f) => ZX + f } }); ok(ZXingWASM); };
  s.onerror = no; document.head.append(s);
}).catch(() => { setTimeout(() => { zx = null; }, 5000); return null; }); // 못 받으면 5초 뒤에 다시
const backCams = async () => (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput' && !/front|전면/i.test(d.label));
const camOpen = (id) => navigator.mediaDevices.getUserMedia({ audio: false,
  video: { width: { ideal: 1920 }, height: { ideal: 1080 }, ...(id ? { deviceId: { exact: id } } : { facingMode: 'environment' }) } });

async function startScan() {
  if (!navigator.mediaDevices?.getUserMedia) { toast('이 폰에서는 카메라를 쓸 수 없어 번호로 적어 주세요'); return paintSheet('isbn'); }
  let stream;
  try { stream = await camOpen(store.get('lens')).catch(() => camOpen()); }
  catch { toast('카메라를 쓸 수 없어요. 번호로 적어 주세요'); return paintSheet('isbn'); }
  const el = document.createElement('div');
  el.className = 'scan';
  el.innerHTML = `<video playsinline muted autoplay></video>
    <div class="scan-top"><button class="icon-btn" type="button" data-sc="x" aria-label="닫기">${icon('x')}</button><b>바코드 찍기</b>
      <button class="icon-btn" type="button" data-sc="torch" aria-label="플래시 켜기" aria-pressed="false" hidden>${icon('flash')}</button></div>
    <div class="scan-frame" aria-hidden="true"><i></i></div>
    <p class="scan-msg">책 뒤표지의 바코드를<br>네모 안에 맞춰 주세요</p>
    <p class="scan-sub">978로 시작하는 바코드예요. 맞으면 저절로 넘어가요.</p>
    <p class="scan-st" aria-live="polite"></p>
    <div class="scan-foot"><button class="link-btn" type="button" data-sc="lens" hidden>다른 렌즈로 찍기</button><button class="btn" type="button" data-sc="type">ISBN 번호로 적기</button></div>`;
  document.body.append(el);
  const video = $('video', el), msg = $('.scan-msg', el), st = $('.scan-st', el), torch = $('[data-sc="torch"]', el), lensBtn = $('[data-sc="lens"]', el);
  scan = { el, stream, alive: true };
  history.pushState({ ...history.state, scan: 1 }, '', location.hash);
  $('[data-sc="x"]', el).onclick = () => history.back();
  $('[data-sc="type"]', el).onclick = () => { history.back(); paintSheet('isbn'); };

  let track, focus = '';
  const use = async (s) => {
    scan.stream = s; video.srcObject = s; track = s.getVideoTracks()[0];
    const cap = track.getCapabilities?.() || {};
    // 가까운 책 바코드에 초점이 계속 맞도록(크롬 안드로이드는 focusMode를 받는다)
    focus = cap.focusMode?.includes('continuous') ? await track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).then(() => '초점 자동', () => '초점 고정') : '초점 설정 없음';
    torch.hidden = !cap.torch; torch.setAttribute('aria-pressed', 'false');
  };
  await use(stream);
  torch.onclick = () => { const on = torch.getAttribute('aria-pressed') !== 'true'; track.applyConstraints({ advanced: [{ torch: on }] }).then(() => torch.setAttribute('aria-pressed', on)).catch(() => {}); };
  const cams = await backCams().catch(() => []);
  if (cams.length > 1) {
    lensBtn.hidden = false;
    lensBtn.onclick = async () => {
      const now = track.getSettings().deviceId, next = cams[(cams.findIndex((c) => c.deviceId === now) + 1) % cams.length];
      scan.stream.getTracks().forEach((t) => t.stop());
      try { await use(await camOpen(next.deviceId)); store.set('lens', next.deviceId); t0 = Date.now(); } catch { toast('그 렌즈는 열 수 없어요'); await use(await camOpen()); }
    };
  }

  let native = null, why = '';
  if ('BarcodeDetector' in window && (await BarcodeDetector.getSupportedFormats().catch(() => [])).includes('ean_13')) native = new BarcodeDetector({ formats: ['ean_13'] });
  else why = '폰 인식기 없음';
  const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
  // 바코드는 화면 가운데 띠에 오므로, 영상 가운데 넓은 띠만 잘라 ZXing에 넘긴다
  const grab = () => {
    const w = video.videoWidth, h = video.videoHeight, ch = Math.round(h * 0.5);
    cv.width = w; cv.height = ch; cx.drawImage(video, 0, (h - ch) / 2, w, ch, 0, 0, w, ch);
    return cx.getImageData(0, 0, w, ch);
  };
  let t0 = Date.now(), tries = 0, fails = 0, other = '', zxOn = false;
  const show = () => {
    const sec = (Date.now() - t0) / 1000;
    if (sec > 6) msg.innerHTML = '조금 떨어져서 찍어 보세요<br>흐리면 초점이 안 맞은 거예요';
    if (sec > 3) st.textContent = [`${video.videoWidth}×${video.videoHeight}`, focus, track.label.replace(/,.*$/, ''), native ? '폰 인식기' : '', zxOn ? '앱 인식기' : '', why, `${tries}번 읽어 봄`].filter(Boolean).join(' · ') + (other ? `\n읽은 번호 ${other}는 책 바코드가 아니에요` : '');
  };
  const tick = async () => {
    if (!scan?.alive) return;
    if (video.readyState >= 2 && video.videoWidth) {
      tries++;
      let codes = [];
      if (native) {
        try { codes = (await native.detect(video)).map((x) => x.rawValue); fails = 0; }
        catch (e) { if (++fails >= 3) { native = null; why = `폰 인식기 오류(${e.name})`; } }
      }
      if (!codes.length && (!native || Date.now() - t0 > 2000)) {
        const Z = await loadZx();
        if (Z) zxOn = true;
        if (Z && scan?.alive) codes = (await Z.readBarcodes(grab(), { formats: ['EAN13'], tryHarder: true, maxNumberOfSymbols: 1 }).catch(() => [])).map((x) => x.text);
        else if (!Z) why = '앱 인식기를 받지 못함';
      }
      const hit = codes.find(isIsbn);
      if (hit && scan?.alive) { navigator.vibrate?.(40); history.back(); return lookup(hit); }
      if (codes[0]) other = codes[0];
      show();
    }
    setTimeout(tick, 150);
  };
  tick();
}
function stopScan() {
  if (!scan) return;
  scan.alive = false;
  scan.stream.getTracks().forEach((t) => t.stop());
  scan.el.remove();
  scan = null;
}
function paintSheet(kind) {
  sheetOpen = kind;
  const body = $('#sheetBody');
  body.innerHTML = SHEETS[kind](sheetCtx);
  SHEET_BIND[kind]?.(body, sheetCtx);
  $$('[data-to]', body).forEach((b) => b.onclick = () => paintSheet(b.dataset.to));
  ($('[autofocus]', body) || $('.pick, .bk, .btn', body))?.focus({ preventScroll: true });
}
function openSheet(kind, ctx = {}) {
  sheetCtx = { ...ctx, kind };
  history.pushState({ lvl: lvl() + 1, sheet: kind }, '', location.hash);
  syncSheet();
}
function closeSheet() { if (history.state?.sheet) history.back(); else syncSheet(); }
function syncSheet() {
  const sh = $('#sheet'); const kind = history.state?.sheet;
  // 앞으로 가기로 되살아난 시트처럼 내용이 없는 시트는 열지 않는다
  if (kind && sheetCtx?.kind === kind) {
    if (!sheetOpen) paintSheet(kind); // 열려 있는 시트는 다시 그리지 않는다(쓰던 글 보존)
    sh.hidden = false; document.body.classList.add('locked');
    requestAnimationFrame(() => sh.classList.add('on'));
  } else if (sheetOpen || !sh.hidden) {
    sheetOpen = null; const { closed } = sheetCtx || {}; if (closed) { sheetCtx.closed = null; closed(); }
    sh.classList.remove('on'); document.body.classList.remove('locked');
    setTimeout(() => { if (!sheetOpen) sh.hidden = true; }, 240);
  }
}

/* ── 다른 앱에서 공유로 받은 글: 문장 담기로 바로 연다 ── */
function takeShare() {
  const sp = new URLSearchParams(location.search);
  if (!sp.has('text') && !sp.has('title')) return;
  const text = [sp.get('text'), sp.get('title')].find((v) => v && v.trim());
  history.replaceState({ lvl: 0 }, '', '/#/');
  if (!text) return;
  const d = freshDraft('quote');
  d.source.quote = text.trim().slice(0, 2000);
  store.set('draft', { ...d, shared: true });
  if (store.get('intro')) history.pushState({ lvl: 1 }, '', '#/write?kind=quote');
}

/* ── 시작 ── */
measure();
papers = $$('.sh').map((c) => Sheet(c));
applyLook();
if (history.state?.sheet) history.replaceState({ lvl: lvl() }, '', location.hash); // 새로 열면 시트는 닫힌 채로
takeShare();
route();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
