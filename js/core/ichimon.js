// 一問一答（利用者が自分で読み込むデータ）。
// 公開しているアプリには含めず、利用者が持っているJSONファイルを読み込んで、このブラウザにだけ保存する。
// ファイルの形：{ format: 'yokogushi-ichimon', version: 1 か 2, title, chapters: [{ n, title }],
//   items: [{ id, ch, sec, q: '…【答え】…', y: 年, yq: 年の確かさ, r: [地域ID], a: 音声ファイル名, t: 秒,
//            （version 2）n: [補足], src: 出典, st: ★の数, p: ページ, g: 1（読み取りに推定がある）,
//            free: [[順不同の空欄の番号…]], img: 写真の指定（"event:<出来事のid>" か "File:…"）, old: [前の版の id] }] }
//   yq … 3 = 文中に年がある、2 = 文中に世紀がある、0 = 年号がなく前後の問題から推定
//   version 2 の文では、【答え】（四角の空欄）のほかに〈赤字〉（問題文の赤い字）も空欄にして答えさせる
// DOMを使わない（テストできる）。
import { matchTerms, base } from './normalize.js';

export const ICHIMON_FORMAT = 'yokogushi-ichimon';
const MARK = /【(.+?)】|〈(.+?)〉/g;
const BOX = /【(.+?)】/g;
export const NUM = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳';

/** 文の中の空欄の答え（【答え】と〈赤字〉、出てくる順） */
export const answersOf = text => [...String(text ?? '').matchAll(MARK)].map(m => m[1] ?? m[2]);
/** 四角の空欄（【】）の答えだけ */
export const boxAnswersOf = text => [...String(text ?? '').matchAll(BOX)].map(m => m[1]);

/** 文を「ふつうの文字」と「空欄（何番目の答えか・赤字の空欄か）」に分ける */
export function parts(text) {
  const out = [];
  let p = 0, i = 0;
  const s = String(text ?? '');
  for (const m of s.matchAll(MARK)) {
    if (m.index > p) out.push({ s: s.slice(p, m.index) });
    out.push(m[1] == null ? { i: i++, a: m[2], red: true } : { i: i++, a: m[1] });
    p = m.index + m[0].length;
  }
  if (p < s.length) out.push({ s: s.slice(p) });
  return out;
}

// 空欄のすぐあとに続く漢字・カタカナ・数字（【エドワード1】世 の「世」、【三帝】同盟 の「同盟」）
const TAIL = /^[一-龥々〆ァ-ヴー0-9０-９]{1,6}/;
/**
 * 空欄の答えに、空欄のすぐあとに続く字を付けた語（出てくる順）。概要を探す・年表の見出しに使う。
 * 「【エドワード1】世は」→ エドワード1世、「【アメリカ=イギリス（米英）】戦争」→ アメリカ=イギリス戦争、続く字がなければ答えのまま
 */
export function fullAnswers(text) {
  const s = String(text ?? ''), out = [];
  for (const m of s.matchAll(MARK)) {
    const a = m[1] ?? m[2], t = s.slice(m.index + m[0].length).match(TAIL)?.[0] || '';
    out.push(t ? String(a).replace(/（[^（）]+）$/, '').replace(/［|］/g, '') + t : a);
  }
  return out;
}

/** 答えを外した文（答えを【】〈〉なしで入れた文） */
export const plain = text => String(text ?? '').replace(MARK, (_, a, b) => a ?? b);

const unquote = s => s.replace(/^[『「"]+|[』」"]+$/g, '').trim();
const SUFFIX = /(大統領|国家主席|主席|首相|書記長|政権|政府)$/;
// 文字の種類（かっこの別名で、答えの終わりの部分を置きかえるときに使う）
const kind = c => (/[一-龥々〆]/.test(c) ? 'k' : /[ァ-ヴー=＝・]/.test(c) ? 'K' : /[0-9０-９]/.test(c) ? 'n' : 'o');

/**
 * 正解として認める書き方。
 * 「イェルサレム（エルサレム）」→ イェルサレム／エルサレム、「『コーラン』（クルアーン）」→ コーラン／クルアーン、
 * 「農業調整法（AAA）」→ 農業調整法／AAA、「ブッシュ（父）大統領」→ ブッシュ大統領／ブッシュ、
 * 「1905年」→ 1905、「マッキンリー大統領」→ マッキンリー、
 * 「サルゴン［1世］」（［］はなくてもよい部分）→ サルゴン1世／サルゴン、「X（A、B）」→ X／A／B、
 * 「ロシア二月（三月）」→ ロシア三月、「ドイツ（プロイセン）=フランス」→ ドイツ=フランス／プロイセン=フランス
 */
