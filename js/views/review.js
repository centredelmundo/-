// 復習の画面：期限の来た問題、苦手マップ、学習記録の書き出し
import { $, $$, esc, fmtYear, download, toast, today, centuryOf, centuryText, centuriesText, nextCentury, shuffle } from '../core/util.js';
import { load, save } from '../core/store.js';
import { getProgress, stats, heatmap, recentMistakes, forget, unstar, starredRows, exportAll, importAll, clearCandidates, missedItems, missCounts, missCounter, starredItems, recallItems, todayAnswers } from '../core/progress.js';
import { describe, groupsOf, sortRows, LEVELS, facetOptions, filterRows } from '../core/today.js';
import { dueItems, LEARNED, FORGET_STAGES, stageStartDays, stability, idleBefore } from '../core/srs.js';
import { build, makeSession } from '../core/quizgen.js';
import { startWith } from './quiz.js';
import { ichYearHtml, openIchimon, openSheet, closeSheet, yokoPanel } from './common.js';
import { tt } from './terms.js';

// 一覧の年。一問一答の問題は今の問題の年（文に年が書いていなくて推測の年なら、年の下に小さく「推測」）
function yearCell(db, key, y) {
  const it = String(key ?? '').startsWith('ichimon:') ? db.ichimon?.byId.get(key.slice('ichimon:'.length)) : null;
  return it ? ichYearHtml(it) : y != null ? fmtYear(y) : '';
}

/** 一覧の行に、問題の説明・★・地域のまとまりを足す（並べ替えと表示に使う） */
function withDetail(db, row, title) {
  const x = describe(db, row, title), g = groupsOf(db.groups, x.regions);
  return { ...x, groupNames: g.names, groupIdx: g.idx, groupOrder: g.order };
}

export function render(app, el) {
  const db = app.db, P = getProgress(), st = stats();
  const todayRows = todayAnswers().map(r => withDetail(db, r, P.items[r.key]?.title));
  const due = dueItems(P.items);
  const [a, b] = db.range;
  const cents = []; for (let c = centuryOf(a); c <= centuryOf(b); c = nextCentury(c)) cents.push(c); // 前1世紀の次は1世紀（0世紀はない）
  const groups = db.groups.filter(g => !g.optional);
  const hm = heatmap(groups, cents);
  const lvl = c => (!c.n ? 0 : c.ok / c.n >= 0.85 ? 1 : c.ok / c.n >= 0.65 ? 2 : c.ok / c.n >= 0.4 ? 3 : 4);
  const upcoming = Object.values(P.items).filter(x => x.due != null && x.due > Date.now()).sort((x, y) => x.due - y.due).slice(0, 5);
  el.innerHTML = `
  <div class="page">
    <h1 class="page-title">復習 <small>学習記録はこの端末のブラウザに保存されます</small></h1>
    <div class="due">
      <div><small>今日の復習</small><div><b>${due.length}</b> <small>問</small></div><small>${upcoming.length ? `次は ${new Date(upcoming[0].due).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} から` : ''}</small></div>
      <div class="q-actions"><button class="btn" type="button" id="rvStart" ${due.length ? '' : 'disabled'}>復習をはじめる</button></div>
    </div>
    ${missPanel(app, cents)}
    ${forgetPanel(app, cents)}
    <div class="stat-row">
      <button type="button" class="stat stat-today${todayOpen ? ' on' : ''}" id="rvTodayBtn" aria-expanded="${todayOpen}" aria-controls="rvToday"><b>${todayRows.length}</b><span>今日といた問題${todayRows.length ? '（タップで一覧）' : ''}</span></button>
      <div class="stat"><b>${st.streak}</b><span>日連続</span></div>
      <div class="stat"><b>${st.accuracy == null ? '—' : st.accuracy + '%'}</b><span>正答率（30日・${st.recentCount}問）</span></div>
      <div class="stat"><b>${st.reviewing}</b><span>復習中の問題</span></div>
      <div class="stat"><b>${st.learned}</b><span>覚えた問題</span></div>
    </div>
    ${todayPanel(app, todayRows)}
    <div class="two-col">
      <div class="panel stack">
        <div class="sec-title"><span>苦手マップ（地域×世紀の正答率）</span></div>
        <div class="heat" style="--n:${cents.length}">
          <span class="h hc">世紀</span>${cents.map((c, i) => `<span class="h${i % 2 ? ' odd' : ''}" title="${centuryText(c)}">${c > 0 ? c : `前${-c}`}</span>`).join('')}
          ${hm.map(row => `<span class="r">${esc(row.group.name)}</span>${row.cells.map(c => `<button type="button" class="l${lvl(c)}" data-g="${row.group.id}" data-c="${c.c}" title="${esc(row.group.name)}・${centuryText(c.c)}：${c.n ? `${c.ok}/${c.n}問正解` : '未学習'}">${c.n ? Math.round(c.ok / c.n * 100) : ''}</button>`).join('')}`).join('')}
        </div>
        <div class="heat-key">得意 <i class="l1"></i><i class="l2"></i><i class="l3"></i><i class="l4"></i> 苦手 ・ <i class="l0"></i> 未学習 ・ マスを押すとその地域・世紀だけで練習</div>
      </div>
      ${listsPanel(app)}
    </div>
    ${P.extra.length ? `<div class="panel stack"><div class="sec-title"><span>データに足す候補（自分で正解にした答え）</span><button class="btn small ghost" type="button" id="rvClearCand">消す</button></div>
      <ul class="list">${P.extra.slice(0, 30).map(x => `<li><span class="y">${x.y != null ? fmtYear(x.y) : ''}</span><span>${esc(x.text)} <span class="small muted">— ${esc(x.q)}</span></span><span></span></li>`).join('')}</ul>
      <p class="small muted">データにない語でも正解だったものです。必要なら events のJSONに出来事として足すか、answers（別の言い方）に加えてください。</p></div>` : ''}
    <div class="panel stack">
      <div class="sec-title"><span>学習記録の書き出し・読み込み</span></div>
      <p class="small">PCとスマホでは記録が別々です。片方で「書き出す」→ もう片方で「読み込む」と、記録を合わせられます。ブラウザのデータを消すと記録も消えるので、ときどき書き出して控えを取ってください。</p>
      <div class="q-actions">
        <button class="btn primary" type="button" id="rvShare" hidden>共有して送る（AirDrop など）</button>
        <button class="btn" type="button" id="rvExport">ファイルに書き出す</button>
        <button class="btn" type="button" id="rvCopy">文字としてコピー</button>
        <label class="btn" for="rvFile">ファイルを読み込む</label><input type="file" id="rvFile" accept="application/json,.json" hidden>
        <button class="btn" type="button" id="rvPasteBtn">貼り付けて読み込む</button>
      </div>
      <p class="small muted" id="rvShareHelp" hidden>「共有して送る」でAirDropを選ぶと、もう一方の端末に記録のファイルが届きます（「ファイル」アプリに保存）。届いた端末で「ファイルを読み込む」を押してそのファイルを選ぶと、記録が合わさります（上書きではなく、両方で解いた分が残ります）。両方の端末で解いているときは、逆向きにも送ると両方が同じ記録になります。</p>
      <div id="rvPaste" hidden class="stack"><textarea id="rvPasteText" placeholder="書き出した文字をここに貼り付け"></textarea><div><button class="btn primary" type="button" id="rvPasteGo">読み込む</button></div></div>
    </div>
  </div>`;
  const root = el.firstElementChild;
  wireMiss(app, root);
  wireForget(app, root);
  wireToday(app, root, todayRows);
  wireLists(app, root, () => render(app, el));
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
  });
  $('#rvClearCand', root)?.addEventListener('click', () => { clearCandidates(); render(app, el); });
  $('#rvExport', root).addEventListener('click', () => { download(`yokogushi-record-${today()}.json`, exportAll()); toast('学習記録を書き出しました'); });
  // 共有メニュー（iPhone・iPad の AirDrop など）でファイルを送る。ファイルを共有できないブラウザではボタンを出さない
  const recordFile = () => new File([exportAll()], `yokogushi-record-${today()}.json`, { type: 'application/json' });
  let canShareFile = false;
  try { canShareFile = !!navigator.canShare?.({ files: [new File(['{}'], 'x.json', { type: 'application/json' })] }); } catch { canShareFile = false; }
  $('#rvShare', root).hidden = !canShareFile;
  $('#rvShareHelp', root).hidden = !canShareFile;
  $('#rvShare', root).addEventListener('click', async () => {
    try { await navigator.share({ files: [recordFile()], title: 'ヨコ串世界史の学習記録' }); toast('送りました。届いた端末で「ファイルを読み込む」を押してください'); }
    catch (err) { if (err?.name !== 'AbortError') toast('共有できませんでした。「ファイルに書き出す」を使ってください'); }
  });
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

