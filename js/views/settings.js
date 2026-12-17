// 設定：表示する地域と並び順、採点の厳しさ、表示、学習記録
import { $, $$, esc, toast, today, download } from '../core/util.js';
import { resetProgress, migrateIchimon, refreshIchimonYears } from '../core/progress.js';
import { save, remove } from '../core/store.js';
import { parseFile, oldIdMap, answerWords, answerRecord, ownForms } from '../core/ichimon.js';
import { loadGlossary, lookupGlossary, uncoveredWords, exportWordsText } from '../core/glossary.js';

export function render(app, el) {
  const db = app.db, s = app.settings;
  const order = s.order?.length ? s.order.filter(id => db.regionById(id)) : db.regions.map(r => r.id);
  for (const r of db.regions) if (!order.includes(r.id)) order.push(r.id);
  const counts = { events: db.events.length, polities: db.polities.length, rulers: db.rulers.length, uncertain: db.allRecords().filter(x => x.uncertain).length };
  el.innerHTML = `
  <div class="page narrow">
    <h1 class="page-title">設定</h1>
    <div class="panel stack">
      <div class="sec-title"><span>表示する地域と並び順</span></div>
      <ul class="list" id="stRegions">${order.map((id, i) => { const r = db.regionById(id); return `<li><span><input type="checkbox" data-id="${id}" ${s.hidden.includes(id) ? '' : 'checked'} aria-label="${esc(r.name)}を表示"></span><span>${esc(r.name)}${r.reference ? '（参考）' : ''}${r.from ? `<span class="small muted">（${r.from}年以降）</span>` : ''}</span><span class="row"><button class="btn small ghost" type="button" data-up="${i}" aria-label="上へ" ${i ? '' : 'disabled'}>↑</button><button class="btn small ghost" type="button" data-down="${i}" aria-label="下へ" ${i < order.length - 1 ? '' : 'disabled'}>↓</button></span></li>`; }).join('')}</ul>
      <div><button class="btn small" type="button" id="stResetOrder">元の並びに戻す</button></div>
    </div>
    <div class="panel stack">
      <div class="sec-title"><span>年表の表示</span></div>
      <label class="check"><input type="checkbox" id="stCulture" ${s.culture ? 'checked' : ''}>文化史（著作・発明・美術など）を表示・出題する</label>
      <div class="field"><span class="label">表示する出来事の重要度</span><div class="seg" id="stImp">${[1, 2, 3].map(n => `<button type="button" data-v="${n}" class="${(s.minImportance || 1) === n ? 'on' : ''}">${'★'.repeat(n)}${n < 3 ? '以上' : 'のみ'}</button>`).join('')}</div></div>
      <div class="field"><span class="label">画面の色</span><div class="seg" id="stTheme">${[['auto', '端末に合わせる'], ['light', 'ライト'], ['dark', 'ダーク']].map(([k, n]) => `<button type="button" data-v="${k}" class="${s.theme === k ? 'on' : ''}">${n}</button>`).join('')}</div></div>
    </div>
    <div class="panel stack">
      <div class="sec-title"><span>記述式の採点</span></div>
      <div class="seg" id="stStrict"><button type="button" data-v="0" class="${s.strict ? '' : 'on'}">ふつう</button><button type="button" data-v="1" class="${s.strict ? 'on' : ''}">きびしめ</button></div>
      <p class="small muted">ふつう：表記ゆれ（ェ／エ、ヴ／ブ など）と1〜2文字のちがいは正解。きびしめ：表記ゆれだけ許し、1文字でもちがえば×。どちらも、×のあとに「正解にする」で自分で判定を変えられます。</p>
    </div>
    <div class="panel stack">
      <div class="sec-title"><span>データ</span></div>
      <p class="small">出来事 ${counts.events}件・王朝/国家 ${counts.polities}件・人物 ${counts.rulers}件。要確認の印 ${counts.uncertain}件。</p>
      <p class="small muted">データは <code>data/</code> フォルダのJSONファイルです。編集のしかたは <a href="data/README.md" target="_blank" rel="noopener">data/README.md</a> を見てください。</p>
      <div class="q-actions"><a class="btn" href="#data">データ確認を開く</a><button class="btn" type="button" id="stReload">データを読み込み直す</button></div>
    </div>
    <div class="panel stack" id="stIch">
      <div class="sec-title"><span>一問一答（自分で読み込むデータ）</span></div>
      <p class="small">${db.ichimon ? `読み込み済み：<b>${db.ichimon.items.length}問</b>（${esc(db.ichimon.title)}・${db.ichimon.chapters.length}章）` : 'まだ読み込んでいません。'}</p>
      <p class="small muted">一問一答のJSONファイル（format が yokogushi-ichimon のもの）を読み込むと、クイズの形式「一問一答」で【　】の部分を答える問題が出せます。年号のある問題は、ヨコ年表にも出来事として並びます。データはこの端末のブラウザにだけ保存され、公開しているアプリやGitHubには入りません。PCとスマホでは、それぞれで読み込んでください。</p>
      <div class="q-actions">
        <label class="btn" for="stIchFile">${db.ichimon ? 'ファイルを読み込み直す' : 'ファイルを読み込む'}</label><input type="file" id="stIchFile" accept="application/json,.json" hidden>
        ${db.ichimon ? '<button class="btn danger" type="button" id="stIchDel">一問一答のデータを消す</button>' : ''}
      </div>
      ${db.ichimon ? `<label class="check"><input type="checkbox" id="stIchTl" ${s.ichTimeline !== false ? 'checked' : ''}>年号のある問題をヨコ年表に出来事として出す（表示する重要度が「★以上」のとき）</label>
      <div class="stack ich-gloss" id="stGloss">
        <div class="sec-title"><span>答えの語の概要</span></div>
        <p class="small" id="stGlossSum">答えの語の概要を調べています…</p>
        <p class="small muted">採点のあと答えの語をタップすると出る概要は、アプリのデータか、アプリに入れた用語集（試験でいっしょに問われる語を入れて、AI がまとめたもの）から出します。まだ概要がない語は、下のボタンで一覧を作ってクロに送ると、概要を書いてアプリに足せます（一覧には問題文は入れず、語・はじめて出る章・問題の数・いっしょに問われる語だけを入れます）。</p>
        <label class="check"><input type="checkbox" id="stGlossAll">アプリのデータに概要がある語もふくめる（その語も、試験向けの概要に書き直してほしいとき）</label>
        <div class="q-actions"><button class="btn" type="button" id="stGlossMake">概要がまだない語の一覧を作る</button></div>
        <div id="stGlossOut" class="stack" hidden>
          <p class="small" id="stGlossNote"></p>
          <div class="q-actions" id="stGlossBtns"></div>
          <textarea id="stGlossText" readonly rows="6" aria-label="クロに送る語の一覧"></textarea>
        </div>
      </div>` : ''}
    </div>
    <div class="panel stack">
      <div class="sec-title"><span>学習記録</span></div>
      <p class="small">書き出し・読み込みは「復習」画面にあります。</p>
      <div class="q-actions"><a class="btn" href="#review">復習画面へ</a><button class="btn danger" type="button" id="stReset">学習記録を消す</button></div>
    </div>
    <p class="small muted">ヨコ串世界史 v0.1 ・ 地図データ：Natural Earth（パブリックドメイン）</p>
  </div>`;
  const root = el.firstElementChild;
  const persist = () => { app.saveSettings(); };
  $('#stRegions', root).addEventListener('change', e => {
    const id = e.target.dataset.id; if (!id) return;
    s.hidden = e.target.checked ? s.hidden.filter(x => x !== id) : [...s.hidden, id];
    persist();
  });
  $('#stRegions', root).addEventListener('click', e => {
    const up = e.target.closest('[data-up]'), down = e.target.closest('[data-down]');
    if (!up && !down) return;
    const i = Number((up || down).dataset.up ?? (up || down).dataset.down), j = up ? i - 1 : i + 1;
    [order[i], order[j]] = [order[j], order[i]];
    s.order = order.slice(); persist(); render(app, el);
  });
  $('#stResetOrder', root).addEventListener('click', () => { s.order = []; persist(); render(app, el); });
  $('#stCulture', root).addEventListener('change', e => { s.culture = e.target.checked; persist(); });
  const seg = (id, fn) => $$(`#${id} button`, root).forEach(b => b.addEventListener('click', () => { $$(`#${id} button`, root).forEach(x => x.classList.toggle('on', x === b)); fn(b.dataset.v); persist(); }));
  seg('stImp', v => { s.minImportance = Number(v); });
  seg('stTheme', v => { s.theme = v; app.applyTheme(); });
  seg('stStrict', v => { s.strict = v === '1'; });
  $('#stReload', root).addEventListener('click', () => location.reload());
  $('#stIchFile', root).addEventListener('change', async e => {
    const f = e.target.files?.[0]; if (!f) return;
    const r = parseFile(await f.text());
    e.target.value = '';
    if (r.error) { toast(`読み込めませんでした：${r.error}`, 4200); return; }
    if (!save('ichimon', r.raw)) { toast('ブラウザに保存できませんでした（保存できる容量を超えたか、保存が禁止されています）', 4800); return; }
    db.setIchimon(r.raw);
    if (!s.quiz.modes.includes('ichimon')) s.quiz.modes = [...s.quiz.modes, 'ichimon'];
    // 前の版（音声版など）と同じ問題には、復習の記録を引き継ぐ
    const moved = migrateIchimon(oldIdMap(db.ichimon));
    // 問題の年は読み込んだときに決めなおすので、学習記録に残っている年もそろえる
    refreshIchimonYears(id => db.ichimon.byId.get(id)?.y);
    persist();
    toast(`一問一答を${r.data.items.length}問読み込みました。クイズの形式「一問一答」で出題できます${moved ? `（前の版の復習の記録を${moved}件引き継ぎました）` : ''}`, 5200);
    render(app, el);
  });
  $('#stIchTl', root)?.addEventListener('change', e => { s.ichTimeline = e.target.checked; persist(); });
  if (db.ichimon) wireGloss(app, root);
  $('#stIchDel', root)?.addEventListener('click', e => {
    const b = e.currentTarget;
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'もう一度押すと消します'; return; }
    remove('ichimon'); db.setIchimon(null);
    s.quiz.modes = s.quiz.modes.filter(m => m !== 'ichimon'); persist();
    toast('一問一答のデータを消しました（学習記録はそのまま）');
    render(app, el);
  });
  $('#stReset', root).addEventListener('click', e => {
    const b = e.currentTarget;
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'もう一度押すと消します（元に戻せません）'; return; }
    resetProgress(); toast('学習記録を消しました（データ確認の印はそのまま）'); b.dataset.sure = ''; b.textContent = '学習記録を消す';
  });
}