export function variants(answer) {
  const a0 = String(answer ?? '').trim();
  const out = new Set([a0]);
  const add = v => { v = unquote(String(v).trim()); if (v) out.add(v); };
  const bases = /［[^］]*］/.test(a0) ? [a0.replace(/［|］/g, ''), a0.replace(/［[^］]*］/g, '')] : [a0];
  for (const a of bases) {
    add(a);
    const end = a.match(/^(.+?)（([^（）]+)）$/);
    if (end) {
      add(end[1]);
      for (const y of end[2].split(/[、，,]/).map(x => x.trim()).filter(Boolean)) {
        if (y.length >= 2) add(y);
        // 答えの終わりの部分の言いかえ（「ロシア二月（三月）」→ ロシア三月）
        const x = end[1], last = x[x.length - 1];
        if (y.length < x.length && last === y[y.length - 1]) {
          let k = x.length;
          while (k > 0 && kind(x[k - 1]) === kind(y[0])) k--;
          if (k > 0) add(x.slice(0, k) + y);
        }
      }
    } else if (/（[^（）]+）/.test(a)) {
      add(a.replace(/（[^（）]+）/g, ''));
      // 「ドイツ（プロイセン）=フランス」→ プロイセン=フランス（かっこの前の語を置きかえる）
      add(a.replace(/([^=＝・（）]*)（([^（）]+)）/g, '$2'));
    }
  }
  for (const v of [...out]) {
    if (SUFFIX.test(v) && v.replace(SUFFIX, '').length >= 2) add(v.replace(SUFFIX, ''));
    if (/^前?\d+年$/.test(v)) add(v.replace(/年$/, ''));
  }
  return [...out];
}

/** 1つの空欄の採点。正解なら { how }、ちがえば null（年・数の答えは、数が同じときだけ正解） */
export function gradeBlank(input, answer, strict = false) {
  const t = String(input ?? '').trim();
  if (!t) return null;
  const num = s => String(s).normalize('NFKC').replace(/[\s年]/g, '').replace(/^紀元前/, '前');
  if (/^前?\d+年?$/.test(String(answer).trim())) {
    const x = num(t), y = num(answer);
    // 「〈81〉年」（1981年の略）は「1981」と書いても正解
    const short = /^\d{1,2}$/.test(y) && /^\d{4}$/.test(x) && x.endsWith(y.padStart(2, '0'));
    return x === y || short ? { how: 'exact', term: answer } : null;
  }
  return matchTerms(t, variants(answer), [], strict);
}

/**
 * 1つの問題の採点（すべての空欄）。free … 順不同の空欄の番号の組（[[0, 1]] なら①と②は入れかわってもよい）。
 * 戻り値：空欄ごとに { m: 採点の結果（null ならまちがい）, a: その欄の正解 }。順不同の組では、合った答えを a にする
 */
export function gradeItem(answers, inputs, free = [], strict = false) {
  const res = answers.map((a, i) => ({ m: gradeBlank(inputs[i], a, strict), a }));
  for (const group of free || []) {
    const g = group.filter(i => i >= 0 && i < answers.length);
    if (g.length < 2) continue;
    const left = [...g];
    const out = new Map();
    // まず書いた位置の答えに合うもの、つぎに組のほかの答えに合うものを当てる
    for (const i of g) {
      const m = gradeBlank(inputs[i], answers[i], strict);
      if (m) { out.set(i, { m, a: answers[i] }); left.splice(left.indexOf(i), 1); }
    }
    for (const i of g) {
      if (out.has(i)) continue;
      const j = left.find(j => gradeBlank(inputs[i], answers[j], strict));
      if (j != null) { out.set(i, { m: gradeBlank(inputs[i], answers[j], strict), a: answers[j] }); left.splice(left.indexOf(j), 1); }
    }
    for (const i of g) {
      if (out.has(i)) continue;
      const j = left.shift();
      out.set(i, { m: null, a: answers[j ?? i] });
    }
    for (const [i, r] of out) res[i] = r;
  }
  return res;
}

/** 年表に出すときの見出し（答えをつなげる）。答えが年だけのときは、文の書き出しを使う */
const DATE = /^前?\d+年(\d+月)?(\d+日)?$/;
export function titleOf(answers, text = '') {
  const names = answers.filter(a => !DATE.test(a)).map(a => unquote(a.replace(/（[^（）]+）$/, '')));
  if (!names.length && text) {
    const s = plain(text).replace(/^[^、。]*?前?\d+年(\d+月)?(\d+日)?(の|に|には|、)?/, '').replace(/。$/, '');
    return s.length > 18 ? `${s.slice(0, 17)}…` : s;
  }
  if (!names.length) return answers.join('・');
  return names.length <= 2 ? names.join('・') : `${names.slice(0, 2).join('・')}ほか`;
}