// ---- 最後に解いてからの日数・時代・地域・一問一答の★のしぼりこみ（「まちがえた問題」と「忘却曲線」で共通。閉じておける）
// p：要素の id の頭（rvMiss / rvFg）。m：{ days, from, to, cents, groups, stars }（days は「○日以上解いていない」。null ならしぼらない）
// 時代は「世紀をいくつでもえらぶ（cents）」か「年の範囲を入れる（from / to）」のどちらか。世紀を押すと年の範囲は全範囲にもどり、年を入れると世紀は外れる。
const MAX_DAYS = 999;
function filterFolds(app, cents, p, m, fold, starNote) {
  const db = app.db, [a, b] = db.range;
  const hasStars = !!db.ichimon?.items.some(it => it.stars != null);
  const chosen = new Set(m.groups), st = new Set(m.stars.map(Number)), cs = new Set(m.cents.map(Number));
  const all = !cs.size && m.from == null && m.to == null;
  return `
      <div class="field idle"><label class="idle-row"><input type="number" id="${p}Days" min="1" max="${MAX_DAYS}" value="${m.days ?? ''}" placeholder="—" inputmode="numeric"> <span>日以上解いていない問題だけ</span></label><span class="small muted" id="${p}DaysNote"></span></div>
      <details class="field fold" data-fold="range"${fold.range ? ' open' : ''}><summary><span class="label">時代</span><span class="fold-sum" id="${p}SumRange"></span></summary>
        <div class="chips" id="${p}Cents"><button type="button" class="chip${all ? ' on' : ''}" data-all aria-pressed="${all}">全範囲</button>${cents.map(c => `<button type="button" class="chip${cs.has(c) ? ' on' : ''}" data-cent="${c}" aria-pressed="${cs.has(c)}">${centuryText(c)}</button>`).join('')}</div>
        <div class="row"><input type="number" id="${p}From" min="${a}" max="${b}" value="${m.from ?? a}" style="width:7em" aria-label="開始年"> 〜 <input type="number" id="${p}To" min="${a}" max="${b}" value="${m.to ?? b}" style="width:7em" aria-label="終了年"> 年</div>
        <p class="small muted">世紀はいくつでもえらべます（もう一度押すと外れます）。年を入れると、世紀のえらび方は外れて、その年の範囲から出します。全範囲のときは、範囲より古い一問一答の問題（古代オリエントなど）や年のわからない問題も出します。</p>
      </details>
      <details class="field fold" data-fold="groups"${fold.groups ? ' open' : ''}><summary><span class="label">地域</span><span class="fold-sum" id="${p}SumGroups"></span></summary>
        <div class="chips" id="${p}Groups">${db.groups.map(g => `<button type="button" class="chip${chosen.has(g.id) ? ' on' : ''}" data-g="${g.id}">${esc(g.name)}</button>`).join('')}</div>
        <p class="small muted">選ばなければすべての地域から出します。</p>
      </details>
      ${hasStars ? `<details class="field fold" data-fold="stars"${fold.stars ? ' open' : ''}><summary><span class="label">一問一答の★</span><span class="fold-sum" id="${p}SumStars"></span></summary>
        <div class="chips" id="${p}Stars">${[3, 2, 1, 0].map(n => `<button type="button" class="chip${st.has(n) ? ' on' : ''}" data-st="${n}">${n ? '★'.repeat(n) : '★なし'}</button>`).join('')}</div>
        <p class="small muted">${starNote}</p>
      </details>` : ''}`;
}

