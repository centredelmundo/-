import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const U = process.argv[2] || 'http://127.0.0.1:8765/';
const b = await chromium.launch(); const errs = [];
const ok = (c, m) => { console.log(c ? 'OK ' : 'NG ', m); if (!c) process.exitCode = 1; };
for (const standalone of [true, false]) {
  const ctx = await b.newContext({ ...devices['iPad (gen 7) landscape'] });
  if (standalone) await ctx.addInitScript(() => { Object.defineProperty(navigator, 'standalone', { get: () => true }); });
  const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(U + '#timeline', { waitUntil: 'networkidle' }); await pg.waitForTimeout(600);
  const base = await pg.getAttribute('meta[name=viewport]', 'content');
  const seen = await pg.evaluate(() => { window.__c = []; new MutationObserver(() => window.__c.push(document.querySelector('meta[name=viewport]').content)).observe(document.querySelector('meta[name=viewport]'), { attributes: true }); return true; });
  await pg.setViewportSize({ width: 810, height: 1080 }); await pg.waitForTimeout(200);
  await pg.setViewportSize({ width: 1080, height: 810 }); await pg.waitForTimeout(700);
  const ch = await pg.evaluate(() => window.__c);
  const w = await pg.evaluate(() => [document.documentElement.clientWidth, document.querySelector('#view').getBoundingClientRect().width]);
  ok(standalone ? ch.length === 2 : ch.length === 0, `standalone=${standalone}: 指定の入れ直し ${ch.length}回`);
  ok(await pg.getAttribute('meta[name=viewport]', 'content') === base, `standalone=${standalone}: 元の指定に戻る`);
  ok(w[0] === 1080 && w[1] >= 1070, `standalone=${standalone}: 横幅いっぱい ${w}`);
  await ctx.close();
}
console.log(errs.join('\n') || 'no errors'); await b.close();
