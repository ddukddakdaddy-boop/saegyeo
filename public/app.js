'use strict';
/* 싹다새겨: 읽은 책과 떠오른 생각을 내 말로 새기고, 7일·30일 뒤 다시 꺼내 보는 앱.
   기록은 이 폰(IndexedDB)에만 저장한다. 서버에는 책 찾기와 알림 구독만 간다. */

const VERSION = '0.1.0';

/* ── 작은 도구 ── */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem('sg.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { localStorage.setItem('sg.' + k, JSON.stringify(v)); },
};
const pad = (n) => String(n).padStart(2, '0');
const dk = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const icon = (id) => `<svg><use href="#i-${id}"/></svg>`;
let toastT;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2400);
}

/* ── 테마와 글자 크기 ── */
const darkMq = matchMedia('(prefers-color-scheme: dark)');
function applyLook() {
  const t = store.get('theme', 'system');
  const dark = t === 'dark' || (t === 'system' && darkMq.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.size = store.get('size', 'm');
  $('meta[name="theme-color"]').content = dark ? '#141210' : '#FAF8F5';
}
darkMq.addEventListener('change', applyLook);

/* ── 기록 묶음: 이번 주 새긴 날, 이번 달 숫자 ── */
async function load() {
  const [books, cards] = await Promise.all([DB.all('books'), DB.all('cards')]);
  return { books, cards };
}
// 월요일부터 일요일까지, 생각을 담거나 덧쓴 날
function weekDays(cards) {
  const days = new Set(cards.flatMap((c) => [c.createdAt, ...(c.adds || []).map((a) => a.at)]).map((t) => dk(new Date(t))));
  const now = new Date(); const mon = new Date(now); mon.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(mon); d.setDate(mon.getDate() + i);
    return { label: WEEK[d.getDay()], on: days.has(dk(d)), today: dk(d) === dk(now) };
  });
}
const weekHtml = (w) => `<div class="week">${w.map((d) => `<div><i class="${d.on ? 'on' : d.today ? 'today' : ''}"></i><span>${d.label}</span></div>`).join('')}</div>`;

/* ── 화면 이동: 뒤로 가기는 앱을 닫지 않고 앞 화면(또는 열린 시트)부터 닫는다 ── */
const TABS = { '': 'today', shelf: 'shelf', thoughts: 'thoughts', review: 'review' };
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

let shownHash = null;
addEventListener('popstate', () => {
  // 같은 화면에서 시트만 닫힌 경우에는 화면을 다시 그리지 않는다
  if (location.hash === shownHash) syncSheet(); else route();
});
document.addEventListener('click', (e) => {
  const tab = e.target.closest('#tabs a, [data-home]');
  if (tab) {
    e.preventDefault();
    const target = tab.getAttribute('href');
    if (location.hash === target || (target === '#/' && !parse().name)) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    // 탭끼리는 바꿔 끼우고, 오늘로는 뒤로 돌아간다
    if (target === '#/') home(); else if (lvl() === 0) push(target); else replace(target);
    return;
  }
  const go = e.target.closest('a[data-push]');
  if (go) { e.preventDefault(); push(go.getAttribute('href')); return; }
  const b = e.target.closest('[data-back]');
  if (b) { back(b.dataset.back); return; }
  if (e.target.closest('#addBtn, [data-add]')) { openSheet('add'); return; }
  if (e.target.closest('[data-close]')) closeSheet();
});

