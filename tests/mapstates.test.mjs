// 勢力図に国の名前が出るかのテスト（第32版）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { openDB } from '../tools/validate.mjs';
import { auditStates } from '../tools/states-audit.mjs';
import { prepare, settleYears } from '../js/core/ichimon.js';

const { db } = openDB();
const p = (y, z) => db.ownersAt(y).get(z)?.p;
const st = (y, z) => db.ownersAt(y).get(z)?.st;
const subs = (y, z) => db.subjectsAt(y).filter(s => s.zones.includes(z)).map(s => s.name);

test('用語集に出てくる国は、すべて勢力図のどこかの年に名前が出る', () => {
  const terms = JSON.parse(fs.readFileSync(new URL('../data/glossary.json', import.meta.url), 'utf8')).terms;
  const { ok, missing } = auditStates(db, terms);
  assert.ok(ok > 280, `調べた語が少なすぎる（${ok}）`);
  assert.deepEqual(missing.map(m => m[0]), []);
});

test('タイの地：ドヴァーラヴァティー → アンコール朝 → スコータイ朝 → シャム', () => {
  assert.equal(p(700, 'siam'), 'dvaravati');
  assert.equal(st(700, 'siam'), '');
  assert.equal(p(700, 'isan'), undefined, '東北タイまで治めていた証拠はない');
  assert.equal(p(1100, 'siam'), 'angkor');
  assert.equal(p(1150, 'isan'), 'angkor');
  assert.equal(p(1150, 'lanna'), 'hariphunchai', 'アンコール朝はタイ北部を治めていない');
  assert.equal(p(1300, 'siam-n'), 'sukhothai');
  assert.equal(p(1300, 'lanna'), 'lanna-k');
  assert.equal(p(1400, 'siam'), 'siam');
  assert.equal(p(1400, 'siam-n'), 'sukhothai', 'スコータイ朝は1438年まで残る');
  assert.equal(p(1450, 'siam-n'), 'siam');
  assert.equal(p(1500, 'isan'), 'laos-k');
  for (const z of ['siam', 'siam-n', 'siam-s', 'isan']) assert.equal(p(1900, z), 'siam');
});

test('東南アジア：ピュー・パサイ・広南・バンテン', () => {
  assert.equal(p(600, 'burma-u'), 'pyu');
  assert.equal(p(1100, 'burma-u'), 'pagan');
  assert.equal(p(1400, 'aceh'), 'samudra-pasai');
  assert.equal(p(1600, 'aceh'), 'aceh-s');
  assert.equal(p(1700, 'annam'), 'nguyen-lords');
  assert.equal(p(1700, 'tonkin'), 'dai-viet');
  assert.equal(p(1760, 'cochinchina'), 'nguyen-lords');
  assert.equal(p(1810, 'annam'), 'dai-viet');
  assert.deepEqual(subs(1700, 'champa'), ['チャンパー']);
  assert.equal(p(1650, 'banten'), 'banten');
  assert.deepEqual(subs(1750, 'banten'), ['バンテン王国']);
});

test('東アジア：戦国の韓・魯、朝鮮の三韓と加耶、沖縄の三山', () => {
  assert.equal(p(-300, 'cn-hs'), 'han-ws');
  assert.equal(p(-300, 'cn-hn'), 'wei-ws');
  assert.equal(p(-227, 'cn-hn'), 'wei-ws', '魏は前225年まで残る');
  assert.equal(p(-227, 'cn-hs'), 'qin');
  assert.equal(p(-500, 'cn-sds'), 'lu');
  assert.equal(p(-240, 'cn-sds'), 'chu');
  assert.equal(p(-210, 'cn-sds'), 'qin');
  assert.deepEqual(['korea-sw', 'korea-s', 'korea-gaya'].map(z => p(100, z)), ['mahan', 'jinhan', 'byeonhan']);
  assert.deepEqual(['korea-sw', 'korea-s', 'korea-gaya'].map(z => p(450, z)), ['baekje', 'silla', 'gaya']);
  assert.equal(p(570, 'korea-gaya'), 'silla');
  assert.equal(p(200, 'manchuria'), 'goguryeo', '高句麗が2世紀後半に消えない');
  assert.equal(p(1400, 'ryukyu'), 'sanzan');
  assert.equal(p(1450, 'ryukyu'), 'ryukyu-k');
});

