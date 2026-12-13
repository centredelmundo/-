// 「分かるからスキップ」：すべての形式で、正しい答えを書いたのと同じく正解になるか
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [book, U = 'http://127.0.0.1:8765/'] = process.argv.slice(2);
const b = await chromium.launch();
const errs = [];
const ok = (c, m) => { console.log(c ? 'OK ' : 'NG ', m); if (!c) process.exitCode = 1; };
const wait = (pg, ms = 400) => pg.waitForTimeout(ms);
const MODES = ['cross', 'ruler', 'year', 'term', 'order', 'choice', 'work', 'ichimon'];
const prog = pg => pg.evaluate(() => JSON.parse(localStorage.getItem('yokogushi.progress') || '{}'));
const sess = pg => pg.evaluate(() => JSON.parse(localStorage.getItem('yokogushi.quizSession') || 'null'));

async function toSetup(pg) {
  await pg.goto(U + '#quiz', { waitUntil: 'networkidle' }); await wait(pg);
  if (await pg.$('#qzQuit')) { await pg.click('#qzQuit'); await wait(pg); }
  if (await pg.$('#qzSetup')) { await pg.click('#qzSetup'); await wait(pg); }
}
async function pickModes(pg, modes) {
  for (const cb of await pg.$$('input[name="mode"]')) { const v = await cb.getAttribute('value'); if ((await cb.isChecked()) !== modes.includes(v)) await cb.click(); }
  await wait(pg, 150);
}

for (const [name, vp] of [['desk', { width: 1280, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
  const ctx = await b.newContext({ viewport: vp, isMobile: name === 'phone', hasTouch: name === 'phone' });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errs.push(`${name}: ${e.message}`));
  await pg.goto(U + '#settings', { waitUntil: 'networkidle' });
  await pg.setInputFiles('#stIchFile', book); await wait(pg, 1200);

  for (const m of MODES) {
    await toSetup(pg);
    if (await pg.$('#qzCultureOnly:checked')) await pg.click('#qzCultureOnly');
    await pickModes(pg, [m]);
    await pg.click('#qzCount button[data-v="5"]');
    await pg.click('#qzStart'); await wait(pg, 600);
    const btn = await pg.$('#qzKnown');
    ok(btn && await btn.isVisible(), `${name}/${m}: 「分かるからスキップ」が出る`);
    if (name === 'phone') {
      const box = await pg.$eval('#qzActs', x => { const r = x.getBoundingClientRect(); return [r.right, document.documentElement.clientWidth]; });
      ok(box[0] <= box[1], `${name}/${m}: ボタンが画面に収まる`);
    }
    const before = (await prog(pg)).log?.length || 0;
    const spec = (await sess(pg)).specs[0];
    await pg.click('#qzKnown'); await wait(pg, 300);
    ok(await pg.$('#qzNext') != null, `${name}/${m}: 押すと採点済みになる`);
    const cls = await pg.$$eval('#qzCard .res', xs => xs.map(x => x.className).filter(c => /\b(ok|ng|half|info)\b/.test(c)));
    ok(cls.length > 0 && cls.every(c => /\bok\b|\binfo\b/.test(c)) && !cls.some(c => /\b(ng|half)\b/.test(c)), `${name}/${m}: 結果がすべて○（${cls.length}欄）`);
    ok(await pg.isVisible('.known-note'), `${name}/${m}: 正解として記録したことを表示`);
    ok((await pg.textContent('#qzFlip')) === 'まちがいにする', `${name}/${m}: 判定は正解（「まちがいにする」が出る）`);
    const P = await prog(pg), last = P.log[P.log.length - 1];
    ok(P.log.length === before + 1 && last.ok === true && last.m === m, `${name}/${m}: 学習記録に正解として1件入る`);
    if (m === 'choice') ok(await pg.$('#qzChoices button.right') != null && await pg.$('#qzChoices button.wrong') == null, `${name}/${m}: 正しい選択肢に印`);
    if (m === 'order') ok((await pg.$$eval('#qzOrder button .n', xs => xs.map(x => x.textContent))).sort().join('') === '1234', `${name}/${m}: 古い順の番号がつく`);
    if (m === 'ichimon') {
      ok(await pg.$$eval('.ich-text .blank', xs => xs.every(x => x.classList.contains('ok') && !/（/.test(x.textContent))), `${name}/${m}: 空欄に答えが入る`);
      const rec = P.recall[last.k];
      ok(rec && rec.ok === true && rec.n >= 1, `${name}/${m}: 忘却曲線の記録も正解（${JSON.stringify(rec && { ok: rec.ok, n: rec.n })}）`);
    }
    // 再開しても同じ表示で、記録は増えない
    await pg.reload({ waitUntil: 'networkidle' }); await wait(pg, 600);
    ok(await pg.isVisible('.known-note') && (await pg.textContent('#qzFlip')) === 'まちがいにする', `${name}/${m}: 再開しても正解のまま`);
    ok((await prog(pg)).log.length === before + 1 && JSON.stringify((await sess(pg)).specs[0]) === JSON.stringify(spec), `${name}/${m}: 再開で記録が増えない`);
    // 判定を変えられる
    await pg.click('#qzFlip'); await wait(pg, 200);
    const P2 = await prog(pg);
    ok(P2.log[P2.log.length - 1].ok === false && !!P2.items[last.k], `${name}/${m}: 「まちがいにする」で復習リストへ`);
    await pg.click('#qzFlip'); await wait(pg, 200);
    ok((await prog(pg)).log.at(-1).ok === true, `${name}/${m}: 「正解にする」で戻せる`);
  }

  // ふつうのクイズを最後まで：分かる・わからない・採点をまぜる
  await toSetup(pg);
  await pickModes(pg, ['cross', 'year', 'term', 'choice', 'ichimon']);
  await pg.click('#qzCount button[data-v="5"]');
  await pg.click('#qzStart'); await wait(pg, 600);
  const plan = ['known', 'skip', 'known', 'grade', 'known'];
  for (const [i, how] of plan.entries()) {
    if (how === 'known') await pg.click('#qzKnown');
    else if (how === 'skip') await pg.click('#qzSkip');
    else if (await pg.isVisible('#qzGrade')) await pg.click('#qzGrade');
    else await pg.click('#qzSkip');
    await wait(pg, 300);
    if (how === 'skip') ok((await pg.textContent('#qzFlip')) === '正解にする' && !(await pg.isVisible('.known-note')), `${name}: 「わからない」はこれまでどおりまちがい`);
    await pg.click('#qzNext'); await wait(pg, 300);
    if (i === 1) { await pg.reload({ waitUntil: 'networkidle' }); await wait(pg, 600); } // 途中で再開しても結果の印が残る
  }
  const marks = await pg.$$eval('.result-list li', xs => xs.map(x => [x.querySelector('span').textContent, x.textContent.includes('分かるからスキップ')]));
  ok(marks.length === 5, `${name}: 結果の画面（${marks.length}問）`);
  ok(marks.filter(x => x[1]).length === 3 && [0, 2, 4].every(i => marks[i][0] === '○' && marks[i][1]), `${name}: 結果に「分かるからスキップ」の印（○）`);
  ok(marks[1][0] === '×' && !marks[1][1], `${name}: 「わからない」は×`);
  ok((await pg.evaluate(() => document.documentElement.scrollWidth)) <= vp.width, `${name}: 横にはみ出さない`);
  await ctx.close();
}
console.log(errs.join('\n') || 'no errors');
await b.close();
