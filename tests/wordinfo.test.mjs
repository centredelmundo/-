// 一問一答の答えの語の概要：いっしょに問われる語・この語が出てくる問題、答えの語の一覧、用語集。
// 問題文はテスト用に作ったもの（本の文ではない）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { prepare, wordInfo } from '../js/core/ichimon.js';

const data = prepare({
  format: 'yokogushi-ichimon', version: 2, title: 'テスト用', chapters: [{ n: 1, title: 'テスト' }],
  items: [
    { id: 'w1', ch: 1, sec: '1', q: '【ウマイヤ朝】は【ダマスクス】を都とし、〈カリフ〉の位を世襲した。', y: 661, yq: 3, r: ['wa'], st: 3, n: ['◆のちに〈後ウマイヤ朝〉がイベリア半島に建った。'] },
    { id: 'w2', ch: 1, sec: '1', q: '【ウマイヤ朝】は【トゥール=ポワティエ間の戦い】でフランク王国に敗れた。', y: 732, yq: 3, r: ['wa'], st: 2 },
    { id: 'w3', ch: 1, sec: '1', q: 'ウマイヤ朝をたおした【アッバース朝】は【バグダード】を都とした。', y: 750, yq: 3, r: ['wa'], st: 3 },
    { id: 'w4', ch: 1, sec: '1', q: '【アッバース朝】のもとで【バグダード】は大都市になった。', y: 800, yq: 2, r: ['wa'], st: 1 },
    { id: 'w5', ch: 1, sec: '1', q: '【エドワード1】世は【模範議会】を開いた。', y: 1295, yq: 3, r: ['we'], st: 2 },
    { id: 'w6', ch: 1, sec: '1', q: '【明】は【1368年】に建てられた。', y: 1368, yq: 3, r: ['cn'] }
  ]
});
const it = id => data.byId.get(id);
const words = r => r.related.map(x => x.word);

test('いっしょに問われる語：同じ問題の空欄・補足の赤字・文に出てくる問題の空欄', () => {
  const w = wordInfo(data, ['ウマイヤ朝']);
  assert.deepEqual(w.asAnswer.map(x => x.it.id), ['w1', 'w2'], '答えになる問題（★の多い順）');
  assert.deepEqual(w.inText.map(x => x.id), ['w3'], '文に出てくるだけの問題');
  assert.equal(w.count, 3);
  assert.deepEqual(words(w), ['ダマスクス', 'トゥール=ポワティエ間の戦い', 'カリフ', '後ウマイヤ朝', 'アッバース朝', 'バグダード']);
  assert.ok(!words(w).includes('ウマイヤ朝'), '自分は入れない');
  assert.equal(w.related[0].it.id, 'w1', 'タップしたときに使う問題');
});

test('よく出る語ほど先・いま解いた問題はポイントから外す・年の答えは入れない', () => {
  const w = wordInfo(data, ['アッバース朝'], { current: it('w3') });
  assert.equal(words(w)[0], 'バグダード', '2問でいっしょに出る語が先');
  assert.deepEqual(w.asAnswer.map(x => x.it.id), ['w4'], 'いま解いた問題は外す');
  assert.equal(w.count, 2, '数には入れる');
  assert.deepEqual(words(wordInfo(data, ['明'])), [], '年の答えは入れない');
  assert.deepEqual(wordInfo(data, ['明']).inText, [], '1字の語は文から探さない');
});

test('空欄のあとに続く字を付けた語でも見つかる・データがなければ空', () => {
  const w = wordInfo(data, ['エドワード1世']);
  assert.deepEqual(w.asAnswer.map(x => x.it.id), ['w5']);
  assert.deepEqual(words(w), ['模範議会']);
  assert.deepEqual(words(wordInfo(data, ['模範議会'])), ['エドワード1世'], 'いっしょに問われる語は続く字を付けた形で出す');
  assert.equal(wordInfo(null, ['x']).count, 0);
  assert.equal(wordInfo(data, ['どこにもない語']).count, 0);
});

test('答えの語の一覧：はじめて出る章・問題の数・いっしょに問われる語', async () => {
  const { answerWords } = await import('../js/core/ichimon.js');
  const ws = answerWords(data);
  const by = w => ws.find(x => x.word === w);
  assert.deepEqual(by('ウマイヤ朝'), { word: 'ウマイヤ朝', full: '', ch: 1, n: 2, with: ['ダマスクス', 'トゥール=ポワティエ間の戦い', 'カリフ'] });
  assert.equal(by('エドワード1').full, 'エドワード1世', '続く字を付けた形');
  assert.deepEqual(by('模範議会').with, ['エドワード1世']);
  assert.equal(by('バグダード').n, 2);
  assert.ok(!ws.some(w => w.word === '1368年'), '年だけの答えは入れない');
  assert.equal(new Set(ws.map(w => `${w.word}〔${w.full}〕`)).size, ws.length, '同じ語は1つ');
});

