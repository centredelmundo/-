// 学習記録（解答の履歴・復習・★）。ブラウザに保存する。
import { load, save, loadSettings, saveSettings } from './store.js';
import { nextReview, LEARNED, streakDays, nextRecall, retention, stageOf } from './srs.js';
import { centuryOf } from './util.js';
import { workBy, workTitle } from './works.js';

const KEY = 'progress';
const empty = () => ({ v: 1, items: {}, log: [], days: [], stars: {}, extra: [], recall: {} });
const stored = load(KEY, {}) || {};
let P = { ...empty(), ...stored };

// 一問一答の問題ごとの、最後に解いた記録（忘却曲線の復習に使う）。
// recall[key] = { t: 最後に解いた時刻, ok: そのとき正解か, n: 続けて正解した回数, c: 解いた回数 }
// 解答の履歴（log）は古いものから消えていくので、問題ごとにこれだけは残しておく
const isIch = k => typeof k === 'string' && k.startsWith('ichimon:');
/** 解答の履歴と復習の記録から recall を作る（この記録ができる前の学習記録のため） */
export function buildRecall(p) {
  const r = {};
  for (const x of [...(p.log || [])].sort((a, b) => a.t - b.t)) if (isIch(x.k)) r[x.k] = nextRecall(r[x.k], x.ok, x.t);
  // 履歴から消えた古い解答：復習の記録（箱の数 = 続けて正解した回数）から
  for (const [k, it] of Object.entries(p.items || {})) {
    if (!isIch(k) || r[k] || !it.last || !(it.lapses || it.box)) continue;
    r[k] = { t: it.last, ok: (it.box || 0) > 0, n: it.box || 0, c: (it.lapses || 0) + (it.box || 0) };
  }
  return r;
}
if (!stored.recall) { P.recall = buildRecall(P); if (Object.keys(P.recall).length) save(KEY, P); }
const listeners = new Set();

const persist = () => { save(KEY, P); listeners.forEach(f => f()); };
export const onProgress = f => listeners.add(f);
export const getProgress = () => P;
const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

/** 問題の短い説明（一覧用） */
export function summary(q) {
  switch (q.mode) {
    case 'cross': return `${q.y}年ごろの${q.groups.map(g => g.name).join('・')}`;
    case 'ruler': return `${q.y}年の${q.polities.map(p => p.name).join('・')}の君主`;
    case 'year': return `「${q.event.title}」は何年？`;
    case 'term': return `${q.event.year}年：${q.event.title}`;
    case 'order': return `並べ替え：${q.events.map(e => e.title).join('／')}`;
    case 'choice': return `「${q.anchor.title}」と同じころの${q.group.name}`;
    case 'work': return q.ask === 'title' ? `${workBy(q.event)}の作品は？` : `${workTitle(q.event)}の作者は？`;
    case 'ichimon': return `一問一答：${(q.item.box || q.item.answers).join('・')}`;
    default: return q.key;
  }
}

/** 解答を記録する。まちがえた問題と★の問題は復習リストに入る */
export function record(q, ok, now = Date.now()) {
  P.log.push({ t: now, k: q.key, ok: !!ok, y: q.y, r: q.regions, m: q.mode });
  if (P.log.length > 6000) P.log.splice(0, P.log.length - 6000);
  const dk = dayKey(now);
  if (!P.days.includes(dk)) P.days.push(dk);
  if (P.days.length > 800) P.days.splice(0, P.days.length - 800);
  if (isIch(q.key)) P.recall[q.key] = nextRecall(P.recall[q.key], ok, now);
  const prev = P.items[q.key];
  if (!ok || prev) P.items[q.key] = { ...prev, key: q.key, spec: q.spec, title: summary(q), y: q.y, regions: q.regions, ...nextReview(prev, ok, now) };
  persist();
}

