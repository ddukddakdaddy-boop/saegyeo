// 책장: 화면 높이만 한 책등을 한 줄로 세우고 손끝으로 훑어요. 흰 작업대 위, 그림자만 있는 빛
import { atlas } from './books.js';
const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, k) => a + (b - a) * k;
const ease = { out: (x) => 1 - (1 - x) ** 3, io: (x) => x < .5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2, back: (x) => 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2, soft: (x) => x * x * (3 - 2 * x) };
const DEP = 1.42, GAP = .014;

export async function World(cv, opt) {
  const T = await import('/lib/three-183/three.module.min.js'), V3 = T.Vector3, C = (h) => new T.Color(h);
  const rd = new T.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' }); rd.toneMapping = T.NeutralToneMapping; rd.shadowMap.enabled = true; rd.shadowMap.type = T.PCFShadowMap; rd.shadowMap.autoUpdate = false;
  const S = new T.Scene(), cam = new T.PerspectiveCamera(24, .46, 1, 60), ld = new T.TextureLoader(), tex = (n) => new Promise((ok) => ld.load(`/t/${n}.webp`, (t) => { t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; ok(t); }, undefined, () => ok(null))), [ca, cn] = await Promise.all([tex('cloth'), tex('cloth_n')]);
  { const r = new T.Scene(), box = (c, i, s, p) => { const m = new T.Mesh(new T.BoxGeometry(...s), new T.MeshBasicMaterial({ color: C(c).multiplyScalar(i), side: T.DoubleSide })); m.position.set(...p); r.add(m); }; box('#cfc6ba', .8, [20, 14, 20], [0, 0, 0]); box('#ffffff', 7, [.2, 9, 8], [-9, 1, 4]); box('#ffffff', 2, [12, .2, 12], [0, 6.6, 0]); const g = new T.PMREMGenerator(rd); S.environment = g.fromScene(r, .05).texture; g.dispose(); }
  const wallM = new T.MeshStandardMaterial({ color: '#efe8dd', roughness: 1, envMapIntensity: .6 }), wall = new T.Mesh(new T.PlaneGeometry(80, 30), wallM); wall.receiveShadow = true; S.add(wall);
  // 그늘 얼룩(직접 빛이 못 들어오는 틈)
  const blob = (() => { const k = document.createElement('canvas'); k.width = k.height = 128; const g = k.getContext('2d'), d = g.createImageData(128, 128); for (let y = 0; y < 128; y++)for (let x = 0; x < 128; x++) { const f = (v) => { const e = Math.min(v, 127 - v) / 40; return ease.soft(cl(e)); }; d.data[(y * 128 + x) * 4 + 3] = 255 * f(x) * f(y); } g.putImageData(d, 0, 0); return new T.CanvasTexture(k); })();
  const shade = (w, h, o, x, y, z, flat, par) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: '#1c0803', map: blob, transparent: true, opacity: o, depthWrite: false })); m.position.set(x, y, z); if (flat) m.rotation.x = -Math.PI / 2; (par || S).add(m); return m; };


  // 책을 받치는 얇은 턱
  const ledgeM = new T.MeshStandardMaterial({ color: '#f4eee4', roughness: .8, envMapIntensity: .7 }), ledge = new T.Mesh(new T.BoxGeometry(80, .11, DEP), ledgeM); ledge.position.set(0, -.055, DEP / 2); ledge.receiveShadow = ledge.castShadow = true; S.add(ledge);

  // 책: 천 싼 몸통(등+뒤표지), 앞표지, 속지
  const RB = .05, TK = .034;
  const pageTex = (() => { const k = document.createElement('canvas'); k.width = 128; k.height = 8; const g = k.getContext('2d'); g.fillStyle = '#efe4cd'; g.fillRect(0, 0, 128, 8); for (let i = 0; i < 128; i++) { g.fillStyle = `rgba(110,78,44,${(.05 + .32 * ((i * 7919 % 13) / 13)).toFixed(2)})`; if (i % 2) g.fillRect(i, 0, 1, 8); } const t = new T.CanvasTexture(k); t.wrapS = t.wrapT = T.RepeatWrapping; t.colorSpace = T.SRGBColorSpace; return t; })();
  const pageM = new T.MeshStandardMaterial({ map: pageTex, roughness: .95, envMapIntensity: .6 });
  const geom = (V, F, U, N) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(V, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); g.setIndex(F); g.computeVertexNormals(); return g; };
  function boxUV(x0, x1, y0, y1, z0, z1, faceUV) { // faceUV(face,s,t)
    const V = [], F = [], U = [], q = (a, b, c, d, f) => { const i = V.length / 3; V.push(...a, ...b, ...c, ...d); for (const [s, t] of [[0, 0], [1, 0], [1, 1], [0, 1]]) U.push(...faceUV(f, s, t)); F.push(i, i + 1, i + 2, i, i + 2, i + 3); };
    q([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], 'px'); q([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], 'nx'); q([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], 'py'); q([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], 'ny'); q([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], 'pz'); q([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], 'nz'); return geom(V, F, U);
  }
  function makeBook(b, px = 260) {
    const { W, H, D } = b, w = W / 2, d = D / 2, g = new T.Group(); g.userData.b = b;
    const map = new T.CanvasTexture(atlas(b, px)); map.colorSpace = T.SRGBColorSpace; map.anisotropy = 4;
    const m = new T.MeshStandardMaterial({ map, normalMap: cn, normalScale: new T.Vector2(.5, .5), roughness: .86, envMapIntensity: .6, color: '#dcdcdc' }); m.normalMap = cn;
    // 천의 결은 책 그림과 다른 배율로 입혀요
    m.onBeforeCompile = (s) => { s.uniforms.ck = { value: ca }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;varying vec3 vNo;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=position;vNo=normal;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;varying vec3 vNo;uniform sampler2D ck;').replace('#include <map_fragment>', '#include <map_fragment>\nvec2 cuv=(abs(vNo.x)>.6?vP.zy:abs(vNo.y)>.6?vP.xz:vP.xy)*4.6;diffuseColor.rgb*=texture2D(ck,cuv).r*1.10;').replace('#include <normal_fragment_maps>', 'vec3 cN=texture2D(normalMap,cuv).xyz*2.-1.;cN.xy*=normalScale;normal=normalize(tbn*cN);'); };
    const [u1, u2] = b.uv, uc = Math.min(.999, u2 + .004);
    // 둥근 등 + 뒤표지
    const n = 9, V = [], U = [], F = [], pr = [];
    for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + Math.PI * i / n; pr.push([w * Math.sin(a), d - RB + RB * Math.cos(a) * 1.25, i / n]); }
    for (const y of [0, H]) for (const [x, z, k] of pr) { V.push(x, y, z); U.push(k * u1, y / H); }
    for (let i = 0; i < n; i++)F.push(i, i + 1, n + 2 + i, n + 2 + i, n * 0 + i, i + 1), F.splice(-6, 6, i, i + 1, i + n + 2, i, i + n + 2, i + n + 1);
    for (const [y, s] of [[H, 1], [0, -1]]) { const o = V.length / 3; for (const [x, z] of pr) { V.push(x, y, z); U.push(uc, .5); V.push(x * .8, y, d - RB - .02); U.push(uc, .5); } for (let i = 0; i < n; i++) { const a = o + i * 2; s > 0 ? F.push(a, a + 2, a + 1, a + 1, a + 2, a + 3) : F.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    const sp = new T.Mesh(geom(V, F, U), m), back = new T.Mesh(boxUV(-w, -w + TK, 0, H, -d, d - RB + .01, () => [uc, .5]), m);
    const lid = new T.Group(); lid.position.set(w, 0, d - RB); const lm = new T.Mesh(boxUV(-TK, 0, 0, H, -(D - RB), 0, (f, s, t) => f === 'px' ? [u1 + (u2 - u1) * s, t] : [uc, .5]), m); lid.add(lm);
    const pg = new T.Mesh(boxUV(-w + TK, w - TK, .03, H - .03, -d + .035, d - RB, (f, s, t) => f === 'px' || f === 'nx' ? [.004, .5] : f === 'nz' ? [1 - s, t] : [s, t]), pageM);
    g.add(sp, back, lid, pg); g.lid = lid; g.b = b; g.mat = m; g.map_ = map;
    g.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); return g;
  }
  // 책갈피 끈
  const rbM = {}, ribbons = []; const rbMat = (c) => rbM[c] ||= new T.MeshStandardMaterial({ color: C(c), roughness: .62, side: T.DoubleSide, envMapIntensity: .8 });
  function ribbon(c, len, w = .062) { const n = 16, V = [], U = [], F = []; for (let i = 0; i <= n; i++) { V.push(0, 0, 0, 0, 0, 0); U.push(0, i / n, 1, i / n); if (i < n) { const a = i * 2; F.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } } const g = geom(V, F, U), m = new T.Mesh(g, rbMat(c)); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; const r = { m, len, w, ph: Math.random() * 6, on: 1, front: 0 }; ribbons.push(r); m.r = r; return m; }
  function swayRibbon(r, t, wind) { // 책 밑에서 나와 선반 앞으로 늘어짐
    const p = r.m.geometry.attributes.position, n = 16, f0 = .30, L = r.len * r.on; for (let i = 0; i <= n; i++) { const s = i / n * (f0 + L); let x = 0, y = .006, z = s; if (s > f0) { const q = s - f0, k = q / Math.max(L, .01); y = .006 - q; z = f0 + .012 + .05 * Math.sin(Math.min(1, q * 7) * 1.57) * .4 + Math.sin(t * 1.3 + r.ph + k * 2.2) * .020 * k * wind; x = Math.sin(t * .9 + r.ph * 2 + k * 1.6) * .030 * k * k * wind; } const cut = i === n ? .045 : 0; p.setXYZ(i * 2, x - r.w / 2, y - cut, z); p.setXYZ(i * 2 + 1, x + r.w / 2, y - (i === n ? 0 : 0), z); } p.needsUpdate = true; r.m.geometry.computeVertexNormals();
  }


  const sun = new T.DirectionalLight('#fff6ea', 2.7); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 5; sun.shadow.bias = -.0005; sun.shadow.normalBias = .012; Object.assign(sun.shadow.camera, { left: -2.6, right: 2.6, top: 3.6, bottom: -2, near: 1, far: 22 }); S.add(sun, sun.target); const hemi = new T.HemisphereLight('#ffffff', '#d9cbb9', 1.15); S.add(hemi); S.environmentIntensity = .62;
  const dim = new T.Mesh(new T.PlaneGeometry(60, 40), new T.MeshBasicMaterial({ color: '#efe8dd', transparent: true, opacity: 0, depthWrite: false, toneMapped: false })); dim.renderOrder = 5; dim.visible = false; S.add(dim); const DIM = 1;

  const W = { T, S, cam, rd, ribbons, makeBook, t: 0, wind: 1, moving: 0, items: [], vx: 0 }, VF = 24 * Math.PI / 180;
  W.dark = (on) => { const c = on ? '#211c19' : '#efe8dd'; wallM.color.set(c); ledgeM.color.set(on ? '#2c2521' : '#f4eee4'); dim.material.color.set(c); hemi.intensity = on ? .75 : 1.12; sun.intensity = on ? 1.9 : 2.25; W.shadow = 1; };
  const tws = new Set(); const tw = W.tw = (d, f, e = ease.io, wait = 0) => new Promise((ok) => { tws.add({ t0: W.t + wait, d, f, e, ok }); W.wake?.(); });

  // 한 줄로 꽂기. rows: [{label, books}]. 책 그림은 화면 가까이 올 때 만들고 멀어지면 치워요
  W.find = (id) => W.items.find((q) => q.b.id === id);
  const place = () => { let x = .10; W.rows.forEach((r, i) => { if (i) x += .30; r.x0 = x; for (const b of r.books) { const it = W.find(b.id); it.nx = x + b.W / 2; x += b.W + GAP; } r.x1 = x; }); W.len = x + .1; };
  const add = (b) => { const h = new T.Group(); S.add(h); const it = { b, g: null, hold: h, ribs: [], w: b.W, f: 0 }; W.items.push(it); it.home = { p: new V3(0, .001, .72 + (b.h >>> 21) % 9 * .006), r: h.rotation.clone() }; it.sh = shade(b.W + .16, 1.5, .55, 0, .004, .74, 1); return it; };
  const seat = (it, x) => { it.home.p.x = x; if (W.hero.it !== it) it.hold.position.x = x; it.sh.position.x = x; it.ribs.forEach((m) => { m.position.x = x + m.off; }); };
  const bind = (it) => { if (it.g) return; const g = it.g = makeBook(it.b, 300); g.rotation.order = 'YZX'; it.hold.add(g); W.shadow = 1; };
  const strip = (it) => { if (!it.g) return; it.g.traverse((o) => o.geometry?.dispose()); it.g.mat.map.dispose(); it.g.mat.dispose(); it.hold.remove(it.g); it.g = null; it.sharp = 0; };
  const unrib = (it) => { const m = it.ribs.pop(); S.remove(m); m.geometry.dispose(); ribbons.splice(ribbons.indexOf(m.r), 1); };
  W.setRib = (it, grow) => { const n = it.b.n > 6 ? 3 : it.b.n > 2 ? 2 : it.b.n ? 1 : 0, cs = [it.b.c[2], it.b.c[3], '#c9432a'], list = []; while (it.ribs.length > n) unrib(it); while (it.ribs.length < n) { const k = it.ribs.length, m = ribbon(cs[k], .15 + ((it.b.h >>> (k * 3)) % 6) * .024, .058); m.off = (k - .5) * .10; m.position.set(it.home.p.x + m.off, 0, DEP - .30 + .004); S.add(m); it.ribs.push(m); if (grow) { m.r.on = 0; list.push(tw(1.0, (q) => { m.r.on = q; W.shadow = 1; }, ease.out)); } } return Promise.all(list); };
  // 책장 다시 꽂기: 그대로인 책은 두고 바뀐 것만. fresh는 위에서 내려와 꽂히는 새 책
  W.set = async (rows, fresh) => {
    const key = (b) => [b.id, b.t, b.a, b.c[0], b.cv].join('|'), had = new Map(W.items.map((it) => [key(it.b), it])), list = rows.flatMap((r) => r.books), stay = new Set(list.map(key));
    for (const [k, it] of had) if (!stay.has(k)) { if (W.hero.it === it) W.drop(); strip(it); while (it.ribs.length) unrib(it); S.remove(it.hold, it.sh); W.items.splice(W.items.indexOf(it), 1); }
    const old = W.items.map((it) => [it, it.home.p.x]); for (const b of list) { const it = had.get(key(b)); if (it) it.b.n = b.n; else add(b); }
    W.rows = rows; place(); const f = fresh && W.find(fresh); W.shadow = 1; W.items.forEach((it) => { if (it !== f) W.setRib(it, it === W.grow); }); W.grow = null;
    if (!f) { W.items.forEach((it) => { seat(it, it.nx); if (W.hero.it !== it) it.hold.position.copy(it.home.p); }); return; }
    f.late = true; seat(f, f.nx); await tw(.5, (k) => { for (const [q, x] of old) seat(q, mix(x, q.nx, k)); W.shadow = 1; }, ease.io); f.late = false; f.drop = 3.2;
    await tw(.62, (k) => { f.drop = 3.2 * (1 - k); f.sh.material.opacity = .55 * k; }, (x) => x < .66 ? (x / .66) ** 2 : 1 - .04 * Math.sin((x - .66) / .34 * Math.PI)); f.drop = 0; W.nudge(f); opt.tap?.();
  };

  // 화면 자리
  let scroll = 0, foot = 200; W.unit = () => cv.clientHeight * .665 / 2.28; W.scrollTo = (x) => { scroll = x; W.wake?.(); };
  W.size = (w, h, dpr) => { rd.setPixelRatio(dpr); rd.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); foot = Math.max(150, h * .225); W.shadow = 1; };
  const tmp = new V3(), HX = 1.15;
  const lay = () => { const u = W.unit(), h = cv.clientHeight; cam.position.set(scroll / u + cv.clientWidth / 2 / u, (h / 2 - foot) / u, h / u / 2 / Math.tan(VF / 2) + 1.28); cam.rotation.set(0, 0, 0); cam.updateMatrixWorld(); };
  W.xAt = (x) => x * W.unit();
  let ls = 0;
  W.frame = (dt) => {
    W.t += dt; const t = W.t; lay(); const sp = (scroll - ls) / Math.max(dt, .001) / W.unit(); ls = scroll; W.vx += (cl(sp, -14, 14) - W.vx) * Math.min(1, dt * 9); const vx = Math.abs(W.vx) < .02 ? 0 : W.vx;
    for (const a of [...tws]) { if (t < a.t0) continue; const k = cl((t - a.t0) / a.d); a.f(a.e(k), k); if (k >= 1) { tws.delete(a); a.ok(); } } W.busy = tws.size || vx !== 0 || W.touch != null;
    // 손끝 아래 책은 앞으로 나오고, 빠르게 훑으면 책들이 쓸려 기울어요
    const cx = cam.position.x, fx = W.touch != null ? cx + (W.touch - cv.clientWidth / 2) / W.unit() : null; let act = false;
    const cov = dim.visible && dim.material.opacity > .995; let left = vx ? 2 : 99; for (const it of W.items) { const far = Math.abs(it.home.p.x - cx); let vis = !cov && far < 2.4 && !it.late; if (vis && !it.g) { if (left-- > 0) bind(it); else vis = false; } else if (far > 7 && W.hero.it !== it) strip(it); it.hold.visible = vis || W.hero.it === it; it.sh.visible = vis; it.ribs.forEach((m) => { m.visible = vis; }); if (!vis || W.hero.it === it) continue; const g = fx == null ? 0 : Math.exp(-(((it.home.p.x - fx) / .30) ** 2)); if (Math.abs(g - it.f) > .002) { it.f += (g - it.f) * Math.min(1, dt * 12); act = true; } const ln = -vx * .0085; it.hold.position.set(it.home.p.x + (it.dx || 0) + (ln > 0 ? 0 : 0), it.home.p.y + (it.drop || 0), it.home.p.z + it.f * .30); it.hold.rotation.set(-it.f * .03, 0, ln * (1 + ((it.b.h >>> 9) % 5) * .12)); if (ln) it.hold.position.y += Math.abs(Math.sin(it.hold.rotation.z)) * it.b.W / 2; }
    sun.position.set(cx - 3.4, 6.2, 8.2); sun.target.position.set(cx, .8, .4); sun.target.updateMatrixWorld(); wall.position.x = ledge.position.x = cx; if (act || W.lx !== cx) { W.lx = cx; W.shadow = 1; }
    for (const r of ribbons) if (r.m.visible || r.on < 1) swayRibbon(r, t, W.wind);
    if (dim.visible) dim.position.set(cx, 1, 2.2);
    if (W.shadow || W.moving || W.busy) { rd.shadowMap.needsUpdate = true; W.shadow = 0; } rd.render(S, cam);
  };
  W.project = (v) => { tmp.copy(v).project(cam); return [(tmp.x * .5 + .5) * cv.clientWidth, (.5 - tmp.y * .5) * cv.clientHeight]; };

  // ── 책 꺼내기 · 펼치기 · 꽂기 ──
  const sharpen = async (it) => { const put = (im) => { if (!it.g) return; const m = new T.CanvasTexture(atlas(it.b, 480, im)); m.colorSpace = T.SRGBColorSpace; m.anisotropy = 8; it.g.mat.map.dispose(); it.g.mat.map = m; it.sharp = 1; }; put(); if (!it.b.cv) return; const im = new Image(); im.src = it.b.cv; try { await im.decode(); if (im.naturalWidth > 20) put(im); } catch { } };
  const flips = [0, 1, 2, 3].map(() => { const g = new T.PlaneGeometry(1, 1, 18, 1), m = new T.Mesh(g, new T.MeshStandardMaterial({ color: '#f6ecd8', roughness: .95, side: T.DoubleSide, envMapIntensity: .6 })); m.visible = false; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; return m; });
  function curl(m, b, k, z) { // k 0→1: 오른쪽에서 왼쪽으로 넘어가며 휨
    const p = m.geometry.attributes.position, w = b.D - .10, h = b.H - .07, A = Math.PI * k, bend = Math.sin(A) * .9; for (let i = 0; i <= 18; i++) { const s = i / 18; let x = 0, y = 0; const N = 12; for (let j = 0; j < N; j++) { const u = s * (j + .5) / N, a = A - bend * (1 - u) * 1 + bend * u * .55; x += Math.cos(a) * s / N; y += Math.sin(a) * s / N; } for (const r of [0, 1]) p.setXYZ(r * 19 + i, x * w, (r ? 0 : h) + .035, Math.max(y * w, 0) + z); } p.needsUpdate = true; m.geometry.computeVertexNormals();
  }
  const hero = W.hero = { it: null, sp: 0 };
  const heroPose = (mode) => { // 화면 기준 자리 → 세상 자리
    const h = cv.clientHeight, w = cv.clientWidth, it = hero.it, z = 3.2, d = cam.position.z - z, vh = 2 * Math.tan(VF / 2) * d, u = vh / h; const Hh = mode === 'book' ? Math.min(h * .46, w * 1.12) : Math.min(h * .62, w * 1.25), s = Hh * u / it.b.H; const cy = mode === 'book' ? h * .285 : h * .44; const f = new V3(0, 0, -1).applyQuaternion(cam.quaternion), r = new V3(1, 0, 0).applyQuaternion(cam.quaternion), up = new V3(0, 1, 0).applyQuaternion(cam.quaternion); const p = cam.position.clone().addScaledVector(f, d).addScaledVector(up, (h / 2 - cy) * u - it.b.H * s / 2); return { p, s, r, u }; };
  const face = -Math.PI / 2;
  W.pull = async (it, mode = 'book') => { W.touch = null; bind(it); it.f = 0;
    hero.it = it; const h = it.hold, a = { p: h.position.clone(), rx: h.rotation.x, rz: h.rotation.z }, faced = Math.abs(it.g.rotation.y) > 1; hero.faced = faced; hero.mode = mode; W.moving++;
    // 또렷한 그림으로 바꿔 끼우기
    if (!it.sharp) sharpen(it);
    dim.visible = true; const y0 = it.g.rotation.y;
    await tw(.34, (k) => { h.position.z = a.p.z + 1.05 * k; h.rotation.x = a.rx * (1 - k) + .05 * k; h.rotation.z = a.rz * (1 - k); }, ease.out);
    h.traverse((o) => { if (o.isMesh) o.renderOrder = 10; }); const b0 = h.position.clone(), P = heroPose(mode);
    await tw(.82, (k, r) => { const e = ease.io(r), q = heroPose(mode); h.position.lerpVectors(b0, q.p, e); h.position.z += Math.sin(e * Math.PI) * .5; h.scale.setScalar(mix(1, q.s, e)); const tilt = mode === 'book' ? .30 : 0; it.g.rotation.y = mix(y0, face + tilt, faced ? e : ease.back(r)); h.rotation.x = .05 * (1 - e) + (mode === 'book' ? .06 * e : 0); hero.spin = 0; dim.material.opacity = DIM * ease.io(cl(e * 1.25)); }, (x) => x);
    W.moving--; hero.ready = 1; };
  W.spin = (dx) => { const it = hero.it; if (!it || !hero.ready || hero.open) return; hero.v = (hero.v || 0) + dx; it.g.rotation.y = face + .30 + hero.v; W.shadow = 1; };
  W.spinBack = () => { const it = hero.it; if (!it || !hero.v) return; const v = hero.v; hero.v = 0; tw(.7, (k) => { it.g.rotation.y = face + .30 + v * (1 - k); }, ease.back); };
  // 펼치기: 표지가 열리고 속장이 넘어가며 가까워져요. onNear에서 종이 화면으로 바뀜
  W.open = async (near) => {
    const it = hero.it, h = it.hold, b = it.b; hero.open = 1; W.moving++; const p0 = h.position.clone(), s0 = h.scale.x, r0 = it.g.rotation.y, x0 = h.rotation.x; flips.forEach((m, i) => { m.material.color.set(i ? '#f6ecd8' : '#f2e4c8'); m.visible = false; h.add(m); m.position.set(-b.D / 2 + .05, 0, b.W / 2 - TK + .002); m.renderOrder = 10; });
    const go = tw(1.55, (k) => { const q = heroPose('open'); h.position.lerpVectors(p0, q.p.clone().addScaledVector(q.r, b.D * q.s * .16 * 1), ease.io(cl(k / .55))); h.scale.setScalar(mix(s0, q.s, ease.io(cl(k / .55)))); it.g.rotation.y = mix(r0, face, ease.io(cl(k / .45))); h.rotation.x = mix(x0, -.10, ease.io(cl(k / .5))); it.g.lid.rotation.y = -ease.io(cl((k - .10) / .55)) * 2.93; flips.forEach((m, i) => { const q2 = cl((k - .34 - i * .125) / .36); m.visible = k > .16; curl(m, b, ease.io(q2) * .965, .004 - i * .001 + (q2 > .5 ? i * .004 : 0)); }); }, (x) => x);
    await tw(1.06, () => { }); near?.(); await go; W.moving--; };
  const openAt = (it) => { const h = it.hold, b = it.b, q = heroPose('open'); h.position.copy(q.p).addScaledVector(q.r, b.D * q.s * .16); h.scale.setScalar(q.s); h.rotation.set(-.10, 0, 0); it.g.rotation.y = face; it.g.lid.rotation.y = -2.93; flips.forEach((m, i) => { h.add(m); m.position.set(-b.D / 2 + .05, 0, b.W / 2 - TK + .002); m.visible = true; curl(m, b, .965, .004 + i * .003); }); };
  // 펼친 오른쪽 장이 화면에서 차지하는 자리
  W.pageRect = () => { const it = hero.it; if (!it) return null; const b = it.b; it.hold.updateMatrixWorld(true); const p = (x, y) => W.project(new V3(x, y, b.W / 2).applyMatrix4(it.hold.matrixWorld)); const a = p(-b.D / 2 + .05, b.H - .03), c = p(b.D / 2 - .05, .03); return [a[0], a[1], c[0] - a[0], c[1] - a[1]]; };
  W.close = async () => {
    const it = hero.it; if (!it) return; const h = it.hold, b = it.b, opened = hero.open; hero.ready = 0; W.moving++; const lid0 = it.g.lid.rotation.y, r0 = it.g.rotation.y, s0 = h.scale.x, p0 = h.position.clone(), rx0 = h.rotation.x, H = it.home, y1 = hero.faced ? face : 0;
    if (opened) { const mid = heroPose('open').p, off = p0.clone(); await tw(.62, (k) => { h.position.lerpVectors(off, mid, ease.io(k)); it.g.lid.rotation.y = lid0 * (1 - ease.io(cl((k - .15) / .85))); flips.forEach((m, i) => { curl(m, b, .965 * (1 - ease.io(cl((k - (3 - i) * .06) / .72))), .003); m.visible = k < .97; }); }, (x) => x); p0.copy(h.position); }
    flips.forEach((m) => { m.visible = false; m.removeFromParent(); }); hero.open = 0; const front = H.p.clone(); front.z += 1.05;
    await tw(.78, (k) => { h.position.lerpVectors(p0, front, k); h.scale.setScalar(mix(s0, 1, k)); it.g.rotation.y = mix(r0, y1, k); h.rotation.x = mix(rx0, 0, k); dim.material.opacity = DIM * (1 - cl(k / .5)); }, ease.io);
    h.traverse((o) => { if (o.isMesh) o.renderOrder = 0; }); dim.visible = false; let hit = 0;
    await tw(.42, (k, r) => { h.position.lerpVectors(front, H.p, k); h.rotation.x = H.r.x * k; h.rotation.z = H.r.z * k; if (r > .72 && !hit) { hit = 1; W.nudge(it); opt.tap?.(); } }, (x) => x * x * (1.6 - .6 * x));
    h.position.copy(H.p); h.rotation.copy(H.r); W.moving--; hero.it = null; hero.v = 0; };
  // 꽂힐 때 옆 책이 살짝 밀렸다 돌아와요
  W.nudge = (it) => { for (const o of W.items) if (o !== it) { const d = o.home.p.x - it.home.p.x; if (Math.abs(d) > 1.6) continue; const f = Math.exp(-Math.abs(d) * 2) * .05 * Math.sign(d); tw(.55, (k, r) => { o.dx = f * Math.sin(r * Math.PI) * (1 - r * .4); }, (x) => x); } };
  // 종이 화면에 들어간 뒤: 책은 제자리로 조용히 돌려놓음
  W.drop = () => { const it = hero.it; if (!it) return; it.hold.position.copy(it.home.p); it.hold.rotation.copy(it.home.r); it.hold.scale.setScalar(1); it.g.rotation.y = 0; it.g.lid.rotation.y = 0; flips.forEach((m) => { m.visible = false; m.removeFromParent(); }); it.hold.traverse((x) => { if (x.isMesh) x.renderOrder = 0; }); dim.visible = false; hero.it = null; hero.open = 0; hero.v = 0; W.shadow = 1; };
  // 움직임 없이 바로 꺼낸 자리에 두기(다른 화면에서 돌아올 때)
  W.pose = (it) => { if (hero.it !== it) W.drop(); bind(it); if (!it.sharp) sharpen(it); const h = it.hold; hero.it = it; hero.mode = 'book'; hero.faced = false; hero.open = 0; hero.ready = 1; hero.v = 0; lay(); const q = heroPose('book'); h.position.copy(q.p); h.scale.setScalar(q.s); h.rotation.set(.06, 0, 0); it.g.rotation.y = face + .30; it.g.lid.rotation.y = 0; h.visible = true; h.traverse((x) => { if (x.isMesh) x.renderOrder = 10; }); dim.visible = true; dim.material.opacity = DIM; W.shadow = 1; };
  // 종이 화면에서 곧장 책 안으로: 책이 이미 펼쳐진 채로 나타남
  W.hold = (it) => { W.drop(); bind(it); hero.it = it; hero.open = 1; hero.ready = 1; hero.faced = false; dim.visible = true; dim.material.opacity = DIM; it.hold.visible = true; if (!it.sharp) sharpen(it); it.hold.traverse((x) => { if (x.isMesh) x.renderOrder = 10; }); lay(); openAt(it); };
  return W;
}
