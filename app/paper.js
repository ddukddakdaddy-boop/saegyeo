// 종이 한 장: 내 문장을 화면 가득 눌러 새기고(형압), 손끝을 따라 넘어가는 종이
const F = "'Pretendard Variable',Pretendard,sans-serif", LS = -.045;
const VS = `#version 300 es
in vec2 a;uniform float turn,asp;out vec2 v;out vec3 n;out float back;
// 원통에 감기며 왼쪽으로 넘어감. turn 0 펼침 → 1 다 넘어감
void main(){float R=.20,s=(a.y-.5)*.16*sin(min(turn,1.)*3.1416);float f=mix(1.02+R,-1.35,turn)+s;vec2 p=a;float z=0.,t=0.;float d=a.x-f;if(turn>0.&&d>0.){t=min(d/R,3.14159);p.x=f+R*sin(t)-max(d-R*3.14159,0.);z=R*(1.-cos(t));}
 v=a;n=vec3(-sin(t),0.,cos(t));back=t;gl_Position=vec4((p.x*2.-1.)*(1.+z*.10),(1.-p.y*2.)*(1.+z*.10),-z*.5,1.);}`;
const FS = `#version 300 es
precision highp float;in vec2 v;in vec3 n;in float back;out vec4 o;
uniform sampler2D T,I,N;uniform vec2 px,sz;uniform vec3 paper;uniform vec4 pad;uniform float k,to,la,draft,pd,flash,mode;
// T: r 글자, g 벽이 기운 글자, b 새겨질 차례(1이면 이미 새김), a 지금 깊이 / I: 잉크색, a 종이가 솟는 둘레
float prog(vec4 c){return c.b>.985?0.:smoothstep(0.,1.,clamp((k*1.10-c.b*1.0)/.08,0.,1.));}
float dep(vec4 c){return mix(c.a,max(to,c.a),prog(c));}
float ridge(vec2 q){float r=length(q);q+=vec2(.05*sin(q.y*5.+1.),.05*sin(q.x*4.));float a=atan(q.y-.08,q.x);float e=length((q-vec2(0.,.08))*vec2(1.18,.88));float w=sin(e*43.+a+.7*sin(a*2.+1.3)*smoothstep(.1,.7,e)*2.);return smoothstep(-.25,.55,w)*smoothstep(.86,.74,r);}
float ht(vec2 u){vec4 c=texture(T,u);float d=dep(c);float h=-c.g*d+texture(I,u).a*d*.20;if(pad.z>0.){vec2 q=(u*sz-pad.xy)/pad.z;float r=length(q);h-=smoothstep(1.02,.80,r)*(.42+.85*pd)-ridge(q)*.20*(1.-pd*.45);}return h;}
vec3 lin(vec3 c){return c*c*(c*.305+.695);}
void main(){float edge=1.;if(mode>.5){o=vec4(0,0,0,v.x);return;}
 vec4 c=texture(T,v),I0=texture(I,v);float d=dep(c);vec2 e=px*1.25;float bk=step(1.5708,back);
 vec2 g=vec2(ht(v+vec2(e.x,0.))-ht(v-vec2(e.x,0.)),ht(v+vec2(0.,e.y))-ht(v-vec2(0.,e.y)))*(1.-bk);
 vec3 pn=texture(N,v*sz/260.).rgb*2.-1.;vec3 pm=texture(N,v*sz/97.+.3).rgb*2.-1.;
 vec3 nn=normalize(vec3(-g*2.1+(pn.xy*.30+pm.xy*.12)*vec2(1.,-1.),1.));
 vec2 ld=vec2(cos(la),sin(la));vec3 L=normalize(vec3(ld*1.35,1.));float df=max(dot(nn,L),0.)/L.z;
 float h0=ht(v),sh=0.;for(int i=1;i<=6;i++){float f=float(i)*1.5;sh=max(sh,ht(v+ld*px*f*sz.x/390.*1.6)-h0-f*.030);}sh=clamp(sh,0.,1.)*(1.-bk);
 float ia=c.r*max(draft*step(c.b,.985)*step(c.a,.01)*.50*(1.-prog(c)),smoothstep(0.,.25,d)*mix(mix(.56,.76,smoothstep(.35,.60,dot(paper,vec3(.3,.6,.1)))),1.,smoothstep(.30,.95,d)));
 vec3 pa=lin(paper),al=mix(pa,lin(I0.rgb),ia*(1.-bk));al=mix(al,mix(pa,vec3(1.),.05)*1.12,bk);
 float hot=smoothstep(.10,0.,abs(k*1.10-.04-c.b))*c.r*step(.001,k)*step(k,.999)*step(c.b,.985);
 vec3 col=al*(.40+.60*df)*(1.-sh*.52);col+=al*pow(max(dot(reflect(-L,nn),vec3(0,0,1)),0.),18.)*.10+vec3(.035)*clamp((df-1.)*1.6,0.,1.);col+=lin(I0.rgb)*hot*.22;
 vec2 lp=v-vec2(.30,.20)-ld*vec2(.22,.16);col*=1.05-.26*dot(lp,lp)+flash*.10;
 // 넘어가는 종이의 굽은 곳
 float cv=back>0.?(bk>.5?mix(.62,1.02,(back-1.57)/1.57):mix(1.,.70,back/1.57)+.10*sin(back*2.)):1.;col*=cv;
 col=max(col,0.);o=vec4(pow(col,vec3(1./2.2)),1.);}`;