test('南アジア・アフリカ：カリンガ国・アワド王国・コンゴ自由国', () => {
  assert.equal(p(-300, 'orissa'), 'kalinga');
  assert.equal(p(-250, 'orissa'), 'maurya');
  assert.equal(p(1750, 'awadh'), 'awadh-n');
  assert.equal(p(1750, 'hindustan'), 'mughal');
  assert.equal(p(1450, 'awadh'), 'sharqi');
  assert.deepEqual([st(1830, 'awadh'), st(1860, 'awadh')], ['v', 'o']);
  assert.ok(subs(1830, 'awadh').includes('アワド王国'));
  assert.equal(p(1900, 'congo'), 'congo-free');
  assert.deepEqual([p(1920, 'congo'), st(1920, 'congo')], ['belgium-k', 'o']);
});

test('ソ連・ユーゴスラヴィアなどから独立した国は、1つずつ名前と色がある', () => {
  const at = z => db.nameAt(db.polityById.get(p(1995, z)), 1995);
  assert.deepEqual(['ukraine-rb', 'belarus', 'armenia', 'kazakh-n', 'fergana', 'croatia', 'slovenia', 'bosnia', 'bohemia', 'slovakia', 'australia', 'uae'].map(at),
    ['ウクライナ', 'ベラルーシ', 'アルメニア', 'カザフスタン', 'ウズベキスタン', 'クロアティア', 'スロヴェニア', 'ボスニア=ヘルツェゴヴィナ', 'チェコ', 'スロヴァキア', 'オーストラリア', 'アラブ首長国連邦']);
});

test('subjectsAt：属国・植民地の名前。上に立つ国がその場所を持っている年だけ出る', () => {
  assert.deepEqual(subs(1300, 'korea-c'), ['高麗']);
  assert.deepEqual(subs(1200, 'korea-c'), []);
  assert.deepEqual(subs(1907, 'korea-c'), ['大韓帝国']);
  assert.ok(subs(1800, 'tibet').includes('チベット'));
  assert.ok(subs(1930, 'cambodia').includes('カンボジア'));
  assert.deepEqual(subs(1943, 'cambodia'), [], '日本の占領中は出さない');
  assert.ok(subs(1985, 'cambodia').includes('カンボジア人民共和国'));
  const g = db.subjectsAt(1300).find(s => s.name === '高麗');
  assert.equal(g.by, 'yuan'); assert.equal(g.p.id, 'goryeo'); assert.equal(g.zones.length, 5);
  assert.ok(db.subjectsAt(1950).find(s => s.name === 'ヴァチカン市国').at);
});

test('mapYearOf：国がいちばん広く出る年。地図に出ない国は null', () => {
  const y = id => db.mapYearOf(db.polityById.get(id));
  assert.ok(y('dvaravati') >= 638 && y('dvaravati') <= 1022);
  assert.ok(y('goryeo') >= 993 && y('goryeo') < 1259, '服属する前の、いちばん広い年');
  assert.ok(y('korean-empire') >= 1897 && y('korean-empire') <= 1910, '王朝は親の国の色で出る');
  assert.ok(y('thirteen-colonies') >= 1607 && y('thirteen-colonies') < 1776, '植民地は上の国の下で出る');
  assert.equal(y('post-soviet'), null);
  for (const q of db.polities) { const m = db.mapYearOf(q); if (m != null) assert.ok(db.zonesOf(q, m).length, `${q.name} ${m}年`); }
});

test('noYear の国（今の国名）は、一問一答の年の手がかりに使わない', () => {
  assert.equal(db.polityById.get('ukraine-r').noYear, true);
  // 前後の問題からの推定が1650年の問題。答えの「ウクライナ」（1991年〜）に引きよせられないこと
  const items = [{ id: 'q1', ch: 1, sec: 'テスト', q: '黒海の北に広がる【ウクライナ】の草原。', y: 1650, yq: 0, r: ['ee'] }];
  const year = d => settleYears(prepare({ format: 'yokogushi-ichimon', version: 2, items: structuredClone(items) }), d).byId.get('q1').y;
  const before = year(db);
  assert.equal(before, 1650);
});