/** 読み込んだJSONを確かめて、アプリで使う形にする。使えなければ null */
export function prepare(raw) {
  if (!raw || raw.format !== ICHIMON_FORMAT || !Array.isArray(raw.items)) return null;
  const v2 = Number(raw.version) >= 2;
  const items = [];
  const seen = new Set();
  const strs = v => (Array.isArray(v) ? v : v ? [v] : []).map(String);
  for (const x of raw.items) {
    if (!x || typeof x.q !== 'string' || !x.id || seen.has(x.id)) continue;
    // version 1 には赤字の空欄がないので、〈〉は空欄にしない
    const text = v2 ? x.q : x.q.replace(/〈/g, '＜').replace(/〉/g, '＞');
    const answers = answersOf(text);
    const box = boxAnswersOf(text);
    if (!box.length) continue;
    const full = fullAnswers(text), red = parts(text).filter(p => p.a != null).map(p => !!p.red);
    seen.add(x.id);
    // 年のない問題（y が null・空）は null のまま（Number(null) の 0 年にしない）
    const y = x.y == null || x.y === '' ? NaN : Number(x.y);
    const free = (Array.isArray(x.free) ? x.free : []).filter(Array.isArray)
      .map(g => g.map(Number).filter(i => Number.isInteger(i) && i >= 0 && i < answers.length)).filter(g => g.length >= 2);
    items.push({
      id: String(x.id), ch: Number(x.ch) || 0, sec: String(x.sec ?? ''), text, answers, box,
      y: Number.isFinite(y) ? y : null, yq: Number(x.yq) || 0,
      regions: strs(x.r),
      audio: x.a ? String(x.a) : '', t: Number(x.t) || 0,
      notes: strs(x.n), src: x.src ? String(x.src) : '', stars: Number.isFinite(Number(x.st)) && x.st != null ? Number(x.st) : null,
      page: Number(x.p) || null, guess: !!x.g, free, img: x.img ? String(x.img) : '', old: strs(x.old),
      full, title: titleOf(full.filter((_, i) => !red[i]), text)
    });
  }
  if (!items.length) return null;
  const chapters = (Array.isArray(raw.chapters) ? raw.chapters : [])
    .map(c => ({ n: Number(c.n), title: String(c.title ?? '') }))
    .filter(c => Number.isFinite(c.n) && items.some(it => it.ch === c.n));
  return {
    title: String(raw.title || '一問一答'), note: String(raw.note || ''), version: v2 ? 2 : 1,
    items, chapters, byId: new Map(items.map(it => [it.id, it]))
  };
}

/** 前の版の id → この版の id（版を読みかえたときに、復習の記録を引き継ぐため） */
export function oldIdMap(data) {
  const m = new Map();
  for (const it of data?.items || []) for (const o of it.old) if (!data.byId.has(o)) m.set(o, it.id);
  return m;
}

/** 写真の指定。"event:<id>" ならアプリの出来事の写真（なければ null） */
export function imageOf(db, it) {
  if (!it?.img) return null;
  if (it.img.startsWith('event:')) {
    const e = db?.byKey?.get(it.img);
    return e?.image ? { image: e.image, imageVerified: !!e.imageVerified, key: e.key } : null;
  }
  return { image: it.img, imageVerified: false };
}

/** JSONの文字列を読む。エラーなら { error } */
export function parseFile(text) {
  let raw;
  try { raw = JSON.parse(String(text ?? '').replace(/^﻿/, '')); } catch { return { error: 'JSONとして読めませんでした' }; }
  if (raw?.format !== ICHIMON_FORMAT) return { error: '一問一答のデータではありません（format が yokogushi-ichimon ではありません）' };
  const data = prepare(raw);
  if (!data) return { error: '問題が1つも見つかりませんでした' };
  return { raw, data };
}

/**
 * 出題の対象。
 * opt.from / opt.to … 年の範囲（全範囲の端なら、それより前・後の問題も含める）
 * opt.chapters … 章の番号（空ならすべて）
 * opt.groups と regionsOf … 地域をえらんだときだけ地域でしぼる
 * opt.stars … ★の数（空ならすべて。★のない版の問題はしぼらない）
 */
export function pool(data, opt = {}, range = [-Infinity, Infinity], regionsOf = null) {
  if (!data) return [];
  const lo = opt.from == null || opt.from <= range[0] ? -Infinity : opt.from;
  const hi = opt.to == null || opt.to >= range[1] ? Infinity : opt.to;
  const chs = new Set((opt.chapters || []).map(Number));
  const regs = opt.groups?.length && regionsOf ? new Set(regionsOf(opt.groups)) : null;
  const stars = new Set((opt.stars || []).map(Number));
  return data.items.filter(it => (it.y == null || (it.y >= lo && it.y <= hi))
    && (!chs.size || chs.has(it.ch))
    && (!stars.size || it.stars == null || stars.has(it.stars))
    && (!regs || it.regions.some(r => regs.has(r))));
}

/** 年表に出す問題（文中に年か世紀があるもの）。地域・年の範囲で取り出す */
export function timelineItems(data, regionId, a, b) {
  if (!data) return [];
  return data.items.filter(it => it.yq >= 2 && it.y != null && it.y >= a && it.y <= b && it.regions.includes(regionId));
}