// 架空の語：「ミナト」と「【ミナト】条約」は別の語、「【ソラノ】大統領」は「ソラノ」と同じ語
const data2 = prepare({
  format: 'yokogushi-ichimon', version: 2, title: 'テスト用', chapters: [{ n: 1, title: 'テスト' }],
  items: [
    { id: 'm1', ch: 1, sec: '1', q: '【ミナト】は港町として栄えた。', y: 1500, yq: 3, r: ['we'], st: 1 },
    { id: 'm2', ch: 1, sec: '1', q: '【ミナト】条約で【カザミ】が独立した。', y: 1600, yq: 3, r: ['we'], st: 2 },
    { id: 'm3', ch: 1, sec: '1', q: '【ソラノ】大統領は【ミナト】条約に調印した。', y: 1610, yq: 3, r: ['we'], st: 2 },
    { id: 'm4', ch: 1, sec: '1', q: '【ソラノ】は【カザミ】を訪れた。', y: 1620, yq: 3, r: ['we'], st: 1 }
  ]
});

test('続く字の形：別の語になる字（条約）と付け足しの字（大統領・時代）', async () => {
  const { formsOf, ownForms, minorTail } = await import('../js/core/ichimon.js');
  assert.deepEqual(formsOf('ミナト', 'ミナト条約'), ['ミナト条約', 'ミナト条', 'ミナト'], '長い形から・最後は答えの語');
  assert.deepEqual(formsOf('ミナト', ''), ['ミナト']);
  assert.deepEqual(ownForms('ミナト', 'ミナト条約'), ['ミナト条約', 'ミナト条'], '「ミナト」だけの形は別の語なので入れない');
  assert.ok(minorTail('ソラノ', 'ソラノ大統領'));
  assert.ok(minorTail('ソラノ', 'ソラノ帝時代'), '付け足しの組み合わせ');
  assert.ok(minorTail('ソラノ戦争', 'ソラノ戦争後'));
  assert.ok(!minorTail('ソラノ', 'ソラノ王国'), '王国・条約などは別の語');
  assert.ok(!minorTail('ミナト', 'ミナト条約'));
  assert.ok(!minorTail('武', '武王'), '1字の語には付け足しを考えない');
  assert.ok(!minorTail('ソラノ', ''));
  assert.ok(ownForms('ソラノ', 'ソラノ大統領').includes('ソラノ'), '付け足しなら答えの語だけの形もその語');
});

test('「ミナト」と「ミナト条約」は一覧でも問題でも別の語・「ソラノ大統領」は「ソラノ」とまとめる', async () => {
  const { answerWords } = await import('../js/core/ichimon.js');
  const ws = answerWords(data2);
  const row = (w, f) => ws.find(x => x.word === w && x.full === f);
  assert.equal(row('ミナト', '')?.n, 1, '答えだけの「ミナト」');
  assert.equal(row('ミナト', 'ミナト条約')?.n, 2, '「ミナト条約」は別の行');
  assert.deepEqual(row('ミナト', 'ミナト条約').with, ['カザミ', 'ソラノ大統領']);
  assert.equal(ws.filter(x => x.word === 'ソラノ').length, 1, '「ソラノ」と「ソラノ大統領」は1行');
  assert.equal(ws.find(x => x.word === 'ソラノ').n, 2);
  assert.deepEqual(wordInfo(data2, ['ミナト']).asAnswer.map(x => x.it.id), ['m1'], '「ミナト」に「ミナト条約」の問題をまぜない');
  assert.deepEqual(wordInfo(data2, ['ミナト条約']).asAnswer.map(x => x.it.id).sort(), ['m2', 'm3']);
  assert.deepEqual(wordInfo(data2, ['ソラノ']).asAnswer.map(x => x.it.id).sort(), ['m3', 'm4'], '付け足しの形の問題も入れる');
});

test('概要がまだない語：続く字で別の語になるときは、答えの語だけの概要では足りない', async () => {
  const { prepareGlossary, uncoveredWords } = await import('../js/core/glossary.js');
  const { openDB } = await import('../tools/validate.mjs');
  const { db } = openDB();
  const g = prepareGlossary({ format: 'yokogushi-glossary', version: 1, terms: [
    { w: 'ミナト', d: '架空の港町。' }, { w: 'ソラノ', d: '架空の人。' }, { w: 'カザミ', d: '架空の国。' }
  ] });
  const miss = uncoveredWords(db, data2, g).map(w => `${w.word}〔${w.full}〕`);
  assert.deepEqual(miss, ['ミナト〔ミナト条約〕'], '「ミナト条約」は「ミナト」の概要では足りない・「ソラノ大統領」は「ソラノ」で足りる');
  const g2 = prepareGlossary({ format: 'yokogushi-glossary', version: 1, terms: [
    { w: 'ミナト', d: '架空の港町。' }, { w: 'ミナト条約', d: '架空の条約。' }, { w: 'ソラノ', d: '架空の人。' }, { w: 'カザミ', d: '架空の国。' }
  ] });
  assert.deepEqual(uncoveredWords(db, data2, g2), []);
});

