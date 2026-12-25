// 책 한 권의 생김새: 색·크기·표지 그림을 제목에서 정하므로 같은 책은 늘 같은 모습이에요.
// 표지는 받아 오지 않고 여기서 직접 그려요(천에 물감으로 찍은 느낌).
export const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.codePointAt(0), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822507); return (h ^ (h >>> 13)) >>> 0; };
const FONT = "'Pretendard Variable', Pretendard, sans-serif";
// 바탕 천, 글자, 그림 물감 셋
export const CLOTH = {
  brick: ['#b9432a', '#fbeedd', '#f0b95c', '#6d1f14', '#eca58c'], navy: ['#1f3352', '#f4e6c9', '#e3a33d', '#cf5a3b', '#7fa0b4'], mustard: ['#dba133', '#2b1a10', '#f8ebc8', '#ab4526', '#2f4a45'], forest: ['#23483a', '#f3e8cf', '#dcb45a', '#8fae86', '#ead2a6'],
  cream: ['#efe4cf', '#33231a', '#b9432a', '#2c4c5b', '#d9a54a'], rose: ['#e0a998', '#401d18', '#f9eadd', '#97392f', '#4c675a'], plum: ['#5a2f45', '#f6e2d2', '#dd8c6a', '#e6bb6c', '#96728c'], sky: ['#83a9b8', '#142f3b', '#f6ecd6', '#d8704a', '#2b5265'], coal: ['#2a2729', '#f3e6d2', '#cb5538', '#dcab4f', '#837b76'], sage: ['#96a88c', '#1f2d25', '#f5ecd3', '#3c5c49', '#ca6a43'],
};
const NAMES = Object.keys(CLOTH);
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
// 표지에서 고른 책등 색: 바탕은 그 색 그대로, 글자와 물감은 가장 가까운 천에서 빌려요
function dye(hex) {
  const c = rgb(hex), far = (n) => rgb(CLOTH[n][0]).reduce((s, v, i) => s + (v - c[i]) ** 2, 0), near = NAMES.reduce((a, n) => (far(n) < far(a) ? n : a)), light = c[0] * .3 + c[1] * .6 + c[2] * .1 > 150;
  return [hex, light ? '#2b1a10' : '#fbeedd', ...CLOTH[near].slice(2)];
}
export function dress(b) {
  const h = hash(b.t), n = b.t.replace(/\s/g, '').length, r = (k, m) => ((h >>> k) % m);
  b.h = h; b.c = b.hex ? dye(b.hex) : CLOTH[b.cloth || NAMES[h % NAMES.length]]; b.art = b.art ?? r(5, 8); b.lay = b.lay ?? r(9, 4);
  b.W = +(n > 11 ? .50 : n > 7 ? .40 : .33 + r(13, 9) * .010).toFixed(3); b.H = +(1.92 + r(17, 24) * .0125 + (n > 11 ? .04 : 0)).toFixed(3); b.D = 1.28;
  return b;
}
const lines = (g, t, w) => { const o = []; let s = ''; for (const x of t.split(' ')) { const q = s ? s + ' ' + x : x; if (s && g.measureText(q).width > w) { o.push(s); s = x; } else s = q; } o.push(s); return o; };

