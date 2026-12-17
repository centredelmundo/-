// 一問一答の問題の年：文に年が書いていない問題は、アプリのデータで決めなおし、推測ならそう書く（第28版）
// 問題の文はすべてテスト用に作った文
import test from 'node:test';
import assert from 'node:assert/strict';
import { prepare, settleYears, yearLabel, centuryInText } from '../js/core/ichimon.js';
import { record, resetProgress, getProgress, refreshIchimonYears } from '../js/core/progress.js';
import { describe } from '../js/core/today.js';
import { openDB } from '../tools/validate.mjs';

// 小さなアプリのデータ（出来事・人物・王朝）
const ev = (title, year, end, regions, answers = []) => ({ kind: 'event', title, year, end, regions, answers });
const DB = {
  events: [
    ev('テスト第1回遠征', 1096, 1099, ['wa', 'we']),
    ev('テスト第3回遠征', 1189, 1192, ['wa', 'we']),
    ev('テスト講和条約', 1763, null, ['we']),
    ev('テスト講和条約', 1783, null, ['we', 'na']),
    ev('テスト講和条約', 1856, null, ['we']),
    ev('テスト東方大会議', 1500, null, ['ea'])
  ],
  rulers: [
    { kind: 'ruler', name: 'テスト獅子王', aliases: [], from: 1189, to: 1199, region: 'we' },
    { kind: 'ruler', name: 'テスト英雄王', aliases: ['テスト英雄'], from: 1169, to: 1193, region: 'wa' }
  ],
  polities: [{ kind: 'polity', name: 'テスト朝', aliases: [], start: 1300, end: 1400, region: 'we' }]
};
const item = (id, q, y, yq, r = ['we']) => ({ id, ch: 1, sec: 'テスト', q, y, yq, r });
const settle = items => settleYears(prepare({ format: 'yokogushi-ichimon', version: 2, items }), DB).byId;

test('年：文に年がある問題はそのまま、世紀だけの問題は「12世紀」と書いて年をその世紀に入れる', () => {
  const m = settle([
    item('t', '1189年、【テストの語】が起こった。', 1189, 3),
    item('c', '12世紀後半、【テストの語】が広まった。', 1100, 2),
    item('c2', '前5世紀に【テストの語】が栄えた。', -450, 2),
    item('c3', '11世紀から12世紀にかけて【テストの語】が続いた。', 1100, 2)
  ]);
  assert.equal(m.get('t').y, 1189);
  assert.deepEqual(yearLabel(m.get('t')), { short: '1189', long: '1189年', guess: false });
  // 1100年は11世紀なので、文に書いてある12世紀のまん中に直す（もとの年は y0 に残す）
  assert.equal(m.get('c').y, 1150); assert.equal(m.get('c').y0, 1100);
  assert.deepEqual(yearLabel(m.get('c')), { short: '12世紀', long: '12世紀後半（文に書いてある世紀）', guess: false });
  assert.equal(m.get('c2').y, -450, '前5世紀のなかの年はそのまま');
  assert.equal(yearLabel(m.get('c2')).short, '前5世紀');
  assert.equal(m.get('c3').y, 1100, '世紀が2つ書いてあれば年は動かさない');
  assert.equal(centuryInText('紀元前2世紀に【テスト】'), -2);
  assert.equal(centuryInText('【テスト】'), null);
});

test('年：答えの語がアプリの出来事（同じ名前が1つだけ）なら、その出来事の年にする（推測ではない）', () => {
  const m = settle([item('a', '【テスト第3回遠征】には、王たちが加わった。', 1099, 0)]);
  const it = m.get('a');
  assert.equal(it.y, 1189); assert.equal(it.y0, 1099); assert.equal(it.yk, 'ans');
  assert.deepEqual(yearLabel(it), { short: '1189', long: '1189〜1192年（答えの「テスト第3回遠征」の年）', guess: false });
});

test('年：文に出てくる出来事から決めた年は「推測」と書く（前後の問題からの推定 1099年 → 1189年）', () => {
  const it = settle([item('n', 'テスト第3回遠征では、【テストの語】が守りを固めた。', 1099, 0)]).get('n');
  assert.equal(it.y, 1189); assert.equal(it.yk, 'named');
  const l = yearLabel(it);
  assert.equal(l.short, '1189'); assert.equal(l.guess, true);
  assert.equal(l.long, '1189年ごろ（推測：文に出てくる「テスト第3回遠征」（1189〜1192年）から）');
});

test('年：出来事が2つ出てくるときは、答えの人物の時代に合うほう', () => {
  const it = settle([item('p', 'テスト第1回遠征でできた国は、のちに【テスト英雄王】にうばわれ、テスト第3回遠征がおこった。', 1099, 0, ['wa'])]).get('p');
  assert.equal(it.y, 1189); assert.equal(it.yw, 'テスト第3回遠征');
});

