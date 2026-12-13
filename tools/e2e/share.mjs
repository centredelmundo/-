// 学習記録を共有メニューで送る（navigator.share をまねて、送ったファイルを別の端末で読み込む）
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const [book, U = 'http://127.0.0.1:8765/', out = '.'] = process.argv.slice(2);
const b = await chromium.launch();
const errs = [];
const ok = (c, m) => { console.log(c ? 'OK ' : 'NG ', m); if (!c) process.exitCode = 1; };
const wait = (pg, ms = 400) => pg.waitForTimeout(ms);
const stub = (mode) => {
  window.__shared = null;
  navigator.canShare = d => !!d?.files?.length;
  navigator.share = async d => { if (mode === 'cancel') { const e = new Error('x'); e.name = 'AbortError'; throw e; } window.__shared = { name: d.files[0].name, type: d.files[0].type, text: await d.files[0].text() }; };
};
async function device(name, dev, share = 'ok') {
  const ctx = await b.newContext({ ...dev });
  if (share) await ctx.addInitScript(stub, share);
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errs.push(`${name}: ${e.message}`));
  await pg.goto(U + '#settings', { waitUntil: 'networkidle' });
  await pg.setInputFiles('#stIchFile', book); await wait(pg, 1000);
  return [ctx, pg];
}
async function solve(pg, ids, okv) {
  await pg.evaluate(([ids, okv]) => {
    const P = JSON.parse(localStorage.getItem('yokogushi.progress') || '{}');
    P.log = P.log || []; P.items = P.items || {}; P.recall = P.recall || {}; P.days = P.days || [];
    let t = Date.now() - 86400000 * 3;
    for (const id of ids) { const k = `ichimon:${id}`; t += 1000; P.log.push({ t, k, ok: okv, m: 'ichimon' }); P.recall[k] = { t, ok: okv, n: okv ? 1 : 0, c: 1 };
      if (!okv) P.items[k] = { spec: { mode: 'ichimon', id }, box: 0, due: t, lapses: 1, last: t }; }
    localStorage.setItem('yokogushi.progress', JSON.stringify(P));
  }, [ids, okv]);
  await pg.reload({ waitUntil: 'networkidle' }); await wait(pg, 600);
}
const [cA, iPad] = await device('ipad', devices['iPad (gen 7)']);
const [cB, phone] = await device('phone', devices['iPhone 13']);
await solve(iPad, ['t-001', 't-002', 't-003'], false);
await solve(phone, ['t-010', 't-011'], true);
// iPad から送る
await iPad.goto(U + '#review', { waitUntil: 'networkidle' }); await wait(iPad);
ok(await iPad.isVisible('#rvShare') && await iPad.isVisible('#rvShareHelp'), 'iPad: 「共有して送る」と説明が出る');
for (const id of ['#rvExport', '#rvCopy', '#rvPasteBtn']) ok(await iPad.isVisible(id), `iPad: これまでのボタン ${id} も残る`);
await iPad.screenshot({ path: `${out}/share-ipad.png`, fullPage: true });
await iPad.click('#rvShare'); await wait(iPad);
const sh = await iPad.evaluate(() => window.__shared);
ok(sh && /^yokogushi-record-\d{4}-?\d{2}-?\d{2}\.json$/.test(sh.name) && sh.type === 'application/json', `iPad: ファイルを共有（${sh?.name}）`);
const f = `${out}/shared-record.json`; writeFileSync(f, sh.text);
// スマホで受け取って読み込む
await phone.goto(U + '#review', { waitUntil: 'networkidle' }); await wait(phone);
await phone.setInputFiles('#rvFile', f); await wait(phone, 800);
const P = await phone.evaluate(() => JSON.parse(localStorage.getItem('yokogushi.progress')));
ok(['t-001', 't-002', 't-003', 't-010', 't-011'].every(id => P.recall[`ichimon:${id}`]), 'スマホ: 両方の一問一答の記録が合わさる');
ok(['t-001', 't-002', 't-003'].every(id => P.items[`ichimon:${id}`]), 'スマホ: iPad でまちがえた問題が復習に入る');
const cnt = (await phone.$$eval('#rvFgStages [data-cnt]', xs => xs.map(x => Number(x.textContent.replace('問', ''))))).reduce((a, c) => a + c, 0);
ok(cnt === 5, `スマホ: 忘却曲線の段階に5問（${cnt}）`);
// スマホから送り返して iPad も同じに
await phone.click('#rvShare'); await wait(phone);
writeFileSync(f, (await phone.evaluate(() => window.__shared)).text);
await iPad.setInputFiles('#rvFile', f); await wait(iPad, 800);
const Q = await iPad.evaluate(() => JSON.parse(localStorage.getItem('yokogushi.progress')));
ok(Object.keys(Q.recall).sort().join() === Object.keys(P.recall).sort().join() && Q.log.length === P.log.length, `iPad: 送り返すと両方が同じ記録（解答 ${Q.log.length}件）`);
// 2回読み込んでも増えない
await iPad.setInputFiles('#rvFile', f); await wait(iPad, 800);
ok((await iPad.evaluate(() => JSON.parse(localStorage.getItem('yokogushi.progress')).log.length)) === Q.log.length, 'iPad: 同じファイルを2回読み込んでも増えない');
// 共有をやめたときは何も出さない
await cA.close();
const [cC, pc] = await device('cancel', devices['iPad (gen 7)'], 'cancel');
await pc.goto(U + '#review', { waitUntil: 'networkidle' }); await wait(pc);
await pc.click('#rvShare'); await wait(pc, 300);
ok(!(await pc.textContent('body')).includes('共有できませんでした'), '共有をやめたときはエラーを出さない');
await cC.close();
// 共有できないブラウザ（PC など）ではボタンを出さない
const [cD, desk] = await device('desk', { viewport: { width: 1280, height: 900 } }, null);
await desk.goto(U + '#review', { waitUntil: 'networkidle' }); await wait(desk);
ok(!(await desk.isVisible('#rvShare')) && await desk.isVisible('#rvExport'), 'PC: 共有できないときはボタンを出さず、書き出しはそのまま');
ok((await phone.evaluate(() => document.documentElement.scrollWidth)) <= 390, 'スマホ: 横にはみ出さない');
await phone.screenshot({ path: `${out}/share-phone.png`, fullPage: true });
await cD.close(); await cB.close();
console.log(errs.join('\n') || 'no errors');
await b.close();