/** しぼりこみの今の選び方（全範囲の端なら null = しぼらない） */
function readFilters(box, p, [a, b]) {
  const from = Number($(`#${p}From`, box).value), to = Number($(`#${p}To`, box).value);
  const days = Math.min(MAX_DAYS, Math.floor(Number($(`#${p}Days`, box).value)));
  return {
    days: days >= 1 ? days : null,
    from: Number.isFinite(from) && from > a ? from : null, to: Number.isFinite(to) && to < b ? to : null,
    cents: $$(`#${p}Cents .chip.on[data-cent]`, box).map(x => Number(x.dataset.cent)),
    groups: $$(`#${p}Groups .chip.on`, box).map(x => x.dataset.g),
    stars: $$(`#${p}Stars .chip.on`, box).map(x => Number(x.dataset.st))
  };
}

/**
 * 覚えている時代のえらび方をそろえる。前の版では世紀のボタンが年の範囲を入れていたので、
 * その範囲がちょうど1つの世紀のボタンの範囲なら、その世紀をえらんだことにする
 */
function withCents(db, m) {
  const cents = Array.isArray(m.cents) ? m.cents.map(Number).filter(Boolean) : [];
  if (cents.length || (m.from == null && m.to == null)) return { ...m, cents };
  const [a, b] = db.range, from = m.from ?? a, to = m.to ?? b;
  for (let c = centuryOf(a); c <= centuryOf(b); c = nextCentury(c)) {
    const x = Math.max(c > 0 ? (c - 1) * 100 : c * 100, a), y = Math.min(c > 0 ? c * 100 - 1 : (c + 1) * 100 - 1, b);
    if (x === from && y === to) return { ...m, cents: [c], from: null, to: null };
  }
  return { ...m, cents };
}

/** progress.js の missedItems / recallItems に渡す形 */
const filterOpt = (db, m) => ({
  before: m.days ? idleBefore(m.days) : null,
  from: m.from, to: m.to,
  cents: m.cents?.length ? new Set(m.cents) : null,
  regions: m.groups.length ? new Set(db.groups.filter(g => m.groups.includes(g.id)).flatMap(g => g.regions)) : null,
  stars: m.stars.length ? new Set(m.stars) : null,
  starOf: it => db.ichimon?.byId.get(it.spec?.id)?.stars ?? null
});

/** 閉じているときに見出しの横に出す、今の選び方 */
function showFilterSums(box, p, m, db) {
  const [a, b] = db.range;
  $(`#${p}DaysNote`, box).textContent = !m.days ? '空欄ならしぼりません' : m.days === 1 ? '今日解いた問題は出しません' : `今日から${m.days - 1}日前までに解いた問題は出しません`;
  const sum = (id, t) => { const x = $(`#${p}${id}`, box); if (x) x.textContent = t; };
  sum('SumRange', m.cents.length ? centuriesText(m.cents) : m.from == null && m.to == null ? '全範囲' : `${fmtYear(m.from ?? a)}〜${fmtYear(m.to ?? b)}年`);
  const all = $(`#${p}Cents [data-all]`, box);
  if (all) { const on = !m.cents.length && m.from == null && m.to == null; all.classList.toggle('on', on); all.setAttribute('aria-pressed', on); }
  sum('SumGroups', m.groups.length ? db.groups.filter(g => m.groups.includes(g.id)).map(g => g.name).join('・') : 'すべて');
  sum('SumStars', m.stars.length ? [...m.stars].sort((x, y) => y - x).map(n => (n ? '★'.repeat(n) : '★なし')).join('/') : 'すべて');
}

/** 年の範囲を全範囲にもどす */
function resetYears(box, p) {
  const f = $(`#${p}From`, box), t = $(`#${p}To`, box);
  f.value = f.min; t.value = t.max;
}

/** 世紀のボタン（いくつでもえらべる。全範囲で外す）と、地域・★のボタン。押したら true */
function filterClick(e, box, p) {
  if (e.target.closest(`#${p}Cents [data-all]`)) {
    $$(`#${p}Cents [data-cent]`, box).forEach(x => { x.classList.remove('on'); x.setAttribute('aria-pressed', false); });
    resetYears(box, p);
    return true;
  }
  const c = e.target.closest(`#${p}Cents [data-cent]`);
  if (c) { c.classList.toggle('on'); c.setAttribute('aria-pressed', c.classList.contains('on')); resetYears(box, p); return true; }
  const chip = e.target.closest(`#${p}Groups .chip, #${p}Stars .chip`);
  if (chip) { chip.classList.toggle('on'); return true; }
  return false;
}

/** 年を入れたら、世紀のえらび方を外す（年の範囲でしぼる） */
function filterTyped(e, box, p) {
  if (!e.target.matches(`#${p}From, #${p}To`)) return;
  $$(`#${p}Cents [data-cent].on`, box).forEach(x => { x.classList.remove('on'); x.setAttribute('aria-pressed', false); });
}

/** 閉じた・開いたを覚えておく */
function rememberFolds(box, key) {
  const fold = load(key, {}) || {};
  $$('details.fold', box).forEach(d => d.addEventListener('toggle', () => { fold[d.dataset.fold] = d.open; save(key, fold); }));
}

const countSeg = (id, count) => `<div class="field"><span class="label">問題数</span><div class="seg" id="${id}">${[10, 20, 30, 0].map(n => `<button type="button" data-v="${n}" class="${count === n ? 'on' : ''}">${n ? `${n}問` : 'すべて'}</button>`).join('')}</div></div>`;

/** クイズの見出しに足す、日数のしぼりこみ */
const idleTitle = m => (m.days ? `（${m.days}日以上解いていない）` : '');

// ---- まちがえた回数でとく
// weak … 「苦手問題も含める」。まちがえた回数が合わなくても、苦手に追加した問題を（下の時代・地域などの条件に合えば）いっしょに出す
const MISS_DEFAULT = { n: 2, exact: false, weak: false, days: null, from: null, to: null, cents: [], groups: [], stars: [], count: 20 };
const missSettings = app => withCents(app.db, { ...MISS_DEFAULT, ...(app.settings.missQuiz || {}) });

