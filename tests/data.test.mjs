// 同梱データの点検と、データから作るクイズ・勢力図のテスト
import test from 'node:test';
import assert from 'node:assert/strict';
import { locateJsonError } from '../js/core/data.js';
import { makeSession, build, MODES } from '../js/core/quizgen.js';
import { rng, hideAnswers } from '../js/core/util.js';
import { validate, openDB } from '../tools/validate.mjs';

test('locateJsonError：書き間違いの行と文字を示す', () => {
  const loc = locateJsonError('{\n  "a": 1,\n  "b": 2,\n}');
  assert.deepEqual([loc.line, loc.col], [4, 1]);
  assert.match(loc.message, /余分/);
  assert.equal(locateJsonError('[{"a": [1, 2.5, -3]}, "x", true, null]'), null);
  assert.equal(locateJsonError('{"a": "閉じていない}').line, 1);
});

test('同梱データにエラーがない', () => {
  const { errors, stats } = validate();
  assert.deepEqual(errors, []);
  assert.ok(stats.events > 900 && stats.polities > 200 && stats.rulers > 300);
});

const { db } = openDB();

// 一問一答は利用者が読み込むデータなので、同梱データのテストからは外す（tests/ichimon.test.mjs で確かめる）
const BUILTIN_MODES = Object.keys(MODES).filter(m => m !== 'ichimon');

test('クイズ：全形式で作れて、復習用の spec から同じ問題を作り直せる', () => {
  for (const mode of BUILTIN_MODES) {
    const qs = makeSession(db, { count: 12, modes: [mode], from: 1500, to: 2000 }, rng(7));
    assert.ok(qs.length >= 8, `${mode}: ${qs.length}問しかできない`);
    for (const q of qs) assert.equal(build(db, JSON.parse(JSON.stringify(q.spec)))?.key, q.key);
  }
});

test('クイズ：並べ替えの「年の間隔」を広くすると、出来事どうしがその年数以上はなれる', () => {
  const minGap = q => { const ys = q.events.map(e => e.year).sort((a, b) => a - b); return Math.min(...ys.slice(1).map((y, i) => y - ys[i])); };
  for (const [level, gap] of [['mid', 20], ['wide', 50]]) {
    const qs = makeSession(db, { count: 20, modes: ['order'], orderGap: level }, rng(3));
    assert.ok(qs.length >= 15, `${level}: ${qs.length}問しかできない`);
    for (const q of qs) assert.ok(minGap(q) >= gap, `${level}: ${q.events.map(e => e.year).join('・')}`);
  }
  // 範囲がせまくて広い間隔で作れないときも、間隔を小さくして問題を作る
  const narrow = makeSession(db, { count: 5, modes: ['order'], orderGap: 'wide', from: 1600, to: 1650 }, rng(5));
  assert.ok(narrow.length >= 3, `せまい範囲：${narrow.length}問`);
  // 「近い年も」はこれまでどおり（同じ年は出さない）
  for (const q of makeSession(db, { count: 20, modes: ['order'] }, rng(9))) assert.ok(minGap(q) >= 1);
});