const QS = `#version 300 es
in vec2 a;out vec2 v;void main(){v=a;gl_Position=vec4(a.x*2.-1.,1.-a.y*2.,.9,1.);}`;
const QF = `#version 300 es
precision mediump float;in vec2 v;uniform float turn;out vec4 o;void main(){float R=.20,s=(v.y-.5)*.16*sin(min(turn,1.)*3.1416),f=mix(1.02+R,-1.35,turn)+s;float d=v.x-f-R*.6;o=vec4(.06,.02,.01,1.)*smoothstep(.55,.0,d)*step(0.,d)*.46*smoothstep(0.,.06,turn);o.rgb*=o.a;}`;
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const M = document.createElement('canvas').getContext('2d');
const font = (wt, fs) => `${wt} ${fs}px ${F}`;
export const width = (t, fs, wt = 840) => { M.font = font(wt, fs); M.letterSpacing = LS * fs + 'px'; return M.measureText(t).width; };
export function wrap(text, fs, w, wt = 840) { M.font = font(wt, fs); M.letterSpacing = LS * fs + 'px'; const m = (s) => M.measureText(s).width, L = []; for (const para of text.split('\n')) { let s = ''; for (const word of para.split(/(?<= )/)) { if (s && m((s + word).trimEnd()) > w) { L.push(s.trimEnd()); s = ''; } if (m(word.trimEnd()) > w) for (const ch of word) { if (m(s + ch) > w) { L.push(s); s = ''; } s += ch; } else s += word; } L.push(s.trimEnd()); } return L; }
let noise; const noiseP = new Promise((ok) => { noise = new Image(); noise.crossOrigin = 'anonymous'; noise.onload = () => ok(1); noise.onerror = () => ok(0); noise.src = '/t/paper_n.webp'; });