/**
 * 一問一答の問題と、アプリの出来事を結びつける（答えの語が出来事の名前・別名と同じで、地域と年が近いもの）。
 * 結びついた問題は年表に別の行を作らず、その出来事の行に「一問一答」の印を付ける。
 * 戻り値 { byEvent: Map(出来事のkey → 問題の配列), merged: Set(問題のid) }
 */
export function linkEvents(data, events) {
  const byEvent = new Map(), merged = new Set();
  if (!data) return { byEvent, merged };
  const names = new Map();
  for (const e of events) {
    for (const n of [e.title, ...(e.answers || [])]) {
      const k = base(n);
      if (k.length < 2) continue;
      if (!names.has(k)) names.set(k, []);
      names.get(k).push(e);
    }
  }
  const tol = { 3: 3, 2: 60, 0: 80 };
  for (const it of data.items) {
    if (it.y == null) continue;
    let hit = null;
    for (const a of [...new Set([...(it.full || []).filter((_, i) => (it.box || []).includes(it.answers[i])), ...(it.box || it.answers)])]) {
      for (const v of variants(a)) {
        const cands = (names.get(base(v)) || []).filter(e => e.regions.some(r => it.regions.includes(r)) && Math.abs(e.year - it.y) <= (tol[it.yq] ?? 80));
        if (cands.length) { hit = cands.sort((x, y) => Math.abs(x.year - it.y) - Math.abs(y.year - it.y))[0]; break; }
      }
      if (hit) break;
    }
    if (!hit) continue;
    merged.add(it.id);
    if (!byEvent.has(hit.key)) byEvent.set(hit.key, []);
    byEvent.get(hit.key).push(it);
  }
  return { byEvent, merged };
}

// ---- 問題の年：文に年が書いていない問題は、前後の問題からの推定（y）を、アプリのデータで決めなおす
const CENT_PHRASE = /(前)?(\d{1,2})世紀(前半|後半|半ば|初め|初頭|末期|末|中ごろ|中頃|中葉|前期|中期|後期)?/;
/** 文に書いてある世紀（ちがう世紀が2つ以上書いてあれば null）。紀元前はマイナス */
export function centuryInText(text) {
  const cs = new Set([...plain(text).normalize('NFKC').matchAll(new RegExp(CENT_PHRASE.source, 'g'))].map(m => (m[1] ? -1 : 1) * Number(m[2])).filter(Boolean));
  return cs.size === 1 ? [...cs][0] : null;
}
// その世紀のまん中の年（12世紀 → 1150、前5世紀 → 前450）
const midOf = c => (c > 0 ? (c - 1) * 100 + 50 : c * 100 + 50);
const centOf = y => (y > 0 ? Math.floor((y - 1) / 100) + 1 : -(Math.floor((-y - 1) / 100) + 1));

// 並べるときの比べ方（配列を前から順に比べる）
const lex = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; };

const yearIdx = new WeakMap();
/** アプリのデータの名前の索引（年を決めるのに使う。出来事は文の中からも探すので、3字以上の名前の一覧も作る） */
function yearIndex(db) {
  if (yearIdx.has(db)) return yearIdx.get(db);
  const ev = new Map(), person = new Map(), inText = new Map();
  const put = (m, k, x) => { if (!k) return; if (!m.has(k)) m.set(k, []); if (!m.get(k).includes(x)) m.get(k).push(x); };
  for (const e of db.events || []) for (const n of [e.title, ...(e.answers || [])]) {
    const k = base(n);
    put(ev, k, e);
    // 文の中から探す名前は、はじめの2字で引けるようにしておく（問題が多くても速く探せるように）
    if (k.length >= 3) { const h = k.slice(0, 2); if (!inText.has(h)) inText.set(h, []); inText.get(h).push({ k, e, name: n }); }
  }
  for (const r of db.rulers || []) for (const n of [r.name, ...(r.aliases || [])]) put(person, base(n), r);
  // noYear … 名前が今の国名と同じで、答えに出てきても時代の手がかりにならない国（ウクライナなど）
  for (const p of db.polities || []) if (!p.noYear) for (const n of [p.name, ...(p.aliases || [])]) put(person, base(n), p);
  const out = { ev, person, inText };
  yearIdx.set(db, out);
  return out;
}

/**
 * 問題の年を決めなおす（DB.setIchimon で一問一答を読み込んだときに1回）。
 * 文に年が書いてある問題（yq 3）はそのまま。文に世紀だけ書いてある問題（yq 2）は、年がその世紀に入るようにする。
 * 文に年も世紀もない問題（yq 0）は、前後の問題からの推定を y0 に残して、次の順で決める：
 *   1. 答えの語がアプリの出来事（同じ名前の出来事が1つだけ）… その出来事の年（推測ではない。2つ以上なら推測）
 *   2. 文に出てくる出来事（答えの人物・王朝の時代に合うもの、答えの語のもの、長い名前、推定に近いもの）… その期間の中で（推測）
 *   3. 答えの語がアプリの人物・王朝/国家 … その在位・時代の中で、推定にいちばん近い年（推測）
 *   4. 手がかりなし … 前後の問題からの推定のまま（推測）
 * it.yk に決め方（'text' 'cent' 'ans' 'same' 'named' 'person' 'guess'）、it.yw にもとにした語、it.ys にその期間を入れる
 */