test('用語集：見出し・別の書き方・かっこの別名・続く字を付けた形で引ける', async () => {
  const { prepareGlossary, lookupGlossary, wordCandidates } = await import('../js/core/glossary.js');
  const g = prepareGlossary({ format: 'yokogushi-glossary', version: 1, terms: [
    { w: 'ダマスクス', a: ['ダマスカス'], d: 'シリアの都市。ウマイヤ朝の都。' },
    { w: 'エルサレム', a: ['イェルサレム'], d: '聖地。' },
    { w: 'エドワード1世', d: 'イングランド王。模範議会を開いた。' },
    { w: '', d: 'x' }, { w: 'y' }
  ] });
  assert.equal(g.terms.length, 3, '見出しか概要のないものは入れない');
  assert.equal(lookupGlossary(g, ['ダマスカス'])?.w, 'ダマスクス');
  assert.equal(lookupGlossary(g, ['イエルサレム（エルサレム）'])?.w, 'エルサレム', 'かっこの別名・小さい字のちがい');
  assert.equal(lookupGlossary(g, ['エドワード1', 'エドワード1世'])?.w, 'エドワード1世');
  assert.equal(lookupGlossary(g, ['エドワード一世'])?.w, 'エドワード1世', '漢数字');
  assert.equal(lookupGlossary(g, ['ない語']), null);
  assert.equal(lookupGlossary(null, ['ダマスクス']), null);
  assert.equal(prepareGlossary({ format: 'other', terms: [] }), null);
  assert.deepEqual(wordCandidates(['［ア］テネ（アテナイ）']), ['アテネ（アテナイ）', 'アテネ', 'アテナイ']);
});

test('概要がまだない語の一覧と、クロに送る文（問題文は入れない・分けて出せる）', async () => {
  const { prepareGlossary, uncoveredWords, exportWordsText } = await import('../js/core/glossary.js');
  const { openDB } = await import('../tools/validate.mjs');
  const { db } = openDB();
  const g = prepareGlossary({ format: 'yokogushi-glossary', version: 1, terms: [{ w: 'ダマスクス', d: '都市。' }] });
  const miss = uncoveredWords(db, data, g).map(w => w.word);
  assert.ok(!miss.includes('ダマスクス'), '用語集にある語は入れない');
  assert.ok(!miss.includes('ウマイヤ朝') && !miss.includes('模範議会'), 'アプリのデータに概要がある語は入れない');
  assert.ok(miss.includes('トゥール=ポワティエ間の戦い') || miss.includes('カリフ'), 'どこにもない語は入れる');
  assert.ok(uncoveredWords(db, data, g, { all: true }).some(w => w.word === 'ウマイヤ朝'), 'all ならアプリのデータにある語も');
  const ws = uncoveredWords(db, data, null, { all: true });
  const [t] = exportWordsText(ws, data, { date: '2026-12-12' });
  assert.ok(t.startsWith(`ヨコ串世界史：概要がまだない一問一答の語（2026-12-12・全${ws.length}語・1/1）`));
  assert.ok(t.includes('ウマイヤ朝｜第1章｜2問｜ダマスクス・トゥール=ポワティエ間の戦い・カリフ'));
  assert.ok(t.includes('エドワード1〔エドワード1世〕｜第1章｜1問｜模範議会'));
  assert.ok(!t.includes('都とし') && !t.includes('フランク王国に敗れた'), '問題文は入れない');
  const parts = exportWordsText(ws, data, { size: 120 });
  assert.ok(parts.length > 1 && parts.every((p, k) => p.includes(`・${k + 1}/${parts.length}）`)), '長いときは分ける');
  assert.equal(parts.flatMap(p => p.split('\n').filter(l => l.includes('｜') && !l.startsWith('語〔'))).length, ws.length, '分けても語はもれない');
});

test('アプリに入れた用語集 data/glossary.json：形が正しく、見出し・別の書き方がほかの語と重ならない', async () => {
  const { readFile } = await import('node:fs/promises');
  const { prepareGlossary } = await import('../js/core/glossary.js');
  const { base } = await import('../js/core/normalize.js');
  const raw = JSON.parse(await readFile(new URL('../data/glossary.json', import.meta.url), 'utf8'));
  const g = prepareGlossary(raw);
  assert.ok(g, '用語集の形（format・terms）');
  assert.equal(g.terms.length, raw.terms.length, 'すべての語に見出しと概要がある');
  const seen = new Map();
  for (const t of g.terms) {
    assert.ok(t.d.length <= 400, `${t.w}：概要は簡潔に（400字まで）`);
    for (const k of new Set([t.w, ...t.a].map(base))) {
      assert.ok(!seen.has(k), `${t.w}：「${k}」が ${seen.get(k)} と重なっている`);
      seen.set(k, t.w);
    }
  }
});
