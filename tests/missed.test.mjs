// 復習の「○回まちがえた問題をとく」：まちがえた回数・時代・地域・一問一答の★で取り出す
import test from 'node:test';
import assert from 'node:assert/strict';
import { missedItems, missCounts, starredItems, missCounter, recordWithUndo, changeJudgement, importAll, getProgress, resetProgress } from '../js/core/progress.js';

const it = (key, lapses, y, regions, mode = 'year', last = 0) => ({ key, lapses, y, regions, spec: { mode, id: key }, last });
const ITEMS = {
  a: it('a', 1, 1500, ['cn']),
  b: it('b', 2, 1600, ['we'], 'year', 5),
  c: it('c', 3, 1700, ['we']),
  d: it('d', 2, -2000, ['wa'], 'ichimon', 9),
  e: it('e', 4, 1800, ['cn'], 'ichimon'),
  f: it('f', 0, 1800, ['cn']),
  g: it('g', 2, null, ['am'])
};
const STARS = { d: 3, e: 1 };
const keys = r => r.map(x => x.key);

test('まちがえた回数：以上・ちょうど', () => {
  assert.deepEqual(keys(missedItems(ITEMS, { n: 2 })), ['e', 'c', 'd', 'b', 'g'], '多い順・同じなら最近まちがえた順');
  assert.deepEqual(keys(missedItems(ITEMS, { n: 2, exact: true })).sort(), ['b', 'd', 'g']);
  assert.deepEqual(keys(missedItems(ITEMS, { n: 1 })).length, 6, '0回（正解だけ）の問題は出さない');
  assert.deepEqual(keys(missedItems(ITEMS, { n: 5 })), []);
});

test('まちがえた回数：時代・地域・★でしぼる', () => {
  assert.deepEqual(keys(missedItems(ITEMS, { n: 1, from: 1550, to: 1750 })), ['c', 'b'], '年のわからない問題・範囲外は出さない');
  assert.deepEqual(keys(missedItems(ITEMS, { n: 1, regions: new Set(['cn']) })), ['e', 'a']);
  const starOf = x => STARS[x.key] ?? null;
  assert.deepEqual(keys(missedItems(ITEMS, { n: 2, stars: new Set([3]), starOf })), ['c', 'd', 'b', 'g'], '★は一問一答の問題だけにかかる');
  assert.deepEqual(missCounts(ITEMS), [[1, 1], [2, 3], [3, 1], [4, 1]]);
});

test('苦手に追加した問題：まちがえた回数に関係なく、時代・地域・★・最後に解いた日でしぼる', () => {
  const day = 86400e3, spec = (mode, id) => ({ mode, id });
  const P = {
    items: { ...ITEMS, h: { ...it('h', 0, 1750, ['cn'], 'ichimon'), last: 5 * day } },
    // f：まちがえていない／b：2回／h：まちがえていない一問一答／z・w：復習の記録がない／v：問題の作り方がない
    stars: { f: { spec: spec('year', 'f'), t: 1 }, b: { spec: spec('year', 'b'), t: 2 }, h: { spec: spec('ichimon', 'h'), t: 3 }, z: { spec: spec('ichimon', 'z'), t: 9 * day }, w: { spec: spec('year', 'w'), t: 4 }, v: { t: 5 } },
    recall: { z: { t: 6 * day } }
  };
  const detail = s => (s.id === 'z' ? { y: 1760, regions: ['cn'] } : {});
  const got = f => keys(starredItems(P, f, detail));
  assert.deepEqual(got({}), ['z', 'w', 'h', 'b', 'f'], '追加した新しい順。作れない問題（v）は出さない');
  assert.deepEqual(got({ from: 1700, to: 1799 }), ['z', 'h'], '記録がない問題は detail の年を使い、年のわからない問題は出さない');
  assert.deepEqual(got({ cents: new Set([18, 19]), regions: new Set(['cn']) }), ['z', 'h', 'f']);
  assert.deepEqual(got({ regions: new Set(['we']) }), ['b']);
  assert.deepEqual(got({ stars: new Set([3]), starOf: x => ({ h: 3, z: 1 })[x.key] ?? null }), ['w', 'h', 'b', 'f'], '★は一問一答だけにかかる');
  assert.deepEqual(got({ before: 5.5 * day }), ['w', 'h', 'b', 'f'], '記録がない一問一答は、最後に解いた記録（recall）の日で見る');
  assert.deepEqual(starredItems({ items: ITEMS }, {}), [], '苦手がひとつもない');
});

test('まちがえた回数の数え方：復習の記録と解答の履歴の多いほう（2つの端末の記録を合わせたときのため）', () => {
  resetProgress();
  const q = { key: 'year:q1', spec: { mode: 'year', id: 'q1' }, mode: 'year', event: { title: 'テストの出来事' }, y: 1500, regions: ['cn'] };
  assert.equal(missCounter()(q.key), 0);
  recordWithUndo(q, false, 1000); recordWithUndo(q, false, 2000); recordWithUndo(q, true, 3000);
  assert.equal(missCounter()(q.key), 2);
  changeJudgement(q, false, 3000);
  assert.equal(missCounter()(q.key), 3, '判定をまちがいに変えると増える');
  changeJudgement(q, true, 3000);
  assert.equal(missCounter()(q.key), 2, '正解にもどすと戻る');
  // もう1台で1回まちがえた記録を合わせる：復習の記録（lapses）は新しいほうだけ残るが、履歴は両方残る
  importAll(JSON.stringify({ app: 'yokogushi', progress: { items: { [q.key]: { key: q.key, spec: q.spec, y: 1500, regions: ['cn'], lapses: 1, last: 9000 } }, log: [{ t: 9000, k: q.key, ok: false, y: 1500, r: ['cn'], m: 'year' }] } }));
  const P = getProgress(), n = missCounter(), count = it => n(it.key);
  assert.equal(P.items[q.key].lapses, 1);
  assert.deepEqual(missCounts(P.items, count), [[3, 1]]);
  assert.deepEqual(keys(missedItems(P.items, { n: 3, exact: true, count })), [q.key], '「ちょうど3回」で出る');
  resetProgress();
});