test('年：地域のちがう出来事は文に出てきても使わない', () => {
  const it = settle([item('r', 'テスト東方大会議のうわさが【テストの語】にとどいた。', 1250, 0, ['we'])]).get('r');
  assert.equal(it.y, 1250); assert.equal(it.yk, 'guess');
});

test('年：同じ名前の出来事がいくつかある答えは、推定に近いものを選んで「推測」と書く', () => {
  const it = settle([item('s', '【テスト講和】条約で戦争が終わった。', 1790, 0)]).get('s');
  assert.equal(it.y, 1783); assert.equal(it.yk, 'same');
  const l = yearLabel(it);
  assert.equal(l.guess, true);
  assert.match(l.long, /^1783年ごろ（推測：答えの「テスト講和条約」と同じ名前の出来事がいくつかあり/);
});

test('年：答えが人物・王朝なら、その時代に入る年にする（推測）。もとから入っていれば前後の問題からの推測のまま', () => {
  const m = settle([
    item('k', '【テスト獅子王】は勇かんな王として知られた。', 1099, 0),
    item('k2', '【テスト獅子王】は勇かんな王として知られた。', 1195, 0),
    item('d', '【テスト朝】のもとで、町が栄えた。', 1500, 0),
    item('al', '【テスト英雄】は町をとりもどした。', 1000, 0, ['wa'])
  ]);
  assert.equal(m.get('k').y, 1189); assert.equal(m.get('k').yk, 'person');
  assert.equal(yearLabel(m.get('k')).long, '1189年ごろ（推測：答えの「テスト獅子王」の時代（1189〜1199年）から）');
  assert.equal(m.get('k2').y, 1195); assert.equal(m.get('k2').yk, 'guess');
  assert.equal(m.get('d').y, 1400, '王朝の時代の終わり');
  assert.equal(m.get('al').y, 1169, '別名でも人物を見つける');
});

test('年：手がかりがなければ前後の問題からの推定のまま「推測」と書く。年がなければ空', () => {
  const m = settle([item('g', '【テストの語】はとても古い。', 1154, 0), item('x', '【テストの語】の年は分からない。', null, 0)]);
  assert.equal(m.get('g').y, 1154);
  assert.deepEqual(yearLabel(m.get('g')), { short: '1154', long: '1154年ごろ（推測：前後の問題から。文に年の手がかりがありません）', guess: true });
  assert.equal(m.get('x').y, null);
  assert.deepEqual(yearLabel(m.get('x')), { short: '', long: '—', guess: false });
  // 年を決めなおす前の問題（yk なし）も書き方は出せる
  assert.equal(yearLabel({ y: 1500, yq: 0 }).guess, true);
  assert.equal(yearLabel({ y: 1500, yq: 3 }).guess, false);
});

test('年：本物のアプリのデータで、第3回十字軍が出てくる問題は1189年ごろ', () => {
  const { db } = openDB();
  const m = settleYears(prepare({ format: 'yokogushi-ichimon', version: 2, items: [
    item('z1', '第3回十字軍では、テスト用の【テストの語】が活やくした。', 1099, 0, ['we']),
    item('z2', '【第3回十字軍】には、テスト用の王たちが加わった。', 1154, 0, ['we'])
  ] }), db).byId;
  assert.equal(m.get('z1').y, 1189); assert.equal(yearLabel(m.get('z1')).guess, true);
  assert.equal(m.get('z2').y, 1189); assert.equal(yearLabel(m.get('z2')).guess, false);
});

test('年：学習記録に残っている一問一答の年を、決めなおした年にそろえる', () => {
  resetProgress();
  const q = (id, y) => ({ key: `ichimon:${id}`, mode: 'ichimon', spec: { mode: 'ichimon', id }, y, regions: ['we'], item: { answers: ['テスト'] } });
  record(q('a', 1099), false, Date.now() - 1000);
  record(q('b', 1500), false, Date.now());
  record({ key: 'year:e1', mode: 'year', spec: { mode: 'year', id: 'e1' }, y: 1099, regions: ['we'], event: { title: 'e1', year: 1099 } }, false);
  const now = { a: 1189 };
  assert.equal(refreshIchimonYears(id => now[id]), 2, '記録（履歴と復習）の2か所');
  const P = getProgress();
  assert.equal(P.items['ichimon:a'].y, 1189);
  assert.ok(P.log.filter(x => x.k === 'ichimon:a').every(x => x.y === 1189));
  assert.equal(P.items['ichimon:b'].y, 1500, '今のデータにない問題はそのまま');
  assert.equal(P.items['year:e1'].y, 1099, '一問一答でない問題はそのまま');
  assert.equal(refreshIchimonYears(id => now[id]), 0, '2回目は何も変えない');
  // 今日といた問題の年も、今の問題の年
  const d = describe({ events: [], ichimon: { byId: new Map([['a', { id: 'a', y: 1189, box: ['テスト'], answers: ['テスト'], regions: ['we'] }]]) } }, { key: 'ichimon:a', y: 1099, regions: [] });
  assert.equal(d.y, 1189);
  resetProgress();
});