// 自分で判定を変えたときに、直前の記録を取り消せるようにしておく
let lastSnap = null;
/** 解答を記録する（あとで判定を変えられる） */
export function recordWithUndo(q, ok, now = Date.now()) {
  lastSnap = { key: q.key, before: P.items[q.key] ? { ...P.items[q.key] } : null, recall: P.recall[q.key] ? { ...P.recall[q.key] } : null };
  record(q, ok, now);
}
/** 判定を変えるための控え（クイズを中断・再開しても判定を変えられるように保存する） */
export const getUndo = () => lastSnap;
export const setUndo = s => { lastSnap = s || null; };
/** 直前の解答の判定を変える */
export function changeJudgement(q, ok, now = Date.now()) {
  const i = P.log.map(x => x.k).lastIndexOf(q.key);
  if (i >= 0) P.log.splice(i, 1);
  if (lastSnap?.key === q.key) {
    if (lastSnap.before) P.items[q.key] = lastSnap.before; else delete P.items[q.key];
    if ('recall' in lastSnap) { if (lastSnap.recall) P.recall[q.key] = lastSnap.recall; else delete P.recall[q.key]; }
  }
  record(q, ok, now);
}

export function star(q, now = Date.now()) {
  P.stars[q.key] = { spec: q.spec, title: summary(q), t: now };
  if (!P.items[q.key]) P.items[q.key] = { key: q.key, spec: q.spec, title: summary(q), y: q.y, regions: q.regions, box: 0, due: now, lapses: 0, last: now };
  persist();
}
export function unstar(key) { delete P.stars[key]; persist(); }
export const isStarred = key => !!P.stars[key];
export function forget(key) { delete P.items[key]; delete P.stars[key]; persist(); }

/** データにない答えを自分で正解にしたもの（データに足す候補） */
export function addCandidate(text, q) {
  P.extra.unshift({ t: Date.now(), text, q: summary(q), y: q.y, r: q.regions });
  P.extra = P.extra.slice(0, 200);
  persist();
}
export function clearCandidates() { P.extra = []; persist(); }

// ---- 集計
export function stats(now = Date.now()) {
  const recent = P.log.filter(x => x.t >= now - 30 * 86400e3);
  const items = Object.values(P.items);
  return {
    answered: P.log.length,
    accuracy: recent.length ? Math.round(recent.filter(x => x.ok).length / recent.length * 100) : null,
    recentCount: recent.length,
    learned: items.filter(x => (x.box ?? 0) >= LEARNED).length,
    reviewing: items.filter(x => (x.box ?? 0) < LEARNED).length,
    streak: streakDays(P.days.map(k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d).getTime(); }).map(dayKey), now)
  };
}

/** 地域×世紀の正答率。groups: [{id, name, regions}] */
export function heatmap(groups, centuries) {
  const cell = {};
  for (const x of P.log) {
    if (x.y == null) continue;
    const c = centuryOf(x.y);
    const gs = new Set(groups.filter(g => (x.r || []).some(r => g.regions.includes(r))).map(g => g.id));
    for (const g of gs) { const k = `${g}:${c}`; (cell[k] ||= { n: 0, ok: 0 }).n++; if (x.ok) cell[k].ok++; }
  }
  return groups.map(g => ({ group: g, cells: centuries.map(c => ({ c, ...(cell[`${g.id}:${c}`] || { n: 0, ok: 0 }) })) }));
}

/**
 * 今日（この端末の時計で0時から）といた問題。同じ問題を何度といても1つにまとめる（解いた順）。
 * 戻り値：[{ key, mode, y, regions, n: 今日といた回数, right: 今日正解した回数, ok: 今日最後の結果, t: 今日最初にといた時刻, last, misses: これまでにまちがえた回数 }]
 */
export function todayAnswers(now = Date.now()) {
  const d = new Date(now), start = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const rows = new Map(), misses = missCounter();
  for (const x of P.log) {
    if (x.t < start || x.t > now) continue;
    const r = rows.get(x.k) || { key: x.k, mode: x.m || x.k.split(':')[0], y: x.y, regions: x.r || [], n: 0, right: 0, t: x.t };
    r.n++; if (x.ok) r.right++; r.ok = !!x.ok; r.last = x.t;
    rows.set(x.k, r);
  }
  return [...rows.values()].map(r => ({ ...r, misses: misses(r.key) })).sort((a, b) => a.t - b.t);
}

