// 復習の「○回まちがえた問題をとく」：まちがえた回数・時代・地域・一問一答の★で取り出す
import test from 'node:test';
import assert from 'node:assert/strict';
import { missedItems, missCounts } from '../js/core/progress.js';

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