let seq = 0;
async function route() {
  const my = ++seq;
  const app = $('#app'), view = $('#view');
  if (!store.get('intro')) { app.classList.add('no-tabs'); view.innerHTML = renderIntro(); shownHash = location.hash; bindIntro(view); return; }
  const r = parse();
  const fn = { '': renderToday, shelf: renderShelf, thoughts: renderThoughts, review: renderReview, settings: renderSettings }[r.name];
  if (!fn) { replace('#/'); return; }
  const tab = TABS[r.name];
  app.classList.toggle('no-tabs', !tab);
  $$('#tabs a').forEach((a) => a.classList.toggle('on', a.dataset.tab === tab));
  const data = await load();
  if (my !== seq) return; // 그새 다른 화면으로 옮겨 갔다
  view.innerHTML = fn(r, data);
  if (location.hash !== shownHash) window.scrollTo(0, 0);
  shownHash = location.hash;
  bind[r.name]?.(r, view, data);
  syncSheet();
}
const bind = {};

/* ── 처음 안내: 권한을 묻기 전에, 기록이 어디에 남는지 먼저 알린다 ── */
function renderIntro() {
  return `<div class="intro">
    <img class="logo" src="/icon-192.png" alt="" width="64" height="64">
    <h1>읽고, 떠올리고,<br>내 말로 새겨요</h1>
    <p>마음에 닿은 문장이나 오늘 떠오른 생각을 담고, 며칠 뒤 다시 꺼내 지금 생각을 덧써요.</p>
    <ul class="points">
      <li><span class="ic">${icon('phone')}</span><div><b>기록은 이 폰에만 남아요</b><span>로그인이 없고, 내가 쓴 생각은 서버로 보내지 않아요. 운영자도 볼 수 없어요.</span></div></li>
      <li><span class="ic">${icon('cloud')}</span><div><b>서버로 가는 건 꼭 필요한 것만</b><span>책을 찾을 때 검색어, 알림을 켤 때 알림 받을 주소만 보내요.</span></div></li>
      <li><span class="ic">${icon('lock')}</span><div><b>폰을 바꿀 땐 백업 파일로</b><span>설정에서 기록을 파일 하나로 받아 새 폰에서 불러올 수 있어요.</span></div></li>
    </ul>
    <div class="grow"></div>
    <button class="btn" type="button" id="start">시작하기</button>
    <p class="fine">시작하면 <a href="/privacy.html">개인정보 처리방침</a>에 따라 처리돼요.</p>
  </div>`;
}
function bindIntro(view) {
  $('#start', view).onclick = async () => {
    store.set('intro', Date.now());
    await DB.persist();
    replace('#/');
  };
}

/* ── 오늘 ── */
function renderToday(r, { books, cards }) {
  const now = new Date();
  const reading = books.filter((b) => b.status === 'reading');
  const top = `<header class="top"><div class="grow"><div class="date">${now.getMonth() + 1}월 ${now.getDate()}일 ${WEEK[now.getDay()]}요일</div>
      <h1>${cards.length ? '오늘도 한 줄<br>새겨 볼까요' : '오늘 떠오른 생각을<br>담아 볼까요'}</h1></div>
      <a class="icon-btn" href="#/settings" data-push aria-label="설정">${icon('gear')}</a></header>`;
  const start = cards.length ? '' : `<section class="card">
      <p class="eyebrow">${icon('pen')}처음 담기</p>
      <h2>책 문장이 없어도 괜찮아요</h2>
      <p class="muted">읽다가 마음에 닿은 문장도, 오늘 겪은 일에서 떠오른 생각도 같은 카드로 담아요.</p>
      <div class="btns"><button class="btn" type="button" data-add>${icon('plus')}담기</button></div>
    </section>`;
  const shelf = reading.length
    ? reading.slice(0, 4).map((b) => `<div class="card" style="margin:0"><b>${esc(b.title)}</b></div>`).join('')
    : `<section class="card"><p class="muted">책장에 읽는 중인 책을 넣으면 여기에 보여요.</p></section>`;
  return `${top}${start}
    <div class="sec-h"><h2>읽는 중</h2><a href="#/shelf">책장 전체</a></div>
    ${shelf}
    <section class="card"><div class="sec-h" style="margin:0"><h2 style="font-size:.9375rem">이번 주 새긴 날</h2><span class="muted" style="color:var(--ok);font-weight:600">${weekDays(cards).filter((d) => d.on).length}일</span></div>${weekHtml(weekDays(cards))}</section>`;
}

