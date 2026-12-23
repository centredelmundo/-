#!/usr/bin/env node
// 勢力図の点検：用語集（＝一問一答の答えの語）に出てくる国が、勢力図のどこかの年に名前で出るかを調べる。
//
//   npm run audit:states            … 名前が出ない国を並べる（わけを SKIP に書いたものは数だけ）
//   npm run audit:states -- --all   … わけを書いたものも並べる
//
// 「出る」とは：国の名前（その年の呼び名）、王朝の名前（国をタップした欄に出る）、属国・植民地の名前（map/subjects.json）のどれかで出ること。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openDB } from './validate.mjs';
import { base } from '../js/core/normalize.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** 地図に出さない（出せない）語と、そのわけ */
export const SKIP = {
  '勢力図の範囲（前800〜2000年）の外': ['バビロン第1王朝', 'ミタンニ王国', '古王国', '中王国', '新王国', '夏王朝', '殷', '南スーダン共和国'],
  '国ではなく、まとめた呼び方・しくみの名前': ['神の国', 'イラン系', '戦国の七雄', '呉楚七国', '中国人', '鎖国', '王国', '帝国', '太陽の沈まぬ帝国', '貿易相手国', 'ラテンアメリカ諸国', '委任統治領', '藩王国', '中立国', 'ヨーロッパ諸国', '先進資本主義国', '戦勝国', '敗戦国', '債権国', 'バルト3国', '常任理事国', '非常任理事国', '第三世界', '国連信託統治領', 'オランダ領', '自治領', 'カルカッタ大会4綱領', '満洲事変', '大統領', '終身統領'],
  '国の中の一地方（その国の色で出る）': ['シュレスヴィヒ', 'ホルシュタイン両公国', 'ジェームズタウン', 'マサチューセッツ植民地']
};
/** 国ではなく、人・政権の語（概要の1文めで見分ける） */
const PERSON = /大統領|首領|統領|政権|総統|の軍人|政治家|指導者/;
const STATE = [/(国|王国|王朝|帝国|共和国|公国|連邦|ハン国|植民地|領|小国群|地方政権)(の一つ|（[^）]*）)?$/, /(国|朝|領|自治政府|植民地|連邦|汗国)$/];

/** 勢力図のどこかの年に出る名前（正規化したもの）→ 出どころ */
export function shownNames(db) {
  const out = new Map(), [a, b] = db.range;
  const put = (n, src) => { if (!n) return; for (const k of [n, ...n.split(/[・（）()]/)]) if (k && !out.has(base(k))) out.set(base(k), src); };
  const seen = new Set();
  for (let y = a; y <= b; y++) {
    for (const id of new Set([...db.ownersAt(y).values()].map(o => o.p))) {
      const p = db.polityById.get(id), n = db.nameAt(p, y);
      if (!seen.has(id + n)) { seen.add(id + n); put(n, `国：${n}`); for (const t of [p.name, ...p.aliases]) put(t, `国の別名：${n}`); }
      for (const c of p.children) if (!seen.has(c.id) && db.isActive(c, y)) { seen.add(c.id); for (const t of [c.name, ...c.aliases]) put(t, `王朝：${c.name}`); }
    }
    for (const s of db.subjectsAt(y)) { const k = 's' + s.name; if (!seen.has(k)) { seen.add(k); put(s.name, `属国など：${s.name}`); if (s.p) for (const t of [s.p.name, ...s.p.aliases]) put(t, `属国など：${s.name}`); } }
  }
  return out;
}

export function auditStates(db, terms) {
  const shown = shownNames(db), why = new Map(Object.entries(SKIP).flatMap(([r, L]) => L.map(w => [w, r])));
  const missing = [], skipped = [];
  let ok = 0;
  for (const t of terms) {
    const first = t.d.split('。')[0].replace(/^（1）/, '');
    if (!STATE[0].test(first) && !STATE[1].test(t.w)) continue;
    if (PERSON.test(first) && !/国$|朝$/.test(t.w)) continue;
    // 「スコットランド」→ スコットランド王国、「コーカンド」→ コーカンド=ハン国 のように、うしろを略した語も同じ国とみなす
    if ([t.w, ...(t.a || [])].some(w => ['', '王国', '=ハン国', '植民地'].some(x => shown.has(base(w + x))))) { ok++; continue; }
    if (why.has(t.w)) skipped.push([t.w, why.get(t.w)]); else missing.push([t.w, first]);
  }
  return { ok, missing, skipped };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const { db } = openDB();
  const terms = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/glossary.json'), 'utf8')).terms;
  const { ok, missing, skipped } = auditStates(db, terms);
  console.log(`用語集の、国らしい語：勢力図に名前が出る ${ok}語・出ない ${missing.length}語・わけがあって出していない ${skipped.length}語`);
  for (const [w, d] of missing) console.log(`  ✗ ${w} … ${d}`);
  if (process.argv.includes('--all')) for (const [w, r] of skipped) console.log(`  − ${w} … ${r}`);
  process.exitCode = missing.length ? 1 : 0;
}