/** 「○回まちがえた問題をとく」のパネル。下の時代・地域・一問一答の★は閉じておける（開いたかどうかは覚えておく） */
function missPanel(app, cents) {
  const m = missSettings(app), fold = load('missFold', {}) || {};
  return `
    <div class="panel stack miss" id="rvMiss">
      <div class="miss-row">
        <input type="number" id="rvMissN" min="1" max="99" value="${m.n}" inputmode="numeric" aria-label="まちがえた回数">
        <span>回</span>
        <div class="seg" id="rvMissMode" role="group" aria-label="回数の数え方"><button type="button" data-v="atleast" class="${m.exact ? '' : 'on'}">以上</button><button type="button" data-v="exact" class="${m.exact ? 'on' : ''}">ちょうど</button></div>
        <span class="miss-label">まちがえた問題をとく</span>
        <button class="btn primary" type="button" id="rvMissGo">とく</button>
      </div>
      <div class="weak-row"><button type="button" class="chip" id="rvMissWeak" aria-pressed="${!!m.weak}" aria-describedby="rvMissWeakNote">苦手問題も含める</button><span class="small muted" id="rvMissWeakNote"></span></div>
      <p class="small muted" id="rvMissInfo"></p>
      ${filterFolds(app, cents, 'rvMiss', m, fold, '★は一問一答の問題だけにかかります（ほかの形式の問題は★に関係なく出ます）。選ばなければすべて。')}
      ${countSeg('rvMissCount', m.count)}
    </div>`;
}

function wireMiss(app, root) {
  const db = app.db, box = $('#rvMiss', root);
  if (!box) return;
  const read = () => ({
    n: Math.max(1, Math.min(99, Math.round(Number($('#rvMissN', box).value) || 1))),
    exact: $('#rvMissMode .on', box)?.dataset.v === 'exact',
    weak: $('#rvMissWeak', box).getAttribute('aria-pressed') === 'true',
    ...readFilters(box, 'rvMiss', db.range),
    count: Number($('#rvMissCount .on', box)?.dataset.v ?? 20)
  });
  const can = it => build(db, it.spec);
  const counter = () => { const n = missCounter(); return it => n(it.key); }; // 一覧や解いている画面に出る回数と同じ数え方
  const detail = spec => { const q = build(db, spec); return q ? { y: q.y, regions: q.regions || [] } : {}; };
  // miss … まちがえた回数が合う問題、weak … 苦手に追加した問題（どちらも下の条件でしぼる）、hits … とく問題（同じ問題は1つ）
  const list = m => {
    const f = filterOpt(db, m), P = getProgress();
    const miss = missedItems(P.items, { n: m.n, exact: m.exact, count: counter(), ...f }).filter(can), weak = starredItems(P, f, detail).filter(can);
    const has = new Set(miss.map(x => x.key));
    return { miss, weak, hits: m.weak ? [...miss, ...weak.filter(x => !has.has(x.key))] : miss };
  };
  const countText = m => `${m.n}回${m.exact ? 'ちょうど' : '以上'}まちがえた問題`;
  const refresh = () => {
    const m = read(), { miss, weak, hits } = list(m), take = m.count ? Math.min(m.count, hits.length) : hits.length;
    const dist = missCounts(getProgress().items, counter());
    $('#rvMissInfo', box).textContent = `${countText(m)}：${miss.length}問${m.weak ? `、ほかに苦手問題：${hits.length - miss.length}問、合わせて${hits.length}問` : ''}${dist.length ? `（まちがえた回数ごと：${dist.slice(0, 6).map(([k, v]) => `${k}回 ${v}問`).join('・')}${dist.length > 6 ? '・…' : ''}）` : '（まだまちがえた問題はありません）'}`;
    $('#rvMissWeak', box).classList.toggle('on', m.weak);
    $('#rvMissWeakNote', box).textContent = Object.keys(getProgress().stars).length
      ? `自分で苦手に追加した問題のうち、下の条件に合うのは${weak.length}問` : '苦手に追加した問題はまだありません（クイズの「苦手に追加」で入ります）';
    const go = $('#rvMissGo', box);
    go.textContent = take ? `とく（${take}問）` : 'とく';
    go.disabled = !take;
    showFilterSums(box, 'rvMiss', m, db);
    app.settings.missQuiz = m; app.saveSettings();
  };
  box.addEventListener('input', e => { if (e.target.matches('input[type="number"]')) { filterTyped(e, box, 'rvMiss'); refresh(); } });
  box.addEventListener('change', refresh);
  box.addEventListener('click', e => {
    if (filterClick(e, box, 'rvMiss')) { refresh(); return; }
    const wk = e.target.closest('#rvMissWeak');
    if (wk) { wk.setAttribute('aria-pressed', wk.getAttribute('aria-pressed') !== 'true'); refresh(); return; }
    const sg = e.target.closest('#rvMissMode button, #rvMissCount button');
    if (sg) { $$('button', sg.parentElement).forEach(x => x.classList.toggle('on', x === sg)); refresh(); }
  });
  rememberFolds(box, 'missFold');
  $('#rvMissGo', box).addEventListener('click', () => {
    const m = read(), { hits } = list(m);
    const qs = shuffle(hits).slice(0, m.count || hits.length).map(it => build(db, it.spec)).filter(Boolean);
    if (!qs.length) { toast(m.weak ? 'この条件に合う問題がありません' : 'この条件に合う、まちがえた問題がありません'); return; }
    startWith(app, qs, { title: `${countText(m)}${m.weak ? '＋苦手問題' : ''}${idleTitle(m)}` });
  });
  refresh();
}

