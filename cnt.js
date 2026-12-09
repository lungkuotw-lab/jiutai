'use strict';
// 1.3.0 手機盤點（倉庫工具 1.15.0 打開「手機盤點」才有）：「庫存」分頁的「手機盤點」點貨，數量可以打算式（140+140+86），
// 和帳上比（差超過 3% 標紅）；第一次打盤點碼（這台記住）；點的數量先存在這台（草稿），送出前看一次，送到 Apps Script 放著，
// 倉庫電腦看過、按確認才寫進盤點。沒有網路時排隊，有網路再送（同一次只算一次）。
(() => {
  const { $, esc, call, sheet, toast, store, S } = GCQ;
  const spW = t => esc(t).replace(/\*/g, '*<wbr>'); // 規格太長時在「*」斷行
  const K = () => S.u || 'x';
  const get = k => store.get('cnt.' + k + '.' + K());
  const set = (k, v) => store.set('cnt.' + k + '.' + K(), v);
  const jget = (k, d) => { try { const v = JSON.parse(get(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } };
  const draft = () => { const d = jget('draft', null); return d && d.items ? d : { items: {} }; };
  const saveDraft = d => set('draft', JSON.stringify(d));
  const queue = () => { const q = jget('queue', []); return Array.isArray(q) ? q : []; };
  const setQueue = q => set('queue', JSON.stringify(q || []));

  // 算式：140+140+86、140*3+86、(10+5)×2（全形也可以）；看不懂回 null
  function evalExpr(s) {
    s = String(s == null ? '' : s).replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
      .replace(/＋/g, '+').replace(/[－−]/g, '-').replace(/[×xX＊✕]/g, '*').replace(/（/g, '(').replace(/）/g, ')').replace(/[,，\s]/g, '').replace(/^=/, '');
    if (!s) return null;
    let i = 0;
    const peek = () => s.charAt(i);
    const num = () => { const st = i; while (/[0-9.]/.test(peek())) i++; return st === i ? NaN : parseFloat(s.slice(st, i)); };
    const factor = () => {
      const c = peek();
      if (c === '(') { i++; const v = expr(); if (peek() !== ')') return NaN; i++; return v; }
      if (c === '-') { i++; return -factor(); }
      return num();
    };
    const term = () => { let v = factor(); while (peek() === '*') { i++; v *= factor(); } return v; };
    const expr = () => { let v = term(); while (peek() === '+' || peek() === '-') { const op = s.charAt(i++), w = term(); v = op === '+' ? v + w : v - w; } return v; };
    const v = expr();
    if (i !== s.length || isNaN(v) || !isFinite(v) || v < 0) return null;
    return Math.round(v);
  }
  const hasOp = e => /[+*xX×＋＊]/.test(String(e || ''));
  const bigDiff = (v, b) => (b > 0 ? Math.abs(v - b) / b > 0.03 : v > 0);
  // 規格比對（和倉庫工具一樣）：完全一樣 > 開頭一樣 > 「6 15」照順序對到每一段的開頭 > 包含
  const half = s => String(s || '').replace(/[！-～]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
  const normSpec = s => half(s).replace(/[×xX＊✕╳]/g, '*').replace(/\s+/g, '').toUpperCase().replace(/\*+/g, '*').replace(/^\*|\*$/g, '');
  function matchSpec(code, q) {
    const qn = normSpec(q), cn = normSpec(code);
    if (!qn) return 0;
    if (cn === qn || cn.indexOf(qn) === 0) return 2;
    const ps = half(q).replace(/　/g, ' ').toUpperCase().split(/[\s*,，/×xX＊]+/).filter(Boolean), comps = cn.split('*');
    let j = 0;
    for (const c of comps) if (j < ps.length && c.indexOf(ps[j]) === 0) j++;
    if (ps.length && j === ps.length) return 1;
    return cn.indexOf(qn) >= 0 ? 1 : 0;
  }

  // ---------- 送到 Apps Script：先用 POST（瀏覽器讀不到回覆就改用 JSONP 的 GET；同一次的 id 一樣，只算一次） ----------
  let jn = 0;
  function jsonp(params) {
    return new Promise((res, rej) => {
      const cb = '__gcc' + Date.now().toString(36) + (jn++);
      const sc = document.createElement('script');
      const done = (v, e) => { clearTimeout(t); delete window[cb]; sc.remove(); if (e) rej(e); else res(v); };
      const t = setTimeout(() => done(null, new Error('timeout')), 30000);
      window[cb] = v => done(v);
      sc.onerror = () => done(null, new Error('net'));
      sc.src = S.base + '?' + new URLSearchParams(Object.assign({}, params, { prefix: cb })).toString();
      document.head.appendChild(sc);
    });
  }
  async function send(op, code, data) {
    const body = { op, s: S.s, code };
    if (data) body.data = data;
    try {
      const r = await fetch(S.base, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'text/plain;charset=utf-8' }, credentials: 'omit', redirect: 'follow', cache: 'no-store' });
      const t = (await r.text()).trim();
      if (t.startsWith('{')) return JSON.parse(t);
    } catch (e) { /* 改用 JSONP */ }
    const p = { api: op, s: S.s, code };
    if (data) {
      p.d = JSON.stringify(data);
      if (p.d.length > 7000) throw new Error('big');
    }
    return jsonp(p);
  }
  const ERR = { code: '盤點碼不對（可能倉庫電腦換了一組），請重打；點的數量都還在。', off: '倉庫電腦把手機盤點關掉了，還沒送出。', locked: '盤點碼錯太多次，1 小時後再試。',
    full: '雲端放滿了，請倉庫電腦先確認之前送的。', share: '這個分享連結已經停用，不能送盤點。', access: '沒有權限送盤點。', op: 'Google 上的程式碼是舊版，還不能送盤點（請倉庫電腦更新 Apps Script）。',
    big: '一次點太多，這台瀏覽器送不出去：請分兩次送。' };
  let busy = false;
  async function flush(loud) {
    const q = queue();
    if (!q.length || busy || !S.base) return;
    busy = true;
    let r = null;
    try { r = await send('cnt', get('code') || '', q[0]); } catch (e) { r = { net: true, err: e.message }; }
    busy = false;
    if (r && r.ok) {
      setQueue(queue().filter(x => x.id !== q[0].id));
      toast(`已送出 ${q[0].lines.length} 個規格，倉庫電腦確認後才會改庫存。`);
      repaint();
      flush(false);
      return;
    }
    if (r && r.err === 'code') set('code', '');
    if (loud || (r && !r.net)) toast(r && r.net ? '送不出去（網路有問題），有網路時會自動再送。' : (ERR[r && r.err] || '送不出去：' + ((r && r.err) || '')), { err: true, ms: 5000 });
    repaint();
  }
  window.addEventListener('online', () => flush(false));

  // ---------- 畫面 ----------
  let cur = null; // { sh, year, data, q, f }
  function repaint() { if (cur && document.body.contains(cur.sh.el)) paint(); }
  function items() { return (cur && cur.data && cur.data.items) || []; }
  function res(it, x) {
    const v = x && x.e ? evalExpr(x.e) : null;
    if (x && x.e && v == null) return { h: '<span class="c-r">看不懂這個算式</span>', cls: '' };
    if (v == null) return { h: '', cls: '' };
    let h = `＝${v} ${esc(it.u || '')}`, cls = '';
    if (it.q != null) {
      const dv = v - it.q;
      cls = dv === 0 ? 'c-g' : bigDiff(v, it.q) ? 'c-r' : 'c-a';
      h += '<br>' + (dv === 0 ? '和帳上一樣' : `差 ${dv > 0 ? '+' : ''}${dv}${bigDiff(v, it.q) ? '（超過 3%）' : ''}`);
    }
    return { h, cls };
  }
  function stat() {
    const d = draft();
    let n = 0, big = 0;
    for (const it of items()) {
      const x = d.items[it.p];
      const v = x && x.e ? evalExpr(x.e) : null;
      if (v == null) continue;
      n++;
      if (it.q != null && bigDiff(v, it.q)) big++;
    }
    return { n, big };
  }
  function rowHTML(it, d) {
    const x = d.items[it.p] || {}, r = res(it, x);
    return `<div class="cnt-r${x.e ? ' done' : ''}" data-p="${it.p}"><div class="cnt-h"><b>${spW(it.s)}</b><span class="t3 small">${esc(it.c || '')}</span><span class="grow"></span><span class="t2">${it.q != null ? `帳上 ${it.q} ${esc(it.u || '')}` : ''}</span></div>` +
      (it.j ? `<div class="cnt-j">含寄庫 ${it.j}：${esc(it.jw || '')}（客戶的貨也要點）</div>` : '') +
      `<div class="cnt-in"><input class="inp cin" inputmode="tel" enterkeyhint="next" autocomplete="off" data-p="${it.p}" value="${esc(x.e || '')}" placeholder="${esc(it.t ? '上次：' + it.t : '點到的數量')}" aria-label="${esc(it.s)} 點到的數量">` +
      `<span class="cres ${r.cls}">${r.h}</span></div>` +
      (x.n != null && (x.n || cur.note === it.p) ? `<input class="inp cnote" data-p="${it.p}" maxlength="120" placeholder="備註（例：後排還有一綑沒點）" value="${esc(x.n || '')}">` : `<button type="button" class="lnk small" data-c="note" data-p="${it.p}">＋備註</button>`) + '</div>';
  }
  function rows() {
    const d = draft(), q = (cur.q || '').trim(), f = cur.f || 'all';
    return items().filter(it => {
      const x = d.items[it.p], v = x && x.e ? evalExpr(x.e) : null;
      if (f === 'done' && v == null) return false;
      if (f === 'todo' && v != null) return false;
      if (f === 'big' && !(v != null && it.q != null && bigDiff(v, it.q))) return false;
      return !q || matchSpec(it.s, q) > 0 || (it.c || '').includes(q);
    });
  }
  function pillsHTML() {
    const st = stat(), all = items().length;
    return [['all', `全部 ${all}`], ['todo', `還沒點 ${all - st.n}`], ['done', `已點 ${st.n}`], ['big', `差超過 3% ${st.big}`]]
      .map(([k, t]) => `<button type="button" class="pill${(cur.f || 'all') === k ? ' on' : ''}${k === 'big' && st.big ? ' red' : ''}" data-c="f" data-v="${k}">${esc(t)}</button>`).join('');
  }
  function listHTML() {
    const r = rows(), d = draft();
    if (!r.length) return '<p class="t2">沒有符合的規格。</p>';
    return r.slice(0, 150).map(it => rowHTML(it, d)).join('') + (r.length > 150 ? `<p class="t2 small">還有 ${r.length - 150} 個規格，用上面的搜尋找。</p>` : '');
  }
  function queueHTML() {
    const q = queue();
    if (!q.length) return '';
    return `<div class="cntq"><span>還有 ${q.length} 次盤點沒送出去（沒有網路，或 Google 沒回應）。有網路時會自動再送。</span>` +
      `<button type="button" class="btn sm" data-c="retry">再送一次</button><button type="button" class="btn sm" data-c="drop">${cur.drop ? '確定不送了？' : '不送了'}</button></div>`;
  }
  function paint() {
    const b = cur.sh.body, data = cur.data;
    let h = `<div class="kord cntw"><p class="small t2">點到的數量打在格子裡，可以打算式（140+140+86）。送出後倉庫電腦看過、按確認才會改庫存；只點一部分也可以，沒點到的照帳上。${data.known && data.base ? '帳上是從 ' + esc(data.base) + ' 算起的實物。' : ''}</p>`;
    h += queueHTML();
    if (!get('code')) {
      h += `<div class="card cntcode"><b>第一次要打盤點碼</b><p class="small t2">盤點碼在倉庫電腦的「手機、筆電看現況」設定裡（6 位數），這台會記住。</p>
        <div class="btnrow"><input class="inp" id="ccode" inputmode="numeric" autocomplete="off" maxlength="8" placeholder="盤點碼（6 位數）">
        <input class="inp" id="cby" autocomplete="name" maxlength="20" placeholder="你的名字（倉庫電腦看得到是誰點的）" value="${esc(get('by') || '')}">
        <button type="button" class="btn pri" data-c="code">確認盤點碼</button></div><p class="small c-r" id="cerr"></p></div></div>`;
      b.innerHTML = h;
      return;
    }
    h += `<p class="small">點貨的人：<b>${esc(get('by') || '（沒填名字）')}</b>　<button type="button" class="lnk small" data-c="who">換人／重打盤點碼</button></p>`;
    h += `<input class="inp kq2 cq" type="search" placeholder="找規格或類別（例：6 15）" value="${esc(cur.q || '')}" autocomplete="off" aria-label="找規格">`;
    h += `<div class="pills cpills">${pillsHTML()}</div><div class="clist">${listHTML()}</div>`;
    const st = stat();
    h += `<div class="cntbar"><span class="cn">已點 ${st.n} 個規格</span><button type="button" class="btn sm" data-c="clear">${cur.clear ? '確定清掉？' : '清掉'}</button><button type="button" class="btn pri" data-c="send">送出 ›</button></div></div>`;
    b.innerHTML = h;
  }
  function bits() {
    const st = stat(), b = cur.sh.body;
    const cn = b.querySelector('.cn');
    if (cn) cn.textContent = `已點 ${st.n} 個規格`;
    const p = b.querySelector('.cpills');
    if (p) p.innerHTML = pillsHTML();
  }
  function onInput(t) {
    const p = t.dataset.p, d = draft(), x = d.items[p] || {};
    if (t.classList.contains('cin')) {
      x.e = t.value.trim();
      x.t = Date.now();
      const it = items().find(y => String(y.p) === p);
      const row = t.closest('.cnt-r');
      if (it && row) {
        const r = res(it, x), sp = row.querySelector('.cres');
        sp.innerHTML = r.h; sp.className = 'cres ' + r.cls;
        row.classList.toggle('done', !!x.e);
      }
    } else x.n = t.value;
    if (!x.e && !x.n) delete d.items[p]; else d.items[p] = x;
    saveDraft(d);
    bits();
  }
  function picked() {
    const d = draft(), out = [];
    for (const it of items()) {
      const x = d.items[it.p];
      const v = x && x.e ? evalExpr(x.e) : null;
      if (v != null) out.push({ it, x, v });
    }
    return out;
  }
  function confirmView() {
    const r = picked();
    if (!r.length) { toast('還沒有點任何規格。'); return; }
    const big = r.filter(z => z.it.q != null && bigDiff(z.v, z.it.q));
    let h = `<div class="kord cntw"><p><b>送出 ${r.length} 個規格給倉庫電腦</b></p><p class="small t2">倉庫電腦看過、按確認才會寫進盤點（沒點到的照帳上）。點貨的人：${esc(get('by') || '（沒填名字）')}</p>`;
    if (big.length) h += `<p class="small c-r"><b>差超過 3% 的有 ${big.length} 個，送出前再看一眼：${esc(big.slice(0, 5).map(z => z.it.s).join('、'))}${big.length > 5 ? '…' : ''}</b></p>`;
    h += '<div class="card ohist">' + r.map(z => {
      const dv = z.it.q != null ? z.v - z.it.q : null;
      return `<div class="oev"><span class="v"><b>${spW(z.it.s)}</b><div class="small">${esc((hasOp(z.x.e) ? z.x.e + ' ＝ ' : '') + z.v + ' ' + (z.it.u || ''))}` +
        (dv != null ? `<span class="${dv === 0 ? 'c-g' : bigDiff(z.v, z.it.q) ? 'c-r' : 'c-a'}">　帳上 ${z.it.q}${dv ? `，差 ${dv > 0 ? '+' : ''}${dv}` : '，一樣'}</span>` : '') +
        (z.x.n ? `<br>備註：${esc(z.x.n)}` : '') + '</div></span></div>';
    }).join('') + '</div>';
    h += `<textarea class="inp cmemo" maxlength="200" rows="2" placeholder="這次的說明（可以不寫，例：A 區點完了）" style="width:100%;height:auto;padding:8px 10px;margin-top:10px"></textarea>
      <div class="btnrow"><button type="button" class="btn pri" data-c="go">確定送出</button><button type="button" class="btn" data-c="back">再看看</button></div></div>`;
    cur.sh.body.innerHTML = h;
    cur.sh.setTitle('手機盤點：送出前看一次');
  }
  function doSend() {
    const r = picked(), memo = (cur.sh.body.querySelector('.cmemo') || {}).value || '';
    const sub = { id: 'q' + Date.now().toString(36) + Math.floor(Math.random() * 1e8).toString(36), at: Date.now(), by: get('by') || '', year: cur.data.y, note: memo,
      lines: r.map(z => ({ p: z.it.p, s: z.it.s, q: z.v, e: hasOp(z.x.e) ? z.x.e : '', b: z.it.q, n: z.x.n || '', t: z.x.t || 0 })) };
    setQueue(queue().concat([sub]));
    saveDraft({ items: {} });
    cur.f = 'all';
    cur.sh.setTitle('手機盤點');
    paint();
    flush(true);
  }
  async function checkCode() {
    const b = cur.sh.body, code = (b.querySelector('#ccode').value || '').replace(/\D/g, ''), by = (b.querySelector('#cby').value || '').trim();
    const err = b.querySelector('#cerr');
    if (!/^\d{4,8}$/.test(code)) { err.textContent = '盤點碼是 6 位數字。'; return; }
    err.textContent = '確認中…';
    let r = null;
    try { r = await send('cchk', code); } catch (e) { r = { net: true }; }
    if (r && r.ok) { set('code', code); set('by', by); toast('盤點碼對了，這台記住了。'); paint(); flush(false); return; }
    err.textContent = r && r.net ? '連不上 Google，請稍後再試。' : (ERR[r && r.err] || '沒辦法確認：' + ((r && r.err) || ''));
  }
  function open(year) {
    const data = (() => { try { return call('cntList', { year }); } catch (e) { toast(e.message, { err: true }); return null; } })();
    if (!data) return;
    const sh = sheet({ title: '手機盤點' });
    cur = { sh, year, data, q: '', f: 'all' };
    paint();
    sh.body.addEventListener('input', e => {
      const t = e.target;
      if (t.classList.contains('cin') || t.classList.contains('cnote')) onInput(t);
      else if (t.classList.contains('cq')) { cur.q = t.value; sh.body.querySelector('.clist').innerHTML = listHTML(); }
    });
    sh.body.addEventListener('keydown', e => {
      const t = e.target;
      if (e.key !== 'Enter' || !t.classList || !t.classList.contains('cin')) return;
      e.preventDefault();
      const all = [...sh.body.querySelectorAll('.cin')], i = all.indexOf(t);
      if (all[i + 1]) all[i + 1].focus(); else t.blur();
    });
    sh.body.addEventListener('click', e => {
      const b = e.target.closest('[data-c]');
      if (!b) return;
      switch (b.dataset.c) {
        case 'code': checkCode(); return;
        case 'who': set('code', ''); paint(); return;
        case 'f': cur.f = b.dataset.v; bits(); sh.body.querySelector('.clist').innerHTML = listHTML(); return;
        case 'send': confirmView(); return;
        case 'back': sh.setTitle('手機盤點'); paint(); return;
        case 'go': doSend(); return;
        case 'retry': flush(true); return;
        case 'drop':
          if (!cur.drop) { cur.drop = true; paint(); return; }
          cur.drop = false; setQueue([]); toast('沒送出去的盤點丟掉了。'); paint(); return;
        case 'clear':
          if (!cur.clear) { cur.clear = true; paint(); return; }
          cur.clear = false; saveDraft({ items: {} }); toast('點的數量清掉了。'); paint(); return;
        case 'note': {
          const p = +b.dataset.p, d = draft();
          d.items[p] = d.items[p] || {};
          if (d.items[p].n == null) d.items[p].n = '';
          saveDraft(d);
          cur.note = p;
          const it = items().find(y => y.p === p);
          const row = b.closest('.cnt-r');
          if (row && it) { row.outerHTML = rowHTML(it, draft()); const n = sh.body.querySelector(`.cnote[data-p="${p}"]`); if (n) n.focus(); }
        }
      }
    });
    flush(false);
  }
  GCQ.cnt = { open, evalExpr, queue, draft, flush };
  setTimeout(() => { if (queue().length) flush(false); }, 4000); // 上次沒送出去的
})();