// 세로쓰기 책등: 긴 제목은 두 줄로 나눠요
function spine(g, b, w, h, u) {
  const [c, ink, a1, a2] = b.c; g.save(); g.fillStyle = c; g.fillRect(0, 0, w, h);
  const band = (y, k, col) => { g.fillStyle = col; g.fillRect(0, y, w, k); };
  let top = .17, bot = .80;
  if (b.lay === 0) { band(h * .085, u * 1.6, ink); band(h * .085 + u * 3.6, u * 1.6, ink); band(h * .90, u * 1.6, ink); }
  if (b.lay === 1) { band(0, h * .13, a1); band(h * .13 + u * 1.6, u * 1.2, a1); top = .19; }
  if (b.lay === 2) { g.fillStyle = a1; g.beginPath(); g.arc(w / 2, h * .095, w * .17, 0, 7); g.fill(); band(h * .885, h * .115, a2); }
  if (b.lay === 3) { band(h * .82, u * 1.4, ink); g.fillStyle = a1; g.beginPath(); g.moveTo(w * .30, h * .13); g.lineTo(w * .30, h * .085); g.arc(w * .5, h * .085, w * .20, Math.PI, 0); g.lineTo(w * .70, h * .13); g.fill(); top = .185; }
  const t = b.t, n = t.replace(/\s/g, '').length, len = h * (bot - top), two = n > 11;
  g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
  let rows = [t]; if (two) { const p = t.split(' '); let k = 1, best = 1e9; for (let i = 1; i < p.length; i++) { const d = Math.abs(p.slice(0, i).join('').length - p.slice(i).join('').length); if (d < best) { best = d; k = i; } } rows = p.length > 1 ? [p.slice(0, k).join(' '), p.slice(k).join(' ')] : [t]; }
  const units = Math.max(...rows.map((r) => [...r].reduce((s, x) => s + (x === ' ' ? .42 : 1), 0)));
  const fs = Math.min(w * (rows.length > 1 ? .33 : .54), len / units / 1.05, u * 25); g.font = `700 ${fs}px ${FONT}`;
  rows.forEach((r, i) => { const x = w / 2 + (rows.length > 1 ? (i ? -1 : 1) * fs * .62 : 0); let y = h * top + fs * .55; for (const ch of r) { if (ch !== ' ') g.fillText(ch, x, y); y += ch === ' ' ? fs * .42 : fs * 1.05; } });
  if (b.lay !== 2 && b.a) { const au = [...b.a.split(' ').pop()], y0 = h * (b.lay === 3 ? .845 : .815), y1 = h * (b.lay === 0 ? .885 : .975), s = Math.min(u * 9.5, w * .24, (y1 - y0) / au.length / 1.05); g.font = `600 ${s}px ${FONT}`; const y = y1 - au.length * s * 1.05; au.forEach((ch, i) => g.fillText(ch, w / 2, y + (i + .5) * s * 1.05)); }
  // 둥근 등의 양옆 골
  const s = g.createLinearGradient(0, 0, w, 0); s.addColorStop(0, 'rgba(20,8,4,.62)'); s.addColorStop(.10, 'rgba(20,8,4,.16)'); s.addColorStop(.24, 'rgba(20,8,4,0)'); s.addColorStop(.76, 'rgba(20,8,4,0)'); s.addColorStop(.90, 'rgba(20,8,4,.16)'); s.addColorStop(1, 'rgba(20,8,4,.62)'); g.fillStyle = s; g.fillRect(0, 0, w, h); g.restore();
}