// ---- 忘却曲線で復習（一問一答）
// 問題ごとに最後に解いた時刻と、続けて正解した回数から「覚えていそうな割合」を出し（srs.js の retention）、
// 7段階に分ける。えらんだ段階の問題をとく
const ALL_STAGES = FORGET_STAGES.map(s => s.n);
const FORGET_DEFAULT = { v: 2, stages: [4, 5, 6, 7], order: 'forgot', days: null, from: null, to: null, cents: [], groups: [], stars: [], count: 20 };
/** 覚えている条件。v がないのは5段階だったころ（第30版まで）のもので、そのときの段階5は今の5・6・7に当たる */
const forgetSettings = app => {
  const s = app.settings.forgetQuiz || {};
  const stages = !s.v && s.stages?.some(n => Number(n) === 5) ? [...new Set([...s.stages.map(Number), 6, 7])] : s.stages;
  return withCents(app.db, { ...FORGET_DEFAULT, ...s, ...(stages ? { stages } : {}) });
};
const stagesText = stages => (stages.length === ALL_STAGES.length ? 'すべての段階' : `段階${stages.join('・')}`);
const pctText = i => { const s = FORGET_STAGES[i], hi = FORGET_STAGES[i - 1]?.min, pc = x => Math.round(x * 100); return hi == null ? `${pc(s.min)}%以上` : s.min ? `${pc(s.min)}〜${pc(hi)}%` : `${pc(hi)}%未満`; };
/** 日数を [数, 単位]（5時間・3日・2か月） */
const dur = d => (d < 1 ? [Math.max(1, Math.round(d * 24)), '時間'] : d < 60 ? [Math.round(d), '日'] : [Math.round(d / 30), 'か月']);
const span = d => dur(d).join('');
/** 「5〜12時間」「12時間〜1日」 */
const between = (a, b) => { const [x, u] = dur(a), [y, v] = dur(b); return u === v ? `${x}〜${y}${u}` : `${x}${u}〜${y}${v}`; };
const STREAK_ROWS = [[0, '最後にまちがえた'], [1, '1回正解'], [2, '2回続けて正解'], [3, '3回続けて正解'], [4, '4回続けて正解'], [5, '5回続けて正解']];

/** 段階の目安：続けて正解した回数ごとに、最後に解いてから何日でどの段階になるか */
function stageTable() {
  return `<div class="fg-table-wrap"><table class="fg-table">
    <thead><tr><th>最後に解いたとき</th>${FORGET_STAGES.map(s => `<th class="fs${s.n}">段階${s.n}</th>`).join('')}</tr></thead>
    <tbody>${STREAK_ROWS.map(([n, label]) => {
      const d = stageStartDays(n);
      return `<tr><th>${label}</th>${FORGET_STAGES.map((s, i) => `<td>${i === 0 ? `〜${span(d[0])}` : i === d.length ? `${span(d[i - 1])}〜` : between(d[i - 1], d[i])}</td>`).join('')}</tr>`;
    }).join('')}</tbody></table></div>`;
}

/**
 * 忘却曲線の図：横は最後に解いてからの日数（はじめの数日を広く見せるため、日数の平方根の目盛り）、縦は覚えていそうな割合。
 * 段階の帯と、続けて正解した回数ごとの曲線
 */
function curveSvg() {
  const W = 340, H = 160, L = 32, R = 18, T = 8, B = 22, days = 30;
  const x = d => L + Math.sqrt(d / days) * (W - L - R), y = r => T + (1 - r) * (H - T - B);
  const bands = FORGET_STAGES.map((s, i) => `<rect class="fs${s.n}" x="${L}" y="${y(FORGET_STAGES[i - 1]?.min ?? 1)}" width="${W - L - R}" height="${y(s.min) - y(FORGET_STAGES[i - 1]?.min ?? 1)}"/>`).join('');
  // 名前は、まちがえたときの曲線は30%、ほかは60%を切るところに置く（重ならないように）
  const curves = [0, 1, 2, 3, 4].map(n => {
    const S = stability(n), pts = [], at = n ? 0.6 : 0.3, d = S * Math.log(1 / at);
    for (let k = 0; k <= 120; k++) { const t = days * (k / 120) ** 2; pts.push(`${x(t).toFixed(1)},${y(Math.exp(-t / S)).toFixed(1)}`); }
    return `<polyline points="${pts.join(' ')}"/><text x="${(x(d) + 4).toFixed(1)}" y="${(y(at) - 4).toFixed(1)}">${n ? `${n}回正解` : 'まちがえた'}</text>`;
  }).join('');
  const ticks = [0, 1, 3, 7, 14, 30].map(d => `<line class="gd" x1="${x(d)}" x2="${x(d)}" y1="${T}" y2="${H - B}"/><text class="tk" x="${x(d)}" y="${H - 7}" text-anchor="middle">${d}日</text>`).join('')
    + [1, 0.6, 0.2].map(r => `<text class="tk" x="${L - 4}" y="${y(r) + 3.5}" text-anchor="end">${r * 100}%</text>`).join('');
  return `<svg class="fg-curve" viewBox="0 0 ${W} ${H}" role="img" aria-label="忘却曲線：最後に解いてからの日数と覚えていそうな割合。続けて正解した回数が多いほどゆるやかに下がる"><g class="bands">${bands}</g>${ticks}<g class="curves">${curves}</g></svg>`;
}

