// ほかの画面がこれまでどおり動くか（ヨコ年表・勢力図・クイズ・一問一答・検索・設定・復習）
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [book, U = 'http://127.0.0.1:8765/'] = process.argv.slice(2);
const b = await chromium.launch();
const errs = [];
const ok = (c, m) => { console.log(c ? 'OK ' : 'NG ', m); if (!c) process.exitCode = 1; };
const wait = (pg, ms = 400) => pg.waitForTimeout(ms);
for (const [name, vp] of [['desk', { width: 1280, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
  const ctx = await b.newContext({ viewport: vp, isMobile: name === 'phone', hasTouch: name === 'phone' });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errs.push(`${name}: ${e.message}`));
  await pg.goto(U + '#timeline', { waitUntil: 'networkidle' }); await wait(pg, 800);
  ok(await pg.$$eval('#view *', x => x.length) > 50, `${name}: ヨコ年表`);
  await pg.goto(U + '#map', { waitUntil: 'networkidle' }); await wait(pg, 1200);
  ok(await pg.$('.map-pane svg') != null, `${name}: 勢力図`);
  // 「南アジア」の範囲ボタン（第29版）：インドの東のベンガルまで入る
  await pg.goto(U + '#map/1200', { waitUntil: 'networkidle' }); await wait(pg, 800);
  await pg.click('#mpViews .chip[data-v="southasia"]'); await wait(pg, 500);
  const labels = await pg.$$eval('#mpLegend [data-p]', xs => xs.map(x => x.textContent.trim()));
  ok(['セーナ朝', 'ヤーダヴァ朝', 'ホイサラ朝', 'カーカティーヤ朝'].every(n => labels.some(l => l.includes(n))), `${name}: 南アジアの範囲で1200年の王朝が凡例に出る`);
  await pg.click('#mpViews .chip[data-v="eurasia"]'); await wait(pg, 300); // 設定に残る範囲を戻す
  // 国の名前（第32版）：東南アジアのボタン、国のページから勢力図へ、属国の名前（元の下の高麗）
  await pg.goto(U + '#map/700', { waitUntil: 'networkidle' }); await wait(pg, 800);
  await pg.click('#mpViews .chip[data-v="seasia"]'); await wait(pg, 500);
  ok((await pg.$$eval('#mpLegend [data-p]', xs => xs.map(x => x.textContent.trim()))).includes('ドヴァーラヴァティー'), `${name}: 東南アジアの範囲で700年のドヴァーラヴァティーが凡例に出る`);
  await pg.click('#mpViews .chip[data-v="eurasia"]'); await wait(pg, 300);
  await pg.goto(U + '#map/800/state:dvaravati', { waitUntil: 'networkidle' }); await wait(pg, 800);
  ok((await pg.$$eval('.mapbox .lbl', xs => xs.map(x => x.textContent))).includes('ドヴァーラヴァティー') && (await pg.textContent('#mpInfo h3')).includes('ドヴァーラヴァティー'), `${name}: 国を指定して開くと、その国が選ばれて名前が出る`);
  await pg.goto(U + '#map/1300/state:goryeo', { waitUntil: 'networkidle' }); await wait(pg, 800);
  ok((await pg.$$eval('.mapbox .lbl.sub', xs => xs.map(x => x.textContent))).includes('高麗'), `${name}: 元の下の高麗の名前が小さい字で出る`);
  ok((await pg.textContent('#mpInfo h3')).includes('元') && (await pg.textContent('.sub-here')).includes('高麗'), `${name}: 欄は元で、「この場所」に高麗`);
  await pg.click('.sub-here [data-term]'); await wait(pg, 500);
  ok((await pg.textContent('.sheet h2')).includes('高麗'), `${name}: 「ページを見る」で高麗のページ`);
  await pg.click('.sheet [data-act="state"]'); await wait(pg, 700);
  ok(!(await pg.$('.sheet h2')) || !(await pg.isVisible('.sheet h2')), `${name}: 「勢力図で見る」でページが閉じる`);
  ok((await pg.textContent('#mpInfo h3')).includes('高麗') && pg.url().includes('state:goryeo'), `${name}: 高麗がいちばん広い年の勢力図へ移る`);
  // ふつうのクイズ
  await pg.goto(U + '#quiz', { waitUntil: 'networkidle' }); await wait(pg);
  if (await pg.$('#qzQuit')) { await pg.click('#qzQuit'); await wait(pg); }
  if (await pg.$('#qzSetup')) { await pg.click('#qzSetup'); await wait(pg); }
  await pg.click('#qzStart'); await wait(pg, 600);
  ok(await pg.$('#qzGrade') != null, `${name}: クイズが始まる`);
  await pg.click('#qzSkip'); await wait(pg, 300);
  ok(await pg.$('#qzNext') != null, `${name}: わからない → 次へ`);
  await pg.click('#qzQuit'); await wait(pg);
  // 一問一答
  await pg.goto(U + '#settings', { waitUntil: 'networkidle' });
  await pg.setInputFiles('#stIchFile', book); await wait(pg, 1200);
  await pg.goto(U + '#quiz', { waitUntil: 'networkidle' }); await wait(pg);
  if (await pg.$('#qzSetup')) { await pg.click('#qzSetup'); await wait(pg); }
  for (const cb of await pg.$$('input[name="mode"]')) { const v = await cb.getAttribute('value'); if ((await cb.isChecked()) !== (v === 'ichimon')) await cb.click(); }
  await wait(pg, 200);
  ok(!(await pg.isVisible('#qzImpBox')), `${name}: 一問一答だけなら重要度を出さない`);
  await pg.click('#qzStart'); await wait(pg, 600);
  ok(await pg.$('.ich-text') != null && await pg.$('#qzRedOne') != null && await pg.$('#qzRedAll') != null, `${name}: 一問一答（赤字のボタン）`);
  await pg.click('#qzRedAll'); await wait(pg, 200);
  ok(await pg.$eval('#qa1', x => x.disabled), `${name}: 赤字を全部出す`);
  const id = await pg.evaluate(() => { const s = JSON.parse(localStorage.getItem('yokogushi.quizSession')); return s.specs[s.i].id; });
  await pg.fill('#qa0', `テスト王国${Number(id.slice(2))}`); await pg.click('#qzGrade'); await wait(pg, 300);
  ok((await pg.$eval('#qr0', x => x.className)).includes('ok'), `${name}: 一問一答の採点`);
  await pg.click('#qzQuit'); await wait(pg);
  // 検索（右上）
  if (name === 'phone') { await pg.click('#gSearchBtn'); await wait(pg, 200); }
  await pg.fill('#gSearch', 'テスト王国3'); await wait(pg, 500);
  ok(await pg.$$eval('#gSuggest li, #gSuggest button, #gSuggest a', x => x.length) > 0, `${name}: 右上の検索`);
  await pg.goto(U + '#settings', { waitUntil: 'networkidle' }); await wait(pg);
  ok(await pg.$('#stIchFile') != null, `${name}: 設定`);
  await pg.goto(U + '#review', { waitUntil: 'networkidle' }); await wait(pg);
  ok(await pg.isVisible('#rvForget') && await pg.isVisible('#rvMiss') && await pg.isVisible('.heat'), `${name}: 復習`);
  ok((await pg.$$eval('#rvFgStages [data-cnt]', xs => xs.map(x => Number(x.textContent.replace('問', ''))))).reduce((a, c) => a + c, 0) >= 1, `${name}: クイズで解いた一問一答が忘却曲線に入る`);
  ok((await pg.evaluate(() => document.documentElement.scrollWidth)) <= vp.width, `${name}: 横にはみ出さない`);
  await ctx.close();
}
console.log(errs.join('\n') || 'no errors');
await b.close();