export function destroy() {}

// ---- 答えの語の概要：どれだけ概要があるか・まだない語の一覧（クロに送る用）
async function wireGloss(app, root) {
  const db = app.db, data = db.ichimon;
  const g = await loadGlossary();
  if (!root.isConnected || !$('#stGloss', root)) return;
  const words = answerWords(data);
  // 続く字がある語（【ローマ】条約）は、続く字を付けた形（ローマ条約）で数える
  const inGloss = words.filter(w => lookupGlossary(g, ownForms(w.word, w.full))).length;
  const inApp = words.filter(w => !lookupGlossary(g, ownForms(w.word, w.full)) && ownForms(w.word, w.full).some(x => answerRecord(db, x))).length;
  const none = words.length - inGloss - inApp;
  $('#stGlossSum', root).innerHTML = `答えの語 <b>${words.length}語</b>：用語集の概要 ${inGloss}語・アプリのデータの概要 ${inApp}語・<b>まだない ${none}語</b>${g ? '' : '（用語集を読み込めませんでした。通信できるときにもう一度開いてください）'}`;
  $('#stGlossMake', root).addEventListener('click', () => {
    const list = uncoveredWords(db, data, g, { all: $('#stGlossAll', root).checked });
    const out = $('#stGlossOut', root);
    out.hidden = false;
    if (!list.length) { $('#stGlossNote', root).textContent = 'すべての語に概要があります。'; $('#stGlossBtns', root).innerHTML = ''; $('#stGlossText', root).value = ''; return; }
    const parts = exportWordsText(list, data, { date: today() });
    const all = parts.join('\n\n');
    $('#stGlossText', root).value = all;
    $('#stGlossNote', root).innerHTML = `${list.length}語の一覧を作りました。${parts.length > 1 ? `長いので<b>${parts.length}つに分けました</b>。1つずつコピーして、` : 'コピーして、'}クロとのチャットに貼り付けてください（ファイルを送れるときは「ファイルで送る」でも大丈夫です）。`;
    let canShare = false;
    try { canShare = !!navigator.canShare?.({ files: [new File(['x'], 'x.txt', { type: 'text/plain' })] }); } catch { canShare = false; }
    $('#stGlossBtns', root).innerHTML = parts.map((_, k) => `<button class="btn${k ? '' : ' primary'}" type="button" data-part="${k}">${parts.length > 1 ? `${k + 1}/${parts.length}をコピー` : 'コピー'}</button>`).join('')
      + (canShare ? '<button class="btn" type="button" data-share>ファイルで送る</button>' : '')
      + '<button class="btn" type="button" data-save>ファイルに保存</button>';
    $('#stGlossBtns', root).onclick = async e => {
      const b = e.target.closest('button'); if (!b) return;
      const file = `yokogushi-words-${today()}.txt`;
      if (b.dataset.part != null) {
        try { await navigator.clipboard.writeText(parts[Number(b.dataset.part)]); b.textContent = `${parts.length > 1 ? `${Number(b.dataset.part) + 1}/${parts.length}を` : ''}コピーしました`; toast('コピーしました。クロとのチャットに貼り付けてください'); }
        catch { toast('コピーできませんでした。下の欄を長押しして「すべてを選択」→「コピー」してください', 4200); }
      } else if (b.dataset.share != null) {
        try { await navigator.share({ files: [new File([all], file, { type: 'text/plain' })], title: 'ヨコ串世界史：概要がまだない語' }); }
        catch (err) { if (err?.name !== 'AbortError') toast('共有できませんでした。コピーを使ってください'); }
      } else if (b.dataset.save != null) {
        download(file, all, 'text/plain');
      }
    };
  });
}