function forgetPanel(app, cents) {
  const db = app.db;
  const head = '<div class="sec-title"><span>忘却曲線で復習（一問一答）</span></div>';
  if (!db.ichimon) return `<div class="panel stack forget" id="rvForget">${head}<p class="small muted">一問一答のデータを読み込むと使えます（設定 → 一問一答）。</p></div>`;
  const m = forgetSettings(app), fold = load('forgetFold', {}) || {}, on = new Set(m.stages.map(Number));
  return `
    <div class="panel stack forget" id="rvForget">
      ${head}
      <p class="small muted">一問一答を最後に解いてからの日数で、どのくらい忘れていそうかを7段階に分けています（エビングハウスの忘却曲線をもとに、続けて正解した問題ほど忘れにくいとして計算）。とく段階をえらんでください。日数だけでえらびたいときは、段階をすべてえらんで、下の「○日以上解いていない問題だけ」に日数を入れます。</p>
      <div><button class="btn small" type="button" id="rvFgAll"></button></div>
      <div class="fg-stages" id="rvFgStages" role="group" aria-label="とく段階">${FORGET_STAGES.map((s, i) => `<button type="button" class="fg-stage fs${s.n}${on.has(s.n) ? ' on' : ''}" data-s="${s.n}" aria-pressed="${on.has(s.n)}"><span class="fs-n">段階${s.n}</span><span class="fs-name">${s.name}</span><span class="fs-pct">覚えていそう ${pctText(i)}</span><b class="fs-cnt" data-cnt="${s.n}"></b></button>`).join('')}</div>
      <div class="miss-row">
        <span class="small muted">順番</span>
        <div class="seg" id="rvFgOrder" role="group" aria-label="出す順番"><button type="button" data-v="forgot" class="${m.order === 'random' ? '' : 'on'}">忘れていそうな順</button><button type="button" data-v="random" class="${m.order === 'random' ? 'on' : ''}">ランダム</button></div>
        <button class="btn primary" type="button" id="rvFgGo">とく</button>
      </div>
      <p class="small muted" id="rvFgInfo"></p>
      ${filterFolds(app, cents, 'rvFg', m, fold, '選ばなければすべての★から出します。')}
      ${countSeg('rvFgCount', m.count)}
      <details class="field fold" data-fold="guide"${fold.guide ? ' open' : ''}><summary><span class="label">段階の目安</span><span class="fold-sum">何日でどの段階になるか</span></summary>
        ${curveSvg()}
        ${stageTable()}
        <p class="small muted">覚えていそうな割合は「e<sup>−日数/安定度</sup>」で出しています。安定度は、最後にまちがえた（答えを見て覚えなおした）なら1日、続けて正解するたびに 2・6・14・28・60日…とのびます。「今日の復習」の予定日（1・3・7・14・30日後）は、ちょうど段階3（忘れかけ）に入るころです。段階5〜7は、覚えていそうな割合が20%を切ったあとを分けたものです（段階6・7は、図では下のふちの細い帯）。解きなおすと、その問題は段階1にもどります。</p>
      </details>
    </div>`;
}

function wireForget(app, root) {
  const db = app.db, box = $('#rvForget', root);
  if (!box || !db.ichimon) return;
  const read = () => ({
    v: FORGET_DEFAULT.v,
    stages: $$('#rvFgStages .fg-stage.on', box).map(x => Number(x.dataset.s)),
    order: $('#rvFgOrder .on', box)?.dataset.v || 'forgot',
    ...readFilters(box, 'rvFg', db.range),
    count: Number($('#rvFgCount .on', box)?.dataset.v ?? 20)
  });
  const all = m => recallItems(getProgress().recall, id => db.ichimon.byId.get(id), filterOpt(db, m));
  const pick = (m, items) => { const s = new Set(m.stages); return items.filter(x => s.has(x.stage)); };
  const refresh = () => {
    const m = read(), items = all(m), hits = pick(m, items), take = m.count ? Math.min(m.count, hits.length) : hits.length;
    const per = new Map(FORGET_STAGES.map(s => [s.n, 0]));
    for (const x of items) per.set(x.stage, per.get(x.stage) + 1);
    $$('[data-cnt]', box).forEach(x => { const n = per.get(Number(x.dataset.cnt)); x.textContent = `${n}問`; x.classList.toggle('zero', !n); });
    const total = Object.keys(getProgress().recall || {}).filter(k => db.ichimon.byId.has(k.slice(8))).length;
    $('#rvFgInfo', box).textContent = !total ? 'まだ一問一答を解いた記録がありません。クイズで一問一答を解くと、ここに出てきます。'
      : !m.stages.length ? 'とく段階をえらんでください。'
      : `${stagesText(m.stages)}の問題：${hits.length}問（解いたことのある一問一答 ${total}問${items.length < total ? `、しぼりこみに合うのは ${items.length}問` : ''}）`;
    const go = $('#rvFgGo', box);
    go.textContent = take ? `とく（${take}問）` : 'とく';
    go.disabled = !take;
    $('#rvFgAll', box).textContent = m.stages.length === ALL_STAGES.length ? '段階をすべて外す' : '段階をすべてえらぶ';
    showFilterSums(box, 'rvFg', m, db);
    app.settings.forgetQuiz = m; app.saveSettings();
  };
  box.addEventListener('input', e => { if (e.target.matches('input[type="number"]')) { filterTyped(e, box, 'rvFg'); refresh(); } });
  box.addEventListener('change', refresh);
  box.addEventListener('click', e => {
    if (filterClick(e, box, 'rvFg')) { refresh(); return; }
    if (e.target.closest('#rvFgAll')) {
      const xs = $$('#rvFgStages .fg-stage', box), on = !xs.every(x => x.classList.contains('on'));
      xs.forEach(x => { x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
      refresh(); return;
    }
    const st = e.target.closest('#rvFgStages .fg-stage');
    if (st) { st.classList.toggle('on'); st.setAttribute('aria-pressed', st.classList.contains('on')); refresh(); return; }
    const sg = e.target.closest('#rvFgOrder button, #rvFgCount button');
    if (sg) { $$('button', sg.parentElement).forEach(x => x.classList.toggle('on', x === sg)); refresh(); }
  });
  rememberFolds(box, 'forgetFold');
  $('#rvFgGo', box).addEventListener('click', () => {
    const m = read(), hits = pick(m, all(m));
    const order = m.order === 'random' ? shuffle(hits) : hits;
    const qs = order.slice(0, m.count || hits.length).map(it => build(db, it.spec)).filter(Boolean);
    if (!qs.length) { toast('えらんだ段階の問題がありません'); return; }
    startWith(app, qs, { title: `忘却曲線：${stagesText(m.stages)}${idleTitle(m)}` });
  });
  refresh();
}

// ---- 最近まちがえた問題・★ 苦手に追加した問題（たためる・並べ替え・タップで問題のシート）
const LIST_ORDERS = [['year', false, '年代の古い順'], ['year', true, '年代の新しい順'], ['region', false, '地域の順'], ['stars', false, '★の多い順'], ['stars', true, '★の少ない順'], ['miss', false, 'まちがえた回数の多い順'], ['miss', true, 'まちがえた回数の少ない順']];
const RECENT_COUNTS = [12, 30, 100, 300];
// id：要素の id の頭と、設定・閉じ具合の名前。first：はじめの並び
const LISTS = [
  { id: 'rvRecent', fold: 'recent', title: '最近まちがえた問題', first: '最近まちがえた順', empty: 'まだありません', counts: true },
  { id: 'rvStars', fold: 'stars', title: '★ 苦手に追加した問題', first: '追加した新しい順', empty: '年表のカードやクイズから追加できます' }
];
const listOrders = l => [['time', true, l.first], ...LIST_ORDERS];
/** 覚えている並びと問題の数。設定の reviewLists = { recent: { by, desc, count }, stars: { by, desc } } */
const listSetting = (app, l) => ({ by: 'time', desc: true, count: RECENT_COUNTS[0], ...(app.settings.reviewLists?.[l.fold] || {}) });
const listRows = (app, l) => (l.fold === 'recent' ? recentMistakes(listSetting(app, l).count) : starredRows()).map(r => withDetail(app.db, r, r.title));

function listsPanel(app) {
  const fold = load('listFold', {}) || {};
  return `<div class="stack" id="rvLists">${LISTS.map(l => {
    const so = listSetting(app, l);
    return `
        <details class="fold q-fold" id="${l.id}" data-fold="${l.fold}"${fold[l.fold] === false ? '' : ' open'}><summary><span class="label">${l.title}</span><span class="fold-sum" id="${l.id}Sum"></span></summary>
          <div class="row q-bar" id="${l.id}Bar">
            ${l.counts ? `<label class="today-order small"><span class="muted">出す数</span><select id="${l.id}Count">${RECENT_COUNTS.map(n => `<option value="${n}"${so.count === n ? ' selected' : ''}>最近の${n}問</option>`).join('')}</select></label>` : ''}
            <label class="today-order small"><span class="muted">並び</span><select id="${l.id}Order">${listOrders(l).map(([by, desc, n], k) => `<option value="${k}"${so.by === by && !!so.desc === desc ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
          </div>
          <ul class="list q-list" id="${l.id}List"></ul>
        </details>`;
  }).join('')}
      </div>`;
}

function wireLists(app, root, rerender) {
  const box = $('#rvLists', root), db = app.db;
  const change = (l, x) => { app.settings.reviewLists = { ...(app.settings.reviewLists || {}), [l.fold]: { ...listSetting(app, l), ...x } }; app.saveSettings(); };
  for (const l of LISTS) {
    const draw = () => {
      const so = listSetting(app, l), rows = sortRows(listRows(app, l), so.by, so.desc);
      $(`#${l.id}Sum`, box).textContent = rows.length ? `${rows.length}問` : '';
      $(`#${l.id}Bar`, box).hidden = !rows.length;
      $(`#${l.id}List`, box).innerHTML = rows.map(r => `<li data-q="${esc(r.key)}"><span class="y">${yearCell(db, r.key, r.y) || '—'}</span>
        <span class="td-main"><button type="button" class="q-open">${esc(r.title)}</button>
          <span class="td-meta"><span>${esc(r.groupNames.join('・') || '地域なし')}</span>${r.stars != null ? `<span>${r.stars ? '★'.repeat(r.stars) : '★なし'}</span>` : ''}<span class="q-miss${r.misses ? '' : ' none'}">${r.misses ? `×${r.misses}回` : 'まちがいなし'}</span></span></span>
        ${l.fold === 'stars' ? `<button class="btn small ghost" type="button" data-unstar="${esc(r.key)}">外す</button>` : '<span></span>'}</li>`).join('')
        || `<li><span></span><span class="muted small">${l.empty}</span><span></span></li>`;
    };
    $(`#${l.id}Order`, box).addEventListener('change', e => { const [by, desc] = listOrders(l)[Number(e.target.value)] || listOrders(l)[0]; change(l, { by, desc }); draw(); });
    $(`#${l.id}Count`, box)?.addEventListener('change', e => { change(l, { count: Number(e.target.value) }); draw(); });
    draw();
  }
  rememberFolds(box, 'listFold');
  box.addEventListener('click', e => {
    const un = e.target.closest('[data-unstar]');
    if (un) { unstar(un.dataset.unstar); rerender(); return; }
    const li = e.target.closest('[data-q]');
    if (li) openQuestion(app, li.dataset.q);
  });
}

