// 用語の概要シートと、作品・建築の写真（クイズ・年表・データ確認で共通）
import { esc, fmtYear, fmtSpan, yearText } from '../core/util.js';
import { imageInfo } from '../core/wiki.js';
import { loadGlossary, lookupGlossary } from '../core/glossary.js';
import { answerRecord, answerLabel, isDateAnswer, wordForms, ownForms, fullOf, wordInfo, parts as ichParts } from '../core/ichimon.js';
import { base } from '../core/normalize.js';
import { searchPlaces, periodText, placesOf, PLACE_KIND } from '../core/places.js';
import { openSheet, closeSheet, badges, ICON, openIchimon, yokoPanel, ichimonLinks } from './common.js';

export const KIND_LABEL = { event: '出来事', ruler: '人物', polity: '王朝・国家' };
// 人物の title は「皇帝」などの称号なので、名前には使わない（出来事だけ title が名前）
export const itemName = x => (x?.kind === 'event' ? x.title : x?.name ?? x?.title) || '';

/** 世界史の窓（y-history.net）でその用語を調べるリンク（サイト内検索） */
export const ywLink = name => `https://www.google.com/search?q=${encodeURIComponent(`site:y-history.net ${name}`)}`;
const safeUrl = u => (/^https?:\/\//.test(String(u || '')) ? String(u) : '');

/** タップすると概要が出る用語（クイズでは解答後にだけ反応する） */
export function tt(x, label) {
  const text = esc(label ?? itemName(x));
  return x?.key ? `<span class="tt" data-term="${esc(x.key)}">${text}</span>` : text;
}

/**
 * 一問一答の答えの語（タップすると概要。年・日付だけの答えは押せない）。
 * it は一問一答の問題（地域と年で、同じ名前の出来事を見分ける）
 */
export function ichWord(it, a, cls = 'ich-ans') {
  if (isDateAnswer(a)) return `<b class="${cls}">${esc(a)}</b>`;
  return `<b class="${cls} tt" data-word="${esc(a)}"${it?.id ? ` data-ich="${esc(it.id)}"` : ''}>${esc(a)}</b>`;
}

/**
 * 一問一答の答えの語の概要を出す（すべての語で出す）。
 * ・概要：アプリに入れた用語集（data/glossary.json。試験でいっしょに問われる語を入れた概要）があればそれ、
 *   なければアプリのデータに同じ名前の出来事・人物・王朝/国家があればその概要。
 *   どちらにもない語は、一問一答の文を出す（概要の中の、一問一答でいっしょに問われる語は太字にして、タップするとその語の概要）
 * ・いっしょに問われる語：同じ問題の空欄・補足の赤字・その語が文に出てくる問題の空欄から（多い順）
 * ・一問一答では：その語が答えになっているほかの問題（★の多い順）と、文に出てくる問題
 * 勢力図の地名なら、勢力図で場所を見るボタンも出す
 */
export async function openWord(app, word, it = null, { inQuestion = false } = {}) {
  const db = app.db, ctx = it ? { y: it.y, regions: it.regions } : {};
  // 用語集はどの形を使うかを決めるのに使う。通信が遅いときは待ちすぎない（1.5秒。読めていなければ、あとで概要の欄だけ入れる）
  const g = await Promise.race([loadGlossary(), new Promise(r => setTimeout(() => r(null), 1500))]);
  // 空欄のあとに字が続く語は、続く字を付けた形から探す（【エドワード1】世 → エドワード1世、【ローマ】条約 → ローマ条約）。
  // 長い形から順に、アプリのデータ・用語集・勢力図の地名のどれかにある形を使う。答えの語だけの形（ローマ）は最後の手段
  const forms = wordForms(it, word);
  const label = answerLabel(forms[0]);
  const placeOf = w => searchPlaces(db, answerLabel(w), it?.y ?? app.year, 3).find(h => h.how === 0);
  const at = forms.findIndex(w => answerRecord(db, w, ctx) || lookupGlossary(g, [w]) || placeOf(w));
  const use = at >= 0 && g ? forms.slice(at) : forms;
  const own = ownForms(word, fullOf(it, word));
  // 続く字を付けた形の概要がなく、答えの語だけの形で見つかったときは、そう書いておく（「大統領」「時代」のような付け足しは書かない）
  const note = g && at >= 0 && !own.includes(forms[at])
    ? `「${label}」の概要はまだアプリに入っていないので、「${answerLabel(word)}」の概要を出しています。` : '';
  // いっしょに問われる語・問題は、この語そのものの形で集める（「ローマ条約」に「ローマ」の問題をまぜない）
  const info = wordInfo(db.ichimon, [...own, label], { current: inQuestion ? it : null });
  // アプリのデータ・勢力図の地名は、選んだ形で探す（用語集を読めていないときは、この語そのものの形だけで）
  const cands = g ? [use[0]] : own;
  const rec = cands.map(w => answerRecord(db, w, ctx)).find(Boolean);
  if (rec) { openTerm(app, rec.key, { info, words: [answerLabel(use[0]), ...use], self: [label, ...own], note }); return; }
  const hit = cands.map(placeOf).find(Boolean);
  const period = hit ? periodText(hit.periods, db.range[0]) : '';
  openSheet(`
    <div class="muted small">${hit ? `${PLACE_KIND[hit.place.kind]}（勢力図の地名）` : '一問一答の答え'}${info.count ? ` ・ 一問一答の${info.count}問に出てくる` : ''}</div>
    <h2>${esc(hit ? hit.name : label)}</h2>
    ${period ? `<div class="yr term-when">${esc(period)}</div>` : ''}
    ${note ? `<p class="small muted wd-note">${esc(note)}</p>` : ''}
    <div class="wd-sum" data-gloss><p class="term-desc"><span class="muted">…</span></p></div>
    ${ichSection(info, [label, ...own])}
    <div class="q-actions">
      ${hit ? `<button class="btn primary" type="button" data-act="map">${ICON.pin.replace('<svg', '<svg width="16" height="16" aria-hidden="true"')}勢力図で場所を見る</button>` : ''}
      <a class="btn" href="${ywLink(label)}" target="_blank" rel="noopener">世界史の窓で調べる</a>
    </div>`, sheet => {
    sheet.querySelector('[data-act="map"]')?.addEventListener('click', () => { closeSheet(); app.showOnMap(hit.place.id, hit.year); });
    wireIchSection(app, sheet);
    fillGloss(sheet.querySelector('[data-gloss]'), [answerLabel(use[0]), ...use, ...(hit ? [hit.name] : [])], info, it);
  });
}

/** 文の中の「一問一答でいっしょに問われる語」を、タップできる太字にする（長い語から・それぞれはじめの1か所） */
export function linkWords(text, info) {
  const s = String(text ?? ''), marks = [];
  const words = info?.related || [];
  const cands = words.flatMap(r => [...new Set([r.word, r.word.replace(/[=＝]/g, '・')])].map(w => ({ w, r }))).sort((a, b) => b.w.length - a.w.length);
  const used = new Set();
  for (const { w, r } of cands) {
    if (w.length < 2 || used.has(r.word)) continue;
    const k = s.indexOf(w);
    if (k < 0 || marks.some(m => k < m.end && k + w.length > m.start)) continue;
    marks.push({ start: k, end: k + w.length, r }); used.add(r.word);
  }
  marks.sort((a, b) => a.start - b.start);
  let out = '', p = 0;
  for (const m of marks) { out += esc(s.slice(p, m.start)) + `<b class="wd-hit tt" data-word="${esc(m.r.word)}" data-ich="${esc(m.r.it.id)}">${esc(s.slice(m.start, m.end))}</b>`; p = m.end; }
  return out + esc(s.slice(p));
}

/**
 * 用語集の概要を box に入れる。用語集にない語は、その語が答えになっている一問一答の文（なければいま解いた問題の文）を出す
 */
async function fillGloss(box, words, info, it, { keep = false } = {}) {
  if (!box) return false;
  // 用語集はどの形を使うかを決めるのに使う。通信が遅いときは待ちすぎない（1.5秒。読めていなければ、あとで概要の欄だけ入れる）
  const g = await Promise.race([loadGlossary(), new Promise(r => setTimeout(() => r(null), 1500))]);
  if (!box.isConnected) return false;
  const x = lookupGlossary(g, words);
  if (x) {
    box.innerHTML = `<p class="term-desc">${linkWords(x.d, info)}</p>`;
    return true;
  }
  if (keep) return false;
  const src = info.asAnswer[0]?.it || it || info.inText[0];
  box.innerHTML = src ? `<p class="term-desc wd-fallback">${ichSentence(src, words)}</p>
    <p class="small muted wd-src">この語の概要はまだアプリに入っていないので、一問一答の文を出しています。設定の「一問一答」→「概要がまだない語の一覧を作る」で一覧をクロに送ると、概要を足せます。</p>`
    : '<p class="term-desc"><span class="muted">（概要はまだありません）</span></p>';
  return false;
}

/** 一問一答の文（答えを入れて太字に。words の語には印、ほかの答えはタップでその語の概要） */
function ichSentence(it, words) {
  const self = new Set(words.map(w => base(answerLabel(w))));
  return ichParts(it.text).map(p => {
    if (p.s != null) return esc(p.s);
    if (self.has(base(answerLabel(p.a))) || self.has(base(answerLabel(it.full?.[p.i])))) return `<mark class="wd-self">${esc(p.a)}</mark>`;
    return ichWord(it, p.a, p.red ? 'ich-ans ich-red' : 'ich-ans');
  }).join('');
}

/** 一問一答でのまとめ（いっしょに問われる語・この語が出てくる問題） */
function ichSection(info, words) {
  if (!info?.count && !info?.related.length) return '';
  const sentence = it => ichSentence(it, words);
  const meta = it => [it.ch ? `第${it.ch}章` : '', it.stars != null ? (it.stars ? '★'.repeat(it.stars) : '★なし') : ''].filter(Boolean).join('・');
  const li = it => `<li><span class="wd-q">${sentence(it)}</span><span class="wd-meta">${esc(meta(it))}<button class="btn small ghost" type="button" data-ich-open="${esc(it.id)}">問題を見る</button><button class="btn small ghost" type="button" data-ich-q="${esc(it.id)}">解く</button></span></li>`;
  const pts = [...info.asAnswer.map(x => x.it), ...info.inText];
  const first = pts.slice(0, 3), rest = pts.slice(3);
  return `${info.related.length ? `<div class="wd-block"><div class="label">一問一答でいっしょに問われる語</div>
      <div class="wd-rel">${info.related.map(r => `<b class="chip tt" data-word="${esc(r.word)}" data-ich="${esc(r.it.id)}">${esc(r.word)}</b>`).join('')}</div></div>` : ''}
    ${pts.length ? `<div class="wd-block"><div class="label">一問一答では（${info.asAnswer.length ? `答えになる問題 ${info.asAnswer.length}問` : ''}${info.asAnswer.length && info.inText.length ? '・' : ''}${info.inText.length ? `文に出てくる問題 ${info.inText.length}問` : ''}${info.count > pts.length ? '・いま解いた問題のほか' : ''}）</div>
      <ul class="wd-pts">${first.map(li).join('')}</ul>
      ${rest.length ? `<details class="wd-more"><summary>ほか${rest.length}問を見る</summary><ul class="wd-pts">${rest.slice(0, 40).map(li).join('')}</ul>${rest.length > 40 ? `<p class="small muted">ほか${rest.length - 40}問（右上の検索で探せます）</p>` : ''}</details>` : ''}</div>` : ''}`;
}

function wireIchSection(app, sheet) {
  sheet.addEventListener('click', e => {
    const b = e.target.closest('[data-ich-open]'), q = e.target.closest('[data-ich-q]');
    const it = app.db.ichimon?.byId.get(b?.dataset.ichOpen ?? q?.dataset.ichQ);
    if (!it) return;
    if (b) openIchimon(app, it);
    else { closeSheet(); app.startQuizForIchimon(it); }
  });
}

/**
 * 出来事・人物・王朝/国家のページ。検索・年表・勢力図・一問一答の答えの語のどこから開いても、この1つのページ。
 * ・概要：用語集（data/glossary.json）にあればそれ、なければアプリのデータの概要
 * ・一問一答を読み込んでいれば、いっしょに問われる語（タップでその語へ）と、その語が出てくる問題（見る・解く）
 * ・出来事なら、別の言い方・同じころの世界と、年表へ移動・この出来事で練習・苦手に追加・勢力図で場所を見るのボタン
 * info などは一問一答の語から開いたとき（openWord）に渡す。渡さなければ、ここで名前と別名から集める
 */
export function openTerm(app, key, { info = null, words = [], self = null, note = '' } = {}) {
  const db = app.db, x = db.byKey?.get(key);
  if (!x) return;
  const isEv = x.kind === 'event', alt = (isEv ? x.answers : x.aliases) || [];
  if (!info) {
    info = wordInfo(db.ichimon, [itemName(x), ...alt]);
    // 年表でこの出来事に結びつけた問題（答えの書き方が少しちがうもの）も入れる
    if (isEv) for (const it of ichimonLinks(db)?.byEvent.get(x.key) || []) {
      if (info.asAnswer.some(a => a.it === it) || info.inText.includes(it)) continue;
      info.asAnswer.push({ it, i: -1 }); info.count++;
    }
  }
  let meta = '', when = '';
  if (isEv) {
    meta = [x.regions.map(r => db.regionById(r)?.name || r).join('・'), '★'.repeat(x.importance || 0)].filter(Boolean).join(' ・ ');
    when = x.end ? `${yearText(x.year)}〜${yearText(x.end)}` : `${yearText(x.year)}${x.month ? `${x.month}月` : ''}`;
  } else if (x.kind === 'ruler') {
    const p = db.polityById.get(x.polity);
    meta = [p && db.nameAt(p, x.from), x.title].filter(Boolean).join('・');
    when = `在位・在職 ${fmtSpan(x.from, x.to)}年`;
  } else {
    meta = db.regionById(x.region)?.name || '';
    when = x.periods.map(([a, b]) => `${fmtYear(a)}〜${fmtYear(b)}年`).join('、');
  }
  const src = safeUrl(x.source), hasMap = isEv && placesOf(x).length > 0;
  const mapYear = x.kind === 'polity' ? db.mapYearOf(x) : null;
  const html = `
    <div class="muted small">${KIND_LABEL[x.kind]}${meta ? ` ・ ${esc(meta)}` : ''}</div>
    <h2>${esc(itemName(x))}${badges(x)}</h2>
    <div class="yr term-when">${esc(when)}</div>
    ${note ? `<p class="small muted wd-note">${esc(note)}</p>` : ''}
    ${x.image ? '<figure class="qimg" data-fill-img></figure>' : ''}
    <div class="wd-sum" data-gloss>${x.desc ? `<p class="term-desc">${linkWords(x.desc, info)}</p>` : '<p class="term-desc"><span class="muted">…</span></p>'}</div>
    <dl class="kv small">
      ${isEv && alt.length ? `<dt>別の言い方</dt><dd>${alt.map(esc).join('、')}</dd>` : ''}
      ${x.uncertain ? '<dt>年号</dt><dd><span class="badge b-warn">要確認</span> 説が分かれる・数え方がちがう年があります（メモ参照）</dd>' : ''}
      ${x.desc ? `<dt data-desc-st>概要</dt><dd data-desc-st>${x.descVerified ? '✓ 確認済み' : '未確認'}</dd>` : ''}
      ${x.memo ? `<dt>メモ</dt><dd>${esc(x.memo)}</dd>` : ''}
    </dl>
    ${ichSection(info, self || [itemName(x), ...words, ...alt])}
    ${isEv ? yokoPanel(app, x.year, 5, x.regions) : ''}
    <div class="q-actions">
      ${isEv ? `<button class="btn primary" type="button" data-act="go">${yearText(x.year)}へ移動</button>
      <button class="btn" type="button" data-act="quiz">この出来事で練習</button>
      <button class="btn" type="button" data-act="star">${ICON.star.replace('<svg', '<svg width="16" height="16"')}苦手に追加</button>` : ''}
      ${hasMap ? `<button class="btn" type="button" data-act="map">${ICON.pin.replace('<svg', '<svg width="16" height="16" aria-hidden="true"')}勢力図で場所を見る</button>` : ''}
      ${mapYear != null ? `<button class="btn primary" type="button" data-act="state">${ICON.pin.replace('<svg', '<svg width="16" height="16" aria-hidden="true"')}勢力図で見る（${yearText(mapYear)}）</button>` : ''}
      <a class="btn" href="${ywLink(itemName(x))}" target="_blank" rel="noopener">世界史の窓で調べる</a>
      ${src ? `<a class="btn" href="${esc(src)}" target="_blank" rel="noopener">参照ページ</a>` : ''}
      <a class="btn ghost" href="#data/${encodeURIComponent(x.key)}">データ確認で開く</a>
    </div>`;
  openSheet(html, sheet => {
    const fig = sheet.querySelector('[data-fill-img]');
    if (fig) fillImage(fig, x, { reveal: true });
    wireIchSection(app, sheet);
    if (mapYear != null) sheet.querySelector('[data-act="state"]').addEventListener('click', () => { closeSheet(); app.showOnMap(`state:${x.id}`, mapYear); });
    if (isEv) sheet.addEventListener('click', ev => {
      const act = ev.target.closest('[data-act]')?.dataset.act;
      if (act === 'go') { closeSheet(); app.setYear(x.year); if (!location.hash.startsWith('#timeline') && !location.hash.startsWith('#map')) location.hash = '#timeline'; }
      if (act === 'quiz') { closeSheet(); app.startQuizForEvent(x); }
      if (act === 'map') { closeSheet(); app.showOnMap(`event:${x.id}`, x.year); }
      if (act === 'star') app.starEvent(x);
    });
    // 用語集の概要に置きかえたら、アプリのデータの概要の「確認済み／未確認」は外す
    fillGloss(sheet.querySelector('[data-gloss]'), [itemName(x), ...words, ...alt], info, null, { keep: !!x.desc })
      .then(g => {
        if (!g) return;
        sheet.querySelectorAll('[data-desc-st]').forEach(e => e.remove());
        const dl = sheet.querySelector('dl.kv');
        if (dl && !dl.children.length) dl.remove();
      });
  });
}

/**
 * 作品・建築の写真を figure 要素に入れる。
 * reveal = false のときは作品名を出さない（クイズの答えを明かさないため）。作者とライセンスはいつも出す。
 */
export async function fillImage(fig, x, { reveal = true } = {}) {
  if (!x?.image) { fig.remove(); return; }
  fig.classList.add('qimg');
  if (!fig.querySelector('img')) fig.innerHTML = '<div class="img-msg">画像を読み込み中…</div>';
  const info = await imageInfo(x.image);
  if (!fig.isConnected) return;
  if (!info) {
    fig.innerHTML = '<div class="img-msg">画像を表示できません（通信できないか、利用条件のはっきりした画像が見つかりません）</div>';
    return;
  }
  // パブリックドメインの作品の「作者」は画家・彫刻家なので、答えの前には出さない（表示の義務がない画像だけ）
  const hideBy = !reveal && /public domain|パブリックドメイン|^pd\b|\bpd-|cc0/i.test(info.license);
  const lic = info.licenseUrl ? `<a href="${esc(safeUrl(info.licenseUrl))}" target="_blank" rel="noopener">${esc(info.license)}</a>` : esc(info.license);
  fig.innerHTML = `<img src="${esc(info.src)}" alt="${reveal ? esc(info.title) : '出題に関係する作品・建築の写真'}" loading="lazy" decoding="async"${info.width ? ` width="${info.width}" height="${info.height}"` : ''}>
    <figcaption>${reveal ? `<span class="cap-title">${esc(info.title)}</span>` : ''}<span class="credit">画像：${hideBy ? '作者名は答えのあとに表示' : `<a href="${esc(safeUrl(info.page))}" target="_blank" rel="noopener">${esc(info.author)}</a>`} ／ ${lic}（Wikimedia Commons）${x.imageVerified ? '' : '<span class="badge b-gray" title="この画像が正しい作品・建築かはまだ確認されていません">画像は未確認</span>'}</span></figcaption>`;
  fig.querySelector('img').addEventListener('error', () => { fig.innerHTML = '<div class="img-msg">画像を表示できませんでした</div>'; }, { once: true });
}
