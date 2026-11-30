// 復習の画面：期限の来た問題、苦手マップ、学習記録の書き出し
import { $, $$, esc, fmtYear, download, toast, today, centuryOf, centuryText, shuffle } from '../core/util.js';
import { load, save } from '../core/store.js';
import { getProgress, stats, heatmap, recentMistakes, forget, unstar, exportAll, importAll, clearCandidates, missedItems, missCounts } from '../core/progress.js';
import { dueItems, LEARNED } from '../core/srs.js';
import { build, makeSession } from '../core/quizgen.js';
import { startWith } from './quiz.js';

export function render(app, el) {
  const db = app.db, P = getProgress(), st = stats();
  const due = dueItems(P.items);
  const [a, b] = db.range;
  const cents = []; for (let c = centuryOf(a); c <= centuryOf(b); c++) cents.push(c);
  const groups = db.groups.filter(g => !g.optional);
  const hm = heatmap(groups, cents);
  const lvl = c => (!c.n ? 0 : c.ok / c.n >= 0.85 ? 1 : c.ok / c.n >= 0.65 ? 2 : c.ok / c.n >= 0.4 ? 3 : 4);
  const stars = Object.entries(P.stars).sort((x, y) => y[1].t - x[1].t);
  const mistakes = recentMistakes(12);
  const upcoming = Object.values(P.items).filter(x => x.due != null && x.due > Date.now()).sort((x, y) => x.due - y.due).slice(0, 5);
  el.innerHTML = `
  <div class="page">
    <h1 class="page-title">復習 <small>学習記録はこの端末のブラウザに保存されます</small></h1>
    <div class="due">
      <div><small>今日の復習</small><div><b>${due.length}</b> <small>問</small></div><small>${upcoming.length ? `次は ${new Date(upcoming[0].due).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} から` : ''}</small></div>
      <div class="q-actions"><button class="btn" type="button" id="rvStart" ${due.length ? '' : 'disabled'}>復習をはじめる</button></div>
    </div>
    ${missPanel(app, cents)}
    <div class="stat-row">
      <div class="stat"><b>${st.streak}</b><span>日連続</span></div>
      <div class="stat"><b>${st.accuracy == null ? '—' : st.accuracy + '%'}</b><span>正答率（30日・${st.recentCount}問）</span></div>
      <div class="stat"><b>${st.reviewing}</b><span>復習中の問題</span></div>
      <div class="stat"><b>${st.learned}</b><span>覚えた問題</span></div>
    </div>
    <div class="two-col">
      <div class="panel stack">
        <div class="sec-title"><span>苦手マップ（地域×世紀の正答率）</span></div>
        <div class="heat" style="--n:${cents.length}">
          <span class="h hc">世紀</span>${cents.map((c, i) => `<span class="h${i % 2 ? ' odd' : ''}" title="${centuryText(c)}">${c > 0 ? c : `前${-c}`}</span>`).join('')}
          ${hm.map(row => `<span class="r">${esc(row.group.name)}</span>${row.cells.map(c => `<button type="button" class="l${lvl(c)}" data-g="${row.group.id}" data-c="${c.c}" title="${esc(row.group.name)}・${centuryText(c.c)}：${c.n ? `${c.ok}/${c.n}問正解` : '未学習'}">${c.n ? Math.round(c.ok / c.n * 100) : ''}</button>`).join('')}`).join('')}
        </div>
        <div class="heat-key">得意 <i class="l1"></i><i class="l2"></i><i class="l3"></i><i class="l4"></i> 苦手 ・ <i class="l0"></i> 未学習 ・ マスを押すとその地域・世紀だけで練習</div>
      </div>
      <div class="stack">
        <div class="sec-title"><span>最近まちがえた問題</span></div>
        <ul class="list">${mistakes.map(m => `<li><span class="y">${m.y != null ? fmtYear(m.y) : ''}</span><span>${esc(m.title)}</span><span class="x">×${m.misses}</span></li>`).join('') || '<li><span></span><span class="muted small">まだありません</span><span></span></li>'}</ul>
        <div class="sec-title"><span>★ 苦手に追加した問題</span></div>
        <ul class="list">${stars.map(([k, s]) => `<li><span class="y">${P.items[k]?.y != null ? fmtYear(P.items[k].y) : ''}</span><span>${esc(s.title)}</span><button class="btn small ghost" type="button" data-unstar="${esc(k)}">外す</button></li>`).join('') || '<li><span></span><span class="muted small">年表のカードやクイズから追加できます</span><span></span></li>'}</ul>
      </div>
    </div>
    ${P.extra.length ? `<div class="panel stack"><div class="sec-title"><span>データに足す候補（自分で正解にした答え）</span><button class="btn small ghost" type="button" id="rvClearCand">消す</button></div>
      <ul class="list">${P.extra.slice(0, 30).map(x => `<li><span class="y">${x.y != null ? fmtYear(x.y) : ''}</span><span>${esc(x.text)} <span class="small muted">— ${esc(x.q)}</span></span><span></span></li>`).join('')}</ul>
      <p class="small muted">データにない語でも正解だったものです。必要なら events のJSONに出来事として足すか、answers（別の言い方）に加えてください。</p></div>` : ''}
    <div class="panel stack">
      <div class="sec-title"><span>学習記録の書き出し・読み込み</span></div>
      <p class="small">PCとスマホでは記録が別々です。片方で「書き出す」→ もう片方で「読み込む」と、記録を合わせられます。ブラウザのデータを消すと記録も消えるので、ときどき書き出して控えを取ってください。</p>
      <div class="q-actions">
        <button class="btn" type="button" id="rvExport">ファイルに書き出す</button>
        <button class="btn" type="button" id="rvCopy">文字としてコピー</button>
        <label class="btn" for="rvFile">ファイルを読み込む</label><input type="file" id="rvFile" accept="application/json,.json" hidden>
        <button class="btn" type="button" id="rvPasteBtn">貼り付けて読み込む</button>
      </div>
      <div id="rvPaste" hidden class="stack"><textarea id="rvPasteText" placeholder="書き出した文字をここに貼り付け"></textarea><div><button class="btn primary" type="button" id="rvPasteGo">読み込む</button></div></div>
    </div>
  </div>`;
  const root = el.firstElementChild;
  wireMiss(app, root);
  $('#rvStart', root).addEventListener('click', () => {
    const qs = dueItems(getProgress().items).slice(0, 30).map(it => build(db, it.spec)).filter(Boolean);
    if (!qs.length) { toast('復習できる問題がありません（データが変わった可能性があります）'); return; }
    startWith(app, qs, { title: '復習' });
  });
  root.addEventListener('click', e => {
    const cell = e.target.closest('[data-g][data-c]');
    if (cell) {
      const g = db.groupById(cell.dataset.g), c = Number(cell.dataset.c);
      const from = c > 0 ? (c - 1) * 100 + 1 : c * 100, to = c > 0 ? c * 100 : (c + 1) * 100 - 1;
      const opt = { ...app.settings.quiz, culture: app.settings.culture, groups: [g.id], from: Math.max(from, db.range[0]), to: Math.min(to, db.range[1]), count: 10, window: 5 };
      const qs = makeSession(db, opt);
      if (!qs.length) { toast('この地域・世紀ではまだ問題を作れません'); return; }
      startWith(app, qs, { title: `${g.name}・${centuryText(c)}`, again: opt });
    }
    const un = e.target.closest('[data-unstar]');
    if (un) { unstar(un.dataset.unstar); render(app, el); }
  });
  $('#rvClearCand', root)?.addEventListener('click', () => { clearCandidates(); render(app, el); });
  $('#rvExport', root).addEventListener('click', () => { download(`yokogushi-record-${today()}.json`, exportAll()); toast('学習記録を書き出しました'); });
  $('#rvCopy', root).addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(exportAll()); toast('コピーしました。もう一方の端末で「貼り付けて読み込む」を使ってください'); }
    catch { toast('コピーできませんでした。ファイルに書き出してください'); }
  });
  const doImport = text => {
    try { const r = importAll(text); toast(`読み込みました（問題 ${r.items}件・解答 ${r.log}件）`); app.reloadSettings(); render(app, el); }
    catch (err) { toast(err.message.includes('JSON') ? '読み込めませんでした（形式がちがいます）' : err.message); }
  };
  $('#rvFile', root).addEventListener('change', async e => { const f = e.target.files[0]; if (f) doImport(await f.text()); });
  $('#rvPasteBtn', root).addEventListener('click', () => { $('#rvPaste', root).hidden = false; $('#rvPasteText', root).focus(); });
  $('#rvPasteGo', root).addEventListener('click', () => doImport($('#rvPasteText', root).value));
}