export function Sheet(cv) {
  const g = cv.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true }); if (!g) return Flat(cv);
  cv.addEventListener('webglcontextlost', (e) => e.preventDefault()); cv.addEventListener('webglcontextrestored', () => location.reload());
  const mk = (v, f) => { const p = g.createProgram(); for (const [t, s] of [[g.VERTEX_SHADER, v], [g.FRAGMENT_SHADER, f]]) { const x = g.createShader(t); g.shaderSource(x, s); g.compileShader(x); if (!g.getShaderParameter(x, g.COMPILE_STATUS)) throw Error(g.getShaderInfoLog(x)); g.attachShader(p, x); } g.bindAttribLocation(p, 0, 'a'); g.linkProgram(p); const u = {}; for (let i = 0; i < g.getProgramParameter(p, g.ACTIVE_UNIFORMS); i++) { const n = g.getActiveUniform(p, i).name; u[n] = g.getUniformLocation(p, n); } return { p, u }; };
  const P = mk(VS, FS), Q = mk(QS, QF), GX = 48, GY = 8, V = [], E = []; for (let y = 0; y <= GY; y++)for (let x = 0; x <= GX; x++)V.push(x / GX, y / GY); for (let y = 0; y < GY; y++)for (let x = 0; x < GX; x++) { const i = y * (GX + 1) + x; E.push(i, i + 1, i + GX + 1, i + 1, i + GX + 2, i + GX + 1); }
  g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array(V), g.STATIC_DRAW); g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ELEMENT_ARRAY_BUFFER, new Uint16Array(E), g.STATIC_DRAW); g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0); g.enable(g.DEPTH_TEST); g.depthFunc(g.LEQUAL);
  const tex = (i, src, rep) => { const x = g.createTexture(); g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, x); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, src); const w = rep ? g.REPEAT : g.CLAMP_TO_EDGE; g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, w); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, w); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR); return x; };
  tex(2, new ImageData(new Uint8ClampedArray([128, 128, 255, 255]), 1, 1), true); noiseP.then((ok) => { if (ok) { tex(2, noise, true); S.draw(); } });
  let T, I; const S = {
    cv, k: 1, to: .5, turn: 0, la: -2.25, draft: 0, pd: 0, flash: 0, pad: null, paper: '#b9432a', n: 1, w: 1, h: 1,
    // blocks: 글 덩어리 {L, x, y, fs, lh, ink, base, live}, dots: 눌린 점 {x, y, r, ink, base}
    set({ w, h, paper, blocks = [], dots = [], pad = null }) {
      const r = Math.min(devicePixelRatio || 1, 2), W = Math.round(w * r), H = Math.round(h * r); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; } Object.assign(S, { w, h, paper, pad });
      const lay = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c.getContext('2d', { willReadFrequently: true }); }, a = lay(), o = lay(), c = lay(), nb = lay(), wb = lay(); c.fillStyle = '#fff'; c.fillRect(0, 0, W, H); o.fillStyle = 'rgb(0,0,255)'; o.fillRect(0, 0, W, H); a.fillStyle = '#fff'; a.textBaseline = 'middle';
      const n = Math.max(1, blocks.reduce((q, b) => q + (b.live ? b.L.join('').length : 0), 0)); let i = 0, big = 20;
      for (const b of blocks) { big = Math.max(big, b.fs); a.font = font(b.wt || 840, b.fs * r); a.letterSpacing = LS * b.fs * r + 'px'; b.L.forEach((l, j) => { const y = (b.y + (j + .5) * b.lh) * r; a.fillText(l, b.x * r, y); const bx = (b.x - 4) * r; c.fillStyle = b.ink; c.fillRect(bx, y - b.lh * r / 2, W, b.lh * r + 1); let px = b.x * r; const y0 = Math.floor(y - b.lh * r / 2), hh = Math.ceil(b.lh * r) + 1; if (b.live) for (const ch of l) { const q = a.measureText(ch).width; o.fillStyle = `rgb(${Math.round((b.base || 0) * 255)},0,${Math.round(i++ / n * 245)})`; o.fillRect(px - 2, y0, q + 4, hh); px += q; } else { o.fillStyle = `rgb(${Math.round((b.base || 0) * 255)},0,255)`; o.fillRect(bx, y0, W, hh); } }); }
      for (const d of dots) { a.beginPath(); a.arc(d.x * r, d.y * r, d.r * r, 0, 7); a.fill(); const q = (d.r + 4) * r; c.fillStyle = d.ink; c.fillRect(d.x * r - q, d.y * r - q, q * 2, q * 2); o.fillStyle = `rgb(${Math.round(d.base * 255)},0,255)`; o.fillRect(d.x * r - q, d.y * r - q, q * 2, q * 2); }
      const blur = (t, rad) => { if ('filter' in t) { t.filter = `blur(${rad}px)`; t.drawImage(a.canvas, 0, 0); } else { const s = Math.max(1, rad), q = lay(); q.drawImage(a.canvas, 0, 0, W / s, H / s); t.imageSmoothingQuality = 'high'; t.drawImage(q.canvas, 0, 0, W / s, H / s, 0, 0, W, H); } return t.getImageData(0, 0, W, H).data; };
      const A = a.getImageData(0, 0, W, H).data, B = blur(nb, Math.max(.7, big * .020) * r), Z = blur(wb, big * .11 * r), O = o.getImageData(0, 0, W, H).data, C = c.getImageData(0, 0, W, H).data, X = new ImageData(W, H), Y = new ImageData(W, H), x = X.data, y = Y.data;
      for (let q = 0; q < x.length; q += 4) { x[q] = A[q + 3]; x[q + 1] = B[q + 3]; x[q + 2] = O[q + 2]; x[q + 3] = O[q]; y[q] = C[q]; y[q + 1] = C[q + 1]; y[q + 2] = C[q + 2]; y[q + 3] = Z[q + 3]; }
      g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); if (T) { g.deleteTexture(T); g.deleteTexture(I); } T = tex(0, X); I = tex(1, Y); S.n = n; S.draw();
    },
    draw() { if (!T) return; g.viewport(0, 0, cv.width, cv.height); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT); if (S.turn >= 1) return;
      if (S.turn > 0) { g.useProgram(Q.p); g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA); g.depthMask(false); g.uniform1f(Q.u.turn, S.turn); g.drawElements(g.TRIANGLES, E.length, g.UNSIGNED_SHORT, 0); g.depthMask(true); g.disable(g.BLEND); }
      const u = P.u; g.useProgram(P.p); g.uniform1i(u.T, 0); g.uniform1i(u.I, 1); g.uniform1i(u.N, 2); g.uniform2f(u.px, 1 / cv.width, 1 / cv.height); g.uniform2f(u.sz, S.w, S.h); g.uniform3f(u.paper, ...rgb(S.paper)); g.uniform4f(u.pad, ...(S.pad ? [S.pad.x, S.pad.y, S.pad.r, 0] : [0, 0, 0, 0])); for (const q of ['k', 'to', 'la', 'draft', 'pd', 'flash', 'turn']) g.uniform1f(u[q], S[q]); g.drawElements(g.TRIANGLES, E.length, g.UNSIGNED_SHORT, 0); },
  }; return S;
}
// 입체 종이를 못 그리는 폰: 같은 자리에 납작한 종이로 보여 줘요
function Flat(cv) {
  const g = cv.getContext('2d'), S = { cv, flat: true, k: 1, to: .5, turn: 0, la: 0, draft: 0, pd: 0, flash: 0, pad: null, paper: '#b9432a', n: 1, w: 1, h: 1,
    set(o) { const r = Math.min(devicePixelRatio || 1, 2); Object.assign(S, { blocks: [], dots: [], pad: null }, o); cv.width = Math.round(S.w * r); cv.height = Math.round(S.h * r); S.r = r; S.n = Math.max(1, S.blocks.reduce((q, b) => q + (b.live ? b.L.join('').length : 0), 0)); S.draw(); },
    draw() {
      if (!S.r) return; cv.style.transform = S.turn ? `translateX(${-104 * S.turn}%)` : ''; g.setTransform(S.r, 0, 0, S.r, 0, 0); g.fillStyle = S.paper; g.fillRect(0, 0, S.w, S.h); g.textBaseline = 'middle'; let i = 0; const ia = (d) => d <= 0 ? 0 : .56 + .44 * d;
      for (const b of S.blocks) { g.fillStyle = b.ink; g.font = font(b.wt || 840, b.fs); g.letterSpacing = LS * b.fs + 'px'; b.L.forEach((l, j) => { let x = b.x; const y = b.y + (j + .5) * b.lh; if (!b.live) { g.globalAlpha = ia(b.base); g.fillText(l, x, y); return; } for (const c of l) { const on = S.k * 1.1 - .08 >= i++ / S.n || S.k >= 1; g.globalAlpha = on ? ia(S.to) : Math.max(ia(b.base || 0), S.draft * .5); g.fillText(c, x, y); x += g.measureText(c).width; } }); }
      for (const d of S.dots) { g.globalAlpha = d.base > .5 ? 1 : .3; g.fillStyle = d.base > .5 ? d.ink : '#00000055'; g.beginPath(); g.arc(d.x, d.y, d.r, 0, 7); g.fill(); }
      if (S.pad) { g.globalAlpha = .16 + .16 * S.pd; g.fillStyle = '#000'; g.beginPath(); g.arc(S.pad.x, S.pad.y, S.pad.r, 0, 7); g.fill(); } g.globalAlpha = 1;
    } }; return S;
}
