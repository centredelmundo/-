// 復習の「忘却曲線で復習」：一問一答の問題ごとの最後に解いた記録と、忘れていそうな度合いの段階
import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY, INTERVAL_DAYS, stability, retention, forgetStage, stageStartDays, nextRecall, FORGET_STAGES, idleBefore } from '../js/core/srs.js';
import { buildRecall, recallItems, recordWithUndo, changeJudgement, getProgress, migrateIchimon, importAll, resetProgress, missedItems } from '../js/core/progress.js';

const T0 = Date.UTC(2026, 0, 1);

test('忘却曲線：続けて正解するほど忘れにくい', () => {
  assert.equal(stability(0), 1);
  for (let n = 1; n < 10; n++) assert.ok(stability(n) > stability(n - 1));
  // まちがえて答えを見たあと、1日で約37%（エビングハウスの「1日後」と同じくらい）
  const wrong = { t: T0, ok: false, n: 0 };
  assert.ok(Math.abs(retention(wrong, T0 + DAY) - Math.exp(-1)) < 1e-9);
  assert.equal(retention(wrong, T0), 1);
  // 同じ日数なら、続けて正解した回数の多いほうが覚えていそう
  const a = { t: T0, ok: true, n: 1 }, b = { t: T0, ok: true, n: 3 };
  assert.ok(retention(b, T0 + 5 * DAY) > retention(a, T0 + 5 * DAY));
  // 最後にまちがえたなら、それまでの正解の回数は数えない
  assert.equal(retention({ t: T0, ok: false, n: 5 }, T0 + DAY), retention(wrong, T0 + DAY));
});

test('忘却曲線：7段階に分ける', () => {
  assert.equal(FORGET_STAGES.length, 7);
  const rec = { t: T0, ok: true, n: 2 };
  const stages = [0, 1, 2, 4, 7, 12, 20, 30].map(d => forgetStage(rec, T0 + d * DAY));
  assert.deepEqual(stages, [1, 1, 2, 3, 4, 5, 6, 7], '日がたつほど段階が上がる');
  for (let n = 0; n <= 6; n++) {
    const d = stageStartDays(n);
    assert.equal(d.length, 6);
    d.forEach((x, i) => { if (i) assert.ok(x > d[i - 1]); });
    // 段階の変わり目の前後で段階が変わる
    d.forEach((x, i) => {
      assert.equal(forgetStage({ t: T0, ok: n > 0, n }, T0 + x * DAY * 0.999), i + 1);
      assert.equal(forgetStage({ t: T0, ok: n > 0, n }, T0 + x * DAY * 1.001), i + 2);
    });
  }
  // 「今日の復習」の予定日（1・3・7・14・30日後）は、段階3（忘れかけ）に入るころ
  for (let n = 1; n <= 5; n++) assert.ok(Math.abs(stageStartDays(n)[1] - INTERVAL_DAYS[n]) / INTERVAL_DAYS[n] < 0.1, `${n}回`);
});

test('最後に解いた記録：続けて正解した回数と解いた回数', () => {
  let r = nextRecall(null, true, T0);
  assert.deepEqual(r, { t: T0, ok: true, n: 1, c: 1 });
  r = nextRecall(r, true, T0 + 1);
  assert.deepEqual(r, { t: T0 + 1, ok: true, n: 2, c: 2 });
  r = nextRecall(r, false, T0 + 2);
  assert.deepEqual(r, { t: T0 + 2, ok: false, n: 0, c: 3 });
  r = nextRecall(r, true, T0 + 3);
  assert.deepEqual(r, { t: T0 + 3, ok: true, n: 1, c: 4 });
  assert.equal(nextRecall(r, false, T0), r, '古い解答は無視');
});