/** 一覧の問題を開く。一問一答は問題のシート（答えの入った文）、ほかの形式の問題は名前と「この問題を解く」のシート */
function openQuestion(app, key) {
  const db = app.db, P = getProgress();
  if (key.startsWith('ichimon:')) {
    const it = db.ichimon?.byId.get(key.slice('ichimon:'.length));
    if (it) openIchimon(app, it); else toast('この問題は、いま読み込んでいる一問一答にありません（設定 → 一問一答）');
    return;
  }
  const spec = P.items[key]?.spec || P.stars[key]?.spec, q = spec && build(db, spec);
  if (!q) { toast('この問題は、いまのデータでは出せません'); return; }
  const r = withDetail(db, { key, y: q.y, regions: q.regions }, P.items[key]?.title || P.stars[key]?.title);
  const evs = q.events || [q.event || q.anchor].filter(Boolean);
  const [a, b] = db.range;
  openSheet(`
    <div class="muted small">${esc(r.groupNames.join('・'))} ・ ${esc(r.modeName)}</div>
    <h2>${esc(r.title)}</h2>
    ${evs.length ? `<p>${evs.map(e => `${tt(e)}（${fmtYear(e.year)}年）`).join('、')}</p>` : ''}
    ${q.y != null && q.y >= a && q.y <= b ? yokoPanel(app, q.y, 5, q.regions) : ''}
    <div class="q-actions"><button class="btn primary" type="button" data-act="quiz">この問題を解く</button></div>`, sheet => {
    $('[data-act="quiz"]', sheet).addEventListener('click', () => { closeSheet(); startWith(app, [q], { title: r.modeName }); });
  });
}

export function destroy() {}
export { forget, LEARNED };

