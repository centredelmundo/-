// ブラウザで画面を一通り動かして確かめる（作業のあとの確認用）
//   node tools/e2e/run.mjs                 … ローカルで（このリポジトリを 127.0.0.1:8765 で配る）
//   node tools/e2e/run.mjs --url https://centredelmundo.github.io/-/   … 公開版で
//   node tools/e2e/run.mjs smoke fullword  … 名前を並べると、その確認だけ
// 使う一問一答は作った文だけ（makefake.mjs と fixtures/）。本の内容は使わない。
// 画面写真などは OS の一時フォルダに書き出し、最後に場所を表示する。
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const args = process.argv.slice(2);
const ui = args.indexOf('--url');
const live = ui >= 0 ? args[ui + 1] : null;
const only = args.filter((a, i) => a !== '--url' && (ui < 0 || i !== ui + 1)); // --url がないときに最初の名前を落とさない
const PORT = 8765;
const U = live ?? `http://127.0.0.1:${PORT}/`;
const out = mkdtempSync(join(tmpdir(), 'yokogushi-e2e-'));
const fake = join(out, 'fake-ichimon.json');
const full = join(here, 'fixtures', 'full-ichimon.json');
const pagesBook = join(here, 'fixtures', 'pages-ichimon.json');

const run = (file, argv) => new Promise(res => {
  const p = spawn(process.execPath, [join(here, file), ...argv], { cwd: out });
  let text = '';
  p.stdout.on('data', d => { text += d; });
  p.stderr.on('data', d => { text += d; });
  p.on('close', code => res({ code, text }));
});

const checks = [
  ['smoke', 'smoke.mjs', [fake, U]],          // 各画面がこれまでどおり開くか
  ['known', 'known.mjs', [fake, U]],          // 「分かるからスキップ」
  ['share', 'share.mjs', [fake, U, out]],     // 学習記録の共有
  ['today', 'today.mjs', [fake, U, out]],     // 復習の「今日といた問題」
  ['lists', 'lists.mjs', [fake, U, out]],     // 復習の「最近まちがえた問題」「苦手に追加した問題」
  ['forget', 'forget.mjs', [out, fake, U]],   // 忘却曲線で復習
  ['refit', 'refit.mjs', [U]],                // ホーム画面に追加したときの表示
  ['fullword', 'fullword.mjs', [full, U, out]], // 【ローマ】条約 → ローマ条約の概要
  ['pages', 'pages.mjs', [pagesBook, U, out]], // 人物・出来事のページを1つに・推測の年・用語の検索
].filter(([name]) => !only.length || only.includes(name));

let server = null;
if (!live) {
  server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(U)).ok) break; } catch { /* まだ立ち上がっていない */ }
    await new Promise(r => setTimeout(r, 200));
  }
}

let bad = 0;
try {
  await run('makefake.mjs', [fake]);
  for (const [name, file, argv] of checks) {
    const { code, text } = await run(file, argv);
    const okN = (text.match(/^OK /gm) || []).length;
    const ng = text.split('\n').filter(l => l.startsWith('NG ') || /Error/.test(l));
    if (code || ng.length) bad++;
    console.log(`${code || ng.length ? 'NG' : 'OK'}  ${name.padEnd(9)} OK ${okN} / NG ${ng.length}`);
    for (const l of ng.slice(0, 8)) console.log('      ' + l);
  }
} finally {
  server?.kill();
}
console.log(`\n${bad ? `${bad}件の確認で問題あり` : 'すべて問題なし'}（${live ?? 'ローカル'}）。画面写真など: ${out}`);
process.exitCode = bad ? 1 : 0;
