// 배포 화면 만들기: node scripts/pack.mjs
// app/ 안의 화면·스타일·스크립트를 public/index.html 한 파일로 합침 — 업데이트 직후나 통신이 끊길 때 새 파일과 옛 파일이 섞여 화면이 깨지지 않게.
// three.js와 종이·천 그림은 바뀌지 않는 파일로 따로 둠(public/lib, public/t)
import { readFileSync, writeFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL(`../app/${f}`, import.meta.url), 'utf8');
const id = (f) => 'M_' + f.replace('.js', '');

const js = ['db.js', 'books.js', 'paper.js', 'shelf.js', 'questions.js', 'app.js'].map((f) => {
  const out = [];
  const body = read(f)
    .replace(/^import (\{[^}]+\}) from '\.\/([\w.]+)';/gm, (_, names, from) => `const ${names} = ${id(from)};`)
    .replace(/^export (async function|function|const) (\w+)/gm, (_, kind, name) => { out.push(name); return `${kind} ${name}`; });
  if (/^(import|export) /m.test(body)) throw new Error(`${f}: 못 합친 import/export가 있음`);
  return `const ${id(f)} = (() => {\n${body}\nreturn { ${out.join(', ')} };\n})();`;
}).join('\n');
if (/<\/script/i.test(js)) throw new Error('스크립트 안에 닫는 태그가 있음');

const page = read('index.html').replace('/*css*/', () => read('app.css')).replace('/*js*/', () => js);
writeFileSync(new URL('../public/index.html', import.meta.url), page);
console.log(`public/index.html ${(page.length / 1024).toFixed(0)}K`);
