// 復習の「忘却曲線で復習（一問一答）」
//   node forget.mjs OUTDIR ICHIMON.json [URL]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [out, book, U = 'http://127.0.0.1:8765/'] = process.argv.slice(2);
const b = await chromium.launch();
const errs = [];
const ok = (c, m) => { console.log(c ? 'OK ' : 'NG ', m); if (!c) process.exitCode = 1; };
const wait = (pg, ms = 350) => pg.waitForTimeout(ms);
const text = (pg, sel) => pg.$eval(sel, x => x.innerText.replace(/\s+/g, ' ')).catch(() => '');
const counts = pg => pg.$$eval('#rvFgStages [data-cnt]', xs => xs.map(x => Number(x.textContent.replace('問', ''))));

for (const [name, vp] of [['desk', { width: 1280, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
  const ctx = await b.newContext({ viewport: vp, isMobile: name === 'phone', hasTouch: name === 'phone' });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errs.push(`${name}: ${e.message}`));
  // 読み込む前
  await pg.goto(U + '#review', { waitUntil: 'networkidle' }); await wait(pg);
  ok((await text(pg, '#rvForget')).includes('一問一答のデータを読み込むと使えます'), `${name}: データがないときは案内`);
  await pg.goto(U + '#settings', { waitUntil: 'networkidle' });
  await pg.setInputFiles('#stIchFile', book); await wait(pg, 1200);
  await pg.goto(U + '#review', { waitUntil: 'networkidle' }); await wait(pg);
  ok((await text(pg, '#rvFgInfo')).includes('まだ一問一答を解いた記録がありません') && await pg.$eval('#rvFgGo', x => x.disabled), `${name}: 記録がないときは案内・押せない`);
  // この機能の前の学習記録（recall なし）：解答の履歴と復習の記録だけ
  await pg.evaluate(() => {
    const D = 864e5, now = Date.now(), log = [], items = {};
    const L = (id, ok, ago) => log.push({ t: now - ago, k: `ichimon:t-${id}`, ok, y: 0, r: ['cn'], m: 'ichimon' });
    ['001', '002', '003', '004'].forEach(id => L(id, true, 10 * D));          // 1回正解・10日前 → 段階7
    ['005', '006', '007'].forEach(id => { L(id, false, D); items[`ichimon:t-${id}`] = { key: `ichimon:t-${id}`, spec: { mode: 'ichimon', id: `t-${id}` }, title: 'x', y: -500 + (Number(id) - 1) * 30, regions: ['cn'], box: 0, due: now, lapses: 1, last: now - D }; }); // まちがえた・1日前 → 段階4（年は問題の年：前4世紀）
    ['008', '009'].forEach(id => { L(id, true, 20 * D); L(id, true, 3 * D); }); // 2回続けて正解・3日前 → 段階2
    L('010', true, 30 * D); L('010', true, 10 * D); L('010', true, 3600e3);       // 3回・1時間前 → 段階1
    L('011', true, 1.5 * D);                                                        // 1回・1.5日前 → 段階3
    log.push({ t: now - D, k: 'year:e1', ok: false, m: 'year' });                    // ほかの形式は数えない
    items['ichimon:t-012'] = { key: 'ichimon:t-012', spec: { mode: 'ichimon', id: 't-012' }, title: 'x', y: -170, regions: ['cn'], box: 2, due: now, lapses: 1, last: now - 8 * D }; // 履歴にない：2回続けて正解・8日前 → 段階4（前2世紀）
    log.sort((a, b) => a.t - b.t);
    localStorage.setItem('yokogushi.progress', JSON.stringify({ v: 1, items, log, days: [], stars: {}, extra: [] }));
  });
  await pg.reload({ waitUntil: 'networkidle' }); await wait(pg, 500);
  ok(await pg.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('yokogushi.progress')).recall || {}).length) === 12, `${name}: 前の記録から最後に解いた記録を作る（12問）`);
  const top = await pg.$eval('#rvForget', x => x.getBoundingClientRect().top), miss = await pg.$eval('#rvMiss', x => x.getBoundingClientRect().top), stat = await pg.$eval('.stat-row', x => x.getBoundingClientRect().top);
  ok(miss < top && top < stat, `${name}: 「まちがえた問題」のすぐ下にある`);
  ok(JSON.stringify(await counts(pg)) === JSON.stringify([1, 2, 1, 4, 0, 0, 4]), `${name}: 段階ごとの数 ${JSON.stringify(await counts(pg))}`);
  ok((await text(pg, '#rvFgInfo')).includes('段階4・5・6・7の問題：8問（解いたことのある一問一答 12問）') && (await text(pg, '#rvFgGo')).includes('8問'), `${name}: 最初は段階4〜7（${await text(pg, '#rvFgInfo')}）`);
  await pg.screenshot({ path: `${out}/forget-${name}.png`, fullPage: name === 'phone' });
  // 段階をえらびなおす
  await pg.click('#rvFgStages [data-s="4"]'); await wait(pg, 150);
  await pg.click('#rvFgStages [data-s="5"]'); await pg.click('#rvFgStages [data-s="6"]'); await wait(pg, 150);
  ok((await text(pg, '#rvFgGo')).includes('4問'), `${name}: 段階7だけ → 4問`);
  await pg.click('#rvFgAll'); await wait(pg, 150);
  ok((await text(pg, '#rvFgInfo')).includes('すべての段階の問題：12問') && (await text(pg, '#rvFgAll')) === '段階をすべて外す', `${name}: 段階をすべてえらぶ → 12問`);
  // ○日以上解いていない問題だけ（001〜004 は10日前、012 は8日前、008・009 は3日前）
  await pg.fill('#rvFgDays', '5'); await wait(pg, 150);
  ok(JSON.stringify(await counts(pg)) === JSON.stringify([0, 0, 0, 1, 0, 0, 4]) && (await text(pg, '#rvFgGo')).includes('5問') && (await text(pg, '#rvFgDaysNote')) === '今日から4日前までに解いた問題は出しません', `${name}: 5日以上解いていない → 3日前の問題は出ない ${JSON.stringify(await counts(pg))}`);
  await pg.$eval('#rvForget', x => x.scrollIntoView());
  await pg.screenshot({ path: `${out}/forget-days-${name}.png` });
  await pg.fill('#rvFgDays', '3'); await wait(pg, 150);
  ok(JSON.stringify(await counts(pg)) === JSON.stringify([0, 2, 0, 1, 0, 0, 4]), `${name}: 3日以上 → 3日前の問題も出る ${JSON.stringify(await counts(pg))}`);
  await pg.reload({ waitUntil: 'networkidle' }); await wait(pg, 500);
  ok((await pg.inputValue('#rvFgDays')) === '3' && (await text(pg, '#rvFgGo')).includes('7問'), `${name}: 日数を覚えている`);
  await pg.fill('#rvFgDays', '9'); await wait(pg, 150);
  await pg.click('#rvFgGo'); await wait(pg, 500);
  ok((await pg.evaluate(() => JSON.parse(localStorage.getItem('yokogushi.quizSession')).specs.map(s => s.id).sort().join(','))) === 't-001,t-002,t-003,t-004' && (await text(pg, '.page')).includes('すべての段階（9日以上解いていない）'), `${name}: 日数でしぼってとく`);
  await pg.click('#qzQuit'); await wait(pg, 300);
  await pg.goto(U + '#review', { waitUntil: 'networkidle' }); await wait(pg, 400);
  await pg.fill('#rvFgDays', ''); await wait(pg, 150);
  ok((await text(pg, '#rvFgGo')).includes('12問') && (await text(pg, '#rvFgDaysNote')) === '空欄ならしぼりません', `${name}: 空欄にするともどる`);
  await pg.click('#rvFgAll'); await wait(pg, 150);
  ok(await pg.$eval('#rvFgGo', x => x.disabled) && (await text(pg, '#rvFgInfo')).includes('とく段階をえらんでください'), `${name}: 何もえらばないと押せない`);
  for (const s of [3, 4, 5, 6, 7]) await pg.click(`#rvFgStages [data-s="${s}"]`);
  await wait(pg, 150);
  ok((await text(pg, '#rvFgGo')).includes('9問'), `${name}: 段階3〜7 → 9問`);
  // ★でしぼる（テストのデータは i 番目の問題が ★ i%4）
  await pg.click('#rvForget details[data-fold="stars"] summary'); await wait(pg, 150);
  await pg.click('#rvFgStars .chip[data-st="3"]'); await wait(pg, 150);
  ok(JSON.stringify(await counts(pg)) === JSON.stringify([0, 1, 0, 1, 0, 0, 1]) && (await text(pg, '#rvForget details[data-fold="stars"] summary')).includes('★★★'), `${name}: ★3だけ ${JSON.stringify(await counts(pg))}`);
  await pg.click('#rvFgStars .chip[data-st="3"]'); await wait(pg, 150);
  // 時代でしぼる：前500〜前201年（t-001〜t-010）
  await pg.click('#rvForget details[data-fold="range"] summary'); await wait(pg, 150);
  await pg.fill('#rvFgFrom', '-500'); await pg.fill('#rvFgTo', '-201'); await pg.dispatchEvent('#rvFgTo', 'change'); await wait(pg, 150);
  ok(JSON.stringify(await counts(pg)) === JSON.stringify([1, 2, 0, 3, 0, 0, 4]), `${name}: 時代でしぼる ${JSON.stringify(await counts(pg))}`);
  // 世紀をいくつでもえらぶ：前5世紀（t-001〜004）と前2世紀（t-011・012）
  const centNames = await pg.$$eval('#rvFgCents .chip', xs => xs.map(x => x.textContent));
  ok(!centNames.includes('前0世紀') && centNames.includes('前1世紀') && centNames.includes('1世紀'), `${name}: 「前0世紀」はない`);
  const rangeSum = () => text(pg, '#rvForget details[data-fold="range"] summary');
  await pg.click('#rvFgCents [data-cent="-5"]'); await pg.click('#rvFgCents [data-cent="-2"]'); await wait(pg, 150);
  ok(JSON.stringify(await counts(pg)) === JSON.stringify([0, 0, 1, 1, 0, 0, 4]) && (await rangeSum()).includes('前5世紀・前2世紀'), `${name}: 世紀を2つえらぶ ${JSON.stringify(await counts(pg))} ${await rangeSum()}`);
  ok(await pg.$eval('#rvFgFrom', x => x.value) === '-800' && await pg.$$eval('#rvFgCents .chip.on', xs => xs.length) === 2, `${name}: 世紀をえらぶと年は全範囲にもどる`);
  await pg.click('#rvFgCents [data-cent="-4"]'); await wait(pg, 150);
  ok((await rangeSum()).includes('前5〜前4世紀・前2世紀') && JSON.stringify(await counts(pg)) === JSON.stringify([0, 0, 1, 4, 0, 0, 4]), `${name}: 3つめ・続いている世紀はつなぐ ${await rangeSum()}`);
  await pg.click('#rvFgCents [data-cent="-4"]'); await pg.click('#rvFgCents [data-cent="-5"]'); await wait(pg, 150);
  ok(JSON.stringify(await counts(pg)) === JSON.stringify([0, 0, 1, 1, 0, 0, 0]), `${name}: もう一度押すと外れる ${JSON.stringify(await counts(pg))}`);
  await pg.reload({ waitUntil: 'networkidle' }); await wait(pg, 500);
  ok(JSON.stringify(await counts(pg)) === JSON.stringify([0, 0, 1, 1, 0, 0, 0]) && await pg.$eval('#rvFgCents [data-cent="-2"]', x => x.classList.contains('on')), `${name}: えらんだ世紀を覚えている`);
  if (!(await pg.isVisible('#rvFgFrom'))) await pg.click('#rvForget details[data-fold="range"] summary');
  await pg.fill('#rvFgFrom', '-500'); await wait(pg, 150);
  ok(await pg.$$eval('#rvFgCents .chip.on', xs => xs.length) === 0 && JSON.stringify(await counts(pg)) === JSON.stringify([1, 2, 1, 4, 0, 0, 4]), `${name}: 年を入れると世紀は外れる ${JSON.stringify(await counts(pg))}`);
  await pg.click('#rvFgCents .chip:first-child'); await wait(pg, 150);
  ok((await text(pg, '#rvForget details[data-fold="range"] summary')).includes('全範囲'), `${name}: 全範囲にもどす`);
  // 地域
  await pg.click('#rvForget details[data-fold="groups"] summary'); await wait(pg, 150);
  ok(await pg.$$eval('#rvFgGroups .chip', x => x.length) > 5, `${name}: 地域の選択肢`);
  // 段階の目安
  await pg.click('#rvForget details[data-fold="guide"] summary'); await wait(pg, 150);
  ok(await pg.isVisible('#rvForget .fg-curve') && await pg.$$eval('#rvForget .fg-table tbody tr', x => x.length) === 6, `${name}: 目安の図と表`);
  await pg.$eval('#rvForget details[data-fold="guide"]', x => x.scrollIntoView());
  await pg.screenshot({ path: `${out}/forget-guide-${name}.png` });
  ok((await pg.evaluate(() => document.documentElement.scrollWidth)) <= vp.width, `${name}: 横にはみ出さない`);
  // とく：忘れていそうな順（段階7 → 4 → 3）
  await pg.click('#rvFgGo'); await wait(pg, 600);
  const specs = await pg.evaluate(() => JSON.parse(localStorage.getItem('yokogushi.quizSession')).specs.map(s => s.id));
  const st7 = ['t-001', 't-002', 't-003', 't-004'], st4 = ['t-005', 't-006', 't-007', 't-012'];
  ok(specs.length === 9 && specs.slice(0, 4).every(id => st7.includes(id)) && specs.slice(4, 8).every(id => st4.includes(id)) && specs[8] === 't-011', `${name}: 忘れていそうな順に9問（${specs.join(',')}）`);
  ok((await text(pg, '.page')).includes('忘却曲線：段階3・4・5・6・7'), `${name}: クイズの見出し`);
  // 1問目に正解する → 段階1へ
  const first = specs[0], ans = `テスト王国${Number(first.slice(2))}`;
  await pg.fill('#qa0', ans); await pg.click('#qzGrade'); await wait(pg, 300);
  const rec = await pg.evaluate(k => JSON.parse(localStorage.getItem('yokogushi.progress')).recall[k], `ichimon:${first}`);
  ok(rec.ok && rec.n === 2 && rec.c === 2 && Date.now() - rec.t < 60e3, `${name}: 解いた記録が新しくなる ${JSON.stringify({ ...rec, t: undefined })}`);
  // 判定を変える
  if (await pg.$('#qzFlip')) {
    await pg.click('#qzFlip'); await wait(pg, 200);
    const r2 = await pg.evaluate(k => JSON.parse(localStorage.getItem('yokogushi.progress')).recall[k], `ichimon:${first}`);
    ok(!r2.ok && r2.n === 0 && r2.c === 2, `${name}: まちがいにすると続けて正解した回数は0 ${JSON.stringify({ ...r2, t: undefined })}`);
    await pg.click('#qzFlip'); await wait(pg, 200);
  }
  await pg.click('#qzQuit'); await wait(pg, 300);
  await pg.goto(U + '#review', { waitUntil: 'networkidle' }); await wait(pg, 400);
  ok(JSON.stringify(await counts(pg)) === JSON.stringify([2, 2, 1, 4, 0, 0, 3]), `${name}: 解いた問題は段階1へ ${JSON.stringify(await counts(pg))}`);
  // 条件を覚えている
  ok(JSON.stringify(await pg.$$eval('#rvFgStages .fg-stage.on', x => x.map(e => e.dataset.s))) === '["3","4","5","6","7"]', `${name}: えらんだ段階を覚えている`);
  // ランダム・問題数
  await pg.click('#rvFgOrder button[data-v="random"]'); await pg.click('#rvFgCount button[data-v="10"]'); await wait(pg, 150);
  await pg.click('#rvFgStages [data-s="1"]'); await pg.click('#rvFgStages [data-s="2"]'); await wait(pg, 150);
  ok((await text(pg, '#rvFgGo')).includes('10問'), `${name}: 全段階・10問まで → 10問`);
  await pg.click('#rvFgGo'); await wait(pg, 500);
  const sp2 = await pg.evaluate(() => JSON.parse(localStorage.getItem('yokogushi.quizSession')).specs.length);
  ok(sp2 === 10, `${name}: ランダムで10問`);
  await pg.click('#qzQuit'); await wait(pg, 300);
  // 「まちがえた問題」のパネルも前どおり（しぼりこみを共通にしたので）
  await pg.goto(U + '#review', { waitUntil: 'networkidle' }); await wait(pg, 400);
  await pg.fill('#rvMissN', '1'); await wait(pg, 200);
  ok((await text(pg, '#rvMissInfo')).includes('1回以上まちがえた問題：4問'), `${name}: まちがえた問題（${await text(pg, '#rvMissInfo')}）`);
  await pg.click('#rvMiss details[data-fold="stars"] summary'); await wait(pg, 150);
  await pg.click('#rvMissStars .chip[data-st="0"]'); await wait(pg, 150);
  ok((await text(pg, '#rvMissInfo')).includes('1回以上まちがえた問題：1問') && (await text(pg, '#rvMiss details[data-fold="stars"] summary')).includes('★なし'), `${name}: まちがえた問題の★（${await text(pg, '#rvMissInfo')}）`);
  await pg.click('#rvMissStars .chip[data-st="0"]'); await wait(pg, 150);
  await pg.click('#rvMiss details[data-fold="range"] summary'); await wait(pg, 150);
  await pg.click('#rvMissCents .chip:nth-child(2)'); await wait(pg, 150);
  ok(!(await text(pg, '#rvMiss details[data-fold="range"] summary')).includes('全範囲'), `${name}: まちがえた問題の時代`);
  await pg.click('#rvMissCents .chip:first-child'); await wait(pg, 150);
  await pg.click('#rvMissGo'); await wait(pg, 500);
  ok((await text(pg, '.page')).includes('1回以上まちがえた問題'), `${name}: まちがえた問題で始まる`);
  await pg.click('#qzQuit'); await wait(pg, 300);
  // まちがえた問題でも世紀を2つえらべる（t-005〜007 は前4世紀、t-012 は前2世紀）
  await pg.goto(U + '#review', { waitUntil: 'networkidle' }); await wait(pg, 400);
  if (!(await pg.isVisible('#rvMissFrom'))) await pg.click('#rvMiss details[data-fold="range"] summary');
  await pg.click('#rvMissCents [data-cent="-4"]'); await wait(pg, 150);
  ok((await text(pg, '#rvMissInfo')).includes('1回以上まちがえた問題：3問'), `${name}: まちがえた問題・前4世紀（${await text(pg, '#rvMissInfo')}）`);
  await pg.click('#rvMissCents [data-cent="-2"]'); await wait(pg, 150);
  ok((await text(pg, '#rvMissInfo')).includes('1回以上まちがえた問題：4問') && (await text(pg, '#rvMissGo')).includes('4問'), `${name}: まちがえた問題・前4世紀と前2世紀（${await text(pg, '#rvMissInfo')}）`);
  // まちがえた問題でも「○日以上解いていない」（t-005〜007 は1日前、t-012 は8日前）
  await pg.fill('#rvMissDays', '5'); await wait(pg, 150);
  ok((await text(pg, '#rvMissInfo')).includes('1回以上まちがえた問題：1問'), `${name}: まちがえた問題・5日以上解いていない（${await text(pg, '#rvMissInfo')}）`);
  await pg.fill('#rvMissDays', ''); await wait(pg, 150);
  ok((await text(pg, '#rvMissInfo')).includes('1回以上まちがえた問題：4問'), `${name}: 空欄にするともどる`);
  // 5段階だったころにえらんだ段階4・5は、今の4〜7に
  await pg.evaluate(() => { const k = 'yokogushi.settings', s = JSON.parse(localStorage.getItem(k) || '{}'); s.forgetQuiz = { stages: [4, 5], order: 'forgot', from: null, to: null, cents: [], groups: [], stars: [], count: 20 }; localStorage.setItem(k, JSON.stringify(s)); });
  await pg.reload({ waitUntil: 'networkidle' }); await wait(pg, 500);
  const onStages = () => pg.$$eval('#rvFgStages .fg-stage.on', x => x.map(e => e.dataset.s).join(''));
  ok((await onStages()) === '4567', `${name}: 前の版の段階4・5は4〜7に（${await onStages()}）`);
  await pg.click('#rvFgStages [data-s="6"]'); await pg.click('#rvFgStages [data-s="7"]'); await wait(pg, 150);
  await pg.reload({ waitUntil: 'networkidle' }); await wait(pg, 500);
  ok((await onStages()) === '45', `${name}: えらびなおした4・5はそのまま（${await onStages()}）`);
  // 前の版の覚え方（世紀のボタンで入れた年の範囲）は、その世紀をえらんだことにする
  await pg.evaluate(() => { const k = 'yokogushi.settings', s = JSON.parse(localStorage.getItem(k) || '{}'); s.missQuiz = { ...s.missQuiz, from: -500, to: -401 }; delete s.missQuiz.cents; localStorage.setItem(k, JSON.stringify(s)); });
  await pg.reload({ waitUntil: 'networkidle' }); await wait(pg, 500);
  ok(await pg.$eval('#rvMissCents [data-cent="-5"]', x => x.classList.contains('on')) && (await text(pg, '#rvMiss details[data-fold="range"] summary')).includes('前5世紀'), `${name}: 前の版の「前500〜前401年」は前5世紀に`);
  await ctx.close();
}
console.log(errs.join('\n') || 'no errors');
await b.close();