export function settleYears(data, db) {
  if (!data) return data;
  const idx = yearIndex(db || {});
  for (const it of data.items) {
    if (it.yk) continue;
    if (it.yq === 3) { it.yk = 'text'; continue; }
    if (it.yq === 2) {
      it.yk = 'cent';
      const c = centuryInText(it.text);
      if (c && (it.y == null || centOf(it.y) !== c)) { it.y0 = it.y; it.y = midOf(c); }
      continue;
    }
    const est = it.y;
    it.y0 = est;
    const near = regs => !it.regions.length || (regs || []).some(r => it.regions.includes(r));
    // 答えの語の書き方（空欄のあとに字が続く語は、続く字を付けた形で。年だけの答えは使わない）
    const keys = new Map();
    it.answers.forEach((a, i) => {
      if (isDateAnswer(a)) return;
      for (const f of ownForms(a, it.full?.[i])) for (const v of variants(f)) { const k = base(v); if (k && !keys.has(k)) keys.set(k, answerLabel(v)); }
    });
    // 答えの人物・王朝/国家の時代（同じ名前が地域内に2つ以上あれば、どれか分からないので使わない）
    const cons = [];
    for (const k of keys.keys()) {
      const xs = (idx.person.get(k) || []).filter(x => near([x.region]));
      if (xs.length !== 1) continue;
      const x = xs[0], span = x.kind === 'ruler' ? [x.from, x.to] : [x.start, x.end];
      if (span.every(Number.isFinite) && !cons.some(c => c.x === x)) cons.push({ x, span, name: x.name });
    }
    const dist = (y, [a, b]) => (y < a ? a - y : y > b ? y - b : 0);
    const cost = y => cons.reduce((s, c) => s + dist(y, c.span), 0);
    // [a, b] の中で、答えの人物・王朝の時代にいちばん合い、推定にいちばん近い年
    const best = (a, b) => {
      let r = null;
      for (const p0 of [est ?? a, ...cons.flatMap(c => c.span)]) {
        const p = Math.min(Math.max(p0, a), b), c = cost(p), d = est == null ? 0 : Math.abs(p - est);
        if (!r || c < r.c || (c === r.c && d < r.d)) r = { p, c, d };
      }
      return r;
    };
    // 出来事の候補：答えの語の出来事と、文に出てくる出来事（地域が合うもの）
    const t = baseText(it), cands = new Map();
    for (const [k, form] of keys) for (const e of idx.ev.get(k) || []) if (!cands.has(e)) cands.set(e, { e, ans: true, name: form, len: k.length });
    const ansEv = [...cands.keys()];
    for (let i = 0; i + 2 < t.length; i++) for (const x of idx.inText.get(t.slice(i, i + 2)) || []) {
      if (!t.startsWith(x.k, i) || !near(x.e.regions)) continue;
      const c = cands.get(x.e);
      if (!c) cands.set(x.e, { e: x.e, ans: false, name: x.name, len: x.k.length });
      else if (!c.ans && x.k.length > c.len) Object.assign(c, { name: x.name, len: x.k.length });
    }
    let pick = null;
    for (const c of cands.values()) {
      const r = best(c.e.year, c.e.end ?? c.e.year);
      const rank = [r.c, c.ans ? 0 : 1, near(c.e.regions) ? 0 : 1, -c.len, r.d];
      if (!pick || lex(rank, pick.rank) < 0) pick = { ...c, r, rank };
    }
    if (pick) {
      const e = pick.e, sure = pick.ans && ansEv.filter(x => near(x.regions)).length === 1 && near(e.regions) && cost(e.year) === 0;
      it.y = sure ? e.year : pick.r.p;
      it.yk = sure ? 'ans' : pick.ans ? 'same' : 'named';
      it.yw = String(pick.name).replace(/（[^（）]+）$/, '');
      it.ys = [e.year, e.end ?? e.year];
      continue;
    }
    if (cons.length) {
      const r = best(-Infinity, Infinity), main = cons.find(c => dist(r.p, c.span) === 0) || cons[0];
      if (est == null || r.p !== est) { it.y = r.p; it.yk = 'person'; it.yw = main.name; it.ys = main.span; continue; }
    }
    it.yk = 'guess';
  }
  return data;
}

/**
 * 問題の年の書き方。
 * 戻り値：{ short: 一覧の年（「1189」「12世紀」）, long: 問題のシートの年（何から決めたか）, guess: 推測の年か }
 */