/* ── 책장 ── */
const SHELF = [['reading', '읽는 중'], ['done', '다 읽음'], ['want', '읽고 싶음']];
let shelfTab = 'reading';
function renderShelf(r, { books }) {
  const list = books.filter((b) => b.status === shelfTab);
  const seg = `<div class="seg tabs3" role="tablist">${SHELF.map(([k, l]) => `<button type="button" role="tab" aria-selected="${k === shelfTab}" class="${k === shelfTab ? 'on' : ''}" data-shelf="${k}">${l} ${books.filter((b) => b.status === k).length}</button>`).join('')}</div>`;
  const body = list.length
    ? list.map((b) => `<div class="card"><b>${esc(b.title)}</b><p class="muted">${esc(b.author || '')}</p></div>`).join('')
    : `<div class="empty"><div class="art">${icon('shelf')}</div><b>${books.length ? '이 칸은 비어 있어요' : '책장이 비어 있어요'}</b>
        <p>바코드를 찍거나 제목으로 찾아 책을 넣어요.</p>
        <button class="btn" type="button" disabled>${icon('plus')}책 넣기<span class="soon">다음 단계</span></button></div>`;
  return `<header class="top"><div class="grow"><h1 class="page">책장</h1></div></header>${seg}${body}`;
}
bind.shelf = (r, view) => {
  $$('[data-shelf]', view).forEach((b) => b.onclick = () => { shelfTab = b.dataset.shelf; route(); });
};

/* ── 생각 ── */
function renderThoughts(r, { cards }) {
  return `<header class="top"><div class="grow"><h1 class="page">생각</h1></div></header>
    <label class="search">${icon('search')}<input type="search" placeholder="책, 저자, 낱말로 찾기" aria-label="생각 찾기"${cards.length ? '' : ' disabled'}></label>
    ${cards.length ? '' : `<div class="empty"><div class="art">${icon('bulb')}</div><b>아직 새긴 생각이 없어요</b>
      <p>가운데 + 버튼으로 첫 생각을 담아 보세요. 담은 생각은 모두 여기에 모여요.</p>
      <button class="btn" type="button" data-add>${icon('plus')}담기</button></div>`}`;
}

/* ── 돌아보기 ── */
function renderReview(r, { cards }) {
  const now = new Date(); const ym = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
  const month = cards.filter((c) => dk(new Date(c.createdAt)).startsWith(ym));
  const did = cards.filter((c) => c.todo?.status === 'done' && dk(new Date(c.todo.at)).startsWith(ym)).length;
  const w = weekDays(cards);
  return `<header class="top"><div class="grow"><div class="date">${now.getMonth() + 1}월</div><h1 class="page">돌아보기</h1></div></header>
    <div class="stats">
      <div class="stat"><b>${month.length}</b><span>이번 달 새긴 생각</span></div>
      <div class="stat ok"><b>${did}</b><span>이번 달 해 본 일</span></div>
    </div>
    <section class="card"><div class="sec-h" style="margin:0"><h2 style="font-size:.9375rem">이번 주 새긴 날</h2><span class="muted" style="color:var(--ok);font-weight:600">${w.filter((d) => d.on).length}일</span></div>${weekHtml(w)}</section>
    ${cards.length ? '' : '<p class="foot-note">생각을 담으면 이곳에 숫자가 쌓여요.</p>'}`;
}