/**
 * 問題（key）をこれまでにまちがえた回数を返す関数を作る。
 * 解答の履歴は古いものから消えるので、復習の記録（lapses）とくらべて多いほう
 */
export function missCounter() {
  const n = new Map();
  for (const x of P.log) if (!x.ok) n.set(x.k, (n.get(x.k) || 0) + 1);
  return key => Math.max(n.get(key) || 0, P.items[key]?.lapses || 0);
}

/**
 * 一問一答の問題の年を決めなおしたとき（core/ichimon.js の settleYears）、学習記録に残っている年も今の年にそろえる
 * （復習の時代のしぼりこみ・地域×世紀の表・今日といた問題が、前の推定の年のままにならないように）。
 * yearOf(id) … 問題の今の年（その問題がなければ undefined）。変えたら保存する。戻り値：変えた記録の数
 */
export function refreshIchimonYears(yearOf) {
  let n = 0;
  const fix = (x, k) => {
    if (!x || !isIch(k)) return;
    const y = yearOf(k.slice('ichimon:'.length));
    if (y !== undefined && x.y !== y) { x.y = y; n++; }
  };
  for (const x of P.log) fix(x, x.k);
  for (const [k, x] of Object.entries(P.items)) fix(x, k);
  if (n) save(KEY, P);
  return n;
}

/** 最近まちがえた問題（まちがえた新しい順・同じ問題は1つ）を n 問まで。t はその問題を最後にまちがえた時刻、misses はこれまでにまちがえた回数 */
export function recentMistakes(n = 12) {
  const out = [], seen = new Set(), misses = missCounter();
  for (let i = P.log.length - 1; i >= 0 && out.length < n; i--) {
    const x = P.log[i];
    if (x.ok || seen.has(x.k)) continue;
    seen.add(x.k);
    const it = P.items[x.k];
    out.push({ key: x.k, t: x.t, title: it?.title || x.k, y: x.y, regions: x.r || it?.regions || [], misses: misses(x.k), item: it });
  }
  return out;
}

/** ★ 苦手に追加した問題（追加した新しい順）。形は recentMistakes と同じ。t は追加した時刻 */
export function starredRows() {
  const misses = missCounter();
  return Object.entries(P.stars).map(([key, s]) => {
    const it = P.items[key];
    return { key, t: s.t, title: s.title, y: it?.y, regions: it?.regions || [], misses: misses(key), item: it };
  }).sort((a, b) => b.t - a.t);
}

const lapsesOf = it => it.lapses || 0;
/**
 * まちがえた回数で問題を取り出す（復習の「○回まちがえた問題をとく」）。items は学習記録の items。
 *   n … まちがえた回数、exact … true ならちょうど n 回、false なら n 回以上
 *   count … 記録からまちがえた回数を返す関数（なければ lapses。画面では missCounter で、一覧や解いている画面の回数とそろえる）
 *   from / to … 年の範囲（null ならしぼらない。年のわからない問題は、範囲をしぼったときは出さない）
 *   cents … 世紀の集まり（いくつでもえらべる。null ならしぼらない。年のわからない問題は出さない）
 *   regions … 地域IDの集まり（null ならしぼらない）
 *   stars / starOf … 一問一答の★の集まりと、記録から★を返す関数（★は一問一答の問題だけにかかる）
 * まちがえた回数の多い順。同じなら最近まちがえた順
 */
export function missedItems(items, { n = 1, exact = false, count = lapsesOf, ...f } = {}) {
  return Object.values(items || {}).filter(it => {
    const m = count(it);
    if (exact ? m !== n : m < n) return false;
    return matches(it, f);
  }).sort((a, b) => count(b) - count(a) || (b.last || 0) - (a.last || 0));
}