function cover(g, b, w, h, u) {
  const [c, ink, a1, a2, a3] = b.c, P = 6.2832; g.save(); g.beginPath(); g.rect(0, 0, w, h); g.clip(); g.fillStyle = c; g.fillRect(0, 0, w, h);
  const R = (() => { let s = b.h | 1; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5 | 0) >>> 0) / 4294967296; })();
  const disc = (x, y, r, col) => { g.fillStyle = col; g.beginPath(); g.arc(x * w, y * h, r * w, 0, P); g.fill(); };
  const hill = (y, amp, ph, col, f = 1) => { g.fillStyle = col; g.beginPath(); g.moveTo(0, h); for (let i = 0; i <= 60; i++) { const x = i / 60; g.lineTo(x * w, h * (y - amp * Math.sin(x * 3.2 * f + ph) - amp * .4 * Math.sin(x * 7.1 * f + ph * 2))); } g.lineTo(w, h); g.fill(); };
  const leaf = (x, y, a, l, col) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = col; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(l * .3, -l * .34, l * .8, -l * .26, l, 0); g.bezierCurveTo(l * .8, l * .26, l * .3, l * .34, 0, 0); g.fill(); g.restore(); };
  const k = b.art, ph = R() * 6;
  let ty = .13; // 제목 자리
  if (k === 0) { disc(.66, .50, .20, a1); hill(.66, .05, ph, a3); hill(.76, .045, ph + 2, a2); hill(.88, .03, ph + 4, ink); }
  if (k === 1) { disc(.5, .50, .18, ink); disc(.58, .475, .157, c); for (let i = 0; i < 7; i++) { g.strokeStyle = [a3, a1, a3, a2, a3, a1, a3][i]; g.lineWidth = h * .012; g.beginPath(); for (let j = 0; j <= 50; j++) { const x = j / 50, y = .69 + i * .043 + .011 * Math.sin(x * 12.6 + i * 1.3); j ? g.lineTo(x * w, y * h) : g.moveTo(0, y * h); } g.stroke(); } }
  if (k === 2) { for (let i = 0; i < 4; i++) { const r = .34 - i * .078; g.fillStyle = [a2, a1, a3, ink][i]; g.beginPath(); g.moveTo((.5 - r) * w, h * .90); g.lineTo((.5 - r) * w, h * .62); g.arc(.5 * w, h * .62, r * w, Math.PI, 0); g.lineTo((.5 + r) * w, h * .90); g.fill(); } }
  if (k === 3) { g.strokeStyle = a3; g.lineWidth = w * .014; g.beginPath(); g.moveTo(w * .48, h * .95); g.bezierCurveTo(w * .44, h * .75, w * .58, h * .58, w * .53, h * .38); g.stroke(); for (let i = 0; i < 11; i++) { const t = i / 10, x = w * (.48 + .05 * Math.sin(t * 4)), y = h * (.88 - .49 * t), s = i % 2 ? 1 : -1; leaf(x, y, s > 0 ? -.55 : Math.PI + .55, w * (.30 - .14 * t), [a1, a3, a2][i % 3]); } leaf(w * .53, h * .39, -1.45, w * .15, a1); }
  if (k === 4) { for (let i = 0; i < 26; i++) { const x = (i * .618 + .07) % 1, y = .38 + ((i * .37) % .44); g.strokeStyle = [a3, ink, a3][i % 3]; g.globalAlpha = .75; g.lineWidth = w * .008; g.beginPath(); g.moveTo(x * w, y * h); g.lineTo((x - .035) * w, (y + .085) * h); g.stroke(); } g.globalAlpha = 1; g.fillStyle = a2; g.beginPath(); g.arc(w * .5, h * .72, w * .27, Math.PI, 0); for (let i = 0; i < 4; i++)g.arc(w * (.7025 - i * .135), h * .72, w * .0675, 0, Math.PI, true); g.fill(); g.strokeStyle = ink; g.lineWidth = w * .016; g.beginPath(); g.moveTo(w * .5, h * .55); g.lineTo(w * .5, h * .86); g.arc(w * .46, h * .86, w * .04, 0, Math.PI); g.stroke(); }
  if (k === 5) { g.fillStyle = a3; g.beginPath(); g.moveTo(0, h * .74); g.lineTo(w * .36, h * .43); g.lineTo(w * .74, h * .76); g.lineTo(w, h * .60); g.lineTo(w, h); g.lineTo(0, h); g.fill(); g.fillStyle = a1; g.beginPath(); g.moveTo(w * .36, h * .43); g.lineTo(w * .49, h * .543); g.lineTo(w * .42, h * .535); g.lineTo(w * .35, h * .575); g.lineTo(w * .29, h * .53); g.lineTo(w * .235, h * .54); g.fill(); hill(.84, .02, ph, a2); g.strokeStyle = ink; g.lineWidth = w * .016; g.setLineDash([w * .035, w * .03]); g.beginPath(); g.moveTo(w * .12, h * 1); g.bezierCurveTo(w * .6, h * .95, w * .1, h * .85, w * .52, h * .82); g.stroke(); g.setLineDash([]); }
  if (k === 6) { const x0 = .22, y0 = .40, W = .56, H = .48; g.fillStyle = a3; g.fillRect(x0 * w, y0 * h, W * w, H * h); g.save(); g.beginPath(); g.rect(x0 * w, y0 * h, W * w, H * h); g.clip(); disc(.62, .52, .11, a1); hill(.76, .03, ph, a2, 1.6); g.restore(); g.strokeStyle = ink; g.lineWidth = w * .022; g.strokeRect(x0 * w, y0 * h, W * w, H * h); g.beginPath(); g.moveTo(.5 * w, y0 * h); g.lineTo(.5 * w, (y0 + H) * h); g.moveTo(x0 * w, (y0 + H * .42) * h); g.lineTo((x0 + W) * w, (y0 + H * .42) * h); g.stroke(); }
  if (k === 7) { const n = 5; for (let i = 0; i < n; i++)for (let j = 0; j < 4; j++) { const x = .14 + j * .18, y = .40 + i * .098, q = (R() * 4) | 0; g.fillStyle = [a1, a2, a3, ink][(R() * 4) | 0]; g.beginPath(); const s = .18 * w, X = x * w, Y = y * h, S = .098 * h; if (q === 0) g.rect(X, Y, s, S); else if (q === 1) { g.moveTo(X, Y); g.arc(X, Y, s, 0, Math.PI / 2); } else if (q === 2) { g.moveTo(X + s, Y + S); g.arc(X + s, Y + S, s, Math.PI, Math.PI * 1.5); } else g.arc(X + s / 2, Y + S / 2, s * .36, 0, P); g.fill(); } }
  g.fillStyle = ink; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; const n = b.t.length, fs = u * (n > 12 ? 13.5 : n > 7 ? 16.5 : 20); g.font = `800 ${fs}px ${FONT}`;
  const L = lines(g, b.t, w * .74); L.forEach((s, i) => g.fillText(s, w * .13, h * ty + i * fs * 1.18)); g.font = `600 ${u * 7.6}px ${FONT}`; g.fillText(b.a, w * .13, h * ty + (L.length - 1) * fs * 1.18 + u * 13);
  // 책등 쪽 접힌 골
  const s = g.createLinearGradient(0, 0, w * .12, 0); s.addColorStop(0, 'rgba(20,8,4,.20)'); s.addColorStop(.42, 'rgba(20,8,4,.03)'); s.addColorStop(.55, 'rgba(20,8,4,.34)'); s.addColorStop(.70, 'rgba(255,240,220,.10)'); s.addColorStop(1, 'rgba(20,8,4,0)'); g.fillStyle = s; g.fillRect(0, 0, w * .12, h); g.restore();
}
// 책 찾기에서 받은 표지가 있으면 앞표지에 그 그림을 입혀요(보여 주기만 하고 저장하지 않음)
function photo(g, im, w, h) { const s = Math.max(w / im.naturalWidth, h / im.naturalHeight), a = im.naturalWidth * s, b = im.naturalHeight * s; g.save(); g.beginPath(); g.rect(0, 0, w, h); g.clip(); g.drawImage(im, (w - a) / 2, (h - b) / 2, a, b); g.restore(); }
// 한 장에 책등 | 앞표지 | 민무늬 천을 모아 그려요. u: 0.01칸이 몇 픽셀인지
export function atlas(b, px, im) {
  const u = px / 100, sw = Math.round(b.W * px), cw = Math.round(b.D * px), h = Math.round(b.H * px), k = document.createElement('canvas'); k.width = sw + cw + 12 * Math.ceil(u); k.height = h; const g = k.getContext('2d');
  g.fillStyle = b.c[0]; g.fillRect(0, 0, k.width, h); spine(g, b, sw, h, u); g.save(); g.translate(sw, 0); if (im) photo(g, im, cw, h); else cover(g, b, cw, h, u); g.restore();
  b.uv = [sw / k.width, (sw + cw) / k.width]; return k;
}
export function thumb(b, w) { const s = w / b.D, k = document.createElement('canvas'); k.width = w; k.height = Math.round(b.H * s); cover(k.getContext('2d'), b, k.width, k.height, s / 100); return k; }