export function yearLabel(it) {
  if (it?.y == null) return { short: '', long: '—', guess: false };
  const y = it.y, fy = y < 0 ? `前${-y}` : `${y}`, k = it.yk || (it.yq === 3 ? 'text' : it.yq === 2 ? 'cent' : 'guess');
  const span = ([a, b]) => (a === b ? `${a < 0 ? `前${-a}` : a}年` : `${a < 0 ? `前${-a}` : a}〜${b < 0 ? `前${-b}` : b}年`);
  if (k === 'text') return { short: fy, long: `${fy}年`, guess: false };
  if (k === 'cent') {
    const c = centOf(y), ct = c > 0 ? `${c}世紀` : `前${-c}世紀`;
    const m = plain(it.text).normalize('NFKC').match(CENT_PHRASE);
    const phrase = m && (m[1] ? -1 : 1) * Number(m[2]) === c ? m[0] : ct;
    return { short: ct, long: `${phrase}（文に書いてある世紀）`, guess: false };
  }
  if (k === 'ans') return { short: fy, long: `${it.ys && it.ys[0] !== it.ys[1] ? span(it.ys) : `${fy}年`}（答えの「${it.yw}」の年）`, guess: false };
  const why = k === 'named' ? `文に出てくる「${it.yw}」（${span(it.ys)}）から`
    : k === 'same' ? `答えの「${it.yw}」と同じ名前の出来事がいくつかあり、そのうち${span(it.ys)}のもの`
    : k === 'person' ? `答えの「${it.yw}」の時代（${span(it.ys)}）から`
      : '前後の問題から。文に年の手がかりがありません';
  return { short: fy, long: `${fy}年ごろ（推測：${why}）`, guess: true };
}

/** 答えが年・日付だけか（「1295年」など。概要を出す語ではない） */
export const isDateAnswer = a => DATE.test(String(a ?? '').trim()) || /^前?\d+$/.test(String(a ?? '').trim());

const recCache = new WeakMap();
/** アプリのデータの名前の索引（表記をそろえた名前 → 出来事・人物・王朝/国家） */
function recordIndex(db) {
  if (recCache.has(db)) return recCache.get(db);
  const idx = new Map();
  const add = (name, rec) => {
    const k = base(name);
    if (!k) return;
    if (!idx.has(k)) idx.set(k, []);
    if (!idx.get(k).includes(rec)) idx.get(k).push(rec);
  };
  for (const e of db.events) for (const t of [e.title, ...(e.answers || [])]) add(t, e);
  for (const r of db.rulers) for (const t of [r.name, ...(r.aliases || [])]) add(t, r);
  for (const p of db.polities) for (const t of [p.name, ...(p.aliases || []), ...(p.names || []).map(n => n[1])]) add(t, p);
  recCache.set(db, idx);
  return idx;
}

/**
 * 一問一答の答えの語に当たる、アプリのデータの項目（出来事・人物・王朝/国家）。なければ null。
 * 名前・別名が（表記ゆれをそろえて）同じものだけを使い、いくつかあれば、ctx（その問題の地域と年）に近いものを選ぶ
 * （「パリ条約」なら、問題の年にいちばん近いパリ条約）。
 */
export function answerRecord(db, answer, ctx = {}) {
  if (isDateAnswer(answer)) return null;
  const idx = recordIndex(db);
  const cands = [...new Set(variants(answer).flatMap(v => idx.get(base(v)) || []))];
  if (cands.length <= 1) return cands[0] || null;
  const y = ctx.y, regs = ctx.regions || [];
  const span = x => (x.kind === 'event' ? [x.year, x.end ?? x.year] : x.kind === 'ruler' ? [x.from, x.to] : [x.start, x.end]);
  const regOf = x => (x.kind === 'event' ? x.regions : [x.region || db.polityById?.get(x.parent)?.region]);
  const score = x => {
    const [a, b] = span(x);
    const d = y == null ? 0 : y < a ? a - y : y > b ? y - b : 0;
    const far = regs.length && !regOf(x).some(r => regs.includes(r)) ? 1000 : 0;
    return far + Math.min(d, 999) + ({ event: 0, ruler: 0.1, polity: 0.2 }[x.kind] || 0.3);
  };
  return cands.sort((p, q) => score(p) - score(q))[0];
}

/** 問題の答えの語を探すときの候補（空欄のあとに続く字を付けた語、答えそのもの） */
export function wordForms(it, a) {
  return formsOf(a, fullOf(it, a));
}

/** 問題 it での答え a の、空欄のあとに続く字を付けた形（なければ null） */
export function fullOf(it, a) {
  const i = it?.answers?.indexOf(a) ?? -1;
  return i >= 0 ? it.full?.[i] ?? null : null;
}

/**
 * 答えの語 a と、空欄のあとに続く字を付けた語 f から、探す形の候補（長いものから。最後が a）
 */
export function formsOf(a, f) {
  if (!f || f === a) return [a];
  // 続く字は長いものから順に短くして試す（【エドワード1】世時代 → エドワード1世時代・エドワード1世時・エドワード1世）
  const label = String(a).replace(/（[^（）]+）$/, '').replace(/［|］/g, '');
  if (!f.startsWith(label)) return [f, a];
  const tail = f.slice(label.length), out = [];
  for (let k = tail.length; k >= 1; k--) out.push(label + tail.slice(0, k));
  return [...out, a];
}