/**
 * 苦手に追加した問題を、missedItems と同じ条件（時代・地域・★・最後に解いた日）でしぼって取り出す
 * （復習の「苦手問題も含める」）。まちがえた回数は問わない。p は学習記録（items・stars・recall）
 *   detail … spec から { y, regions } を返す関数。復習の記録（items）がない問題の年と地域に使う
 * 追加した新しい順
 */
export function starredItems(p, f = {}, detail = null) {
  return Object.entries(p?.stars || {}).filter(([key, s]) => p.items?.[key]?.spec || s?.spec).sort((a, b) => (b[1]?.t || 0) - (a[1]?.t || 0))
    .map(([key, s]) => p.items?.[key]?.spec ? p.items[key]
      : { key, spec: s.spec, title: s.title, regions: [], ...detail?.(s.spec), lapses: 0, last: p.recall?.[key]?.t ?? s.t ?? 0 })
    .filter(it => matches(it, f));
}

/**
 * 時代・地域・一問一答の★・最後に解いた日でしぼる（復習の「まちがえた問題」と「忘却曲線」で共通）
 *   before … 最後に解いたのがこの時刻より前の問題だけ（null ならしぼらない。srs.js の idleBefore）
 *   cents … 世紀の集まり（いくつでも。null ならしぼらない。世紀は util.js の centuryOf で数える）
 */
function matches(it, { from = null, to = null, cents = null, regions = null, stars = null, starOf = null, before = null } = {}) {
  if (before != null && (it.last || 0) >= before) return false;
  if (from != null || to != null) {
    if (it.y == null) return false;
    if (from != null && it.y < from) return false;
    if (to != null && it.y > to) return false;
  }
  if (cents?.size && (it.y == null || !cents.has(centuryOf(it.y)))) return false;
  if (regions?.size && !(it.regions || []).some(r => regions.has(r))) return false;
  if (stars?.size && it.spec?.mode === 'ichimon') {
    const st = starOf?.(it);
    if (st != null && !stars.has(st)) return false;
  }
  return true;
}

/**
 * 忘却曲線で一問一答の問題を取り出す（復習の「忘却曲線で復習」）。
 * recall … 問題ごとの最後に解いた記録、itemOf … id から一問一答の問題を返す関数（データにない問題は出さない）
 * 時代・地域・★・最後に解いた日のしぼり方は missedItems と同じ。
 * 戻り値：[{ key, spec, y, regions, rec, r: 覚えていそうな割合, stage: 段階 }]（忘れていそうな順）
 */
export function recallItems(recall, itemOf, f = {}, now = Date.now()) {
  const out = [];
  for (const [key, rec] of Object.entries(recall || {})) {
    if (!isIch(key) || !rec?.t) continue;
    const id = key.slice(8), it = itemOf(id);
    if (!it) continue;
    const x = { key, spec: { mode: 'ichimon', id }, y: it.y, regions: it.regions, rec, last: rec.t };
    if (!matches(x, f)) continue;
    const r = retention(rec, now);
    out.push({ ...x, r, stage: stageOf(r) });
  }
  return out.sort((a, b) => a.r - b.r || a.rec.t - b.rec.t);
}

/** まちがえた回数ごとの問題の数（[[1, 40], [2, 12], …]） */
export function missCounts(items, count = lapsesOf) {
  const c = new Map();
  for (const it of Object.values(items || {})) { const n = count(it); if (n) c.set(n, (c.get(n) || 0) + 1); }
  return [...c].sort((a, b) => a[0] - b[0]);
}

// ---- 書き出し・読み込み
export function exportAll() {
  return JSON.stringify({ app: 'yokogushi', v: 1, exportedAt: new Date().toISOString(), progress: P, settings: loadSettings(), verify: load('verify', {}) });
}