// ---- まちがえた回数でとく
const MISS_DEFAULT = { n: 2, exact: false, from: null, to: null, groups: [], stars: [], count: 20 };
const missSettings = app => ({ ...MISS_DEFAULT, ...(app.settings.missQuiz || {}) });

/** 「○回まちがえた問題をとく」のパネル。下の時代・地域・一問一答の★は閉じておける（開いたかどうかは覚えておく） */
function missPanel(app, cents) {
  const db = app.db, m = missSettings(app), [a, b] = db.range, fold = load('missFold', {}) || {};
  const ich = db.ichimon, hasStars = !!ich?.items.some(it => it.stars != null);
  const chosen = new Set(m.groups), st = new Set(m.stars.map(Number));
  const range = (c => [Math.max(c > 0 ? (c - 1) * 100 : c * 100, a), Math.min(c > 0 ? c * 100 - 1 : (c + 1) * 100 - 1, b)]);
  return `
    <div class="panel stack miss" id="rvMiss">
      <div class="miss-row">
        <input type="number" id="rvMissN" min="1" max="99" value="${m.n}" inputmode="numeric" aria-label="まちがえた回数">
        <span>回</span>
        <div class="seg" id="rvMissMode" role="group" aria-label="回数の数え方"><button type="button" data-v="atleast" class="${m.exact ? '' : 'on'}">以上</button><button type="button" data-v="exact" class="${m.exact ? 'on' : ''}">ちょうど</button></div>
        <span class="miss-label">まちがえた問題をとく</span>
        <button class="btn primary" type="button" id="rvMissGo">とく</button>
      </div>
      <p class="small muted" id="rvMissInfo"></p>
      <details class="field fold" data-fold="range"${fold.range ? ' open' : ''}><summary><span class="label">時代</span><span class="fold-sum" id="rvMissSumRange"></span></summary>
        <div class="chips" id="rvMissCents"><button type="button" class="chip" data-from="${a}" data-to="${b}">全範囲</button>${cents.map(c => { const [x, y] = range(c); return `<button type="button" class="chip" data-from="${x}" data-to="${y}">${centuryText(c)}</button>`; }).join('')}</div>
        <div class="row"><input type="number" id="rvMissFrom" min="${a}" max="${b}" value="${m.from ?? a}" style="width:7em" aria-label="開始年"> 〜 <input type="number" id="rvMissTo" min="${a}" max="${b}" value="${m.to ?? b}" style="width:7em" aria-label="終了年"> 年</div>
        <p class="small muted">全範囲のときは、範囲より古い一問一答の問題（古代オリエントなど）や年のわからない問題も出します。</p>
      </details>
      <details class="field fold" data-fold="groups"${fold.groups ? ' open' : ''}><summary><span class="label">地域</span><span class="fold-sum" id="rvMissSumGroups"></span></summary>
        <div class="chips" id="rvMissGroups">${db.groups.map(g => `<button type="button" class="chip${chosen.has(g.id) ? ' on' : ''}" data-g="${g.id}">${esc(g.name)}</button>`).join('')}</div>
        <p class="small muted">選ばなければすべての地域から出します。</p>
      </details>
      ${hasStars ? `<details class="field fold" data-fold="stars"${fold.stars ? ' open' : ''}><summary><span class="label">一問一答の★</span><span class="fold-sum" id="rvMissSumStars"></span></summary>
        <div class="chips" id="rvMissStars">${[3, 2, 1, 0].map(n => `<button type="button" class="chip${st.has(n) ? ' on' : ''}" data-st="${n}">${n ? '★'.repeat(n) : '★なし'}</button>`).join('')}</div>
        <p class="small muted">★は一問一答の問題だけにかかります（ほかの形式の問題は★に関係なく出ます）。選ばなければすべて。</p>
      </details>` : ''}
      <div class="field"><span class="label">問題数</span><div class="seg" id="rvMissCount">${[10, 20, 30, 0].map(n => `<button type="button" data-v="${n}" class="${m.count === n ? 'on' : ''}">${n ? `${n}問` : 'すべて'}</button>`).join('')}</div></div>
    </div>`;
}

