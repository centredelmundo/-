// 一問一答の答えの語の概要（アプリに入れた用語集 data/glossary.json）。DOMを使わない（テストできる）。
// 用語集の形：{ format: 'yokogushi-glossary', version: 1, terms: [{ w: 見出し, a: [別の書き方], d: 概要 }] }
// 概要は、試験でいっしょに問われる語を入れて AI が自分の言葉でまとめたもの（高校世界史の標準的な内容をもとに書いた。世界史の窓の文章は写していない）。
import { base } from './normalize.js';
import { answerWords, answerRecord, answerLabel, ownForms } from './ichimon.js';

export const GLOSSARY_FORMAT = 'yokogushi-glossary';
const strs = v => (Array.isArray(v) ? v.map(String).filter(Boolean) : []);

export function prepareGlossary(raw) {
  if (!raw || raw.format !== GLOSSARY_FORMAT || !Array.isArray(raw.terms)) return null;
  const byKey = new Map(), terms = [];
  for (const t of raw.terms) {
    if (!t?.w || !t?.d) continue;
    const x = { w: String(t.w), a: strs(t.a), d: String(t.d) };
    terms.push(x);
    for (const k of [x.w, ...x.a]) { const b = base(k); if (b && !byKey.has(b)) byKey.set(b, x); }
  }
  return { terms, byKey };
}

/** 語の探し方の候補：見出し・続く字を付けた形・かっこの中の別名（「イェルサレム（エルサレム）」→ エルサレム） */
export function wordCandidates(words) {
  const out = [];
  for (const w of words) {
    const s = String(w ?? '').replace(/［|］/g, '').trim();
    if (!s) continue;
    out.push(s, answerLabel(s));
    const alias = s.match(/（([^（）]+)）$/)?.[1];
    if (alias) out.push(alias);
  }
  return [...new Set(out.filter(Boolean))];
}

export function lookupGlossary(g, words) {
  if (!g) return null;
  for (const w of wordCandidates(words)) { const x = g.byKey.get(base(w)); if (x) return x; }
  return null;
}

let loading = null, ready = null;
/** 用語集を読み込む（はじめて語をタップしたときに1回だけ。読めなければ null で、次にまた試す） */
export function loadGlossary(fetchImpl = globalThis.fetch?.bind(globalThis), url = 'data/glossary.json') {
  if (!loading) {
    loading = Promise.resolve(fetchImpl ? fetchImpl(url) : null)
      .then(r => (r?.ok ? r.json() : null)).then(prepareGlossary)
      .then(g => { if (!g) loading = null; else ready = g; return g; })
      .catch(() => { loading = null; return null; });
  }
  return loading;
}

/** 読み込みずみの用語集（まだなら null。検索の候補に使う） */
export const glossaryNow = () => ready;

/**
 * 用語集の見出し・別の書き方に query が入っている語（見出しが query で始まる語、短い語から）。
 * skip(w) が true の語（アプリのデータにある語など）は入れない
 */
export function searchGlossary(g, query, { limit = 8, skip = null } = {}) {
  const q = base(query);
  if (!g || !q) return [];
  const hits = [];
  for (const t of g.terms) {
    const ks = [t.w, ...t.a].map(base);
    if (!ks.some(k => k.includes(q)) || skip?.(t.w)) continue;
    hits.push({ t, head: ks.some(k => k.startsWith(q)) ? 0 : 1, len: t.w.length });
  }
  return hits.sort((a, b) => a.head - b.head || a.len - b.len).slice(0, limit).map(h => h.t);
}

/**
 * 概要がまだない答えの語（アプリのデータにも用語集にもない語）。all = true ならアプリのデータにある語もふくめる
 * 続く字がある語（【ローマ】条約）は、続く字を付けた形（ローマ条約）の概要があるかで決める（「ローマ」の概要では足りない）
 * 戻り値は answerWords と同じ形
 */
export function uncoveredWords(db, data, g, { all = false } = {}) {
  return answerWords(data).filter(w => {
    const ws = ownForms(w.word, w.full);
    if (lookupGlossary(g, ws)) return false;
    return all || !ws.some(x => answerRecord(db, x));
  });
}

/** クロに送る一覧の文（問題文は入れない）。size 字ごとに分ける */
export function exportWordsText(words, data, { date = '', size = 12000 } = {}) {
  const chs = (data?.chapters || []).map(c => `第${c.n}章 ${c.title}`).join(' / ');
  const lines = words.map(w => `${w.word}${w.full ? `〔${w.full}〕` : ''}｜${w.ch ? `第${w.ch}章` : ''}｜${w.n}問｜${w.with.slice(0, 6).join('・')}`);
  const parts = [];
  let cur = [];
  for (const l of lines) {
    if (cur.length && [...cur, l].join('\n').length > size) { parts.push(cur); cur = []; }
    cur.push(l);
  }
  if (cur.length) parts.push(cur);
  return parts.map((ls, k) => [
    `ヨコ串世界史：概要がまだない一問一答の語（${date}・全${words.length}語・${k + 1}/${parts.length}）`,
    k === 0 && chs ? `章：${chs}` : '',
    '語〔続く字を付けた形〕｜はじめて出る章｜問題の数｜いっしょに問われる語',
    ...ls
  ].filter(Boolean).join('\n'));
}
