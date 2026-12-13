// 空欄のあとに字が続く答え（【ローマ】条約）をタップしたとき、続く字を付けた語の概要を出すか（本物の用語集で）
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [book, U = 'http://127.0.0.1:8765/', out = '.'] = process.argv.slice(2);
const b = await chromium.launch();
const errs = [];
const ok = (c, m) => { console.log(c ? 'OK ' : 'NG ', m); if (!c) process.exitCode = 1; };
const wait = (pg, ms = 400) => pg.waitForTimeout(ms);
const sheetText = pg => pg.$eval('.sheet', x => x.innerText.replace(/\s+/g, ' ')).catch(() => '');
for (const [name, vp] of [['desk', { width: 1280, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
  const ctx = await b.newContext({ viewport: vp, isMobile: name === 'phone', hasTouch: name === 'phone' });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errs.push(`${name}: ${e.message}`));
  await pg.goto(U + '#settings', { waitUntil: 'networkidle' });
  await pg.setInputFiles('#stIchFile', book); await wait(pg, 1000);
  const tap = async id => {
    await pg.evaluate(id => localStorage.setItem('yokogushi.quizSession', JSON.stringify({ v: 1, t: Date.now(), opts: { title: 'テスト' }, specs: [{ mode: 'ichimon', id }], i: 0, results: [], cur: null })), id);
    await pg.goto(U + '#timeline', { waitUntil: 'networkidle' });
    await pg.goto(U + '#quiz', { waitUntil: 'networkidle' }); await wait(pg);
    await pg.click('#qzKnown'); await wait(pg, 300);
    await pg.click('.ich-text .blank[data-b="0"]'); await wait(pg, 900);
    const r = { t: await sheetText(pg), h: await pg.$eval('.sheet h2', x => x.textContent).catch(() => ''), note: await pg.$eval('.sheet .wd-note', x => x.textContent).catch(() => '') };
    return r;
  };
  let r = await tap('f-01');
  ok(r.h === 'ローマ条約', `${name}: 【ローマ】条約の見出しは「ローマ条約」（${r.h}）`);
  ok(r.t.includes('1957年、フランス・西ドイツ') && !r.t.includes('ティベル川のほとりにラテン人'), `${name}: ローマ条約の概要を出し、ローマの概要は出さない`);
  ok(!r.note, `${name}: ローマ条約には注意書きを出さない`);
  await pg.screenshot({ path: `${out}/fullword-${name}-rome-treaty.png` });
  const close = async () => { await pg.click('.sheet .close'); await wait(pg, 300); };
  await close();
  r = await tap('f-02');
  ok(!r.t.includes('1957年、フランス・西ドイツ'), `${name}: 答えだけの【ローマ】にはローマ条約の概要を出さない`);
  ok(!r.note, `${name}: 答えだけの語には注意書きを出さない`);
  await close();
  r = await tap('f-03');
  ok(['カーター', 'カーター大統領'].includes(r.h) && r.t.includes('人権外交'), `${name}: 【カーター】大統領はカーターの概要（${r.h}）`);
  ok(!r.note, `${name}: 「大統領」のような付け足しには注意書きを出さない`);
  await close();
  r = await tap('f-04');
  ok(['パリ', 'パリ万博'].includes(r.h), `${name}: 【パリ】万博の見出し（${r.h}）`);
  ok(r.note.includes('「パリ万博」の概要はまだアプリに入っていないので、「パリ」の概要を出しています'), `${name}: 続く字を付けた語の概要がないときは注意書き（${r.note}）`);
  await pg.screenshot({ path: `${out}/fullword-${name}-note.png` });
  await ctx.close();
}
ok(!errs.length, `ページのエラーなし ${errs.join(' / ')}`);
await b.close();
