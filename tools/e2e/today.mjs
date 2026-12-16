// 復習の「今日といた問題」
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [book, U = 'http://127.0.0.1:8765/', out = '.'] = process.argv.slice(2);
const b = await chromium.launch();
const errs = [];
const ok = (c, m) => { console.log(c ? 'OK ' : 'NG ', m); if (!c) process.exitCode = 1; };
const wait = (pg, ms = 400) => pg.waitForTimeout(ms);
const keys = pg => pg.$$eval('#rvTodayList li .td-title', xs => xs.map(x => x.textContent));

for (const [name, vp, scheme] of [['desk', { width: 1280, height: 900 }, 'light'], ['phone', { width: 390, height: 844 }, 'dark']]) {
  const ctx = await b.newContext({ viewport: vp, isMobile: name === 'phone', hasTouch: name === 'phone', colorScheme: scheme });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errs.push(`${name}: ${e.message}`));
  await pg.goto(U + '#settings', { waitUntil: 'networkidle' });
  await pg.setInputFiles('#stIchFile', book); await wait(pg, 1000);
  // きのうまでの記録：t-005 を2回、t-007 を1回まちがえた
  await pg.evaluate(() => {
    const P = JSON.parse(localStorage.getItem('yokogushi.progress') || '{}');
    const t = Date.now() - 3 * 86400e3;
    P.log = [{ t, k: 'ichimon:t-005', ok: false, m: 'ichimon' }, { t: t + 1, k: 'ichimon:t-005', ok: false, m: 'ichimon' }, { t: t + 2, k: 'ichimon:t-007', ok: false, m: 'ichimon' }];
    localStorage.setItem('yokogushi.progress', JSON.stringify(P));
  });
  await pg.reload({ waitUntil: 'networkidle' }); await wait(pg);
  await pg.goto(U + '#review', { waitUntil: 'networkidle' }); await wait(pg);
  ok((await pg.textContent('#rvTodayBtn b')) === '0', `${name}: はじめは0問`);
  await pg.click('#rvTodayBtn'); await wait(pg, 200);
  ok((await pg.textContent('#rvToday')).includes('今日はまだ問題をといていません'), `${name}: 0問のときの案内`);
  await pg.click('#rvTodayClose'); await wait(pg, 150);
  // 一問一答（t-005・t-007・t-012・t-020）とふつうのクイズを今日とく
  await pg.evaluate(() => {
    const P = JSON.parse(localStorage.getItem('yokogushi.quizSession') || 'null'); return P;
  });
  const solve = async (ids, how) => {
    await pg.evaluate(ids => {
      localStorage.setItem('yokogushi.quizSession', JSON.stringify({ v: 1, t: Date.now(), opts: { title: 'テスト' }, specs: ids.map(id => ({ mode: 'ichimon', id })), i: 0, results: [], cur: null }));
    }, ids);
    await pg.goto(U + '#timeline', { waitUntil: 'networkidle' });
    await pg.goto(U + '#quiz', { waitUntil: 'networkidle' }); await wait(pg);
    for (const h of how) { await pg.click(h === 'ok' ? '#qzKnown' : '#qzSkip'); await wait(pg, 200); await pg.click('#qzNext'); await wait(pg, 200); }
  };
  await solve(['t-005', 't-007', 't-012', 't-020'], ['ok', 'ng', 'ok', 'ng']);
  await solve(['t-012'], ['ng']); // 同じ問題をもう一度（今日2回目）
  // ふつうのクイズ（年代当て）を1問
  await pg.goto(U + '#quiz', { waitUntil: 'networkidle' }); await wait(pg);
  if (await pg.$('#qzSetup')) { await pg.click('#qzSetup'); await wait(pg); }
  for (const cb of await pg.$$('input[name="mode"]')) { const v = await cb.getAttribute('value'); if ((await cb.isChecked()) !== (v === 'year')) await cb.click(); }
  await pg.click('#qzStart'); await wait(pg, 500);
  await pg.click('#qzKnown'); await wait(pg, 200); await pg.click('#qzQuit'); await wait(pg);
  await pg.goto(U + '#review', { waitUntil: 'networkidle' }); await wait(pg);
  ok((await pg.textContent('#rvTodayBtn b')) === '5', `${name}: 今日といた問題 5問（同じ問題は1つ）`);
  ok(await pg.isHidden('#rvToday'), `${name}: 一覧ははじめ閉じている`);
  await pg.click('#rvTodayBtn'); await wait(pg, 300);
  ok(await pg.isVisible('#rvTodayList') && (await pg.$$('#rvTodayList li')).length === 5, `${name}: タップで一覧（5行）`);
  ok((await pg.getAttribute('#rvTodayBtn', 'aria-expanded')) === 'true', `${name}: 開いた印`);
  ok((await pg.textContent('#rvToday .sec-title')).includes('5問・正解 2問'), `${name}: 見出しに正解の数（${await pg.textContent('#rvToday .sec-title')}）`);
  const t = await keys(pg);
  ok(t[0].includes('テスト王国5') && t[3].includes('テスト王国20') && t[4].includes('は何年？'), `${name}: 解いた順`);
  const row12 = await pg.$eval('#rvTodayList', l => [...l.querySelectorAll('li')].find(li => li.textContent.includes('テスト王国12')).textContent.replace(/\s+/g, ' '));
  ok(/×/.test(row12) && row12.includes('今日2回（○1）') && row12.includes('×1回'), `${name}: 2回といた問題（${row12}）`);
  // しぼりこみ（地域・年代・難易度・まちがえた回数）
  const rowsText = () => pg.$$eval('#rvTodayList li', xs => xs.map(x => x.textContent.replace(/\s+/g, ' ')));
  const chip = async (field, label) => { await pg.click(`#rvTodayFilters [data-field="${field}"] .chip:has-text("${label}")`); await pg.waitForTimeout(150); };
  const labels = field => pg.$$eval(`#rvTodayFilters [data-field="${field}"] .chip`, xs => xs.map(x => x.textContent));
  ok((await labels('miss')).join(' ') === 'まちがいなし1 1回2 2回2', `${name}: まちがえた回数の欄（今日の問題にある値だけ・数つき：${(await labels('miss')).join(' ')}）`);
  await chip('miss', '2回');
  let rs = await rowsText();
  ok(rs.length === 2 && rs.every(r => r.includes('×2回')) && (await pg.textContent('#rvTodayCount')).includes('2問を表示'), `${name}: 2回まちがえた問題だけ（${rs.length}問）`);
  await chip('miss', 'まちがいなし');
  ok((await rowsText()).length === 3, `${name}: 同じ欄で2つえらぶと「どれか」`);
  await pg.click('#rvTodayReset'); await wait(pg, 150);
  ok((await rowsText()).length === 5 && await pg.isHidden('#rvTodayReset') && (await pg.$$('#rvTodayFilters .chip.on')).length === 0, `${name}: しぼりこみを外す`);
  await chip('region', 'ヨーロッパ');
  rs = await rowsText();
  ok(rs.length >= 2 && rs.every(r => r.includes('ヨーロッパ')), `${name}: 地域でしぼる（${rs.length}問）`);
  await chip('level', '発展');
  rs = await rowsText();
  ok(rs.length >= 1 && rs.every(r => r.includes('ヨーロッパ') && r.includes('発展')), `${name}: ちがう欄は「すべて」（地域×難易度 ${rs.length}問）`);
  await pg.click('#rvTodayReset'); await wait(pg, 150);
  const cents = await labels('cent');
  ok(cents.length >= 3 && cents.some(c => c.startsWith('前4世紀')), `${name}: 年代の欄（${cents.join(' ')}）`);
  await chip('cent', '前4世紀');
  const ys = await pg.$$eval('#rvTodayList li .y', xs => xs.map(x => x.textContent));
  // 一問一答の t-005（前380）・t-007（前320）。ふつうのクイズの1問はランダムなので、それも前4世紀（前400〜前301年）なら入ってよい
  ok(ys.includes('前380') && ys.includes('前320') && ys.length <= 3 && ys.every(y => /^前(30[1-9]|3[1-9]\d|400)$/.test(y)), `${name}: 年代でしぼる（${ys.join(' ')}）`);
  await chip('miss', '1回');
  ok((await pg.$$('#rvTodayList .td-title')).length === 0 && (await pg.textContent('#rvTodayList')).includes('この条件に合う問題はありません'), `${name}: 合う問題がないときの案内`);
  await pg.click('#rvTodayReset'); await wait(pg, 150);
  // 並び（これまでの並べ替えは「並び」の選択に）
  await pg.selectOption('#rvTodayOrder', { label: 'まちがえた回数の多い順' }); await wait(pg, 150);
  const m = await pg.$$eval('#rvTodayList li .x', xs => xs.map(x => x.textContent));
  ok(m.join(' ') === '×2回 ×2回 ×1回 ×1回 まちがいなし', `${name}: 並びも変えられる（${m.join(' ')}）`);
  await pg.reload({ waitUntil: 'networkidle' }); await wait(pg);
  await pg.click('#rvTodayBtn'); await wait(pg, 200);
  ok((await pg.$eval('#rvTodayOrder', s => s.selectedOptions[0].textContent)) === 'まちがえた回数の多い順', `${name}: 並びを覚えている`);
  await chip('region', 'ヨーロッパ');
  ok((await pg.evaluate(() => document.documentElement.scrollWidth)) <= vp.width, `${name}: 横にはみ出さない`);
  await pg.screenshot({ path: `${out}/today-${name}-top.png` });
  await pg.$eval('#rvToday', x => x.scrollIntoView());
  await pg.screenshot({ path: `${out}/today-${name}.png` });
  await pg.click('#rvTodayClose'); await wait(pg, 150);
  ok(await pg.isHidden('#rvToday'), `${name}: 閉じる`);
  // ほかの復習の機能
  ok(await pg.isVisible('#rvForget') && await pg.isVisible('#rvMiss') && await pg.isVisible('.heat'), `${name}: 復習のほかの欄`);
  await ctx.close();
}
console.log(errs.join('\n') || 'no errors');
await b.close();