export function importAll(text) {
  const d = JSON.parse(text);
  if (d.app !== 'yokogushi' || !d.progress) throw new Error('ヨコ串世界史の学習記録ファイルではありません');
  const q = d.progress;
  for (const [k, it] of Object.entries(q.items || {})) {
    const cur = P.items[k];
    if (!cur || (it.last || 0) > (cur.last || 0)) P.items[k] = it;
  }
  const seen = new Set(P.log.map(x => `${x.t}:${x.k}`));
  for (const x of q.log || []) if (!seen.has(`${x.t}:${x.k}`)) P.log.push(x);
  P.log.sort((a, b) => a.t - b.t);
  if (P.log.length > 6000) P.log.splice(0, P.log.length - 6000);
  // 問題ごとの最後に解いた記録：新しいほうを残し、読み込んだ履歴のうちそれより新しい解答を足す
  for (const [k, x] of Object.entries(q.recall || {})) if (isIch(k) && x?.t && (!P.recall[k] || x.t > P.recall[k].t)) P.recall[k] = x;
  for (const x of [...(q.log || [])].sort((a, b) => a.t - b.t)) if (isIch(x.k) && x.t > (P.recall[x.k]?.t ?? -Infinity)) P.recall[x.k] = nextRecall(P.recall[x.k], x.ok, x.t);
  P.days = [...new Set([...P.days, ...(q.days || [])])];
  P.stars = { ...(q.stars || {}), ...P.stars };
  P.extra = [...(q.extra || []), ...P.extra].slice(0, 200);
  persist();
  if (d.verify) {
    const v = load('verify', {});
    for (const [k, o] of Object.entries(d.verify)) if (!v[k] || (o.at || '') > (v[k].at || '')) v[k] = o;
    save('verify', v);
  }
  if (d.settings) saveSettings({ ...loadSettings(), ...d.settings });
  return { items: Object.keys(q.items || {}).length, log: (q.log || []).length };
}

export function resetProgress() { P = empty(); persist(); }

/**
 * 一問一答の版を読みかえたときに、前の版の問題の記録（復習・★・解答の履歴）を新しい版の同じ問題に移す。
 * map … Map(前の版の id → 新しい版の id)。同じ問題に2つの記録が来たら、間違えた回数を足して、復習の早いほうを残す。
 * 戻り値：引き継いだ記録の数
 */
export function migrateIchimon(map) {
  if (!map?.size) return 0;
  let n = 0;
  const to = k => (k?.startsWith('ichimon:') ? map.get(k.slice(8)) : null);
  const fix = (x, id, key) => ({ ...x, key, spec: { ...(x.spec || {}), mode: 'ichimon', id } });
  for (const [k, x] of Object.entries(P.items)) {
    const id = to(k); if (!id) continue;
    const key = `ichimon:${id}`, cur = P.items[key];
    let next = fix(x, id, key);
    if (cur) {
      const earlier = (cur.due ?? Infinity) <= (next.due ?? Infinity) ? cur : next;
      next = { ...earlier, lapses: (cur.lapses || 0) + (x.lapses || 0), last: Math.max(cur.last || 0, x.last || 0) };
    }
    P.items[key] = next; delete P.items[k]; n++;
  }
  for (const [k, x] of Object.entries(P.stars)) {
    const id = to(k); if (!id) continue;
    P.stars[`ichimon:${id}`] = { ...x, spec: { ...(x.spec || {}), mode: 'ichimon', id } }; delete P.stars[k];
  }
  for (const l of P.log) { const id = to(l.k); if (id) l.k = `ichimon:${id}`; }
  let moved = 0;
  for (const [k, x] of Object.entries(P.recall)) {
    const id = to(k); if (!id) continue;
    const key = `ichimon:${id}`, cur = P.recall[key];
    P.recall[key] = !cur ? x : { ...(x.t > cur.t ? x : cur), c: (cur.c || 0) + (x.c || 0) };
    delete P.recall[k]; moved++;
  }
  if (n || moved || Object.keys(P.stars).length) persist();
  return n;
}
