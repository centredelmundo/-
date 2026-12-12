// 一問一答の答えの語の概要：いっしょに問われる語・この語が出てくる問題、ウィキペディアの冒頭を短くする処理。
// 問題文はテスト用に作ったもの（本の文ではない）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { prepare, wordInfo } from '../js/core/ichimon.js';
import { shortenExtract, wikiSummary } from '../js/core/wiki.js';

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

test('ウィキペディアの冒頭を短くする：かっこを外し、はじめの1〜2文', () => {
  const t = 'テスト帝国（テストていこく、英語: Test Empire、前550年 - 前330年）は、古代に栄えた帝国。テスト人（テストじん）が建てた。各地に道路をしいた。さらに長い説明が続く。';
  assert.equal(shortenExtract(t), 'テスト帝国は、古代に栄えた帝国。テスト人が建てた。');
  const long = `${'あ'.repeat(100)}。${'い'.repeat(60)}。`;
  assert.equal(shortenExtract(long), `${'あ'.repeat(100)}。`, '長いときは1文');
});

test('ウィキペディア：記事を選ぶ（転送・あいまいさ回避・名字のページ・検索）', async () => {
  const pages = {
    'テスト朝': { title: 'テスト朝', extract: 'テスト朝（テストちょう）は、テストを都とした王朝。' },
    'テスト': { title: 'テスト', extract: 'テストは、いくつかの意味がある。', pageprops: { disambiguation: '' } },
    'ルタ': { title: 'ルタ', extract: 'ルタは、ドイツ人にみられる姓。' },
    'マルティン・ルタ': { title: 'マルティン・ルタ', extract: 'マルティン・ルタは、宗教改革をはじめた人物。' }
  };
  const calls = [];
  const fake = async url => {
    const p = new URL(url).searchParams; calls.push(p);
    if (p.get('generator') === 'search') {
      const hits = Object.values(pages).filter(x => x.title.includes(p.get('gsrsearch')) && x.title !== p.get('gsrsearch')).map((x, index) => ({ ...x, index }));
      return { ok: true, json: async () => ({ query: { pages: hits } }) };
    }
    const titles = p.get('titles').split('|'), redirects = [];
    const out = titles.map(t => { if (t === 'テスト王朝') { redirects.push({ from: t, to: 'テスト朝' }); return pages['テスト朝']; } return pages[t] || { title: t, missing: true }; });
    return { ok: true, json: async () => ({ query: { redirects, pages: out } }) };
  };
  assert.deepEqual(await wikiSummary(['テスト王朝'], { fetch: fake }), { title: 'テスト朝', text: 'テスト朝は、テストを都とした王朝。', url: 'https://ja.wikipedia.org/wiki/%E3%83%86%E3%82%B9%E3%83%88%E6%9C%9D' }, '転送をたどる');
  assert.equal(await wikiSummary(['テスト'], { fetch: fake }), null, 'あいまいさ回避のページは使わない');
  assert.equal((await wikiSummary(['ルタ'], { fetch: fake }))?.title, 'マルティン・ルタ', '名字のページなら検索して、名前をふくむ記事');
  assert.equal(await wikiSummary(['ない語'], { fetch: fake }), null);
  const n = calls.length;
  await wikiSummary(['テスト王朝'], { fetch: fake });
  assert.equal(calls.length, n, '同じ語は2回目から通信しない');
  assert.equal(await wikiSummary(['x'], { fetch: async () => { throw new Error('offline'); } }), null, '通信できなければ null');
});