function wireMiss(app, root) {
  const db = app.db, box = $('#rvMiss', root);
  if (!box) return;
  const [a, b] = db.range;
  const read = () => {
    const n = Math.max(1, Math.min(99, Math.round(Number($('#rvMissN', box).value) || 1)));
    const from = Number($('#rvMissFrom', box).value), to = Number($('#rvMissTo', box).value);
    return {
      n, exact: $('#rvMissMode .on', box)?.dataset.v === 'exact',
      from: Number.isFinite(from) && from > a ? from : null, to: Number.isFinite(to) && to < b ? to : null,
      groups: $$('#rvMissGroups .chip.on', box).map(x => x.dataset.g),
      stars: $$('#rvMissStars .chip.on', box).map(x => Number(x.dataset.st)),
      count: Number($('#rvMissCount .on', box)?.dataset.v ?? 20)
    };
  };
  const list = m => missedItems(getProgress().items, {
    n: m.n, exact: m.exact, from: m.from, to: m.to,
    regions: m.groups.length ? new Set(db.groups.filter(g => m.groups.includes(g.id)).flatMap(g => g.regions)) : null,
    stars: m.stars.length ? new Set(m.stars) : null,
    starOf: it => db.ichimon?.byId.get(it.spec?.id)?.stars ?? null
  }).filter(it => build(db, it.spec));
  const refresh = () => {
    const m = read(), hits = list(m), take = m.count ? Math.min(m.count, hits.length) : hits.length;
    const dist = missCounts(getProgress().items);
    $('#rvMissInfo', box).textContent = `${m.n}回${m.exact ? 'ちょうど' : '以上'}まちがえた問題：${hits.length}問${dist.length ? `（まちがえた回数ごと：${dist.slice(0, 6).map(([k, v]) => `${k}回 ${v}問`).join('・')}${dist.length > 6 ? '・…' : ''}）` : '（まだまちがえた問題はありません）'}`;
    const go = $('#rvMissGo', box);
    go.textContent = take ? `とく（${take}問）` : 'とく';
    go.disabled = !take;
    const sum = (id, t) => { const x = $(id, box); if (x) x.textContent = t; };
    sum('#rvMissSumRange', m.from == null && m.to == null ? '全範囲' : `${fmtYear(m.from ?? a)}〜${fmtYear(m.to ?? b)}年`);
    sum('#rvMissSumGroups', m.groups.length ? db.groups.filter(g => m.groups.includes(g.id)).map(g => g.name).join('・') : 'すべて');
    sum('#rvMissSumStars', m.stars.length ? [...m.stars].sort((x, y) => y - x).map(n => (n ? '★'.repeat(n) : '★なし')).join('/') : 'すべて');
    app.settings.missQuiz = m; app.saveSettings();
  };
  box.addEventListener('input', e => { if (e.target.matches('input[type="number"]')) refresh(); });
  box.addEventListener('change', refresh);
  box.addEventListener('click', e => {
    const c = e.target.closest('#rvMissCents .chip');
    if (c) { $('#rvMissFrom', box).value = c.dataset.from; $('#rvMissTo', box).value = c.dataset.to; refresh(); return; }
    const chip = e.target.closest('#rvMissGroups .chip, #rvMissStars .chip');
    if (chip) { chip.classList.toggle('on'); refresh(); return; }
    const sg = e.target.closest('#rvMissMode button, #rvMissCount button');
    if (sg) { $$('button', sg.parentElement).forEach(x => x.classList.toggle('on', x === sg)); refresh(); }
  });
  const fold = load('missFold', {}) || {};
  $$('details.fold', box).forEach(d => d.addEventListener('toggle', () => { fold[d.dataset.fold] = d.open; save('missFold', fold); }));
  $('#rvMissGo', box).addEventListener('click', () => {
    const m = read(), hits = list(m);
    const qs = shuffle(hits).slice(0, m.count || hits.length).map(it => build(db, it.spec)).filter(Boolean);
    if (!qs.length) { toast('この条件に合う、まちがえた問題がありません'); return; }
    startWith(app, qs, { title: `${m.n}回${m.exact ? 'ちょうど' : '以上'}まちがえた問題` });
  });
  refresh();
}

export function destroy() {}
export { forget, LEARNED };