/* ── 설정 ── */
const seg = (name, cur, opts) => `<div class="seg" role="radiogroup">${opts.map(([v, l]) => `<button type="button" role="radio" aria-checked="${v === cur}" class="${v === cur ? 'on' : ''}" data-${name}="${v}">${l}</button>`).join('')}</div>`;
function renderSettings() {
  return `<header class="bar"><button class="icon-btn" type="button" data-back="#/" aria-label="뒤로">${icon('back')}</button><h1>설정</h1></header>
    <p class="group-t">화면</p>
    <div class="group">
      <div class="row"><div class="grow">화면 모드</div>${seg('theme', store.get('theme', 'system'), [['system', '기기'], ['light', '밝게'], ['dark', '어둡게']])}</div>
      <div class="row"><div class="grow">글자 크기</div>${seg('size', store.get('size', 'm'), [['m', '보통'], ['l', '크게']])}</div>
    </div>
    <p class="group-t">기록</p>
    <div class="group">
      <div class="row"><div class="grow">저장 위치<small id="persist">이 폰 안에만 저장돼요</small></div></div>
      <div class="row"><div class="grow">백업 파일 받기·불러오기<span class="soon">다음 단계</span><small>폰을 바꿀 때 기록을 옮겨요</small></div></div>
    </div>
    <p class="group-t">알림</p>
    <div class="group">
      <div class="row"><div class="grow">근무표 맞춤 알림<span class="soon">다음 단계</span><small>근무 패턴에 맞춰 다시 꺼낼 생각을 알려 드려요</small></div></div>
    </div>
    <p class="group-t">정보</p>
    <div class="group">
      <a class="row" href="/privacy.html"><div class="grow">개인정보 처리방침</div>${icon('next')}</a>
    </div>
    <p class="foot-note">싹다새겨 ${VERSION} · 뚝딱대디</p>`;
}
bind.settings = async (r, view) => {
  $$('[data-theme]', view).forEach((b) => b.onclick = () => { store.set('theme', b.dataset.theme); applyLook(); route(); });
  $$('[data-size]', view).forEach((b) => b.onclick = () => { store.set('size', b.dataset.size); applyLook(); route(); });
  let kept = false;
  try { kept = await navigator.storage?.persisted?.(); } catch {}
  const el = $('#persist', view);
  if (el) el.textContent = kept ? '이 폰 안에만 저장돼요 · 지워지지 않게 보호 중' : '이 폰 안에만 저장돼요';
};

/* ── 담기 시트 ── */
function sheetHtml(kind) {
  if (kind === 'add') return `<h2 id="sheetT">무엇을 담을까요?</h2>
    <button class="pick" type="button" disabled><span class="ic">${icon('pen')}</span><span class="grow"><b>생각 바로 쓰기<span class="soon">다음 단계</span></b><small>책 문장 없이 떠오른 생각을 바로 적어요</small></span></button>
    <button class="pick" type="button" disabled><span class="ic">${icon('quote')}</span><span class="grow"><b>책 문장 담기<span class="soon">다음 단계</span></b><small>붙여넣거나 공유로 받은 문장을 내 말로 새겨요</small></span></button>
    <div class="btns"><button class="btn ghost" type="button" data-close>닫기</button></div>`;
  return '';
}
function openSheet(kind) {
  history.pushState({ lvl: lvl() + 1, sheet: kind }, '', location.hash);
  syncSheet();
}
function closeSheet() { if (history.state?.sheet) history.back(); else syncSheet(); }
function syncSheet() {
  const sh = $('#sheet'); const kind = history.state?.sheet;
  if (kind) {
    $('#sheetBody').innerHTML = sheetHtml(kind);
    sh.hidden = false; document.body.classList.add('locked');
    requestAnimationFrame(() => sh.classList.add('on'));
    $('.pick:not(:disabled), .btn', sh)?.focus({ preventScroll: true });
  } else if (!sh.hidden) {
    sh.classList.remove('on'); document.body.classList.remove('locked');
    setTimeout(() => { if (!history.state?.sheet) sh.hidden = true; }, 240);
  }
}

/* ── 시작 ── */
applyLook();
if (history.state?.sheet) history.replaceState({ lvl: lvl() }, '', location.hash); // 새로 열면 시트는 닫힌 채로
route();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
