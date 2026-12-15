// 復習の「時代」で世紀をいくつでもえらぶ（「まちがえた問題」と「忘却曲線」で共通）
import test from 'node:test';
import assert from 'node:assert/strict';
import { centuryOf, centuriesText, nextCentury } from '../js/core/util.js';
import { missedItems, recallItems } from '../js/core/progress.js';

test('次の世紀：前1世紀の次は1世紀（0世紀はない）', () => {
  assert.equal(nextCentury(-5), -4);
  assert.equal(nextCentury(-1), 1);
  assert.equal(nextCentury(16), 17);
  // 前8世紀〜20世紀をたどると、0 をとばして28個
  const cs = [];
  for (let c = centuryOf(-800); c <= centuryOf(2000); c = nextCentury(c)) cs.push(c);
  assert.equal(cs.length, 28);
  assert.ok(!cs.includes(0));
  assert.deepEqual(cs.slice(6, 9), [-2, -1, 1]);
});

test('えらんだ世紀の書き方：続いている世紀は「〜」でつなぐ', () => {
  assert.equal(centuriesText([]), '');
  assert.equal(centuriesText([17]), '17世紀');
  assert.equal(centuriesText([-5, -2]), '前5世紀・前2世紀');
  assert.equal(centuriesText([17, -4, -5]), '前5〜前4世紀・17世紀', '古い順にならべる');
  assert.equal(centuriesText([-1, 1]), '前1〜1世紀', '前1世紀と1世紀は続いている');
  assert.equal(centuriesText([3, 1, 2, 5, 2, 0]), '1〜3世紀・5世紀', '重なり・0 は数えない');
});

const it = (key, lapses, y, last = 0) => ({ key, lapses, y, regions: ['cn'], spec: { mode: 'year', id: key }, last });
const ITEMS = { a: it('a', 1, 1500), b: it('b', 2, 1600), c: it('c', 3, 1700), d: it('d', 2, -2000), e: it('e', 4, 1800), g: it('g', 2, null) };
const keys = r => r.map(x => x.key);

test('まちがえた問題：世紀をいくつでもえらべる', () => {
  assert.deepEqual(keys(missedItems(ITEMS, { n: 1, cents: new Set([15, 17]) })), ['c', 'a'], 'はなれた世紀を2つ');
  assert.deepEqual(keys(missedItems(ITEMS, { n: 1, cents: new Set([16]) })), ['b'], '1600年は16世紀（1601〜1700年が17世紀）');
  assert.deepEqual(keys(missedItems(ITEMS, { n: 1, cents: new Set([-20, 18]) })), ['e', 'd'], '紀元前と紀元後');
  assert.ok(!keys(missedItems(ITEMS, { n: 1, cents: new Set([15, 16, 17, 18, -20]) })).includes('g'), '年のわからない問題は出さない');
  assert.equal(missedItems(ITEMS, { n: 1, cents: new Set() }).length, 6, '空ならしぼらない');
});

test('忘却曲線：世紀をいくつでもえらべる', () => {
  const T0 = Date.UTC(2026, 0, 1), D = 864e5;
  const I = new Map([['a', { y: 1500, regions: ['cn'] }], ['b', { y: 1600, regions: ['we'] }], ['c', { y: null, regions: ['we'] }], ['d', { y: 1700, regions: ['cn'] }]]);
  const R = { 'ichimon:a': { t: T0 - 10 * D, ok: true, n: 1 }, 'ichimon:b': { t: T0 - D, ok: true, n: 3 }, 'ichimon:c': { t: T0 - 3 * D, ok: true, n: 2 }, 'ichimon:d': { t: T0 - 2 * D, ok: false, n: 0 } };
  const ks = f => recallItems(R, id => I.get(id), f, T0).map(x => x.key.slice(8));
  assert.deepEqual(ks({ cents: new Set([15, 17]) }), ['a', 'd']);
  assert.deepEqual(ks({ cents: new Set([16]) }), ['b']);
  assert.deepEqual(ks({}), ['a', 'd', 'c', 'b'], 'しぼらなければ全部');
});
