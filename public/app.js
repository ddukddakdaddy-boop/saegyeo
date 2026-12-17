'use strict';
/* 싹다새겨: 읽은 책과 떠오른 생각을 내 말로 새기고, 7일·30일 뒤 다시 꺼내 보는 앱.
   기록은 이 폰(IndexedDB)에만 저장한다. 서버에는 책 찾기와 알림 구독만 간다. */

const VERSION = '0.4.1';

/* ── 작은 도구 ── */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem('sg.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { localStorage.setItem('sg.' + k, JSON.stringify(v)); },
  del(k) { localStorage.removeItem('sg.' + k); },
};
const pad = (n) => String(n).padStart(2, '0');
const dk = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (t, n) => { const d = new Date(t); d.setDate(d.getDate() + n); return dk(d); };
const md = (t) => { const d = new Date(t); return `${d.getMonth() + 1}월 ${d.getDate()}일`; };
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

/* ── 기록 묶음 ── */
async function load() {
  const [books, cards] = await Promise.all([DB.all('books'), DB.all('cards')]);
  cards.sort((a, b) => b.createdAt - a.createdAt);
  books.sort((a, b) => b.createdAt - a.createdAt);
  return { books, cards, byId: new Map(books.map((b) => [b.id, b])) };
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
function weekCard(cards) {
  const w = weekDays(cards);
  return `<section class="card"><div class="sec-h tight"><h2>이번 주 새긴 날</h2><span class="ok-n">${w.filter((d) => d.on).length}일</span></div>
    <div class="week">${w.map((d) => `<div><i class="${d.on ? 'on' : d.today ? 'today' : ''}"></i><span>${d.label}</span></div>`).join('')}</div></section>`;
}

/* ── 생각 카드 읽기: 출처, 세 줄 이름, 내 말 ── */
const SOURCES = [['none', '없음'], ['book', '책'], ['person', '사람·대화'], ['event', '겪은 일']];
const lineNames = (type) => (type === 'book' ? ['뜻', '내 삶에선', '오늘 해 볼 한 가지'] : ['어떤 장면이었나', '내 생각은', '해 볼 한 가지']);
function srcLabel(c, byId) {
  const s = c.source || {};
  if (s.type === 'book') return (byId.get(s.bookId)?.title || s.title || '책 문장') + (s.page ? ` · ${s.page}쪽` : '');
  if (s.type === 'person') return '대화' + (s.who ? ` · ${s.who}` : '');
  if (s.type === 'event') return '겪은 일';
  return '떠오른 생각';
}
const srcIcon = (c) => ({ book: 'shelf', person: 'chat', event: 'spark' }[c.source?.type] || 'bulb');
const mine = (c) => (c.form === 'three' ? (c.lines || []).filter((l) => l.trim()).join(' / ') : (c.text || '').trim());
function cardItem(c, byId) {
  const q = c.source?.type === 'book' && c.source.quote;
  const m = mine(c);
  return `<a class="tc" href="#/card/${c.id}" data-push>
    <p class="src">${icon(srcIcon(c))}<span>${esc(srcLabel(c, byId))}</span><time>${md(c.createdAt)}</time></p>
    ${q ? `<p class="q">${esc(q)}</p>` : ''}
    ${m ? `<p class="body">${esc(m)}</p>` : '<p class="body yet">아직 내 말로 새기기 전이에요</p>'}
  </a>`;
}
// 표지가 없는 책은 제목 첫 글자로 표지를 대신한다
const cover = (b, cls = '') => `<span class="cv ${cls}" aria-hidden="true"${!b.cover && HEX.test(b.color) ? ` style="background:${b.color};color:#FFFFFF"` : ''}>${b.cover ? `<img src="${esc(b.cover)}" alt="" loading="lazy">` : esc([...(b.title || '책').trim()][0] || '책')}</span>`;
const bookRow = (b, n, tag = 'a') => `<${tag} class="bk" ${tag === 'a' ? `href="#/book/${b.id}" data-push` : `type="button" data-pick="${b.id}"`}>${cover(b)}
  <span class="grow"><b>${esc(b.title)}</b><small>${esc(b.author || '지은이 모름')}</small></span>${n ? `<span class="cnt">${n}</span>` : ''}${tag === 'a' ? icon('next') : ''}</${tag}>`;
const countBy = (cards) => cards.reduce((m, c) => (c.source?.bookId ? m.set(c.source.bookId, (m.get(c.source.bookId) || 0) + 1) : m), new Map());
const seg = (name, cur, opts) => `<div class="seg" role="radiogroup">${opts.map(([v, l]) => `<button type="button" role="radio" aria-checked="${v === cur}" class="${v === cur ? 'on' : ''}" data-${name}="${v}">${l}</button>`).join('')}</div>`;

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
// 시트에서 다른 화면으로 갈 때: 시트 자리를 새 화면으로 바꿔 끼운다(뒤로 가면 시트를 연 화면)
function fromSheet(hash) { history.replaceState({ lvl: lvl() }, '', hash); route(); }
// 확인 시트에서 지운 뒤: 시트와 그 시트를 연 화면을 함께 닫는다
function leave(fallback) { if (lvl() >= 2) history.go(-2); else { history.replaceState({ lvl: 0 }, '', fallback); route(); } }

let shownHash = null;
addEventListener('popstate', () => {
  if (scan && !history.state?.scan) stopScan();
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
  const fn = VIEWS[r.name];
  if (!fn) { replace('#/'); return; }
  const tab = TABS[r.name];
  app.classList.toggle('no-tabs', !tab);
  $$('#tabs a').forEach((a) => a.classList.toggle('on', a.dataset.tab === tab));
  const data = await load();
  if (my !== seq) return; // 그새 다른 화면으로 옮겨 갔다
  const html = fn(r, data);
  if (html == null) return; // 그 화면이 직접 다른 곳으로 보냈다
  view.innerHTML = html;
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
    if (store.get('draft')?.shared) push('#/write?kind=quote'); // 공유로 처음 들어왔으면 바로 담기 화면
  };
}

/* ── 오늘 ── */
function renderToday(r, { books, cards, byId }) {
  const now = new Date();
  const reading = books.filter((b) => b.status === 'reading');
  const n = countBy(cards);
  const top = `<header class="top"><div class="grow"><div class="date">${now.getMonth() + 1}월 ${now.getDate()}일 ${WEEK[now.getDay()]}요일</div>
      <h1>${cards.length ? '오늘도 한 줄<br>새겨 볼까요' : '오늘 떠오른 생각을<br>담아 볼까요'}</h1></div>
      <a class="icon-btn" href="#/settings" data-push aria-label="설정">${icon('gear')}</a></header>`;
  const first = cards.length ? '' : `<section class="card">
      <p class="eyebrow">${icon('pen')}처음 담기</p>
      <h2>책 문장이 없어도 괜찮아요</h2>
      <p class="muted">읽다가 마음에 닿은 문장도, 오늘 겪은 일에서 떠오른 생각도 같은 카드로 담아요.</p>
      <div class="btns"><button class="btn" type="button" data-add>${icon('plus')}담기</button></div>
    </section>`;
  const recent = cards.length ? `<div class="sec-h first"><h2>최근 새긴 생각</h2><a href="#/thoughts">전체 ${cards.length}</a></div>
    <div class="list">${cards.slice(0, 2).map((c) => cardItem(c, byId)).join('')}</div>` : '';
  const shelf = reading.length
    ? `<div class="group">${reading.slice(0, 3).map((b) => bookRow(b, n.get(b.id))).join('')}</div>`
    : `<section class="card"><p class="muted">책장에 읽는 중인 책을 넣으면 여기에 보여요.</p></section>`;
  return `${top}${first}${recent}
    <div class="sec-h"><h2>읽는 중</h2><a href="#/shelf">책장 전체</a></div>
    ${shelf}<div class="gap"></div>${weekCard(cards)}`;
}

/* ── 책장: 책등이 꽂힌 선반. 줄마다 생각을 가장 많이 담은 책은 표지가 보이게 세운다 ── */
const STATUS = [['reading', '읽는 중'], ['done', '다 읽음'], ['want', '읽고 싶음']];
const SORTS = [['done', '다 읽은 순'], ['title', '제목 순'], ['many', '생각 많은 순']];
let shelfTab = 'reading', shelfQ = null;
// 책마다 늘 같은 높이가 나오도록 id로 정한다. 색은 넣을 때 고른 책등 색, 없으면 id로 정한 색
const HEX = /^#[0-9A-F]{6}$/i;
const hash = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const spineSize = (t) => { const n = (t || '').replace(/\s/g, '').length; return n <= 14 ? 0.78 : n <= 26 ? 0.72 : 0.66; };
function spine(b, n) {
  // 긴 제목은 키 큰 책등에 써서 줄 수를 줄인다
  const h = hash(b.id), long = (b.title || '').replace(/\s/g, '').length > 10, ht = long ? 142 + (h % 11) : 124 + (h % 29);
  const tone = HEX.test(b.color) ? `" style="--b:${b.color};--f:#FFFFFF;--d:rgba(255,255,255,.3);` : ` t${h % 8}" style="`;
  return `<a class="bs${b.cover ? ' has-ci' : ''}" href="#/book/${b.id}" data-push data-n="${n || 0}" aria-label="${esc(b.title)}, ${esc(b.author || '지은이 모름')}, 담은 생각 ${n || 0}개">
    <span class="sp${tone}--h:${ht}px;--fs:${spineSize(b.title)}rem">${b.cover ? `<img class="ci" src="${esc(b.cover)}" alt="" loading="lazy">` : ''}<i class="bd"></i>
    <b class="tt">${esc(b.title)}</b><span class="ft"><small class="au">${esc(b.author || '')}</small>${n ? `<em class="n">${n}</em>` : ''}</span></span></a>`;
}
const shelfBox = (list, n) => `<div class="cab"><div class="shelf">${list.map((b) => spine(b, n.get(b.id))).join('')}
  <button class="bs add" type="button" data-newbook aria-label="책 넣기"><span class="slot">${icon('plus')}</span></button></div></div>`;
function shelfBody(list, n) {
  if (shelfTab !== 'done') return shelfBox(list, n);
  const sort = store.get('shelfSort', 'done');
  const at = (b) => b.doneAt || b.createdAt;
  if (sort === 'title') return shelfBox([...list].sort((a, b) => a.title.localeCompare(b.title, 'ko')), n);
  if (sort === 'many') return shelfBox([...list].sort((a, b) => (n.get(b.id) || 0) - (n.get(a.id) || 0) || at(b) - at(a)), n);
  // 다 읽은 순: 읽은 해마다 칸을 나눈다
  const years = new Map();
  [...list].sort((a, b) => at(b) - at(a)).forEach((b) => { const y = new Date(at(b)).getFullYear(); years.set(y, [...(years.get(y) || []), b]); });
  return [...years].map(([y, bs]) => `<p class="yr">${y}년<span>${bs.length}권</span></p>${shelfBox(bs, n)}`).join('');
}
function renderShelf(r, { books, cards }) {
  const list = books.filter((b) => b.status === shelfTab);
  const n = countBy(cards);
  const top = `<header class="top"><div class="grow"><h1 class="page">책장</h1></div>
    <button class="icon-btn" type="button" id="shelfFind" aria-label="책장에서 찾기" aria-expanded="${shelfQ != null}">${icon(shelfQ != null ? 'x' : 'search')}</button></header>`;
  const find = shelfQ != null ? `<label class="search">${icon('search')}<input id="sq" type="search" placeholder="제목이나 지은이로 찾기" aria-label="책 찾기" value="${esc(shelfQ)}" enterkeyhint="search"></label>` : '';
  const tabs = `<div class="seg tabs3" role="tablist">${STATUS.map(([k, l]) => `<button type="button" role="tab" aria-selected="${k === shelfTab}" class="${k === shelfTab ? 'on' : ''}" data-shelf="${k}">${l} ${books.filter((b) => b.status === k).length}</button>`).join('')}</div>`;
  if (!list.length) return `${top}${find}${tabs}<div id="shelfBody"><div class="empty"><div class="art">${icon('shelf')}</div><b>${books.length ? '이 칸은 비어 있어요' : '책장이 비어 있어요'}</b>
      <p>읽고 있는 책, 다 읽은 책, 읽고 싶은 책을 넣어 두세요.</p>
      <button class="btn" type="button" data-newbook>${icon('plus')}책 넣기</button></div></div>`;
  const sum = list.reduce((t, b) => t + (n.get(b.id) || 0), 0);
  const sort = shelfTab === 'done' ? `<label class="sort"><span>${SORTS.find(([k]) => k === store.get('shelfSort', 'done'))[1]}</span>${icon('down')}
      <select id="shelfSort" aria-label="정렬">${SORTS.map(([k, l]) => `<option value="${k}"${k === store.get('shelfSort', 'done') ? ' selected' : ''}>${l}</option>`).join('')}</select></label>` : '';
  return `${top}${find}${tabs}<div id="shelfBody"><div class="shelf-h"><p>${list.length}권${sum ? ` · 담은 생각 ${sum}개` : ''}</p>${sort}</div>${shelfBody(list, n)}</div>`;
}
// 줄을 위에서부터 하나씩 재며 표지 세울 책을 고른다. 표지가 넓어 밀려난 책은 다음 줄에서 다시 잰다.
function layoutShelves(view) {
  $$('.shelf', view).forEach((sh) => {
    const items = $$('.bs:not(.add)', sh);
    items.forEach((x) => x.classList.remove('face'));
    let i = 0, lines = 0;
    while (i < items.length) {
      const top = items[i].offsetTop;
      let j = i, best = items[i];
      while (j < items.length && items[j].offsetTop === top) { if (+items[j].dataset.n > +best.dataset.n) best = items[j]; j++; }
      best.classList.add('face');
      while (i < items.length && items[i].offsetTop === top) i++;
      lines++;
    }
    const add = $('.add', sh);
    if (add && items.length && add.offsetTop !== items[items.length - 1].offsetTop) lines++;
    sh.classList.toggle('roomy', lines < 2); // 책이 적어도 빈 선반이 하나 더 보이게
  });
}
let shelfResize;
addEventListener('resize', () => { clearTimeout(shelfResize); shelfResize = setTimeout(() => parse().name === 'shelf' && layoutShelves($('#view')), 150); });
bind.shelf = (r, view, { books, cards }) => {
  const n = countBy(cards);
  const wire = () => $$('[data-newbook]', view).forEach((b) => b.onclick = () => openSheet('newbook', { status: shelfTab, done: route }));
  $$('[data-shelf]', view).forEach((b) => b.onclick = () => { shelfTab = b.dataset.shelf; route(); });
  $('#shelfFind', view).onclick = () => { shelfQ = shelfQ == null ? '' : null; route(); };
  const sel = $('#shelfSort', view);
  if (sel) sel.onchange = () => { store.set('shelfSort', sel.value); route(); };
  const body = $('#shelfBody', view), keep = body.innerHTML;
  const q = $('#sq', view);
  if (q) {
    const show = () => {
      const words = shelfQ.trim().toLowerCase().split(/\s+/).filter(Boolean);
      if (!words.length) { body.innerHTML = keep; wire(); layoutShelves(view); return; }
      const hit = books.filter((b) => words.every((w) => `${b.title} ${b.author || ''}`.toLowerCase().includes(w)));
      body.innerHTML = hit.length ? `<div class="group">${hit.map((b) => bookRow(b, n.get(b.id))).join('')}</div>` : '<p class="muted pad">찾는 책이 없어요. 다른 낱말로 찾아보세요.</p>';
    };
    q.oninput = () => { shelfQ = q.value; show(); };
    if (shelfQ.trim()) show();
    if (!shelfQ) q.focus();
  }
  wire();
  layoutShelves(view);
};

/* ── 책 한 권 ── */
function renderBook(r, { byId, cards }) {
  const b = byId.get(r.arg);
  if (!b) { replace('#/shelf'); return null; }
  const list = cards.filter((c) => c.source?.bookId === b.id);
  return `<header class="bar"><button class="icon-btn" type="button" data-back="#/shelf" aria-label="뒤로">${icon('back')}</button><h1></h1></header>
    <div class="bk-head">${cover(b, 'lg')}<div class="grow"><h1>${esc(b.title)}</h1><p class="muted">${esc(b.author || '지은이 모름')}${b.translator ? ` · 옮긴이 ${esc(b.translator)}` : ''}</p></div></div>
    ${seg('status', b.status, STATUS)}
    <div class="btns"><button class="btn" type="button" id="fromBook">${icon('quote')}이 책에서 담기</button></div>
    <div class="sec-h"><h2>담은 생각 ${list.length}</h2></div>
    ${list.length ? `<div class="list">${list.map((c) => cardItem(c, byId)).join('')}</div>` : '<p class="muted pad">마음에 닿은 문장을 담으면 여기에 모여요.</p>'}
    <button class="text-btn danger" type="button" id="delBook">책장에서 빼기</button>`;
}
bind.book = (r, view, { byId, cards }) => {
  const b = byId.get(r.arg);
  $$('[data-status]', view).forEach((x) => x.onclick = async () => {
    b.status = x.dataset.status;
    if (b.status === 'reading' && !b.startedAt) b.startedAt = Date.now();
    if (b.status === 'done' && !b.doneAt) b.doneAt = Date.now();
    await DB.put('books', b); route();
  });
  $('#fromBook', view).onclick = () => push(`#/write?kind=quote&book=${b.id}`);
  $('#delBook', view).onclick = () => {
    const mineList = cards.filter((c) => c.source?.bookId === b.id);
    openSheet('confirm', {
      title: '이 책을 책장에서 뺄까요?',
      body: mineList.length ? `이 책에서 담은 생각 ${mineList.length}개는 지우지 않고 그대로 둬요.` : '빼고 나면 되돌릴 수 없어요.',
      ok: '빼기',
      run: async () => {
        // 생각 카드에는 책 이름만 남겨 둔다
        for (const c of mineList) { c.source = { ...c.source, bookId: null, title: b.title }; await DB.put('cards', c); }
        await DB.del('books', b.id);
        toast('책장에서 뺐어요');
        leave('#/shelf');
      },
    });
  };
};

/* ── 생각: 책·저자·낱말로 찾기 ── */
let thoughtQ = '';
function findCards(cards, byId, q) {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return cards;
  return cards.filter((c) => {
    const b = byId.get(c.source?.bookId);
    const hay = [c.text, ...(c.lines || []), c.source?.quote, c.source?.who, c.source?.title, b?.title, b?.author, ...(c.adds || []).map((a) => a.text)].join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}
const foundHtml = (cards, byId) => {
  const list = findCards(cards, byId, thoughtQ);
  return list.length ? `<div class="list">${list.map((c) => cardItem(c, byId)).join('')}</div>` : '<p class="muted pad">찾는 생각이 없어요. 다른 낱말로 찾아보세요.</p>';
};
function renderThoughts(r, { cards, byId }) {
  const head = `<header class="top"><div class="grow"><h1 class="page">생각</h1></div></header>`;
  if (!cards.length) return `${head}<div class="empty"><div class="art">${icon('bulb')}</div><b>아직 새긴 생각이 없어요</b>
      <p>가운데 + 버튼으로 첫 생각을 담아 보세요. 담은 생각은 모두 여기에 모여요.</p>
      <button class="btn" type="button" data-add>${icon('plus')}담기</button></div>`;
  return `${head}<label class="search">${icon('search')}<input id="q" type="search" placeholder="책, 저자, 낱말로 찾기" aria-label="생각 찾기" value="${esc(thoughtQ)}" enterkeyhint="search"></label>
    <div id="found">${foundHtml(cards, byId)}</div>`;
}
bind.thoughts = (r, view, { cards, byId }) => {
  const q = $('#q', view); if (!q) return;
  q.oninput = () => { thoughtQ = q.value; $('#found', view).innerHTML = foundHtml(cards, byId); };
  q.onkeydown = (e) => { if (e.key === 'Enter') q.blur(); };
};

/* ── 생각 한 장 ── */
function renderCard(r, { cards, byId }) {
  const c = cards.find((x) => x.id === r.arg);
  if (!c) { replace('#/thoughts'); return null; }
  const s = c.source || {};
  const names = lineNames(s.type);
  const book = byId.get(s.bookId);
  const body = !mine(c)
    ? `<section class="card soft"><h2>내 말로 새겨 볼까요</h2><p class="muted">이 문장이 무슨 뜻인지, 내 삶 어디에 닿는지 한 줄만 적어도 충분해요.</p>
        <div class="btns"><a class="btn" href="#/write/${c.id}" data-push>${icon('pen')}새기기</a></div></section>`
    : c.form === 'three'
      ? `<dl class="lines">${c.lines.map((l, i) => (l ? `<div><dt>${names[i]}</dt><dd>${esc(l)}</dd></div>` : '')).join('')}</dl>`
      : `<p class="big">${esc(c.text)}</p>`;
  const edited = c.updatedAt && dk(new Date(c.updatedAt)) !== dk(new Date(c.createdAt));
  return `<header class="bar"><button class="icon-btn" type="button" data-back="#/thoughts" aria-label="뒤로">${icon('back')}</button><h1></h1>
      <a class="icon-btn" href="#/write/${c.id}" data-push aria-label="고치기">${icon('pen')}</a></header>
    <p class="src lg">${icon(srcIcon(c))}${book ? `<a href="#/book/${book.id}" data-push>${esc(srcLabel(c, byId))}</a>` : `<span>${esc(srcLabel(c, byId))}</span>`}</p>
    ${s.type === 'book' && s.quote ? `<blockquote class="q lg">${esc(s.quote)}</blockquote>` : ''}
    ${body}
    <div class="group meta">
      <div class="row"><div class="grow">담은 날</div><span class="muted">${md(c.createdAt)} ${WEEK[new Date(c.createdAt).getDay()]}요일</span></div>
      ${edited ? `<div class="row"><div class="grow">고친 날</div><span class="muted">${md(c.updatedAt)}</span></div>` : ''}
    </div>
    <button class="text-btn danger" type="button" id="delCard">이 생각 지우기</button>`;
}
bind.card = (r, view) => {
  $('#delCard', view).onclick = () => openSheet('confirm', {
    title: '이 생각을 지울까요?', body: '지우면 되돌릴 수 없어요.', ok: '지우기',
    run: async () => { await DB.del('cards', r.arg); toast('지웠어요'); leave('#/thoughts'); },
  });
};

/* ── 쓰기: 생각 바로 쓰기, 책 문장 담기, 고치기 ── */
// 쓰던 새 글은 기기에 임시로 남겨 두어, 뒤로 가거나 앱이 닫혀도 이어 쓸 수 있게 한다
let draft = null, restored = false;
const freshDraft = (kind, bookId) => ({
  id: null, kind, form: 'free', text: '', lines: ['', '', ''],
  source: { type: kind === 'quote' ? 'book' : 'none', bookId: bookId || null, title: '', quote: '', page: '', who: '' },
});
const dirty = (d) => !!(d && (d.text.trim() || d.lines.some((l) => l.trim()) || d.source.quote.trim() || d.source.who.trim()));
const keepDraft = () => { if (draft && !draft.id) { if (dirty(draft)) store.set('draft', draft); else store.del('draft'); } };

function renderWrite(r, { cards }) {
  restored = false;
  if (r.arg) {
    const c = cards.find((x) => x.id === r.arg);
    if (!c) { replace('#/thoughts'); return null; }
    draft = { id: c.id, kind: c.source?.type === 'book' ? 'quote' : 'free', form: c.form || 'free', text: c.text || '',
      lines: [...(c.lines || []), '', '', ''].slice(0, 3),
      source: { type: 'none', bookId: null, title: '', quote: '', who: '', ...c.source, page: String(c.source?.page || '') } };
  } else {
    const saved = store.get('draft');
    if (saved?.shared) { delete saved.shared; draft = saved; keepDraft(); }
    else if (dirty(saved)) { draft = saved; restored = true; }
    else draft = freshDraft(r.q.get('kind') === 'quote' ? 'quote' : 'free', r.q.get('book'));
  }
  const title = draft.id ? '고치기' : draft.kind === 'quote' ? '문장 담기' : '생각 쓰기';
  return `<header class="bar"><button class="icon-btn" type="button" data-back aria-label="닫기">${icon('x')}</button><h1>${title}</h1>
      <button class="save-btn" type="button" id="save">저장</button></header>
    <div id="wbody"></div>`;
}
function writeBody(byId) {
  const d = draft, s = d.source;
  const book = byId.get(s.bookId);
  const names = lineNames(s.type);
  const bookBtn = book
    ? `${cover(book, 'sm')}<span class="grow"><b>${esc(book.title)}</b><small>${esc(book.author || '다른 책 고르기')}</small></span>`
    : `<span class="cv sm add">${icon('plus')}</span><span class="grow"><b>책 고르기</b><small>책장에서 고르거나 새로 적어요</small></span>`;
  return `${restored ? `<p class="note">쓰던 글을 이어서 써요<button type="button" id="fresh">새로 쓰기</button></p>` : ''}
    <p class="lbl">어디서 떠올랐나요</p>
    <div class="chips" role="radiogroup" aria-label="출처">${SOURCES.map(([k, l]) => `<button type="button" role="radio" aria-checked="${k === s.type}" class="${k === s.type ? 'on' : ''}" data-src="${k}">${l}</button>`).join('')}</div>
    ${s.type === 'book' ? `<button class="field-btn" type="button" id="pickBook">${bookBtn}${icon('next')}</button>
      <label class="field"><span>마음에 닿은 문장</span><textarea id="quote" rows="3" placeholder="붙여넣거나 직접 적어요">${esc(s.quote)}</textarea></label>
      <label class="field page"><span>쪽</span><input id="page" inputmode="numeric" maxlength="5" placeholder="선택" value="${esc(s.page)}"></label>` : ''}
    ${s.type === 'person' ? `<label class="field"><span>누구와 나눈 말인가요</span><input id="who" maxlength="30" placeholder="예: 아이, 팀장님" value="${esc(s.who)}"></label>` : ''}
    <div class="lbl-row"><p class="lbl">내 말로</p>${seg('form', d.form, [['free', '자유롭게'], ['three', '세 줄']])}</div>
    ${d.form === 'three'
      ? names.map((n, i) => `<label class="field line"><span><em>${i + 1}</em>${n}</span><textarea data-line="${i}" rows="1"${i === 2 ? ' placeholder="작게, 오늘 할 수 있는 것으로"' : ''}>${esc(d.lines[i])}</textarea></label>`).join('')
      : `<textarea id="text" class="big-ta" rows="5" aria-label="내 생각" placeholder="${s.type === 'book' ? '이 문장이 내게 무슨 뜻인지 적어요' : '떠오른 생각을 그대로 적어요'}">${esc(d.text)}</textarea>`}
    <p class="hint">${d.form === 'three' ? '한 줄만 써도 저장돼요. 세 번째 줄은 해 볼 한 가지로 남아요.' : s.type === 'book' ? '내 생각은 나중에 써도 돼요. 문장만 먼저 담아 둘 수 있어요.' : '키보드의 마이크를 누르면 말로도 쓸 수 있어요.'}</p>`;
}
bind.write = (r, view, data) => {
  const wb = $('#wbody', view);
  const paint = (focus) => {
    wb.innerHTML = writeBody(data.byId);
    const d = draft, s = d.source;
    $$('[data-src]', wb).forEach((b) => b.onclick = () => { s.type = b.dataset.src; keepDraft(); paint(); });
    $$('[data-form]', wb).forEach((b) => b.onclick = () => {
      if (b.dataset.form === d.form) return;
      // 자유 글과 세 줄을 오가도 쓴 글은 잃지 않는다
      if (b.dataset.form === 'three' && d.text.trim() && !d.lines.some((l) => l.trim())) d.lines[1] = d.text.trim();
      if (b.dataset.form === 'free' && !d.text.trim()) d.text = d.lines.filter((l) => l.trim()).join('\n');
      d.form = b.dataset.form; keepDraft(); paint();
    });
    const on = (sel, fn) => { const el = $(sel, wb); if (el) el.oninput = () => { fn(el.value, el); keepDraft(); }; };
    on('#quote', (v) => { s.quote = v; });
    on('#page', (v, el) => { s.page = v.replace(/\D/g, ''); if (el.value !== s.page) el.value = s.page; });
    on('#who', (v) => { s.who = v; });
    on('#text', (v) => { d.text = v; });
    $$('[data-line]', wb).forEach((el) => el.oninput = () => { d.lines[+el.dataset.line] = el.value; keepDraft(); });
    const pick = $('#pickBook', wb);
    if (pick) pick.onclick = async () => {
      const { books } = await load();
      const choose = (b) => { s.bookId = b.id; s.title = b.title; data.byId.set(b.id, b); keepDraft(); closeSheet(); paint(); };
      openSheet(books.length ? 'pickbook' : 'newbook', { books, status: 'reading', choose });
    };
    const fresh = $('#fresh', wb);
    if (fresh) fresh.onclick = () => { store.del('draft'); draft = freshDraft(r.q.get('kind') === 'quote' ? 'quote' : 'free', r.q.get('book')); restored = false; paint(true); };
    if (focus) $('#quote, #text, [data-line]', wb)?.focus();
  };
  paint(!restored && !draft.id);
  $('#save', view).onclick = async () => {
    const d = draft, s = d.source;
    const lines = d.lines.map((l) => l.trim());
    const text = d.text.trim();
    const quote = s.type === 'book' ? s.quote.trim() : '';
    if (!(d.form === 'three' ? lines.some(Boolean) : text) && !quote) { toast('한 줄은 적어 주세요'); return; }
    const now = Date.now();
    const old = d.id ? await DB.get('cards', d.id) : null;
    const src = { type: s.type };
    if (s.type === 'book') Object.assign(src, { bookId: s.bookId || null, title: data.byId.get(s.bookId)?.title || s.title || '', quote, page: s.page ? +s.page : '' });
    if (s.type === 'person') src.who = s.who.trim();
    const todoText = d.form === 'three' ? lines[2] : '';
    const card = {
      // 다시 꺼낼 날(7일·30일 뒤)은 처음 담은 날 기준으로 정해 두고 고쳐도 바꾸지 않는다
      ...(old || { id: DB.id(), createdAt: now, adds: [], r7: addDays(now, 7), r30: addDays(now, 30) }),
      form: d.form,
      text: d.form === 'free' ? text : '',
      lines: d.form === 'three' ? lines : [],
      source: src,
      updatedAt: now,
      // 해 볼 한 가지가 그대로면 했는지 기록을 지키고, 바뀌면 새로 해 볼 일로 둔다
      todo: todoText ? (old?.todo?.text === todoText ? old.todo : { text: todoText, status: 'open', at: null }) : null,
    };
    await DB.put('cards', card);
    if (!d.id) store.del('draft');
    draft = null;
    toast(d.id ? '고쳤어요' : '새겼어요');
    if (d.id) back('#/card/' + card.id); else replace('#/card/' + card.id);
  };
};

/* ── 돌아보기 ── */
function renderReview(r, { cards }) {
  const now = new Date(); const ym = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
  const month = cards.filter((c) => dk(new Date(c.createdAt)).startsWith(ym));
  const did = cards.filter((c) => c.todo?.status === 'done' && c.todo.at && dk(new Date(c.todo.at)).startsWith(ym)).length;
  return `<header class="top"><div class="grow"><div class="date">${now.getMonth() + 1}월</div><h1 class="page">돌아보기</h1></div></header>
    <div class="stats">
      <div class="stat"><b>${month.length}</b><span>이번 달 새긴 생각</span></div>
      <div class="stat ok"><b>${did}</b><span>이번 달 해 본 일</span></div>
    </div>
    ${weekCard(cards)}
    ${cards.length ? '' : '<p class="foot-note">생각을 담으면 이곳에 숫자가 쌓여요.</p>'}`;
}

/* ── 설정 ── */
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

const VIEWS = { '': renderToday, shelf: renderShelf, book: renderBook, thoughts: renderThoughts, card: renderCard, write: renderWrite, review: renderReview, settings: renderSettings };

/* ── 시트: 담기, 책 고르기, 책 넣기(찾기·번호·확인), 확인 ── */
let sheetCtx = null, sheetOpen = null;
const SHEETS = {
  add: () => `<h2 id="sheetT">무엇을 담을까요?</h2>
    <button class="pick" type="button" data-go="#/write?kind=free"><span class="ic">${icon('pen')}</span><span class="grow"><b>생각 바로 쓰기</b><small>책 문장 없이 떠오른 생각을 바로 적어요</small></span></button>
    <button class="pick" type="button" data-go="#/write?kind=quote"><span class="ic">${icon('quote')}</span><span class="grow"><b>책 문장 담기</b><small>붙여넣거나 공유로 받은 문장을 내 말로 새겨요</small></span></button>
    <div class="btns"><button class="btn ghost" type="button" data-close>닫기</button></div>`,
  pickbook: ({ books }) => `<h2 id="sheetT">어느 책인가요?</h2>
    <div class="group pick-list">${[...books].sort((a, b) => (b.status === 'reading') - (a.status === 'reading')).map((b) => bookRow(b, 0, 'button')).join('')}</div>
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
      : `<p class="note">${f.isbn ? '국립중앙도서관에 아직 없는 책이에요. 찍은 바코드 번호는 채워 뒀어요.' : '책 정보를 적어 주세요. 제목만 있어도 돼요.'}</p>`}
    ${f.isbn && !f.lib ? `<label class="field"><span>ISBN</span><input value="${esc(f.isbn)}" readonly></label>` : ''}
    <label class="field"><span>제목${f.lib ? '' : ' <em class="req">꼭 적기</em>'}</span><input id="bfT" maxlength="120" autocomplete="off" value="${esc(f.title)}"${f.lib ? '' : ' autofocus'}></label>
    <label class="field"><span>지은이</span><input id="bfA" maxlength="80" autocomplete="off" value="${esc(f.author)}"></label>
    <button class="chip-btn" type="button" id="bfMove" hidden></button>
    <div class="two"><label class="field"><span>옮긴이</span><input id="bfR" maxlength="60" autocomplete="off" value="${esc(f.translator)}" placeholder="없으면 비워 두세요"></label>
      <label class="field"><span>출판사</span><input id="bfP" maxlength="60" autocomplete="off" value="${esc(f.publisher)}"></label></div>
    <label class="field page"><span>쪽수</span><input id="bfN" inputmode="numeric" maxlength="5" autocomplete="off" value="${f.pages || ''}"></label>
    ${f.cover ? '' : `<p class="lbl">책등 색</p><div class="swatches" role="radiogroup" aria-label="책등 색">${SWATCH.map(([c, l]) => `<button type="button" role="radio" aria-checked="${c === f.color}" aria-label="${l}" style="--c:${c}" data-sw="${c}"></button>`).join('')}</div>`}
    <p class="lbl">읽은 상태</p>${seg('nbs', f.status, STATUS)}
    <div class="btns"><button class="btn" type="button" id="bfSave">책장에 넣기</button></div>`,
  confirm: ({ title, body, ok }) => `<h2 id="sheetT">${esc(title)}</h2><p class="muted sheet-p">${esc(body)}</p>
    <div class="btns"><button class="btn ghost" type="button" data-close>그만두기</button><button class="btn danger" type="button" id="okBtn">${esc(ok)}</button></div>`,
};
const SHEET_BIND = {
  add: (el) => $$('[data-go]', el).forEach((b) => b.onclick = () => fromSheet(b.dataset.go)),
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
    $$('[data-sw]', el).forEach((b) => b.onclick = () => { f.color = b.dataset.sw; $$('[data-sw]', el).forEach((x) => x.setAttribute('aria-checked', x === b)); });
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
      else { shelfTab = status; closeSheet(); ctx.done?.(); }
    };
  },
  confirm: (el, ctx) => { $('#okBtn', el).onclick = () => ctx.run(); },
};
/* ── 책 넣기: 바코드·ISBN·제목 찾기. 책장에 저장하는 책 정보는 국립중앙도서관 값(/api/book)만 쓴다 ── */
const SWATCH = [['#8A5A3B', '갈색'], ['#2F4A6B', '남색'], ['#4F6B4A', '초록'], ['#B4472E', '다홍'], ['#8E6B2A', '겨자'], ['#3A3632', '먹색']];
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

/* ── 바코드 찍기: 크롬의 BarcodeDetector로 EAN-13을 읽는다. 못 쓰는 폰은 번호로 적기 ── */
let scan = null;
async function startScan() {
  const ok = 'BarcodeDetector' in window && navigator.mediaDevices?.getUserMedia
    && (await BarcodeDetector.getSupportedFormats().catch(() => [])).includes('ean_13');
  if (!ok) { toast('이 폰에서는 카메라로 읽을 수 없어 번호로 적어 주세요'); return paintSheet('isbn'); }
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false }); }
  catch { toast('카메라를 쓸 수 없어요. 번호로 적어 주세요'); return paintSheet('isbn'); }
  const el = document.createElement('div');
  el.className = 'scan';
  el.innerHTML = `<video playsinline muted autoplay></video>
    <div class="scan-top"><button class="icon-btn" type="button" data-sc="x" aria-label="닫기">${icon('x')}</button><b>바코드 찍기</b>
      <button class="icon-btn" type="button" data-sc="torch" aria-label="플래시 켜기" aria-pressed="false" hidden>${icon('flash')}</button></div>
    <div class="scan-frame" aria-hidden="true"><i></i></div>
    <p class="scan-msg">책 뒤표지의 바코드를<br>네모 안에 맞춰 주세요</p>
    <p class="scan-sub">978로 시작하는 바코드예요. 맞으면 저절로 넘어가요.</p>
    <div class="scan-foot"><button class="btn" type="button" data-sc="type">ISBN 번호로 적기</button></div>`;
  document.body.append(el);
  const video = $('video', el), track = stream.getVideoTracks()[0];
  video.srcObject = stream;
  scan = { el, stream, alive: true };
  history.pushState({ ...history.state, scan: 1 }, '', location.hash);
  if (track.getCapabilities?.().torch) {
    const t = $('[data-sc="torch"]', el); t.hidden = false;
    t.onclick = () => { const on = t.getAttribute('aria-pressed') !== 'true'; track.applyConstraints({ advanced: [{ torch: on }] }).then(() => t.setAttribute('aria-pressed', on)).catch(() => {}); };
  }
  $('[data-sc="x"]', el).onclick = () => history.back();
  $('[data-sc="type"]', el).onclick = () => { history.back(); paintSheet('isbn'); };
  const det = new BarcodeDetector({ formats: ['ean_13'] });
  const tick = async () => {
    if (!scan?.alive) return;
    if (video.readyState >= 2) {
      const hit = (await det.detect(video).catch(() => [])).map((x) => x.rawValue).find(isIsbn);
      if (hit && scan?.alive) { navigator.vibrate?.(40); history.back(); return lookup(hit); }
    }
    setTimeout(tick, 180);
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
    sheetOpen = null;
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
applyLook();
if (history.state?.sheet) history.replaceState({ lvl: lvl() }, '', location.hash); // 새로 열면 시트는 닫힌 채로
takeShare();
route();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
