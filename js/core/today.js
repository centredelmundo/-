// 復習の「今日といた問題」：学習記録の問題の名前（key）から、問題の説明・地域・難易度を出し、並べ替える。DOMを使わない（テストできる）。
import { MODES } from './quizgen.js';
import { workTitle, workBy } from './works.js';

/**
 * 難易度。問題の★（アプリの重要度、一問一答は本の★）から：★★★＝基本、★★＝標準、★以下・★なし＝発展。
 * ヨコ記述・君主のヨコのように★のない問題は null
 */
export const LEVELS = [{ n: 1, name: '基本' }, { n: 2, name: '標準' }, { n: 3, name: '発展' }];
export const levelOf = stars => (stars == null ? null : stars >= 3 ? 1 : stars === 2 ? 2 : 3);

/** key（と記録にある年・地域）から問題の説明を作る。データにない問題も、わかる範囲で出す */
export function describe(db, row, itemTitle) {
  const [mode, ...rest] = row.key.split(':');
  const ev = id => db.events.find(e => e.id === id);
  let title = itemTitle || '', stars = null, y = row.y, regions = row.regions || [];
  const fromEvent = (e, t) => { if (!e) return; title = t(e); stars = e.importance ?? null; y ??= e.year; if (!regions.length) regions = e.regions || []; };
  switch (mode) {
    case 'year': fromEvent(ev(rest.join(':')), e => `「${e.title}」は何年？`); break;
    case 'term': fromEvent(ev(rest.join(':')), e => `${e.year < 0 ? `前${-e.year}` : e.year}年：${e.title}`); break;
    case 'work': { const ask = rest[0]; fromEvent(ev(rest.slice(1).join(':')), e => (ask === 'title' ? `${workBy(e)}の作品は？` : `${workTitle(e)}の作者は？`)); break; }
    case 'choice': {
      const a = ev(rest[0]), g = db.groupById(rest[1]) || { name: db.regionById?.(rest[1])?.name || rest[1] };
      fromEvent(a, e => `「${e.title}」と同じころの${g.name}`); break;
    }
    case 'order': {
      const es = rest.join(':').split(',').map(ev).filter(Boolean);
      if (es.length) { title = `並べ替え：${es.map(e => e.title).join('／')}`; stars = Math.min(...es.map(e => e.importance ?? 2)); }
      break;
    }
    case 'cross': {
      const [yy, , gs = ''] = rest, names = gs.split('+').map(id => db.groupById(id)?.name || db.regionById?.(id)?.name || id);
      title ||= `${yy}年ごろの${names.join('・')}`; break;
    }
    case 'ruler': {
      const [yy, ps = ''] = rest, names = ps.split('+').map(id => db.polityById?.get(id)?.name || id);
      title ||= `${yy}年の${names.join('・')}の君主`; break;
    }
    case 'ichimon': {
      const it = db.ichimon?.byId.get(rest.join(':'));
      // 年は今の問題の年（読み込んだときに決めなおした年）を使う
      if (it) { title = `一問一答：${(it.box || it.answers).join('・')}`; stars = it.stars ?? null; y = it.y ?? y; if (!regions.length) regions = it.regions || []; }
      break;
    }
  }
  return { ...row, y, regions, title: title || row.key, modeName: MODES[mode] || mode, stars, level: levelOf(stars) };
}

/** 問題の地域を、地域のまとまり（db.groups の順）の名前にする。並べ替えには最初のまとまりの順番を使う */
export function groupsOf(groups, regions) {
  const hit = groups.map((g, i) => ({ g, i })).filter(({ g }) => g.regions.some(r => regions.includes(r)));
  return { names: hit.map(({ g }) => g.name), idx: hit.map(({ i }) => i), order: hit.length ? hit[0].i : null };
}

/**
 * 並べ替え。by：time（解いた順）・region（地域）・year（年代）・level（難易度）・stars（★の数）・miss（まちがえた回数）。
 * それぞれのふつうの向き：解いた順は古い順、地域はデータの地域の順、年代は古い順、難易度はむずかしい順、★とまちがえた回数は多い順。desc で逆にする。
 * 年・地域・難易度・★がわからない問題は、向きにかかわらず最後
 */
export function sortRows(rows, by = 'time', desc = false) {
  const key = {
    time: r => r.t,
    region: r => r.groupOrder,
    year: r => r.y,
    level: r => (r.level == null ? null : -r.level),
    stars: r => (r.stars == null ? null : -r.stars),
    miss: r => -r.misses
  }[by] || (r => r.t);
  const s = desc ? -1 : 1;
  return [...rows].sort((a, b) => {
    const x = key(a), z = key(b), nx = x == null, nz = z == null;
    if (nx !== nz) return nx ? 1 : -1;
    return (x === z ? 0 : (x < z ? -1 : 1) * s) || (a.y ?? 1e9) - (b.y ?? 1e9) || a.t - b.t;
  });
}

// ---- しぼりこみ（地域・年代・難易度・まちがえた回数）。同じ欄の中は「どれか」、欄どうしは「すべて」に合う問題だけ
const MISS_BINS = [{ v: 0, name: 'まちがいなし' }, { v: 1, name: '1回' }, { v: 2, name: '2回' }, { v: 3, name: '3回以上' }];
const missBin = n => Math.min(3, Math.max(0, n | 0));
const centuryOfYear = y => (y > 0 ? Math.floor((y - 1) / 100) + 1 : -(Math.floor((-y - 1) / 100) + 1));
const centuryName = c => (c > 0 ? `${c}世紀` : `前${-c}世紀`);

/** 1つの問題が、しぼりこみの各欄でどの値に当たるか（地域は複数のことがある。年・難易度がわからないときは 'none'） */
export function facetsOf(r) {
  return {
    region: r.groupIdx?.length ? r.groupIdx : ['none'],
    cent: [r.y == null ? 'none' : centuryOfYear(r.y)],
    level: [r.level ?? 'none'],
    miss: [missBin(r.misses)]
  };
}

/** しぼりこみの欄と、えらべる値（今日といた問題にあるものだけ。数つき） */
export function facetOptions(rows, groups = []) {
  const count = (field, sortKey, name) => {
    const m = new Map();
    for (const r of rows) for (const v of facetsOf(r)[field]) m.set(v, (m.get(v) || 0) + 1);
    return [...m].map(([v, n]) => ({ v, n, name: name(v) })).sort((a, b) => sortKey(a.v) - sortKey(b.v));
  };
  const last = v => (v === 'none' ? Infinity : v);
  return [
    { field: 'region', label: '地域', opts: count('region', last, v => (v === 'none' ? '地域なし' : groups[v]?.name ?? String(v))) },
    { field: 'cent', label: '年代', opts: count('cent', last, v => (v === 'none' ? '年なし' : centuryName(v))) },
    { field: 'level', label: '難易度', opts: count('level', last, v => (v === 'none' ? '★なし（—）' : LEVELS.find(l => l.n === v).name)) },
    { field: 'miss', label: 'まちがえた回数', opts: count('miss', last, v => MISS_BINS[v].name) }
  ];
}

/** f = { region: [値…], cent: […], level: […], miss: […] }（空の欄はしぼらない） */
export function filterRows(rows, f = {}) {
  const on = Object.entries(f).filter(([, vs]) => vs?.length);
  if (!on.length) return rows;
  return rows.filter(r => { const fc = facetsOf(r); return on.every(([k, vs]) => fc[k]?.some(v => vs.includes(v))); });
}
