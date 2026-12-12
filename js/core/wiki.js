// 作品・建築の写真を Wikipedia / Wikimedia Commons から取得する。
// 画像そのものと作者・ライセンスは、表示するときに端末から Wikimedia に問い合わせる
// （作者・ライセンスは Commons に登録された情報をそのまま表示する）。
// データには「どの記事（またはどのファイル）の画像か」だけを書く：
//   "ja:アルハンブラ宮殿"   … 日本語版ウィキペディアの記事の代表画像
//   "en:The Gleaners"         … 英語版ウィキペディアの記事の代表画像
//   "File:Example.jpg"        … Wikimedia Commons のファイルを直接指定
import { lev } from './normalize.js';

const API = {
  ja: 'https://ja.wikipedia.org/w/api.php',
  en: 'https://en.wikipedia.org/w/api.php',
  commons: 'https://commons.wikimedia.org/w/api.php'
};
// 利用条件がはっきりした（自由に使える）ライセンスだけを使う
const FREE = /public domain|パブリックドメイン|^pd\b|\bpd-|cc0|cc[ -]?by|gfdl|free art license|attribution/i;
const cache = new Map();

/** "ja:記事名" / "en:Article" / "File:名前" を読む。読めなければ null */
export function parseImageSpec(spec) {
  const s = String(spec ?? '').trim();
  let m;
  if ((m = s.match(/^(?:File|Image|ファイル|画像):(.+)$/i))) return { wiki: 'commons', file: m[1].trim() };
  if ((m = s.match(/^(ja|en):(.+)$/))) return { wiki: m[1], article: m[2].trim() };
  return null;
}

/** ライセンス名が自由利用できるものか */
export const isFreeLicense = name => FREE.test(String(name ?? ''));

const strip = html => String(html ?? '')
  .replace(/<[^>]*>/g, ' ')
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
  .replace(/\s+/g, ' ').trim();