// 語のうしろに付いても別の語にならない字（【カーター】大統領・【グプタ朝】時代・【日露戦争】後 など）
// 組み合わせてもよい（【アウグストゥス】帝時代・【ブッシュ】大統領政権下）。「王国」「帝国」「朝」「派」は別の語になることが多いので入れない
const MINOR_TAIL = /^(?:大統領|首相|議長|主席|第一書記|書記長|将軍|総督|女王|国王|皇帝|王|帝|政権|内閣|率|率い|指揮|主導|指導|治世|時代|期|末期|初期|前期|中期|後期|以後|以降|以前|以来|後|中|前|下|直後|直前|開始|滅亡|断絶|最後|側|出身|勢力|一族|一派|軍|系|風|人|商人|領|各地|南部|北部|中部|東部|西部|南岸|北岸|流域|中流域|沿|沿岸|郊外|付近|周辺|駐在|内)+$/;

/** 答えの語 a に続く字が、別の語をつくらない付け足しか（答えの語が2字以上のときだけ。「武」＋「王」は別の語） */
export function minorTail(a, f) {
  const label = String(a ?? '').replace(/（[^（）]+）$/, '').replace(/［|］/g, '');
  return !!f && label.length >= 2 && f.startsWith(label) && MINOR_TAIL.test(f.slice(label.length));
}

/**
 * その語そのものの形（続く字がある語は、答えの語だけの形を入れない）。
 * 「【ローマ】条約」は「ローマ条約」の語で、「ローマ」は別の語なので、概要や問題はこの形で探す。
 * 続く字が「大統領」「時代」のような付け足しなら、答えの語だけの形もその語のうち（【カーター】大統領 → カーター）
 */
export function ownForms(a, f) {
  const fs = formsOf(a, f);
  return fs.length > 1 && !minorTail(a, f) ? fs.slice(0, -1) : fs;
}

/** 答えの語の見出し（「（エルサレム）」のような別名や『』を外す） */
export const answerLabel = a => unquote(String(a ?? '').replace(/（[^（）]+）$/, '').trim()) || String(a ?? '');

/** 音声の位置（秒）を「12:34」に */
export const clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

// ---- 用語検索：読み込んだ一問一答の文から探す
const textKey = new WeakMap();
const baseText = it => { if (!textKey.has(it)) textKey.set(it, base(plain(it.text))); return textKey.get(it); };

/**
 * 一問一答の文に query が入っている問題（答えの語に入っているものを先に、そのあとは問題の順）。
 * アプリのデータ（出来事・人物・王朝）にない語も、一問一答に出てくれば見つかる
 */
export function searchIchimon(data, query, limit = 8) {
  const q = base(query);
  if (!data || !q) return [];
  const hits = [];
  for (const it of data.items) {
    if (!baseText(it).includes(q)) continue;
    hits.push({ it, inAnswer: it.answers.some(a => base(a).includes(q)) });
  }
  hits.sort((a, b) => b.inAnswer - a.inAnswer);
  return hits.slice(0, limit).map(h => h.it);
}

/** 検索結果に出す、問題文の一部（探した語のまわり） */
export function snippet(it, query, len = 40) {
  const s = plain(it.text), q = String(query ?? '').trim();
  if (s.length <= len) return s;
  const i = q ? s.indexOf(q) : -1;
  const from = i < 0 ? 0 : Math.max(0, Math.min(i - 12, s.length - len));
  return `${from > 0 ? '…' : ''}${s.slice(from, from + len)}${from + len < s.length ? '…' : ''}`;
}

// ---- 答えの語の「一問一答でのまとめ」：その語が答えになっている問題・文に出てくる問題と、いっしょに問われる語
const wordIdx = new WeakMap();
const labelOf = a => answerLabel(String(a ?? '').replace(/［|］/g, ''));
/** 答えの語（空欄のあとに字が続くときは、続く字を付けた語）→ [{ it, i }] */
function wordIndex(data) {
  if (!wordIdx.has(data)) {
    const m = new Map();
    const add = (k, x) => { if (!k) return; const l = m.get(k) || []; if (!l.some(y => y.it === x.it && y.i === x.i)) l.push(x); m.set(k, l); };
    // 空欄のあとに字が続く答え（【ローマ】条約）は、続く字を付けた形（ローマ条約）だけで引く（「ローマ」は別の語）。
    // 続く字が付け足しだけなら（【カーター】大統領）、答えの語（カーター）でも引く
    for (const it of data.items) it.answers.forEach((a, i) => {
      const w = labelOf(a), f = labelOf(it.full?.[i]);
      if (f && f !== w) { add(base(f), { it, i }); if (minorTail(w, f)) add(base(w), { it, i }); } else add(base(w), { it, i });
    });
    wordIdx.set(data, m);
  }
  return wordIdx.get(data);
}