test('前の学習記録（解答の履歴・復習の記録）から作る', () => {
  const p = {
    log: [
      { t: T0 + 2, k: 'ichimon:a', ok: true }, { t: T0, k: 'ichimon:a', ok: false }, { t: T0 + 1, k: 'ichimon:a', ok: true },
      { t: T0, k: 'year:e1', ok: false }
    ],
    items: {
      'ichimon:a': { last: T0 + 2, box: 2, lapses: 1 },
      'ichimon:b': { last: T0 - DAY, box: 3, lapses: 1 },   // 履歴から消えた古い解答
      'ichimon:c': { last: T0, box: 0, lapses: 0 }           // ★を付けただけ（解いていない）
    }
  };
  const r = buildRecall(p);
  assert.deepEqual(Object.keys(r).sort(), ['ichimon:a', 'ichimon:b']);
  assert.deepEqual(r['ichimon:a'], { t: T0 + 2, ok: true, n: 2, c: 3 });
  assert.deepEqual(r['ichimon:b'], { t: T0 - DAY, ok: true, n: 3, c: 4 });
});

const ITEMS = new Map([
  ['a', { id: 'a', y: 1500, regions: ['cn'], stars: 3 }],
  ['b', { id: 'b', y: 1600, regions: ['we'], stars: 1 }],
  ['c', { id: 'c', y: null, regions: ['we'], stars: 3 }],
  ['d', { id: 'd', y: 1700, regions: ['cn'], stars: 2 }]
]);
const RECALL = {
  'ichimon:a': { t: T0 - 10 * DAY, ok: true, n: 1 },   // 段階7
  'ichimon:b': { t: T0 - 1 * DAY, ok: true, n: 3 },    // 段階1
  'ichimon:c': { t: T0 - 3 * DAY, ok: true, n: 2 },    // 段階2
  'ichimon:d': { t: T0 - 2 * DAY, ok: false, n: 0 },   // 段階5
  'ichimon:gone': { t: T0, ok: true, n: 1 },           // データにない問題
  'year:x': { t: T0, ok: true, n: 1 }
};

test('忘却曲線で取り出す：段階・忘れていそうな順・しぼりこみ', () => {
  const of = id => ITEMS.get(id);
  const all = recallItems(RECALL, of, {}, T0);
  assert.deepEqual(all.map(x => x.key), ['ichimon:a', 'ichimon:d', 'ichimon:c', 'ichimon:b'], '忘れていそうな順・データにない問題は出さない');
  assert.deepEqual(all.map(x => x.stage), [7, 5, 2, 1]);
  assert.deepEqual(all[0].spec, { mode: 'ichimon', id: 'a' });
  const keys = f => recallItems(RECALL, of, f, T0).map(x => x.key.slice(8));
  assert.deepEqual(keys({ regions: new Set(['cn']) }), ['a', 'd']);
  assert.deepEqual(keys({ from: 1550, to: 1800 }), ['d', 'b'], '年のわからない問題は範囲をしぼったら出さない');
  assert.deepEqual(keys({ stars: new Set([3]), starOf: x => ITEMS.get(x.spec.id).stars }), ['a', 'c']);
});

test('○日以上解いていない問題：この端末の日付で数える', () => {
  const now = new Date(2026, 11, 23, 9, 0).getTime(); // 12月23日の朝
  const at = (day, h) => new Date(2026, 11, day, h).getTime();
  assert.equal(idleBefore(1, now), at(23, 0), '1日以上＝今日より前');
  assert.equal(idleBefore(5, now), at(19, 0), '5日以上＝18日まで');
  assert.equal(idleBefore(30, now), new Date(2026, 10, 24).getTime(), '月をまたぐ');
  const rec = t => ({ t, ok: true, n: 1 });
  const recall = { 'ichimon:a': rec(at(18, 23)), 'ichimon:b': rec(at(19, 0)), 'ichimon:c': rec(at(20, 9)), 'ichimon:d': rec(at(23, 8)) };
  const ids = days => recallItems(recall, id => ITEMS.get(id), { before: days ? idleBefore(days, now) : null }, now).map(x => x.key.slice(8)).sort().join('');
  assert.equal(ids(5), 'a', '5日前の夜は出る・4日前と3日前は出ない');
  assert.equal(ids(4), 'ab'); assert.equal(ids(3), 'abc'); assert.equal(ids(1), 'abc', '今日解いた問題は出ない');
  assert.equal(ids(null), 'abcd', '空欄ならしぼらない');
  // まちがえた問題でも同じ
  const items = Object.fromEntries(Object.entries(recall).map(([key, r]) => [key, { key, lapses: 2, last: r.t }]));
  assert.deepEqual(missedItems(items, { n: 2, before: idleBefore(5, now) }).map(x => x.key), ['ichimon:a']);
  assert.equal(missedItems(items, { n: 2 }).length, 4);
});