test('勢力図：色のない国がない', () => {
  for (const p of db.polities) assert.ok(/^#[0-9A-Fa-f]{6}$/.test(p.color || ''), `${p.id} に色がない`);
});

test('勢力図：どの時代にも塗られる地域がある', () => {
  for (const y of [1500, 1648, 1789, 1815, 1914, 1945, 2000]) {
    const own = db.ownersAt(y);
    assert.ok(own.size > 200, `${y}年: ${own.size}ゾーン`);
    for (const { p } of own.values()) assert.ok(db.isActive(db.polityById.get(p), y), `${y}年に終わった国 ${p} が残っている`);
  }
});

test('クイズ：500〜1500年の範囲でも全形式で作れる', () => {
  for (const mode of BUILTIN_MODES) {
    const qs = makeSession(db, { count: 12, modes: [mode], from: 500, to: 1499 }, rng(5));
    assert.ok(qs.length >= 8, `${mode}: ${qs.length}問しかできない`);
    for (const q of qs) assert.equal(build(db, JSON.parse(JSON.stringify(q.spec)))?.key, q.key);
  }
});

test('クイズ：紀元前（前800〜前1年）と1〜499年でも全形式で作れる', () => {
  for (const [from, to] of [[-800, -1], [1, 499]]) {
    for (const mode of BUILTIN_MODES) {
      const qs = makeSession(db, { count: 12, modes: [mode], from, to }, rng(11));
      assert.ok(qs.length >= 6, `${from}〜${to}年 ${mode}: ${qs.length}問しかできない`);
      for (const q of qs) assert.equal(build(db, JSON.parse(JSON.stringify(q.spec)))?.key, q.key);
    }
  }
});

test('勢力図：紀元前から499年まで、塗られる地域があり、終わった国は残らない', () => {
  for (const y of [-750, -500, -323, -221, -27, 117, 395, 476]) {
    const own = db.ownersAt(y);
    assert.ok(own.size > 40, `${y}年: ${own.size}ゾーン`);
    for (const { p } of own.values()) assert.ok(db.isActive(db.polityById.get(p), y), `${y}年に終わった国 ${p} が残っている`);
  }
});

test('勢力図：500〜1500年にも塗られる地域があり、終わった国は残らない', () => {
  for (const y of [500, 622, 800, 1000, 1206, 1300, 1453]) {
    const own = db.ownersAt(y);
    assert.ok(own.size > 150, `${y}年: ${own.size}ゾーン`);
    for (const { p } of own.values()) assert.ok(db.isActive(db.polityById.get(p), y), `${y}年に終わった国 ${p} が残っている`);
  }
});

test('勢力図：雲南は南詔（738〜902年）・大理（937〜1253年）のあとモンゴル・元へ', () => {
  const at = y => db.ownersAt(y).get('cn-yn')?.p;
  assert.equal(at(700), undefined);
  assert.equal(at(738), 'nanzhao');
  assert.equal(at(850), 'nanzhao');
  assert.equal(at(920), undefined, '南詔のあと大理までは政権の争いが続いた');
  assert.equal(at(937), 'dali');
  assert.equal(at(1100), 'dali');
  assert.equal(at(1252), 'dali');
  assert.equal(at(1253), 'mongol-emp');
  assert.equal(at(1300), 'yuan');
});

test('勢力図：南アジアの王朝の移り変わり（地図帳と見比べた要所）', () => {
  const at = (y, z) => db.ownersAt(y).get(z);
  const p = (y, z) => at(y, z)?.p;
  // 古代：マウリヤ朝の末期は周辺が離れ、サータヴァーハナ朝は前1世紀から
  assert.equal(p(-250, 'karnataka'), 'maurya');
  assert.equal(at(-200, 'karnataka')?.st, 'c');
  assert.equal(p(-150, 'maharashtra'), undefined);
  assert.equal(p(-50, 'maharashtra'), 'satavahana');
  assert.equal(p(200, 'hindustan'), 'kushan');
  assert.equal(p(260, 'hindustan'), undefined, 'クシャーナ朝は3世紀にガンジス川流域を失う');
  assert.equal(p(640, 'hindustan'), 'vardhana');
  // 1000年ごろ：ラージプートの諸王朝とデカンの後期チャールキヤ朝
  assert.equal(p(1000, 'malwa'), 'paramara');
  assert.equal(p(1000, 'gujarat'), 'solanki');
  assert.equal(p(1000, 'maharashtra'), 'chalukya-k');
  assert.equal(p(1000, 'nwfp'), 'shahi');
  assert.equal(p(1050, 'nwfp'), 'ghaznavid');
  // 1200年ごろ：デカン・南インドの諸王朝とベンガルのセーナ朝
  assert.equal(p(1200, 'bengal-w'), 'sena');
  assert.equal(p(1200, 'maharashtra'), 'yadava');
  assert.equal(p(1200, 'telangana'), 'kakatiya');
  assert.equal(p(1200, 'karnataka'), 'hoysala');
  assert.equal(p(1150, 'kerala'), 'kerala-k', 'チョーラ朝はケーララを長くは治めていない');
  assert.equal(p(1260, 'tamil'), 'pandya');
  // デリー=スルタン朝の南進と、その後の地方の王国
  assert.deepEqual(at(1300, 'maharashtra'), { p: 'khalji', st: 'v' });
  assert.equal(p(1330, 'telangana'), 'tughlaq');
  assert.equal(p(1340, 'tamil'), 'madurai-s');
  assert.equal(p(1400, 'rajputana'), 'rajput');
  assert.equal(p(1450, 'malwa'), 'malwa-s');
  assert.equal(p(1450, 'bihar'), 'sharqi');
  assert.equal(db.nameAt(db.polityById.get(p(1400, 'ceylon')), 1400), 'シンハラ王国', '1400年ごろの都はポロンナルワではない');
  assert.equal(p(1500, 'ceylon'), 'sinhala');
  // ムガル帝国のビハール・ベンガル征服は1576年
  assert.equal(p(1560, 'bihar'), 'bengal-s');
  assert.equal(p(1580, 'bihar'), 'mughal');
  assert.equal(p(1650, 'karnataka'), 'deccan');
  // 18世紀：マラーター・マイソール・シク教徒
  assert.equal(p(1740, 'maharashtra'), 'maratha');
  assert.equal(p(1760, 'rajputana'), 'rajput');
  assert.equal(p(1780, 'karnataka'), 'mysore');
  assert.equal(p(1780, 'punjab-e'), 'sikh-misl');
  assert.equal(p(1850, 'baluchistan'), undefined);
  assert.deepEqual(at(1900, 'baluchistan'), { p: 'britain', st: 'v' });
});

test('概要：すべての出来事・王朝・人物に概要と「確認済み」の印がある', () => {
  for (const x of [...db.events, ...db.polities, ...db.rulers]) {
    assert.ok(typeof x.desc === 'string' && x.desc.length > 0, `${x.key} に概要がない`);
    assert.equal(typeof x.descVerified, 'boolean', `${x.key} の descVerified`);
    if (x.image) assert.equal(typeof x.imageVerified, 'boolean', `${x.key} の imageVerified`);
  }
});

test('hideAnswers：出来事当ての手がかりから答えの言葉を伏せる', () => {
  assert.equal(hideAnswers('地動説を説いた', { title: 'コペルニクス『天球回転論』', answers: ['天球回転論', '地動説'] }), '＿＿＿を説いた');
  // 英字の答えは、別の単語の一部なら伏せない
  assert.equal(hideAnswers('ECSC・EEC・EURATOMが統合されてEC になった', { title: 'ヨーロッパ共同体', answers: ['EC'] }), 'ECSC・EEC・EURATOMが統合されて＿＿ になった');
  assert.equal(hideAnswers('答えを含まない文', { title: '名前', answers: [] }), '答えを含まない文');
});

test('クイズ：文化史だけにすると文化史の出来事だけで出題する', () => {
  const qs = makeSession(db, { count: 15, modes: Object.keys(MODES), cultureOnly: true, from: 1500, to: 2000 }, rng(11));
  assert.ok(qs.length >= 10);
  for (const q of qs) {
    assert.ok(['year', 'term', 'order', 'choice', 'work'].includes(q.mode), q.mode);
    const evs = q.event ? [q.event] : q.events || [q.anchor, ...(q.options || [])];
    for (const e of evs) assert.ok(e.culture, `${q.mode}: ${e.title} は文化史ではない`);
  }
});