async function api(wiki, params, fetchImpl) {
  const url = `${API[wiki]}?${new URLSearchParams({ format: 'json', formatversion: '2', origin: '*', ...params })}`;
  const res = await fetchImpl(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/**
 * 画像の情報を返す：{ src, width, height, page, file, author, license, licenseUrl, title }
 * 画像がない・自由に使えるライセンスでないときは null。通信できないときも null（あとでもう一度試す）。
 */
export function imageInfo(spec, { fetch: fetchImpl = globalThis.fetch?.bind(globalThis), width = 640 } = {}) {
  const key = `${spec}|${width}`;
  if (!cache.has(key)) {
    cache.set(key, lookup(spec, fetchImpl, width).catch(() => { cache.delete(key); return null; }));
  }
  return cache.get(key);
}

async function lookup(spec, fetchImpl, width) {
  const p = parseImageSpec(spec);
  if (!p || !fetchImpl) return null;
  let file = p.file;
  if (p.article) {
    const d = await api(p.wiki, { action: 'query', prop: 'pageimages', piprop: 'name', pilicense: 'free', redirects: '1', titles: p.article }, fetchImpl);
    const page = d?.query?.pages?.[0];
    file = page?.pageimage;
    // 記事の名前が変わって見つからないとき（Wikipedia の記事は改名されることがある）は、
    // 記事名で検索していちばん近い記事の代表画像を使う
    if (!file && page?.missing) {
      const q = p.article.replace(/[()（）]/g, ' ').replace(/\s+/g, ' ').trim();
      const s = await api(p.wiki, { action: 'query', generator: 'search', gsrsearch: q, gsrlimit: '1', gsrnamespace: '0', prop: 'pageimages', piprop: 'name', pilicense: 'free' }, fetchImpl);
      file = s?.query?.pages?.[0]?.pageimage;
    }
    if (!file) return null;
  }
  const d = await api(p.wiki, {
    action: 'query', prop: 'imageinfo', iiprop: 'url|extmetadata', iiurlwidth: String(width),
    iiextmetadatafilter: 'Artist|LicenseShortName|LicenseUrl|UsageTerms|ObjectName',
    iiextmetadatalanguage: 'ja', titles: `File:${file}`
  }, fetchImpl);
  const ii = d?.query?.pages?.[0]?.imageinfo?.[0];
  if (!ii) return null;
  const md = ii.extmetadata || {};
  const license = strip(md.LicenseShortName?.value || md.UsageTerms?.value);
  if (!isFreeLicense(license)) return null;
  let author = strip(md.Artist?.value) || '作者不明';
  if (author.length > 70) author = author.slice(0, 68) + '…';
  return {
    src: ii.thumburl || ii.url,
    width: ii.thumbwidth || ii.width || null,
    height: ii.thumbheight || ii.height || null,
    page: ii.descriptionurl || `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file)}`,
    file,
    author,
    license,
    licenseUrl: md.LicenseUrl?.value || '',
    title: strip(md.ObjectName?.value) || file.replace(/\.[a-z0-9]+$/i, '').replace(/_/g, ' ')
  };
}

// ---- 語の概要（日本語版ウィキペディアの記事の冒頭）。アプリのデータに概要がない語に使う
const sumCache = new Map();
const KNUM = { '〇': 0, '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
const kanjiNum = m => (m.includes('十') ? (m.split('十')[0] ? KNUM[m.split('十')[0]] : 1) * 10 + (m.split('十')[1] ? KNUM[m.split('十')[1]] : 0) : Number([...m].map(c => KNUM[c]).join('')));
// 記事名とくらべるための形：空白・中黒・＝を外し、漢数字（九十五）を数字に、「カ条・ヵ条・ヶ条・箇条」を「か条」に
const nb = s => String(s ?? '').normalize('NFKC').replace(/[\s・=＝]/g, '').replace(/[一二三四五六七八九十〇]+/g, kanjiNum).replace(/[カヵヶ箇](?=条|所|国|月)/g, 'か').toLowerCase();

/**
 * 記事の冒頭の文を、短い概要にする：読み・原語・生没年などのかっこを外し、はじめの2文（長ければ1文）まで
 */
export function shortenExtract(text, max = 120) {
  let s = String(text ?? '').replace(/\s+/g, ' ').trim();
  // かっこの中（読み・原語・生没年など）を外す。入れ子のかっこもあるので、内側から何度か外す
  for (let k = 0; k < 4; k++) s = s.replace(/[（(][^（）()]*[）)]/g, '');
  s = s.replace(/\s+([、。])/g, '$1').replace(/\s{2,}/g, ' ').trim();
  const sents = s.match(/[^。]+。?/g) || [];
  let out = '';
  for (const [k, t] of sents.entries()) {
    if (k >= 2 || (out && (out + t).length > max)) break;
    out += t;
    if (out.length >= max * 0.6) break;
  }
  if (out.length > max + 40) out = `${out.slice(0, max)}…`;
  return out.trim();
}

/**
 * 語の概要を探す。words は書き方の候補（「マルクス=アウレリウス」なら「・」に置きかえた形も試す）。
 * 見つかれば { title, text, url }、記事がない・あいまいさ回避のページだけ・通信できないときは null
 */
export function wikiSummary(words, { fetch: fetchImpl = globalThis.fetch?.bind(globalThis) } = {}) {
  const list = [...new Set((Array.isArray(words) ? words : [words]).flatMap(w => {
    const s = String(w ?? '').replace(/^[『「]|[』」]$/g, '').trim();
    return s ? [s, s.replace(/[=＝]/g, '・')] : [];
  }))].slice(0, 6);
  const key = list.join('|');
  if (!list.length || !fetchImpl) return Promise.resolve(null);
  if (!sumCache.has(key)) sumCache.set(key, findSummary(list, fetchImpl).catch(() => { sumCache.delete(key); return null; }));
  return sumCache.get(key);
}

async function extracts(titles, fetchImpl, extra = {}) {
  const d = await api('ja', { action: 'query', prop: 'extracts|pageprops', ppprop: 'disambiguation', exintro: '1', explaintext: '1', redirects: '1', ...extra, ...(titles ? { titles: titles.join('|') } : {}) }, fetchImpl);
  const q = d?.query || {}, pages = q.pages || [];
  // 候補の名前 → 記事（表記の正規化・転送をたどる）
  const to = new Map();
  for (const n of q.normalized || []) to.set(n.from, n.to);
  for (const r of q.redirects || []) to.set(r.from, r.to);
  const follow = t => { let x = t; for (let k = 0; k < 4 && to.has(x); k++) x = to.get(x); return x; };
  // 「〜は、ドイツ人にみられる姓」のような名字・人名の一覧のページも、あいまいさ回避と同じに扱う
  const vague = t => /(にみられる姓|に多い姓|の姓。|の姓である|姓の一つ|人名。|の名前。|いくつかの意味|複数の意味)/.test(String(t).slice(0, 80));
  const ok = p => p && !p.missing && !p.invalid && !p.pageprops?.disambiguation && String(p.extract || '').trim().length > 10 && !vague(p.extract);
  return { pages, pick: t => pages.find(p => p.title === follow(t)), ok };
}

async function findSummary(list, fetchImpl) {
  const r = await extracts(list, fetchImpl);
  let page = list.map(r.pick).find(r.ok);
  if (!page) {
    // 記事名がちがうとき：検索して、同じ名前の記事か、「マルティン・ルター」のように名前の最後がその語の記事、
    // 「ルター (人物)」のようにかっこで区別した記事だけを使う（別の語の記事をまちがえて出さないため）
    const s = await extracts(null, fetchImpl, { generator: 'search', gsrsearch: list[0], gsrlimit: '5', gsrnamespace: '0' });
    // 表記が少しだけちがう記事（「コンスタンティヌス帝」→「コンスタンティヌス1世」）も、ちがう字が4分の1までなら使う
    const fits = t => list.some(w => {
      const b = nb(w), x = String(t).normalize('NFKC'), y = nb(x.replace(/\s*[（(][^（）()]*[）)]$/, ''));
      return y === b || (/[・=＝]/.test(x) && nb(x.split(/[・=＝]/).pop()) === b) || (b.length >= 4 && lev(y, b) <= Math.floor(b.length / 4));
    });
    page = s.pages.filter(s.ok).sort((a, b) => (a.index ?? 0) - (b.index ?? 0)).find(p => fits(p.title));
  }
  if (!page) return null;
  const text = shortenExtract(page.extract);
  return text ? { title: page.title, text, url: `https://ja.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}` } : null;
}