// ---- 今日といた問題（統計の「今日といた問題」を押すと一覧。地域・年代・難易度・まちがえた回数で、出す問題をしぼりこむ）
let todayOpen = false;
let todayFilter = {}; // { region: [...], cent: [...], level: [...], miss: [...] }（この画面を開いているあいだ覚えておく）
const TODAY_ORDERS = [['time', false, '解いた順'], ['time', true, '解いた順（新しい順）'], ['region', false, '地域の順'], ['year', false, '年代の古い順'], ['year', true, '年代の新しい順'], ['level', false, 'むずかしい順'], ['level', true, 'やさしい順'], ['miss', false, 'まちがえた回数の多い順'], ['miss', true, 'まちがえた回数の少ない順']];
const todaySort = app => ({ by: 'time', desc: false, ...(app.settings.todaySort || {}) });

function todayPanel(app, rows) {
  const so = todaySort(app);
  return `<div class="panel stack today" id="rvToday"${todayOpen ? '' : ' hidden'}>
    <div class="sec-title"><span>今日といた問題（${rows.length}問${rows.length ? `・正解 ${rows.filter(r => r.ok).length}問` : ''}）</span><button class="btn small ghost" type="button" id="rvTodayClose">閉じる</button></div>
    ${rows.length ? `<div class="today-filters" id="rvTodayFilters"></div>
    <div class="row today-bar"><span class="small" id="rvTodayCount" aria-live="polite"></span><button class="btn small ghost" type="button" id="rvTodayReset" hidden>しぼりこみを外す</button>
      <label class="today-order small"><span class="muted">並び</span><select id="rvTodayOrder">${TODAY_ORDERS.map(([by, desc, n], k) => `<option value="${k}"${so.by === by && !!so.desc === desc ? ' selected' : ''}>${n}</option>`).join('')}</select></label></div>
    <ul class="list today-list" id="rvTodayList"></ul>
    <p class="small muted">しぼりこみは、同じ欄で2つ以上えらぶと「どれか」に合う問題、ちがう欄どうしは「すべて」に合う問題を出します。難易度は問題の★（アプリの重要度・一問一答は本の★）から：★★★＝基本、★★＝標準、★以下＝発展（ヨコ記述・君主のヨコは★がないので「★なし（—）」）。まちがえた回数は、今日までにその問題をまちがえた回数です。○×は今日最後にといたときの結果。</p>`
    : '<p class="small muted">今日はまだ問題をといていません。クイズや復習でといた問題がここに並びます。</p>'}
  </div>`;
}

function wireToday(app, root, rows) {
  const panel = $('#rvToday', root), btn = $('#rvTodayBtn', root);
  const toggle = open => {
    todayOpen = open; panel.hidden = !open;
    btn.classList.toggle('on', open); btn.setAttribute('aria-expanded', String(open));
    if (open) panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };
  btn.addEventListener('click', () => toggle(!todayOpen));
  $('#rvTodayClose', root).addEventListener('click', () => { toggle(false); btn.focus(); });
  const list = $('#rvTodayList', root);
  if (!list) return;
  const facets = facetOptions(rows, app.db.groups);
  // 今日の問題にない値（日が変わった・別の日にえらんだ）は外す
  for (const f of facets) todayFilter[f.field] = (todayFilter[f.field] || []).filter(v => f.opts.some(o => o.v === v));
  const val = v => String(v);
  const drawFilters = () => {
    $('#rvTodayFilters', root).innerHTML = facets.map(f => `<div class="tf-row"><span class="label">${f.label}</span><div class="chips" data-field="${f.field}">${f.opts.map(o => {
      const on = todayFilter[f.field].includes(o.v);
      return `<button type="button" class="chip${on ? ' on' : ''}" data-v="${esc(val(o.v))}" aria-pressed="${on}">${esc(o.name)}<small>${o.n}</small></button>`;
    }).join('')}</div></div>`).join('');
  };
  const draw = () => {
    const so = todaySort(app), shown = sortRows(filterRows(rows, todayFilter), so.by, so.desc);
    const active = facets.some(f => todayFilter[f.field].length);
    $('#rvTodayCount', root).innerHTML = active ? `<b>${shown.length}問</b>を表示（今日の${rows.length}問のうち）` : `${rows.length}問すべてを表示`;
    $('#rvTodayReset', root).hidden = !active;
    list.innerHTML = shown.map(r => {
      const lv = LEVELS.find(l => l.n === r.level);
      return `<li><span class="y">${yearCell(app.db, r.key, r.y) || '—'}</span>
        <span class="td-main"><span class="td-title">${esc(r.title)}</span>
          <span class="td-meta"><span class="td-res ${r.ok ? 'ok' : 'ng'}">${r.ok ? '○' : '×'}${r.n > 1 ? ` <small>今日${r.n}回（○${r.right}）</small>` : ''}</span><span>${esc(r.modeName)}</span><span>${esc(r.groupNames.join('・') || '地域なし')}</span><span class="td-lv${lv ? ` lv${lv.n}` : ''}">${lv ? `${lv.name}${r.stars != null ? `（${r.stars ? '★'.repeat(r.stars) : '★なし'}）` : ''}` : '難易度—'}</span></span></span>
        <span class="x${r.misses ? '' : ' none'}">${r.misses ? `×${r.misses}回` : 'まちがいなし'}</span></li>`;
    }).join('') || '<li><span></span><span class="muted small">この条件に合う問題はありません。しぼりこみを外すか、ほかの値もえらんでください。</span><span></span></li>';
  };
  $('#rvTodayFilters', root).addEventListener('click', e => {
    const c = e.target.closest('.chip[data-v]'); if (!c) return;
    const field = c.parentElement.dataset.field, opt = facets.find(f => f.field === field).opts.find(o => val(o.v) === c.dataset.v);
    const cur = todayFilter[field];
    todayFilter[field] = cur.includes(opt.v) ? cur.filter(v => v !== opt.v) : [...cur, opt.v];
    c.classList.toggle('on'); c.setAttribute('aria-pressed', String(c.classList.contains('on')));
    draw();
  });
  $('#rvTodayReset', root).addEventListener('click', () => { todayFilter = {}; for (const f of facets) todayFilter[f.field] = []; drawFilters(); draw(); });
  $('#rvTodayOrder', root).addEventListener('change', e => {
    const [by, desc] = TODAY_ORDERS[Number(e.target.value)] || TODAY_ORDERS[0];
    app.settings.todaySort = { by, desc }; app.saveSettings(); draw();
  });
  drawFilters();
  draw();
}