test('解答を記録すると最後に解いた記録も変わり、判定を変えるとやりなおす', () => {
  resetProgress();
  const q = { key: 'ichimon:z', mode: 'ichimon', spec: { mode: 'ichimon', id: 'z' }, y: 1500, regions: ['cn'], item: { box: ['テスト'] } };
  recordWithUndo(q, true, T0);
  assert.deepEqual(getProgress().recall['ichimon:z'], { t: T0, ok: true, n: 1, c: 1 });
  recordWithUndo(q, true, T0 + DAY);
  assert.deepEqual(getProgress().recall['ichimon:z'], { t: T0 + DAY, ok: true, n: 2, c: 2 });
  changeJudgement(q, false, T0 + DAY);
  assert.deepEqual(getProgress().recall['ichimon:z'], { t: T0 + DAY, ok: false, n: 0, c: 2 }, 'まちがいにする');
  changeJudgement(q, true, T0 + DAY);
  assert.deepEqual(getProgress().recall['ichimon:z'], { t: T0 + DAY, ok: true, n: 2, c: 2 }, '正解にもどす');
  // ほかの形式は記録しない
  recordWithUndo({ key: 'year:e', mode: 'year', spec: { mode: 'year', id: 'e' }, event: { title: 'x' } }, true, T0);
  assert.equal(getProgress().recall['year:e'], undefined);
});

test('版の読みかえと、学習記録の読み込みで引き継ぐ', () => {
  resetProgress();
  const q = id => ({ key: `ichimon:${id}`, mode: 'ichimon', spec: { mode: 'ichimon', id }, y: 1500, regions: ['cn'], item: { box: ['テスト'] } });
  recordWithUndo(q('old1'), true, T0);
  recordWithUndo(q('new1'), false, T0 + DAY);
  migrateIchimon(new Map([['old1', 'new1']]));
  const R = getProgress().recall;
  assert.equal(R['ichimon:old1'], undefined);
  assert.deepEqual(R['ichimon:new1'], { t: T0 + DAY, ok: false, n: 0, c: 2 }, '新しいほうを残し、解いた回数は足す');
  // 読み込み：もう一方の端末の新しい記録と、recall のない古い書き出し（履歴だけ）
  importAll(JSON.stringify({ app: 'yokogushi', progress: { items: {}, log: [], recall: { 'ichimon:new1': { t: T0 + 2 * DAY, ok: true, n: 4, c: 9 } } } }));
  assert.deepEqual(getProgress().recall['ichimon:new1'], { t: T0 + 2 * DAY, ok: true, n: 4, c: 9 });
  importAll(JSON.stringify({ app: 'yokogushi', progress: { items: {}, log: [{ t: T0 + 3 * DAY, k: 'ichimon:new1', ok: true }, { t: T0, k: 'ichimon:p', ok: false }] } }));
  assert.deepEqual(getProgress().recall['ichimon:new1'], { t: T0 + 3 * DAY, ok: true, n: 5, c: 10 });
  assert.deepEqual(getProgress().recall['ichimon:p'], { t: T0, ok: false, n: 0, c: 1 });
  resetProgress();
});
