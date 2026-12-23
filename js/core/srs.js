// 復習の間隔（間隔反復）。DOMに依存しない（テストできる）。
// まちがえたら箱0（当日中・10分後）に戻る。正解するたびに箱が1つ進み、
// 1日後 → 3日後 → 7日後 → 14日後 → 30日後 と間をのばす。箱6で「覚えた」。
export const DAY = 86400e3;
export const INTERVAL_DAYS = [0, 1, 3, 7, 14, 30];
export const LEARNED = 6;
export const RETRY_MINUTES = 10;

/** 解答結果から次の状態を作る */
export function nextReview(prev, ok, now = Date.now()) {
  const lapses = prev?.lapses || 0;
  if (!ok) return { box: 0, due: now + RETRY_MINUTES * 60e3, lapses: lapses + 1, last: now };
  const box = Math.min((prev?.box ?? 0) + 1, LEARNED);
  return { box, due: box >= LEARNED ? null : now + INTERVAL_DAYS[box] * DAY, lapses, last: now };
}

/** 期限が来ている復習 */
export function dueItems(items, now = Date.now()) {
  return Object.values(items || {})
    .filter(it => it.due != null && it.due <= now)
    .sort((a, b) => a.due - b.due);
}

/** 箱ごとの件数 */
export function boxCounts(items) {
  const c = Array(LEARNED + 1).fill(0);
  for (const it of Object.values(items || {})) c[Math.min(it.box ?? 0, LEARNED)]++;
  return c;
}

/** 連続学習日数（今日か昨日まで続いている日数） */
export function streakDays(days, now = Date.now()) {
  const set = new Set(days || []);
  const key = t => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
  let t = now;
  if (!set.has(key(t))) t -= DAY;
  let n = 0;
  while (set.has(key(t))) { n++; t -= DAY; }
  return n;
}

// ---- 忘却曲線（一問一答の「忘れていそうな度合い」）
// 覚えている割合 R = e^(−t/S)（t：最後に解いてからの日数）。エビングハウスの忘却曲線にならって、
// 一度覚えた（まちがえて答えを見た）だけなら1日で約37%まで下がるとする（S = 1日）。
// 続けて正解するほど忘れにくくなる（S がのびる）。S は、上の復習の間隔（1・3・7・14・30日後）が
// ちょうど「忘れかけ」（60%を切るころ）に来るように決めてある。
export const STABILITY_DAYS = [1, 2, 6, 14, 28, 60, 120];

/** 記憶の安定度（日）。streak：続けて正解した回数（最後にまちがえたなら 0） */
export function stability(streak) {
  const n = Math.max(0, Math.floor(streak || 0)), last = STABILITY_DAYS.length - 1;
  return n <= last ? STABILITY_DAYS[n] : Math.min(STABILITY_DAYS[last] * 2 ** (n - last), 3650);
}

/** 覚えていそうな割合（0〜1）。rec：{ t: 最後に解いた時刻, ok: そのとき正解か, n: 続けて正解した回数 } */
export function retention(rec, now = Date.now()) {
  const t = Math.max(0, now - rec.t) / DAY;
  return Math.exp(-t / stability(rec.ok ? rec.n : 0));
}

/**
 * 忘れていそうな度合いの段階（1 まだ覚えていそう 〜 7 すっかり忘れていそう）。min：その段階の覚えていそうな割合の下限。
 * 第30版までは5段階で、20%未満はまとめて段階5だった（第31版で5・6・7に分けた）
 */
export const FORGET_STAGES = [
  { n: 1, name: 'まだ覚えていそう', min: 0.8 },
  { n: 2, name: '少しあやしい', min: 0.6 },
  { n: 3, name: '忘れかけ', min: 0.4 },
  { n: 4, name: 'かなり忘れていそう', min: 0.2 },
  { n: 5, name: 'ほとんど忘れていそう', min: 0.05 },
  { n: 6, name: 'ほぼ消えていそう', min: 0.01 },
  { n: 7, name: 'すっかり忘れていそう', min: 0 }
];

export const stageOf = r => FORGET_STAGES.find(s => r >= s.min).n;
export const forgetStage = (rec, now = Date.now()) => stageOf(retention(rec, now));

/** 続けて正解した回数ごとに、各段階に入るまでの日数（[段階2に入る日, 段階3, …, 段階7]） */
export const stageStartDays = streak => FORGET_STAGES.slice(0, -1).map(s => stability(streak) * Math.log(1 / s.min));

/**
 * 「○日以上解いていない問題」の境目の時刻：最後に解いたのがこれより前なら、days 日以上解いていない。
 * 日数はこの端末の日付で数える（5日前の夜に解いた問題は、今日の朝でも「5日」。1なら、今日解いた問題だけを外す）
 */
export function idleBefore(days, now = Date.now()) {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - (days - 1)).getTime();
}

/** 解答の記録を足す（古い解答は無視）。続けて正解した回数と解いた回数を数える */
export function nextRecall(rec, ok, t) {
  if (rec && t < rec.t) return rec;
  return { t, ok: !!ok, n: ok ? (rec?.ok ? rec.n : 0) + 1 : 0, c: (rec?.c || 0) + 1 };
}
