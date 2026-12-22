// 復習の「今日といた問題」：今日の解答をまとめる・問題の説明・並べ替え（例文は作ったもの）
import test from 'node:test';
import assert from 'node:assert/strict';
import { record, star, todayAnswers, recentMistakes, starredRows, resetProgress, getProgress } from '../js/core/progress.js';
import { describe, groupsOf, sortRows, levelOf } from '../js/core/today.js';

const NOW = new Date(2026, 11, 10, 15, 0).getTime();
const H = 3600e3;
const ich = (id, y, regions) => ({ key: `ichimon:${id}`, mode: 'ichimon', spec: { mode: 'ichimon', id }, y, regions, item: { answers: ['テスト'] } });
const ev = (mode, id, y, regions) => ({ key: `${mode}:${id}`, mode, spec: { mode, id }, y, regions, event: { title: id, year: y } });

test('今日といた問題：0時からの解答を問題ごとにまとめる', () => {
  resetProgress();
  record(ich('a', -500, ['greece']), false, NOW - 30 * H); // きのう
  record(ich('a', -500, ['greece']), false, NOW - 5 * H);
  record(ich('a', -500, ['greece']), true, NOW - 4 * H);
  record(ev('year', 'e1', 1200, ['china']), true, NOW - 3 * H);
  record(ich('b', 100, ['rome']), false, NOW - 2 * H);
  record(ich('c', 300, ['rome']), true, NOW - 40 * H); // きのうだけ
  const rows = todayAnswers(NOW);
  assert.deepEqual(rows.map(r => r.key), ['ichimon:a', 'year:e1', 'ichimon:b'], '解いた順・同じ問題は1つ');
  const a = rows[0];
  assert.equal(a.n, 2); assert.equal(a.right, 1); assert.equal(a.ok, true, '今日最後の結果');
  assert.equal(a.misses, 2, 'きのうのまちがいも数える');
  assert.equal(rows[2].misses, 1); assert.equal(rows[1].misses, 0);
  assert.equal(todayAnswers(new Date(2026, 11, 11, 0, 1).getTime()).length, 0, '日が変われば0');
});

test('難易度は★から', () => {
  assert.deepEqual([3, 2, 1, 0, null, undefined].map(levelOf), [1, 2, 3, 3, null, null]);
});

test('問題の説明：データから名前・★・地域を出す', () => {
  const events = [{ id: 'e1', title: 'テストの乱', year: 1200, importance: 3, regions: ['china'] }, { id: 'e2', title: 'テスト条約', year: 1300, importance: 1, regions: ['europe'] }];
  const db = {
    events, groupById: id => ({ g1: { name: '中国' } })[id], regionById: () => null, polityById: new Map(),
    ichimon: { byId: new Map([['a', { answers: ['テスト王国'], stars: 2, y: -500, regions: ['greece'] }]]) }
  };
  const d = (key, extra = {}) => describe(db, { key, regions: [], ...extra });
  assert.deepEqual([d('year:e1').title, d('year:e1').level, d('year:e1').y], ['「テストの乱」は何年？', 1, 1200]);
  assert.equal(d('ichimon:a').title, '一問一答：テスト王国'); assert.equal(d('ichimon:a').level, 2);
  assert.equal(d('order:e1,e2').level, 3, '並べ替えはいちばん★の少ない出来事');
  assert.equal(d('cross:1200:5:g1').level, null); assert.equal(d('cross:1200:5:g1').title, '1200年ごろの中国');
  assert.equal(d('ichimon:zz', { y: 5 }).title, 'ichimon:zz', 'データにない問題も出す');
  const groups = [{ name: 'A', regions: ['china'] }, { name: 'B', regions: ['greece', 'europe'] }];
  assert.deepEqual(groupsOf(groups, ['europe', 'china']), { names: ['A', 'B'], idx: [0, 1], order: 0 });
  assert.deepEqual(groupsOf(groups, ['mars']), { names: [], idx: [], order: null });
});

test('並べ替え：地域・年代・難易度・まちがえた回数', () => {
  const rows = [
    { key: 'p', t: 1, y: 300, groupOrder: 2, level: 1, misses: 0 },
    { key: 'q', t: 2, y: -100, groupOrder: 0, level: 3, misses: 4 },
    { key: 'r', t: 3, y: null, groupOrder: null, level: null, misses: 1 },
    { key: 's', t: 4, y: 1500, groupOrder: 1, level: 2, misses: 2 }
  ];
  const keys = (by, desc) => sortRows(rows, by, desc).map(r => r.key).join('');
  assert.equal(keys('time'), 'pqrs'); assert.equal(keys('time', true), 'srqp');
  assert.equal(keys('year'), 'qpsr', '年のわからない問題は最後'); assert.equal(keys('year', true), 'spqr');
  assert.equal(keys('region'), 'qspr'); assert.equal(keys('region', true), 'psqr');
  assert.equal(keys('level'), 'qspr', 'むずかしい順'); assert.equal(keys('level', true), 'psqr');
  assert.equal(keys('miss'), 'qsrp'); assert.equal(keys('miss', true), 'prsq');
  assert.equal(rows[0].key, 'p', 'もとの配列は変えない');
});

