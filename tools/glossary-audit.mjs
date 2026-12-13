// 用語集（data/glossary.json）の点検
//   node tools/glossary-audit.mjs [しきい値=0.6]
// 1. 見出し・別名が重なっていないか（同じ形が2つの見出しを指すと、先の見出しが勝つ）
// 2. 概要どうしが似すぎていないか（EEC と EURATOM が同じ説明になっていた、のような取り違え）
//    概要を3文字ずつに切り、短いほうの何割が長いほうにも出てくるかで並べる。
//    高く出ても、書き分けてあれば問題ない。目で見て、同じ説明になっていたら書き直す。
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { terms } = JSON.parse(readFileSync(join(root, 'data', 'glossary.json'), 'utf8'));
const limit = Number(process.argv[2] ?? 0.6);

const owner = new Map();
let clash = 0;
for (const t of terms) {
  for (const k of [t.w, ...(t.a ?? [])]) {
    const prev = owner.get(k);
    if (prev && prev !== t.w) { console.log(`重なり「${k}」: ${prev} / ${t.w}`); clash++; }
    else owner.set(k, t.w);
  }
}

const grams = s => {
  const x = s.replace(/[、。・（）「」『』〔〕\s]/g, '');
  const g = new Set();
  for (let i = 0; i + 3 <= x.length; i++) g.add(x.slice(i, i + 3));
  return g;
};
const G = terms.map(t => grams(t.d));
const inv = new Map();
G.forEach((g, i) => g.forEach(x => (inv.get(x) ?? inv.set(x, []).get(x)).push(i)));
const pairs = [];
G.forEach((g, i) => {
  const cnt = new Map();
  for (const x of g) {
    const l = inv.get(x);
    if (l.length > 60) continue; // どの説明にも出てくる言い回しは数えない
    for (const j of l) if (j > i) cnt.set(j, (cnt.get(j) ?? 0) + 1);
  }
  for (const j of cnt.keys()) {
    const a = g.size, b = G[j].size;
    if (Math.min(a, b) < 8) continue;
    let inter = 0;
    for (const x of g) if (G[j].has(x)) inter++;
    const cont = inter / Math.min(a, b);
    if (cont >= limit) pairs.push([cont, terms[i].w, terms[j].w]);
  }
});
pairs.sort((p, q) => q[0] - p[0]);
for (const [c, a, b] of pairs) console.log(`${c.toFixed(2)}\t${a}\t${b}`);
console.log(`\n${terms.length}語・見出しの重なり ${clash}件・似ている組 ${pairs.length}組（しきい値 ${limit}）`);
