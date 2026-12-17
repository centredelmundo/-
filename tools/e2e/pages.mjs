// 人物・出来事のページを1つにしたか、一問一答の年を推測なら「推測」と書くか、用語集の語を検索できるか（第28版）
// 一問一答は作った文だけ（fixtures/pages-ichimon.json）
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [book, U = 'http://127.0.0.1:8765/', out = '.'] = process.argv.slice(2);
const b = await chromium.launch();
const errs = [];
const ok = (c, m) => { console.log(c ? 'OK ' : 'NG ', m); if (!c) process.exitCode = 1; };
const wait = (pg, ms = 400) => pg.waitForTimeout(ms);
const AI = 'AI が試験向け';
for (const [name, vp] of [['desk', { width: 1280, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
  const ctx = await b.newContext({ viewport: vp, isMobile: name === 'phone', hasTouch: name === 'phone' });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errs.push(`${name}: ${e.message}`));
  await pg.goto(U + '#settings', { waitUntil: 'networkidle' });
  await pg.setInputFiles('#stIchFile', book); await wait(pg, 1000);
  await pg.goto(U + '#timeline', { waitUntil: 'networkidle' }); await wait(pg, 600);
  const sheet = () => pg.$eval('.sheet', x => x.innerText.replace(/\s+/g, ' ')).catch(() => '');
  const h2 = () => pg.$eval('.sheet h2', x => x.textContent.trim()).catch(() => '');
  const close = async () => { if (await pg.$('.sheet .close')) { await pg.click('.sheet .close'); await wait(pg, 300); } };
  // 右上の検索。行は { y: 年の欄, t: 行の字 }
  const search = async q => {
    if (name === 'phone' && !(await pg.isVisible('#gSearch'))) { await pg.click('#gSearchBtn'); await wait(pg, 200); }
    await pg.fill('#gSearch', q); await wait(pg, 700);
    return pg.$$eval('#gSuggest [data-i]', bs => bs.map(x => ({ y: x.querySelector('.yr')?.innerText.replace(/\s+/g, ' ').trim() || '', t: x.innerText.replace(/\s+/g, ' ') })));
  };
  const pick = async (rows, f) => { const i = rows.findIndex(f); if (i < 0) return false; await pg.click(`#gSuggest [data-i="${i}"]`); await wait(pg, 900); return true; };

  // 年：第3回十字軍が文に出てくる問題（前後の問題からの推定は1099年）は 1189年（推測）、答えが第3回十字軍の問題は 1189年
  let rows = await search('第3回十字軍');
  const p1 = rows.find(r => r.t.includes('第3回十字軍のころ')), p2 = rows.find(r => r.t.includes('第3回十字軍には'));
  ok(p1?.y === '1189 推測', `${name}: 文に出てくる第3回十字軍から決めた年は「1189 推測」（${p1?.y}）`);
  ok(p2?.y === '1189', `${name}: 答えが第3回十字軍の問題は「1189」（${p2?.y}）`);
  ok(rows.some(r => r.t.includes('第3回十字軍') && r.t.includes('出来事')), `${name}: 出来事として検索できる`);
  await pg.screenshot({ path: `${out}/pages-${name}-search.png` });

  // 出来事のページ：一問一答から開くページと同じ形で、これまでの出来事のボタンもある
  await pick(rows, r => r.t.includes('出来事') && r.t.includes('第3回十字軍'));
  let t = await sheet();
  ok(await h2() === '第3回十字軍', `${name}: 出来事のページの見出し（${await h2()}）`);
  ok(['1189年へ移動', 'この出来事で練習', '苦手に追加', '同じころの世界', '一問一答では', '一問一答でいっしょに問われる語', 'テスト騎士団'].every(s => t.includes(s)), `${name}: 出来事のページに、年表へ移動・練習・苦手・同じころの世界と、一問一答のまとめ`);
  ok(!t.includes(AI), `${name}: 「AI が試験向けに〜」の一文は出さない`);
  ok(await pg.$('.sheet [data-ich-q]') != null && await pg.$('.sheet [data-ich-open]') != null, `${name}: 問題を見る・解くのボタン`);
  await pg.screenshot({ path: `${out}/pages-${name}-event.png` });
  const evSecs = await pg.$$eval('.sheet .label, .sheet h4', xs => xs.map(x => x.textContent.replace(/（.*$/, '').trim()));
  await close();

  // 一問一答の答えの語から開いても、同じページ
  rows = await search('第3回十字軍');
  await pick(rows, r => r.t.includes('第3回十字軍には'));
  ok((await pg.$eval('.sheet .ich-yr', x => x.textContent).catch(() => '')).includes('1189〜1192年（答えの「第3回十字軍」の年）'), `${name}: 問題のシートの年は「1189〜1192年（答えの「第3回十字軍」の年）」`);
  await pg.click('.sheet .ich-full .tt[data-word]'); await wait(pg, 1200);
  t = await sheet();
  const secs = await pg.$$eval('.sheet .label, .sheet h4', xs => xs.map(x => x.textContent.replace(/（.*$/, '').trim()));
  ok(await h2() === '第3回十字軍' && t.includes('この出来事で練習') && evSecs.every(s => secs.includes(s)), `${name}: 答えの語から開いても検索と同じページ（${secs.join('・')}）`);
  await close();
  rows = await search('第3回十字軍');
  await pick(rows, r => r.t.includes('第3回十字軍のころ'));
  const yr1 = await pg.$eval('.sheet .ich-yr', x => x.textContent).catch(() => '');
  ok(yr1.includes('1189年ごろ（推測：文に出てくる「第3回十字軍」（1189〜1192年）から）'), `${name}: 推測の年は、何から推測したかを書く（${yr1}）`);
  await pg.screenshot({ path: `${out}/pages-${name}-guess.png` });
  await close();

  // 人物のページ：検索から開いても、一問一答の答えの語から開いても同じページ
  rows = await search('リチャード1世');
  ok(await pick(rows, r => r.t.includes('人物') && r.t.includes('リチャード1世')), `${name}: 人物として検索できる`);
  t = await sheet();
  ok(await h2() === 'リチャード1世' && t.includes('人物') && t.includes('一問一答でいっしょに問われる語') && t.includes('サラディン') && !t.includes(AI), `${name}: 人物のページに一問一答のまとめ（いっしょに問われる語）`);
  const fromSearch = await pg.$$eval('.sheet .label', xs => xs.map(x => x.textContent.replace(/（.*$/, '').trim()));
  await pg.screenshot({ path: `${out}/pages-${name}-ruler.png` });
  await close();
  rows = await search('テスト用の文で');
  await pick(rows, r => r.t.includes('一問一答'));
  await pg.click('.sheet .ich-full .tt[data-word="リチャード1世"]'); await wait(pg, 1200);
  const fromWord = await pg.$$eval('.sheet .label', xs => xs.map(x => x.textContent.replace(/（.*$/, '').trim()));
  // 問題の中の語から開いたときは、その問題は「一問一答では」の一覧から外す（いま見ているので）。ほかは同じ
  ok(await h2() === 'リチャード1世' && (await sheet()).includes('人物') && fromWord.length && fromWord.every(s => fromSearch.includes(s)), `${name}: 答えの語から開いた人物のページも同じ（${fromWord.join('・')}）`);
  await close();

  // 世紀だけ書いてある問題は「12世紀」
  rows = await search('テスト市場');
  ok(rows.find(r => r.t.includes('テスト市場'))?.y === '12世紀', `${name}: 文に世紀だけある問題は「12世紀」`);

  // 用語集の語（アプリのデータにない語）も検索でき、同じ形のページが開く
  rows = await search('三圃');
  ok(await pick(rows, r => r.t.includes('三圃制') && r.t.includes('用語')), `${name}: 用語集の語を「用語」として検索できる`);
  t = await sheet();
  ok(await h2() === '三圃制' && (await pg.$eval('.sheet .term-desc', x => x.textContent.trim().length).catch(() => 0)) > 20 && !t.includes(AI), `${name}: 用語のページに概要（AI の一文なし）`);
  await close();

  // 出来事のページの「解く」で、その問題のクイズへ
  rows = await search('第3回十字軍');
  await pick(rows, r => r.t.includes('出来事') && r.t.includes('第3回十字軍'));
  await pg.click('.sheet [data-ich-q]'); await wait(pg, 900);
  ok(pg.url().includes('#quiz') && await pg.$('.ich-text') != null, `${name}: 「解く」でその問題のクイズ`);
  if (await pg.$('#qzQuit')) { await pg.click('#qzQuit'); await wait(pg); }
  ok((await pg.evaluate(() => document.documentElement.scrollWidth)) <= vp.width, `${name}: 横にはみ出さない`);
  await ctx.close();
}
ok(!errs.length, `ページのエラーなし ${errs.join(' / ')}`);
await b.close();
