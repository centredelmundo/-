// 復習の「最近まちがえた問題」「★ 苦手に追加した問題」：たたむ・タップで問題へ・並べ替え
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [book, U = 'http://127.0.0.1:8765/', out = '.'] = process.argv.slice(2);
const b = await chromium.launch();
const errs = [];
const ok = (c, m) => { console.log(c ? 'OK ' : 'NG ', m); if (!c) process.exitCode = 1; };
const wait = (pg, ms = 300) => pg.waitForTimeout(ms);

for (const [name, vp, scheme] of [['desk', { width: 1280, height: 900 }, 'light'], ['phone', { width: 390, height: 844 }, 'dark']]) {
  const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 2, isMobile: name === 'phone', hasTouch: name === 'phone', colorScheme: scheme });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errs.push(`${name}: ${e.message}`));
  const text = s => pg.$$eval(s, xs => xs.map(x => x.textContent.replace(/\s+/g, ' ').trim()));
  // 一覧に出ている問題の番号（テスト王国5 → 5。ほかの形式の問題は E）
  const nums = async id => (await text(`#${id}List .q-open`)).map(t => t.match(/テスト王国(\d+)/)?.[1] ?? 'E').join(' ');
  const order = async (id, label) => { await pg.selectOption(`#${id}Order`, { label }); await wait(pg, 120); };
  const review = async () => { await pg.goto(U + '#timeline', { waitUntil: 'networkidle' }); await pg.goto(U + '#review', { waitUntil: 'networkidle' }); await wait(pg); };

  await pg.goto(U + '#settings', { waitUntil: 'networkidle' });
  await review();
  ok((await pg.textContent('#rvRecentList')).includes('まだありません') && (await pg.textContent('#rvStarsList')).includes('年表のカードやクイズから') && await pg.isHidden('#rvRecentBar') && await pg.isHidden('#rvStarsBar'), `${name}: 何もないときの案内`);
  await pg.goto(U + '#settings', { waitUntil: 'networkidle' });
  await pg.setInputFiles('#stIchFile', book); await wait(pg, 1000);
  // t-番号：年 -500+30(n-1)、地域は6つの順ぐり、★は (n-1)%4。まちがえた回数は 2→1回・5→3回・20→2回・ヨコ記述→1回（この順にまちがえた）
  await pg.evaluate(() => {
    const P = JSON.parse(localStorage.getItem('yokogushi.progress') || '{}'), t0 = Date.now() - 86400e3;
    const y = n => -500 + 30 * (n - 1);
    P.v = 1; P.log = []; P.items = {}; P.stars = {}; P.days = []; P.extra = []; P.recall = {};
    let k = 0;
    const miss = (key, spec, title, yy, times, regions = []) => {
      for (let i = 0; i < times; i++) P.log.push({ t: t0 + 1000 * k++, k: key, ok: false, y: yy, r: regions, m: spec.mode });
      P.items[key] = { key, spec, title, y: yy, regions, box: 0, due: t0 + 9e9, lapses: times, last: t0 };
    };
    for (const [n, c] of [[2, 1], [5, 3], [20, 2]]) miss(`ichimon:t-${String(n).padStart(3, '0')}`, { mode: 'ichimon', id: `t-${String(n).padStart(3, '0')}` }, `一問一答：テスト王国${n}`, y(n), c);
    miss('cross:1200:5:cn', { mode: 'cross', y: 1200, w: 5, g: ['cn'] }, '1200年ごろの中国', 1200, 1, ['cn']);
    P.stars['ichimon:t-005'] = { spec: { mode: 'ichimon', id: 't-005' }, title: '一問一答：テスト王国5', t: t0 };
    P.stars['ichimon:t-020'] = { spec: { mode: 'ichimon', id: 't-020' }, title: '一問一答：テスト王国20', t: t0 + 1 };
    localStorage.setItem('yokogushi.progress', JSON.stringify(P));
  });
  await pg.reload({ waitUntil: 'networkidle' });
  await review();
  // これまでの並びがはじめの並び
  ok((await nums('rvRecent')) === 'E 20 5 2' && (await nums('rvStars')) === '20 5', `${name}: はじめは新しい順（${await nums('rvRecent')}／${await nums('rvStars')}）`);
  ok((await pg.textContent('#rvRecentSum')) === '4問' && (await pg.textContent('#rvStarsSum')) === '2問', `${name}: 見出しに問題の数`);
  // 並べ替え
  for (const [label, want] of [['年代の古い順', '2 5 20 E'], ['年代の新しい順', 'E 20 5 2'], ['まちがえた回数の多い順', '5 20 2 E'], ['まちがえた回数の少ない順', '2 E 20 5'], ['★の多い順', '20 2 5 E'], ['★の少ない順', '5 2 20 E']]) {
    await order('rvRecent', label);
    ok((await nums('rvRecent')) === want, `${name}: ${label}（${await nums('rvRecent')}）`);
  }
  await order('rvRecent', '地域の順');
  const regs = await text('#rvRecentList .td-meta span:first-child');
  ok((await nums('rvRecent')) === 'E 2 5 20' && regs[0] === '中国' && regs.slice(1).every(r => r === 'ヨーロッパ'), `${name}: 地域の順（苦手マップと同じ順：${regs.join(' ')}）`);
  await order('rvStars', 'まちがえた回数の多い順');
  ok((await nums('rvStars')) === '5 20' && (await nums('rvRecent')).length > 0, `${name}: 苦手の並びは別にえらべる`);
  await pg.selectOption('#rvRecentCount', '30'); await wait(pg, 120);
  ok((await pg.evaluate(() => document.documentElement.scrollWidth)) <= vp.width, `${name}: 横にはみ出さない`);
  await pg.$eval('#rvLists', x => x.scrollIntoView());
  await pg.screenshot({ path: `${out}/lists-${name}.png` });
  // たたむ（覚えている）
  await pg.click('#rvRecent > summary'); await wait(pg, 150);
  ok(await pg.isHidden('#rvRecentList') && await pg.isVisible('#rvStarsList'), `${name}: 片方だけたためる`);
  await pg.reload({ waitUntil: 'networkidle' }); await wait(pg);
  ok(await pg.isHidden('#rvRecentList') && await pg.isVisible('#rvStarsList'), `${name}: 開きなおしてもたたんだまま`);
  await pg.click('#rvRecent > summary'); await wait(pg, 150);
  const sel = s => pg.$eval(s, x => x.selectedOptions[0].textContent);
  ok((await sel('#rvRecentOrder')) === '地域の順' && (await sel('#rvStarsOrder')) === 'まちがえた回数の多い順' && (await sel('#rvRecentCount')) === '最近の30問', `${name}: 並びと出す数を覚えている`);
  // タップで問題へ
  await pg.click('#rvStarsList li:has-text("テスト王国5") .td-meta'); await wait(pg);
  ok(await pg.isVisible('.sheet .ich-full') && (await pg.textContent('.sheet h2')).includes('テスト王国5'), `${name}: 苦手の行をタップで一問一答`);
  await pg.click('.sheet .close'); await wait(pg, 150);
  await pg.click('#rvRecentList li:has-text("1200年ごろの中国")'); await wait(pg);
  ok((await pg.textContent('.sheet h2')).includes('1200年ごろの中国') && await pg.isVisible('.sheet [data-act="quiz"]'), `${name}: ほかの形式の問題は名前と「この問題を解く」`);
  await pg.click('.sheet .close'); await wait(pg, 150);
  // 外す：シートは開かず、一覧から消える
  await pg.click('#rvStarsList li:has-text("テスト王国20") [data-unstar]'); await wait(pg);
  ok((await nums('rvStars')) === '5' && !(await pg.$('.sheet')), `${name}: 「外す」は今までどおり`);
  await pg.click('#rvRecentList li:has-text("1200年ごろの中国")'); await wait(pg);
  await pg.click('.sheet [data-act="quiz"]'); await wait(pg);
  ok(pg.url().includes('#quiz') && (await pg.textContent('#view')).includes('1200年'), `${name}: ほかの形式の問題を解く`);
  await review();
  await pg.click('#rvRecentList li:has-text("テスト王国2") .q-open >> nth=0'); await wait(pg);
  await pg.click('.sheet [data-act="quiz"]'); await wait(pg);
  ok(pg.url().includes('#quiz') && (await pg.textContent('#view')).includes('年ごろ'), `${name}: 一問一答のシートから解く`);
  // 「苦手問題も含める」（第33版）：3回以上は t-005 だけ。苦手は t-005（前4世紀・★なし）、t-009（前3世紀・★なし・まちがえていない）、t-040（7世紀・★3・復習の記録がない）
  await pg.evaluate(() => {
    const P = JSON.parse(localStorage.getItem('yokogushi.progress')), t = Date.now() - 3600e3, sp = id => ({ mode: 'ichimon', id });
    P.stars = { 'ichimon:t-005': { spec: sp('t-005'), title: '一問一答：テスト王国5', t }, 'ichimon:t-009': { spec: sp('t-009'), title: '一問一答：テスト王国9', t }, 'ichimon:t-040': { spec: sp('t-040'), title: '一問一答：テスト王国40', t } };
    P.items['ichimon:t-009'] = { key: 'ichimon:t-009', spec: sp('t-009'), title: '一問一答：テスト王国9', y: -260, regions: [], box: 0, due: t, lapses: 0, last: t };
    localStorage.setItem('yokogushi.progress', JSON.stringify(P)); localStorage.removeItem('yokogushi.quizSession');
  });
  await pg.reload({ waitUntil: 'networkidle' }); await review();
  const info = () => pg.textContent('#rvMissInfo'), go = () => pg.textContent('#rvMissGo'), weakOn = () => pg.$eval('#rvMissWeak', x => x.getAttribute('aria-pressed') === 'true' && x.classList.contains('on'));
  await pg.fill('#rvMissN', '3'); await wait(pg, 150);
  ok(!(await weakOn()) && (await info()).startsWith('3回以上まちがえた問題：1問（') && (await go()) === 'とく（1問）' && (await pg.textContent('#rvMissWeakNote')).includes('3問'), `${name}: はじめは苦手問題を含めない（${await pg.textContent('#rvMissWeakNote')}）`);
  await pg.click('#rvMissWeak'); await wait(pg, 150);
  ok(await weakOn() && (await info()).includes('1問、ほかに苦手問題：2問、合わせて3問') && (await go()) === 'とく（3問）', `${name}: 苦手問題も含める（${await info()}）`);
  if (!(await pg.isVisible('#rvMissFrom'))) await pg.click('#rvMiss details[data-fold="range"] summary');
  await pg.click('#rvMissCents [data-cent="-3"]'); await wait(pg, 150);
  ok((await info()).includes('0問、ほかに苦手問題：1問') && (await go()) === 'とく（1問）', `${name}: 時代のしぼりこみは苦手問題にもかかる（前3世紀：${await go()}）`);
  await pg.click('#rvMissCents [data-all]'); await wait(pg, 150);
  if (!(await pg.isVisible('#rvMissStars'))) await pg.click('#rvMiss details[data-fold="stars"] summary');
  await pg.click('#rvMissStars [data-st="3"]'); await wait(pg, 150);
  ok((await go()) === 'とく（1問）', `${name}: 一問一答の★も苦手問題にかかる（★★★：${await go()}）`);
  await pg.click('#rvMissStars [data-st="3"]'); await wait(pg, 150);
  await pg.reload({ waitUntil: 'networkidle' }); await wait(pg);
  ok(await weakOn() && (await go()) === 'とく（3問）', `${name}: 押したままを覚えている`);
  ok((await pg.evaluate(() => document.documentElement.scrollWidth)) <= vp.width, `${name}: ボタンを足しても横にはみ出さない`);
  await pg.$eval('#rvMiss', x => x.scrollIntoView()); await pg.screenshot({ path: `${out}/weak-${name}.png` });
  await pg.click('#rvMissGo'); await wait(pg, 500);
  const specs = await pg.evaluate(() => JSON.parse(localStorage.getItem('yokogushi.quizSession')).specs.map(s => s.id));
  ok([...specs].sort().join(' ') === 't-005 t-009 t-040' && (await pg.textContent('.page')).includes('3回以上まちがえた問題＋苦手問題'), `${name}: 苦手問題もいっしょに出る。同じ問題は1回だけ（${specs.join(' ')}）`);
  // 解いている画面に、まちがえた回数と苦手の印
  const rec = async () => (await pg.textContent('#qzRecord')).replace(/\s+/g, ' ').trim(), seen = {};
  for (let i = 0; i < 3; i++) {
    const id = specs[i], before = await rec();
    if (i === 0) await pg.screenshot({ path: `${out}/record-${name}.png` });
    await pg.click('#qzSkip'); await wait(pg, 150);
    seen[id] = [before, await rec()];
    if (i === 0) {
      await pg.reload({ waitUntil: 'networkidle' }); await wait(pg);
      ok((await rec()) === seen[id][1], `${name}: 再開しても同じ回数（${await rec()}）`);
      await pg.click('#qzFlip'); await wait(pg, 150);
      ok((await rec()) === before, `${name}: 正解に変えると回数が戻る（${await rec()}）`);
      await pg.click('#qzFlip'); await wait(pg, 150);
    }
    await pg.click('#qzNext'); await wait(pg, 200);
  }
  ok(seen['t-005'].join('/') === 'これまでのまちがい 3回苦手/これまでのまちがい 4回苦手' && seen['t-009'].join('/') === 'これまでのまちがい 0回苦手/これまでのまちがい 1回苦手', `${name}: 解いている画面に回数と苦手の印（${JSON.stringify(seen)}）`);
  // 苦手でない問題は印なし。「苦手に追加」で印が出る
  await review();
  await pg.click('#rvRecentList li:has-text("テスト王国20") .q-open'); await wait(pg);
  await pg.click('.sheet [data-act="quiz"]'); await wait(pg);
  ok((await rec()) === 'これまでのまちがい 2回', `${name}: 苦手でない問題は回数だけ（${await rec()}）`);
  await pg.click('#qzKnown'); await wait(pg, 150);
  ok((await rec()) === 'これまでのまちがい 2回', `${name}: 正解なら回数はそのまま`);
  await pg.click('#qzStar'); await wait(pg, 150);
  ok((await rec()) === 'これまでのまちがい 2回苦手', `${name}: 苦手に追加すると印が出る`);
  await ctx.close();
}
ok(!errs.length, `エラーなし ${errs.join(' / ')}`);
await b.close();
