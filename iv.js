'use strict';
// 發票試算（查詢網頁；畫面和倉庫工具網頁版的 web/iv.js 一樣）：計算、分張、大寫、明細文字都由引擎（ivcalc，和倉庫工具同一份程式）算，
// 打的內容和常用清單只存在這個瀏覽器。組字中（新注音等）按的 Enter、↓ 交給輸入法，不跳格、不開清單。
(() => {
  const { api, toast, copyText, isComposing } = GCW;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const jsTrim = s => String(s || '').trim();
  const blank = it => !jsTrim(it.name) && !jsTrim(it.spec) && !jsTrim(it.price) && !jsTrim(it.qty);
  const ascii = s => /^[\x00-\x7f]*$/.test(s);
  const RULES = [
    '含稅單價 ＝ 未稅單價 × 1.05，四捨五入到小數 2 位',
    '含稅金額 ＝ 含稅單價 × 數量，四捨五入到整數',
    '未稅金額 ＝ 未稅單價 × 數量',
    '稅額 ＝ 含稅金額 − 未稅金額',
    '含稅總計 ＝ 每一筆含稅金額相加（發票每一行金額都是整數，所以逐筆四捨五入再加總）',
    '一張二聯式發票有 7 行，品名和規格分兩行寫；超過 7 行會自動分成下一張，每張各自算總計和大寫'];
  const LAW = '法規對照：二聯式發票開給非營業人，要用含稅的定價開立（營業稅法第 32 條）。報稅時，銷項稅額是用整期發票總額 ÷ 1.05 × 5% 計算、元以下四捨五入（營業稅法施行細則第 32-1 條）。所以合計區另外列出「報稅反推稅額」給你對照，它和「含稅 − 未稅」有時會差 1 元，記帳要用哪一個請以會計為準。';
  const HIST = { name: 1, spec: 1, unit: 1 };

  let root, st = null, out = null, hist = { name: [], spec: [], unit: [] }, banner = null, copyMsg = '';
  let rows = [], uid = 0, seq = 0, cTimer = 0, sTimer = 0, dirty = false, menu = null;
  const q = sel => root.querySelector(sel);

  function mount(el) {
    root = el;
    el.innerHTML = `
<h1>二聯式發票試算</h1>
<p class="sub">打上未稅單價和數量，含稅單價、金額、稅額、中文大寫一次算好，下方預覽可以直接照著填發票。</p>
<div class="iv-grid"><div class="iv-main">
 <section class="card"><h2>發票資料</h2><div class="row3">
  <div class="f"><label class="f" for="ivDate"><span>開立日期</span></label><input class="t" type="date" id="ivDate" data-k="date"><div class="rocsub" id="ivRoc"></div></div>
  <label class="f"><span>買受人</span><input class="t" id="ivBuyer" data-k="buyer" placeholder="可空白" maxlength="100" autocomplete="off"></label>
  <label class="f"><span>發票號碼</span><input class="t" id="ivNo" data-k="no" placeholder="例如 AB 12345678（可空白）" maxlength="30" autocomplete="off" style="text-transform:uppercase"></label>
 </div></section>
 <section class="card"><div class="head"><h2>品項</h2><button type="button" class="btn ghost" id="ivNew">開新一張</button></div>
  <div id="ivBanner"></div><div id="ivItems"></div>
  <button type="button" class="add" id="ivAdd">＋ 新增一筆品項</button></section>
 <section class="card"><button type="button" class="rules" id="ivRules">計算規則（點開看）</button>
  <div id="ivRulesBody" hidden><ol>${RULES.map(r => `<li>${esc(r)}</li>`).join('')}</ol><p class="muted">${esc(LAW)}</p></div></section>
 <section class="card"><div class="head" style="flex-wrap:wrap"><div style="display:flex;align-items:center;flex-wrap:wrap">
   <h2>發票填寫預覽</h2><span class="chip" id="ivChip"></span></div>
   <label class="merge"><input type="checkbox" id="ivMerge">品名和規格寫在同一行</label></div>
  <p class="hint"><b>藍字</b>是要手寫的內容，紅字是中文大寫，照著填就好。</p>
  <div id="ivSheetNote"></div><p class="ivswipe">可左右滑動對照完整發票，或橫放手機檢視。</p><div id="ivSheets"></div></section>
</div><aside class="iv-side"><div class="card" id="ivSide"></div></aside></div>
<p class="foot">二聯式發票試算（高成倉查詢網頁）｜計算和倉庫工具是同一份程式；打的內容只存在這個瀏覽器，不會傳出去。</p>`;
    q('#ivNew').addEventListener('click', newSheet);
    q('#ivAdd').addEventListener('click', addItem);
    q('#ivRules').addEventListener('click', () => {
      const b = q('#ivRulesBody'); b.hidden = !b.hidden; q('#ivRules').classList.toggle('open', !b.hidden);
    });
    q('#ivMerge').addEventListener('change', e => { st.merge = e.target.checked; touched(); });
    q('#ivSide').addEventListener('click', e => { if (e.target.closest('[data-act=copy]')) copyDetails(); });
    for (const id of ['ivDate', 'ivBuyer', 'ivNo']) wireInput(q('#' + id), null);
    window.addEventListener('pagehide', () => { if (dirty) save(true); });
    return boot();
  }

  async function boot() {
    const r = await api('/api/iv/boot');
    st = r.state; hist = r.hist || hist; banner = r.banner || null;
    if (!st.items || !st.items.length) st.items = [{ name: '', spec: '', unit: '片', price: '', qty: '' }];
    q('#ivDate').value = st.date; q('#ivBuyer').value = st.buyer || ''; q('#ivNo').value = st.no || '';
    q('#ivMerge').checked = !!st.merge;
    rebuild();
    await compute();
  }

  // ---------- 品項卡片 ----------
  function combo(k, label, max) {
    return `<div class="f"><span>${label}</span><div class="combo"><input class="t" data-k="${k}" maxlength="${max}" autocomplete="off" aria-label="${label}"><button type="button" class="dd" tabindex="-1" title="常用清單（F4）" aria-label="常用清單">▼</button></div></div>`;
  }
  function rebuild() {
    const box = q('#ivItems');
    box.textContent = '';
    rows = [];
    st.items.forEach((it, i) => {
      const el = document.createElement('div');
      el.className = 'item'; el.style.position = 'relative';
      el.innerHTML = `<div class="ihead"><span class="ino"></span></div>
<div class="two">${combo('name', '品名', 200)}${combo('spec', '規格（可空白）', 200)}</div>
<div class="three"><div class="f"><span>未稅單價</span><input class="t num" data-k="price" inputmode="decimal" placeholder="0" maxlength="40" autocomplete="off" aria-label="未稅單價"><div class="err" data-e="price"></div></div>
<div class="f"><span>數量</span><input class="t num" data-k="qty" inputmode="decimal" placeholder="0" maxlength="40" autocomplete="off" aria-label="數量"><div class="err" data-e="qty"></div></div>
${combo('unit', '單位', 50)}</div>
<div class="out"><div><span>含稅單價</span><b data-o="taxed">—</b></div><div><span>未稅金額</span><b data-o="net">—</b></div><div><span>稅額</span><b data-o="tax">—</b></div><div class="hl"><span>含稅金額</span><b data-o="gross">—</b></div></div>
<div class="calc" data-o="calc"></div><div class="note" data-o="note" hidden></div>
<button type="button" class="btn small del" style="position:absolute;top:1rem;right:1rem">刪除</button>`;
      const r = { uid: ++uid, el, f: {} };
      for (const inp of el.querySelectorAll('input[data-k]')) {
        r.f[inp.dataset.k] = inp;
        inp.value = it[inp.dataset.k] || '';
        wireInput(inp, r);
      }
      for (const dd of el.querySelectorAll('.dd')) dd.addEventListener('mousedown', e => { e.preventDefault(); const inp = dd.parentNode.querySelector('input'); inp.focus(); openMenu(inp, r); });
      el.querySelector('.del').addEventListener('click', () => deleteItem(r));
      rows.push(r);
      box.appendChild(el);
    });
    renumber();
    renderBanner();
  }
  function renumber() {
    rows.forEach((r, i) => {
      r.el.querySelector('.ino').textContent = `第 ${i + 1} 筆`;
      r.el.querySelector('.del').disabled = rows.length <= 1;
    });
  }
  const idxOf = r => rows.indexOf(r);

  // ---------- 輸入框：打字、離開、Enter、常用清單 ----------
  function wireInput(inp, r) {
    const k = inp.dataset.k;
    inp.addEventListener('focus', () => { inp._focusVal = inp.value; });
    inp.addEventListener(k === 'date' ? 'change' : 'input', () => {
      if (k === 'date') { if (!inp.value) return; st.date = inp.value; st.dateManual = true; }
      else if (!r) st[k] = inp.value;
      else st.items[idxOf(r)][k] = inp.value;
      if (menu && menu.inp === inp) fillMenu();
      touched();
    });
    inp.addEventListener('blur', () => { closeMenu(inp); onBlur(inp, r, k); });
    inp.addEventListener('keydown', e => onKey(e, inp, r, k));
  }

  async function onBlur(inp, r, k) {
    const v = inp.value;
    if (k === 'price' || k === 'qty' || k === 'no') {
      const f = await api('/api/iv/fmt', { op: k === 'no' ? 'no' : 'num', v }).catch(() => null);
      if (f && f.v !== v && inp.value === v) {
        inp.value = f.v;
        if (r && rows.includes(r)) st.items[idxOf(r)][k] = f.v; else if (!r) st.no = f.v;
        touched();
      }
    } else if (r && HIST[k] && v !== inp._focusVal && jsTrim(v)) {
      remember([[k, v]]);
    }
  }

  function enterOrder() {
    const o = [q('#ivBuyer'), q('#ivNo')];
    for (const r of rows) o.push(r.f.name, r.f.spec, r.f.price, r.f.qty);
    return o;
  }
  function focusEdit(inp, selectAll) {
    if (!inp) return;
    inp.focus();
    if (inp.type === 'date') return;
    if (selectAll) inp.select(); else { const n = inp.value.length; inp.setSelectionRange(n, n); }
  }

  function onKey(e, inp, r, k) {
    if (isComposing(e)) return; // 輸入法在組字：Enter、↓、PgUp／PgDn 都是它的
    const open = menu && menu.inp === inp;
    if (open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault(); moveMenu(e.key === 'ArrowDown' ? 1 : -1); return;
    }
    if (open && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(); return; }
    if (open && e.key === 'Enter' && menu.sel >= 0) { e.preventDefault(); pickMenu(menu.sel); return; }
    if (r && HIST[k] && (e.key === 'F4' || (e.altKey && e.key === 'ArrowDown'))) { e.preventDefault(); openMenu(inp, r); return; }
    if (e.key !== 'Enter' || e.ctrlKey || e.altKey || e.shiftKey) return;
    e.preventDefault();
    if (k === 'date') { focusEdit(q('#ivBuyer'), true); return; }
    const order = enterOrder();
    let i = order.indexOf(inp);
    if (i < 0 && k === 'unit' && r) i = order.indexOf(r.f.qty);
    if (i < 0) return;
    if (i + 1 < order.length) focusEdit(order[i + 1], true); else q('#ivAdd').focus();
  }

  function openMenu(inp, r) {
    const k = inp.dataset.k;
    closeMenu();
    menu = { inp, r, k, sel: -1, el: document.createElement('div') };
    menu.el.className = 'menu';
    menu.el.setAttribute('role', 'listbox');
    inp.parentNode.appendChild(menu.el);
    fillMenu();
    if (!menu.items.length) closeMenu();
  }
  function fillMenu() {
    const opts = hist[menu.k] || [];
    menu.items = opts;
    menu.sel = Math.min(menu.sel, opts.length - 1);
    menu.el.innerHTML = opts.map((o, i) => `<div role="option" data-i="${i}" class="${i === menu.sel ? 'on' : ''}">${esc(o)}</div>`).join('');
    for (const d of menu.el.children) d.addEventListener('mousedown', e => { e.preventDefault(); pickMenu(+d.dataset.i); });
  }
  function moveMenu(step) {
    menu.sel = Math.max(0, Math.min(menu.items.length - 1, menu.sel + step));
    fillMenu();
    const on = menu.el.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest' });
  }
  function pickMenu(i) {
    const { inp, r, k } = menu;
    const v = menu.items[i];
    closeMenu();
    if (v == null) return;
    inp.value = v;
    st.items[idxOf(r)][k] = v;
    remember([[k, v]]);
    focusEdit(inp, false);
    touched();
  }
  function closeMenu(onlyFor) {
    if (!menu || (onlyFor && menu.inp !== onlyFor)) return;
    menu.el.remove(); menu = null;
  }

  async function remember(pairs) {
    const ok = pairs.filter(p => jsTrim(p[1]));
    if (!ok.length) return;
    const res = await api('/api/iv/remember', { pairs: ok }).catch(() => null);
    if (res && res.hist) hist = res.hist;
  }
  function rememberAll() {
    const pairs = [];
    for (const it of st.items) if (!blank(it)) pairs.push(['name', it.name], ['spec', it.spec], ['unit', it.unit]);
    return remember(pairs);
  }

  // ---------- 計算與存檔 ----------
  function touched() {
    if (banner) { banner = null; renderBanner(); }
    copyMsg = '';
    dirty = true;
    clearTimeout(cTimer); cTimer = setTimeout(compute, 60);
    clearTimeout(sTimer); sTimer = setTimeout(() => save(false), 400);
  }
  async function save(keepalive) {
    clearTimeout(sTimer);
    try { await api('/api/iv/save', st, { keepalive }); } catch (e) { toast('發票草稿存不起來：' + e.message, { err: true }); }
  }
  async function compute() {
    clearTimeout(cTimer);
    const my = ++seq;
    let r;
    try { r = await api('/api/iv/compute', st); } catch (e) { return; }
    if (my !== seq) return; // 有更新的結果在路上
    out = r;
    render();
  }

  function render() {
    const roc = out.roc;
    q('#ivRoc').textContent = roc ? `民國 ${roc.Y} 年 ${roc.Mo} 月 ${roc.D} 日｜${roc.PeriodShort}` : '請選日期';
    out.items.forEach((o, i) => {
      const r = rows[i]; if (!r) return;
      for (const k of ['taxed', 'net', 'tax', 'gross']) r.el.querySelector(`[data-o="${k}"]`).textContent = o[k];
      for (const k of ['price', 'qty']) {
        const m = o[k + 'Err'] || '';
        r.el.querySelector(`[data-e="${k}"]`).textContent = m;
        r.f[k].classList.toggle('bad', !!m);
      }
      r.el.querySelector('[data-o="calc"]').innerHTML = [o.calc1, o.calc2].filter(Boolean).map(t => `<div>${esc(t)}</div>`).join('');
      const n = r.el.querySelector('[data-o="note"]');
      n.textContent = o.note || ''; n.hidden = !o.note;
    });
    q('#ivChip').textContent = out.rowsInfo;
    q('#ivSheetNote').innerHTML = out.sheetNote ? `<div class="note" style="margin-top:.6rem">${esc(out.sheetNote)}</div>` : '';
    const n = out.sheets.length;
    q('#ivSheets').innerHTML = out.sheets.map((sh, k) => (n > 1 ? `<div class="sheetk">第 ${k + 1} 張（共 ${n} 張）</div>` : '<div style="height:1rem"></div>') + invoice(sh, roc)).join('');
    renderSide();
  }

  function renderSide() {
    const s = out, multi = s.sheets.length > 1;
    let h = `<h2>合計</h2><div class="lbl">含稅總計</div><div class="big" id="ivBig">${esc(s.sumGross)}<small>元</small></div>`;
    if (multi && s.has) {
      h += `<hr><div class="multi">要分 ${s.sheets.length} 張開立</div>`;
      s.sheets.forEach((sh, k) => {
        h += `<div class="kv"><span>第 ${k + 1} 張</span><b>${sh.has ? esc(sh.gross) + ' 元' : '—'}</b></div><div class="supper">${esc(sh.upper)}</div>`;
      });
    }
    h += `<hr><div class="kv"><span>未稅合計</span><b>${esc(s.sumNet)}</b></div>
<div class="kv"><span>稅額（含稅 − 未稅）</span><b>${esc(s.tax)}</b></div>
<div class="kv minor"><span>報稅反推稅額</span><b>${esc(s.legal)}</b></div>
<div class="kv"><span>有效品項</span><b>${esc(s.count)}</b></div>
<hr><div class="lbl">${multi ? '全部合計的大寫' : '中文大寫'}</div><div class="upper">${esc(s.upper)}</div>`;
    if (s.totalNote) h += `<div class="note" style="margin-top:.8rem">${esc(s.totalNote)}</div>`;
    h += `<button type="button" class="btn primary" data-act="copy" style="margin-top:1rem">複製明細（貼 LINE 用）</button>`;
    if (copyMsg) h += `<div class="copymsg">${esc(copyMsg)}</div>`;
    q('#ivSide').innerHTML = h;
  }

  // 一張二聯式發票（照紙本：7 行、備註欄、總計、大寫九格、課稅別）
  function invoice(sh, roc) {
    const R = sh.rows || [];
    const cell = i => R[i] || { name: '', qty: '', price: '', amt: '' };
    const no = sh.no ? `<div class="no${ascii(sh.no) ? '' : ' cjk'}">${esc(sh.no)}</div>` : '<div class="no empty">（發票號碼）</div>';
    const y = roc ? roc.Y : '　', mo = roc ? roc.Mo : '', d = roc ? roc.D : '';
    const buyer = jsTrim(st.buyer);
    let t = '<tr><th>品名</th><th>數量</th><th>單價</th><th>金額</th><th>備註</th></tr>';
    for (let i = 0; i < (out.formRows || 7); i++) {
      const c = cell(i);
      t += `<tr><td class="h">${esc(c.name)}</td><td class="h c">${esc(c.qty)}</td><td class="h n">${esc(c.price)}</td><td class="h n">${esc(c.amt)}</td>`;
      t += i < 2 ? '<td></td>' : i === 2 ? '<td class="stamp">營業人蓋用統一發票專用章</td>' : i === 3 ? '<td class="seal" rowspan="7">（發票章）</td>' : '';
      t += '</tr>';
    }
    t += `<tr><td class="total" colspan="3">總計</td><td class="amt">${sh.has ? esc(sh.gross) : ''}</td></tr>`;
    const slots = sh.overflow ? '<div class="over">金額超過 9 位數，大寫欄填不下</div>'
      : `<div class="slots">${(sh.slots || []).map(x => `<span>${x.digit ? `<b>${esc(x.digit)}</b>` : ''}${esc(x.label)}</span>`).join('')}</div>`;
    t += `<tr><td colspan="4"><div class="uprow"><div class="uplbl">總計新臺幣<br>（中文大寫）</div>${slots}</div></td></tr>`;
    t += '<tr><td colspan="4" class="taxcell"><div class="taxk"><div class="lab">課稅別</div><span>應稅</span><span class="box">✓</span><span>零稅率</span><span class="box"></span><span>免稅</span><span class="box"></span></div></td></tr>';
    return `<div class="inv">${no}<div class="ttl">統一發票（二聯式）</div><div class="per">${esc(roc ? roc.Period : '')}</div>
<div class="dt">中華民國 ${esc(y)} 年<span class="hw">${esc(mo)}</span>月<span class="hw">${esc(d)}</span>日</div>
<div class="kv">買受人：${buyer ? `<span class="hw">${esc(buyer)}</span>` : ''}</div>
<div class="kv">地　址：<span class="addr">縣市　鄉鎮市區　路街　段　巷　弄　號　樓　室</span></div>
<table><colgroup><col style="width:31%"><col style="width:12%"><col style="width:13%"><col style="width:16%"><col style="width:28%"></colgroup>${t}</table>
<div class="ft"><span>※應稅、零稅率、免稅之銷售額應分別開立統一發票，並應於各該欄打「✓」。</span><span class="r">第一聯　存根聯</span></div></div>`;
  }

  function renderBanner() {
    q('#ivBanner').innerHTML = banner ? `<div class="banner"><span class="tag">${esc(banner.tag)}</span><span>${esc(banner.text)}</span></div>` : '';
  }

  // ---------- 操作 ----------
  const snapshot = () => ({ items: st.items.map(it => ({ ...it })), buyer: st.buyer, no: st.no });
  const lastUnit = () => (st.items.length ? st.items[st.items.length - 1].unit : '') || '片';

  function restore(snap, focusRow) {
    st.items = snap.items; st.buyer = snap.buyer; st.no = snap.no;
    q('#ivBuyer').value = st.buyer; q('#ivNo').value = st.no;
    rebuild();
    touched();
    focusEdit(rows[Math.min(focusRow || 0, rows.length - 1)].f.name, false);
  }

  async function newSheet() {
    const hadData = jsTrim(st.buyer) !== '' || st.items.some(it => !blank(it));
    const snap = snapshot();
    await rememberAll();
    let nextNo = '';
    try { nextNo = (await api('/api/iv/fmt', { op: 'shift', v: st.no, k: 1 })).v; } catch (e) { nextNo = ''; }
    restore({ items: [{ name: '', spec: '', unit: lastUnit(), price: '', qty: '' }], buyer: '', no: nextNo }, 0);
    window.scrollTo(0, 0);
    const m = nextNo ? `已開新一張，發票號碼自動 +1 為 ${nextNo}，請對照發票本` : '已開新一張';
    toast(m, hadData ? { ms: 10000, actions: [{ label: '復原', fn: () => undo(snap) }] } : { ms: 4000 });
  }

  function addItem() {
    st.items.push({ name: '', spec: '', unit: lastUnit(), price: '', qty: '' });
    rebuild();
    touched();
    focusEdit(rows[rows.length - 1].f.name, false);
  }

  function deleteItem(r) {
    const i = idxOf(r);
    if (rows.length <= 1 || i < 0) return;
    const snap = snapshot();
    const gone = st.items[i];
    st.items.splice(i, 1);
    rebuild();
    touched();
    const next = rows[Math.min(i, rows.length - 1)];
    focusEdit(next.f.name, false);
    next.el.scrollIntoView({ block: 'nearest' });
    const label = [jsTrim(gone.name), jsTrim(gone.spec)].filter(Boolean).join(' ');
    toast(`已刪除第 ${i + 1} 筆${label ? '（' + label + '）' : ''}`, { ms: 10000, actions: [{ label: '復原', fn: () => undo(snap) }] });
  }

  function undo(snap) {
    restore(snap, 0);
    toast('已復原', { ms: 4000 });
  }

  async function copyDetails() {
    if (!out || !out.copyText) {
      copyMsg = '還沒有可以複製的明細，先填未稅單價和數量。';
      renderSide();
      return;
    }
    await rememberAll();
    const ok = await copyText(out.copyText.replace(/\r?\n/g, '\r\n'));
    copyMsg = ok ? '已複製，可以直接貼到 LINE。' : '這次沒有複製成功，請再按一次。';
    renderSide();
  }

  GCW.register('iv', {
    mount,
    show() { if (rows.length && !root.contains(document.activeElement)) focusEdit(rows[0].f.name, false); },
    async flush() { if (dirty) await save(false); },
    debug: () => ({ st, out, hist, banner, copyMsg, rows: rows.length, menu: menu ? { k: menu.k, sel: menu.sel, items: menu.items } : null }),
  });
})();
// 查詢網頁的分頁
GCQ.view('iv', {
  needData: false,
  leave() { const t = GCW.tools.iv; if (t && t.flush) t.flush(); },
  render(el) {
    el.classList.add('iv');
    const t = GCW.tools.iv;
    Promise.resolve(t.mount(el)).then(() => { if (t.show) t.show(); }).catch(e => { el.innerHTML = '<div class="card msgpage"><h2>發票試算打不開</h2><p>' + GCQ.esc(e.message) + '</p></div>'; });
  }
});