test('並べ替え：★の数（★のない問題は向きにかかわらず最後）', () => {
  const rows = [{ key: 'p', t: 1, y: 1, stars: 0 }, { key: 'q', t: 2, y: 2, stars: null }, { key: 'r', t: 3, y: 3, stars: 3 }, { key: 's', t: 4, y: 4, stars: 1 }];
  const keys = desc => sortRows(rows, 'stars', desc).map(r => r.key).join('');
  assert.equal(keys(false), 'rspq'); assert.equal(keys(true), 'psrq', '★なし（0）と★1は分ける');
});

test('最近まちがえた問題・苦手に追加した問題：地域とこれまでにまちがえた回数がつく', () => {
  resetProgress();
  record(ich('a', -500, ['greece']), false, NOW - 9 * H);
  record(ich('b', 100, ['rome']), false, NOW - 8 * H);
  record(ich('a', -500, ['greece']), false, NOW - 7 * H);
  record(ich('c', 300, ['rome']), true, NOW - 6 * H);
  star(ich('c', 300, ['rome']), NOW - 5 * H);
  star(ich('b', 100, ['rome']), NOW - 4 * H);
  const m = recentMistakes(12);
  assert.deepEqual(m.map(r => [r.key, r.misses, r.regions[0], r.y]), [['ichimon:a', 2, 'greece', -500], ['ichimon:b', 1, 'rome', 100]], '新しい順・同じ問題は1つ・正解だけの問題は出ない');
  assert.equal(recentMistakes(1).length, 1);
  assert.deepEqual(starredRows().map(r => [r.key, r.misses, r.regions[0], r.y]), [['ichimon:b', 1, 'rome', 100], ['ichimon:c', 0, 'rome', 300]], '追加した新しい順');
  // 履歴から古い解答が消えていても、復習の記録の回数を使う
  getProgress().items['ichimon:b'].lapses = 5;
  assert.equal(recentMistakes(12)[1].misses, 5); assert.equal(starredRows()[0].misses, 5);
});

test('しぼりこみ：地域・年代・難易度・まちがえた回数', async () => {
  const { facetOptions, filterRows } = await import('../js/core/today.js');
  const groups = [{ name: '中国' }, { name: 'ヨーロッパ' }, { name: '西アジア' }];
  const rows = [
    { key: 'p', y: -350, groupIdx: [0], level: 1, misses: 0 },
    { key: 'q', y: -310, groupIdx: [1, 2], level: 3, misses: 1 },
    { key: 'r', y: null, groupIdx: [], level: null, misses: 5 },
    { key: 's', y: 1500, groupIdx: [1], level: 2, misses: 2 }
  ];
  const fo = Object.fromEntries(facetOptions(rows, groups).map(f => [f.field, f.opts.map(o => `${o.name}:${o.n}`).join(' ')]));
  assert.equal(fo.region, '中国:1 ヨーロッパ:2 西アジア:1 地域なし:1', '今日の問題にある地域だけ・複数の地域は両方に数える');
  assert.equal(fo.cent, '前4世紀:2 15世紀:1 年なし:1');
  assert.equal(fo.level, '基本:1 標準:1 発展:1 ★なし（—）:1');
  assert.equal(fo.miss, 'まちがいなし:1 1回:1 2回:1 3回以上:1');
  const keys = f => filterRows(rows, f).map(r => r.key).join('');
  assert.equal(keys({}), 'pqrs', 'しぼらなければすべて');
  assert.equal(keys({ region: [1] }), 'qs');
  assert.equal(keys({ region: [0, 2] }), 'pq', '同じ欄は「どれか」');
  assert.equal(keys({ region: [1], cent: [-4] }), 'q', 'ちがう欄は「すべて」');
  assert.equal(keys({ cent: ['none'] }), 'r');
  assert.equal(keys({ level: [3, 'none'] }), 'qr');
  assert.equal(keys({ miss: [3] }), 'r', '3回以上');
  assert.equal(keys({ miss: [0], level: [2] }), '', '合う問題がなければ空');
});