/**
 * 語 words（同じ語の書き方の候補。先頭がいちばん長い形）について、読み込んだ一問一答から集める。
 * 戻り値：{ asAnswer: [{ it, i }]（その語が答えの問題）, inText: [it]（文に出てくるだけの問題）,
 *          related: [{ word, it, n }]（いっしょに問われる語。多い順）, count: 問題の数 }。current（いま解いた問題）はポイントから外す
 */
export function wordInfo(data, words, { current = null, maxRelated = 14 } = {}) {
  const out = { asAnswer: [], inText: [], related: [], count: 0 };
  if (!data) return out;
  const keys = [...new Set((Array.isArray(words) ? words : [words]).map(w => base(labelOf(w))).filter(Boolean))];
  if (!keys.length) return out;
  const idx = wordIndex(data), self = new Set(keys);
  const asAnswer = [], seenIt = new Set();
  for (const k of keys) for (const x of idx.get(k) || []) if (!seenIt.has(x.it)) { seenIt.add(x.it); asAnswer.push(x); }
  // 文に出てくるだけの問題（1字の語は、ほかの語の一部にまぎれるので探さない）
  const k0 = keys.find(k => k.length >= 2);
  const inText = k0 ? data.items.filter(it => !seenIt.has(it) && baseText(it).includes(k0)) : [];
  // いっしょに問われる語：同じ問題の空欄（四角は3、赤字は2）、補足の赤字（1）、文に出てくる問題の四角の空欄（1）
  const score = new Map();
  const bump = (it, i, w) => {
    const word = labelOf(it.full?.[i] && it.full[i] !== it.answers[i] ? it.full[i] : it.answers[i]);
    const b = base(word);
    if (!b || self.has(b) || self.has(base(labelOf(it.answers[i]))) || isDateAnswer(it.answers[i])) return;
    const r = score.get(b) || { word, it, n: 0, first: score.size };
    r.n += w; score.set(b, r);
  };
  for (const { it, i: self_i } of asAnswer) {
    it.answers.forEach((a, i) => { if (i !== self_i) bump(it, i, it.box.includes(a) ? 3 : 2); });
    for (const n of it.notes || []) for (const m of String(n).matchAll(/〈(.+?)〉/g)) {
      const w = labelOf(m[1]), b = base(w);
      if (b && !self.has(b) && !isDateAnswer(w)) { const r = score.get(b) || { word: w, it, n: 0, first: score.size }; r.n += 1; score.set(b, r); }
    }
  }
  for (const it of inText) it.answers.forEach((a, i) => { if (it.box.includes(a)) bump(it, i, 1); });
  out.related = [...score.values()].sort((a, b) => b.n - a.n || a.first - b.first).slice(0, maxRelated).map(({ word, it, n }) => ({ word, it, n }));
  // ポイントに出す順：★の多い（よく出る）問題、短い文から
  const rank = it => [-(it.stars ?? 1), it.text.length];
  const cmp = (a, b) => { const [x1, x2] = rank(a), [y1, y2] = rank(b); return x1 - y1 || x2 - y2; };
  out.asAnswer = asAnswer.filter(x => x.it !== current).sort((a, b) => cmp(a.it, b.it));
  out.inText = inText.filter(it => it !== current).sort(cmp);
  out.count = asAnswer.length + inText.length;
  return out;
}

/**
 * 読み込んだ一問一答の答えの語の一覧（年だけの答えは入れない）。
 * 戻り値：[{ word: 答えの見出し, full: 空欄のあとに続く字を付けた語（ちがうときだけ）, ch: はじめて出る章, n: 問題の数,
 *           with: [いっしょに問われる語（同じ問題の空欄。多い順）] }]（はじめて出る順）
 */
export function answerWords(data) {
  if (!data) return [];
  const words = new Map();
  for (const it of data.items) {
    const ws = it.answers.map((a, i) => ({ a, i, label: labelOf(a), full: labelOf(it.full?.[i]) })).filter(x => x.label && !isDateAnswer(x.a));
    // 同じ答えでも、空欄のあとに続く字がちがえば別の語（「ローマ」と「ローマ条約」）。付け足しだけなら同じ語（「カーター」と「カーター大統領」）
    const keyOf = x => base(x.full && x.full !== x.label && !minorTail(x.label, x.full) ? x.full : x.label);
    for (const x of ws) {
      const k = keyOf(x);
      const w = words.get(k) || { word: x.label, full: x.full && x.full !== x.label ? x.full : '', ch: it.ch, n: 0, co: new Map() };
      w.n++;
      for (const y of ws) {
        if (y === x) continue;
        const ky = keyOf(y);
        if (ky === k) continue;
        const c = w.co.get(ky) || { word: y.full && y.full !== y.label ? y.full : y.label, n: 0 };
        c.n += it.box.includes(y.a) ? 2 : 1; w.co.set(ky, c);
      }
      words.set(k, w);
    }
  }
  return [...words.values()].map(({ co, ...w }) => ({ ...w, with: [...co.values()].sort((a, b) => b.n - a.n).map(c => c.word) }));
}
