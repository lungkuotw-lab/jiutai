'use strict';
// 高成倉查詢網頁：共用的部分（讀連結、從 Apps Script 拿資料包、載入引擎、分頁切換、提示、複製、選單、明細視窗、下載、列印）。
// 畫面上的表格、合計、搜尋、匯出檔都是引擎（engine.wasm，和倉庫工具同一份程式）算的，這裡只負責畫出來。
const GCQ = (() => {
  const VER = '1.4.0';
  const $ = (s, el) => (el || document).querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const NAV = [
    { k: 'home', t: '總覽' }, { k: 'search', t: '搜尋' }, { k: 'ship', t: '出貨' }, { k: 'in', t: '入庫' }, { k: 'stock', t: '庫存' },
    { k: 'cust', t: '客戶' }, { k: 'prod', t: '品名' }, { k: 'plan', t: '分次載・寄庫' }, { k: 'kc', t: '庫存分析' }, { k: 'cw', t: '儲位' },
    { k: 'iv', t: '發票試算' }];
  const ICON = {
    home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
    stock: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>',
    kc: '<path d="M12 3l9 16H3z"/><path d="M12 10v4M12 17v.5"/>',
    more: '<path d="M4 7h16M4 12h16M4 17h16"/>'
  };
  const svg = (k, n) => `<svg width="${n || 22}" height="${n || 22}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k] || ''}</svg>`;

  const S = { u: '', s: '', base: '', info: null, meta: null, snap: null, hash: '', loaded: false, view: '', params: {}, views: {},
    engine: null, nowFix: '', badge: 0, lastCheck: 0, fail: '' };

  // ---------- 小工具 ----------
  const store = {
    get(k) { try { return localStorage.getItem('gcq.' + k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem('gcq.' + k, v); return true; } catch (e) { return false; } },
    del(k) { try { localStorage.removeItem('gcq.' + k); } catch (e) {} }
  };
  function toast(text, o) {
    o = o || {};
    const box = $('#toast');
    const d = document.createElement('div');
    d.className = 'tm' + (o.err ? ' err' : '');
    d.textContent = text;
    box.appendChild(d);
    setTimeout(() => d.remove(), o.ms || 3200);
  }
  async function copyText(t) {
    t = String(t == null ? '' : t);
    try {
      if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(t); return true; }
    } catch (e) {}
    const ta = document.createElement('textarea');
    ta.value = t; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
    document.body.appendChild(ta);
    ta.select(); ta.setSelectionRange(0, t.length);
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) {}
    ta.remove();
    return ok;
  }
  async function copyLine(text, what) {
    if (!text) { toast('沒有內容可以複製。'); return false; }
    const ok = await copyText(String(text).replace(/\r?\n/g, '\r\n'));
    toast(ok ? `已複製${what || ''}，可以貼到 LINE。` : '沒辦法複製到剪貼簿，請再按一次。', { err: !ok });
    return ok;
  }
  function download(name, data, type) {
    const blob = data instanceof Blob ? data : new Blob([data], { type: type || 'application/octet-stream' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  }
  function debounce(fn, ms) {
    let t = 0;
    return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  }
  function lines(arr) {
    if (!arr || !arr.length) return '';
    return '<div class="lines">' + arr.map(l => `<div class="${l.c ? 'c-' + l.c : ''}${l.b ? ' b' : ''}">${esc(l.s)}</div>`).join('') + '</div>';
  }
  function isComposing(e) { return e.isComposing || e.keyCode === 229; }
  // 1.2.0 手機：表格、庫存分析改成卡片；和 app.css 的手機斷點一樣
  // 1.4.0 寬至少 960 而且高至少 500 才是電腦版（手機橫放寬度夠、高度不夠，照樣用手機版）
  const PHONE = window.matchMedia ? matchMedia('(max-width: 959.98px), (max-height: 499.98px)') : { matches: false };
  const phone = () => !!PHONE.matches;
  // 1.4.0 橫向捲動的列（預警的小膠囊、庫存分析的分頁）：右邊還有東西時淡出，提示可以滑（app.css .fadeR）
  function edgeFade() {
    for (const el of document.querySelectorAll('.mchips2:not(.wrap), .ktabs')) {
      const upd = () => el.classList.toggle('fadeR', el.scrollWidth - el.clientWidth - el.scrollLeft > 2);
      if (!el.dataset.fade) { el.dataset.fade = '1'; el.addEventListener('scroll', upd, { passive: true }); }
      upd();
    }
  }

  // ---------- 連結（# 後面：u＝Apps Script 部署、s＝分享碼、v＝分頁，其他是分頁自己的） ----------
  function readHash() {
    const h = new URLSearchParams(location.hash.replace(/^#/, ''));
    const p = {};
    for (const [k, v] of h) p[k] = v;
    return p;
  }
  function hashOf(view, params) {
    const h = new URLSearchParams();
    h.set('u', S.u); h.set('s', S.s);
    if (S.nowFix) h.set('now', S.nowFix);
    if (view && view !== 'home') h.set('v', view);
    for (const k in params || {}) {
      const v = params[k];
      if (v !== '' && v != null && v !== false && v !== 0 && !['u', 's', 'v', 'now'].includes(k)) h.set(k, v === true ? '1' : String(v));
    }
    return '#' + h.toString();
  }
  function go(view, params, o) {
    const h = hashOf(view, params);
    if (o && o.replace) { history.replaceState(null, '', h); route(); } else if (location.hash === h) route(); else location.hash = h;
  }
  // 同一個分頁裡改搜尋字、月份：只改網址（重新整理還在），不重畫
  function setParams(params) { history.replaceState(null, '', hashOf(S.view, params)); S.params = Object.assign({}, params); }

  function scriptURL(u) {
    if (/^https?:\/\//i.test(u)) return u;
    return 'https://script.google.com/macros/s/' + encodeURIComponent(u) + '/exec';
  }

  // ---------- 向 Apps Script 拿資料（先用 fetch，瀏覽器不讓讀就改用 JSONP） ----------
  let jsonpN = 0;
  function jsonp(params) {
    return new Promise((res, rej) => {
      const cb = '__gcq' + Date.now().toString(36) + (jsonpN++);
      const sc = document.createElement('script');
      const done = (v, e) => { clearTimeout(t); delete window[cb]; sc.remove(); if (e) rej(e); else res(v); };
      const t = setTimeout(() => done(null, new Error('timeout')), 40000);
      window[cb] = v => done(v);
      sc.onerror = () => done(null, new Error('jsonp'));
      sc.src = S.base + '?' + new URLSearchParams(Object.assign({}, params, { prefix: cb })).toString();
      document.head.appendChild(sc);
    });
  }
  async function apiGet(params) {
    const url = S.base + '?' + new URLSearchParams(params).toString();
    let text = null;
    try {
      const r = await fetch(url, { credentials: 'omit', redirect: 'follow', cache: 'no-store' });
      text = await r.text();
    } catch (e) {
      text = null; // 瀏覽器不讓讀（CORS）或沒有網路：改用 JSONP
    }
    if (text != null) {
      const t = text.trim();
      if (t.startsWith('{')) return JSON.parse(t);
      if (/accounts\.google\.com|ServiceLogin|signin/i.test(t)) throw new Error('login');
      if (/<html|<!doctype/i.test(t)) throw new Error('oldscript');
      throw new Error('bad');
    }
    return jsonp(params);
  }
  async function gunzipB64(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const ds = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(ds).text();
  }
  const canGunzip = () => typeof DecompressionStream === 'function';
  async function fetchPack() {
    const r = await apiGet(canGunzip() ? { api: 'pack', s: S.s } : { api: 'pack', s: S.s, raw: '1' });
    if (!r.ok) throw new Error(r.err || 'bad');
    S.snap = r.snap || null;
    if (r.none) return { none: true };
    const json = r.json || await gunzipB64(r.data);
    if (r.data) store.set('pack.' + S.u, JSON.stringify({ meta: r.meta, snap: r.snap, data: r.data, t: Date.now() }));
    return { meta: r.meta, json };
  }

  // ---------- 引擎 ----------
  function loadEngine() {
    if (S.engine) return S.engine;
    S.engine = (async () => {
      const go = new Go();
      const ready = new Promise(res => { window.gcqReady = res; });
      let buf = null;
      if (canGunzip()) {
        try {
          const r = await fetch('engine.wasm.gz?v=' + VER);
          if (!r.ok) throw new Error('http ' + r.status);
          buf = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
        } catch (e) { buf = null; }
      }
      if (!buf) {
        const r = await fetch('engine.wasm?v=' + VER);
        if (!r.ok) throw new Error('engine ' + r.status);
        buf = await r.arrayBuffer();
      }
      const res = await WebAssembly.instantiate(buf, go.importObject);
      go.run(res.instance);
      await ready;
      return true;
    })();
    return S.engine;
  }
  function nowISO() { return S.nowFix || new Date().toISOString(); }
  function nowMs() { const t = S.nowFix ? Date.parse(S.nowFix) : NaN; return isNaN(t) ? Date.now() : t; }
  function call(method, args) {
    if (!window.gcq) throw new Error('程式還沒載入好');
    const r = JSON.parse(window.gcq.call(method, JSON.stringify(args || {})));
    if (r && r.err) throw new Error(r.err);
    return r;
  }
  function xlsx(args) {
    if (!window.gcq) { toast('程式還沒載入好，請等一下再按。', { err: true }); return; }
    const r = window.gcq.xlsx(JSON.stringify(args));
    if (r.err) { toast('匯出失敗：' + r.err, { err: true }); return; }
    download(r.name, r.data, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    toast('已下載「' + r.name + '」。');
  }
  function useData(json, meta) {
    const r = JSON.parse(window.gcq.load(json, nowISO()));
    if (r.err) throw new Error(r.err);
    S.info = r; S.meta = meta || null; S.hash = (meta && meta.hash) || ''; S.loaded = true;
  }

  // ---------- 資料時間、提醒 ----------
  function parseStamp(s) {
    const m = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d)/.exec(s || '');
    return m ? new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00+08:00`) : null;
  }
  function ago(d) {
    if (!d) return '';
    const min = Math.round((nowMs() - d.getTime()) / 60000);
    if (min < 1) return '剛剛';
    if (min < 60) return min + ' 分鐘前';
    if (min < 60 * 24) return Math.round(min / 60) + ' 小時前';
    return Math.round(min / 1440) + ' 天前';
  }
  function stampShort(s) {
    const d = parseStamp(s);
    if (!d) return s || '';
    const tw = new Date(d.getTime() + 8 * 3600000);
    const today = new Date(nowMs() + 8 * 3600000);
    const hm = String(tw.getUTCHours()).padStart(2, '0') + ':' + String(tw.getUTCMinutes()).padStart(2, '0');
    if (tw.toISOString().slice(0, 10) === today.toISOString().slice(0, 10)) return '今天 ' + hm;
    return (tw.getUTCMonth() + 1) + '/' + tw.getUTCDate() + ' ' + hm;
  }
  function renderStatus() {
    const el = $('#dstat');
    if (!S.info) return;
    const at = parseStamp(S.info.at);
    const seen = S.snap && S.snap.at ? parseStamp(S.snap.at) : at;
    const age = seen ? (nowMs() - seen.getTime()) / 60000 : 9999;
    const tone = age < 75 ? 'ok' : age < 60 * 18 ? 'warn' : 'bad';
    el.querySelector('.dot').className = 'dot ' + tone;
    el.querySelector('.t').textContent = '資料 ' + stampShort(S.info.at);
    el.title = `資料是倉庫電腦（${S.info.pc || ''}）${S.info.at} 整理的` + (S.snap && S.snap.at ? `；倉庫電腦最後一次連線 ${S.snap.at}` : '') + '。按一下檢查有沒有更新。';
    const b = $('#banner');
    if (S.fail) { b.className = 'err'; b.hidden = false; b.textContent = S.fail; return; }
    if (tone === 'bad') {
      b.className = ''; b.hidden = false;
      b.textContent = `倉庫電腦最後一次傳資料是 ${ago(seen)}（${(S.snap && S.snap.at) || S.info.at}），可能還沒開機或沒連上網路：畫面上的是那時候的資料。`;
    } else b.hidden = true;
  }
  function setFail(msg) { S.fail = msg || ''; renderStatus(); }

  // ---------- 1.4.0 主題（只換顏色；記在這個瀏覽器：手機在「更多」、電腦在分頁列最右邊） ----------
  const THEMES = [['classic', '經典'], ['refined', '收斂'], ['signal', '高訊號']];
  function curTheme() { try { const t = localStorage.getItem('gcq-theme'); return THEMES.some(x => x[0] === t) ? t : 'classic'; } catch (e) { return 'classic'; } }
  function themeName(k) { return (THEMES.find(x => x[0] === k) || THEMES[0])[1]; }
  function setTheme(k) {
    if (k === 'classic') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = k;
    try { localStorage.setItem('gcq-theme', k); } catch (e) { /* 這支瀏覽器不能記：只有這次 */ }
    for (const b of document.querySelectorAll('[data-theme-k]')) b.classList.toggle('on', b.dataset.themeK === k);
    const tb = $('#themeBtn'); if (tb) tb.textContent = '主題：' + themeName(k);
    window.dispatchEvent(new Event('gcq-theme')); // 畫布（儲位）要重畫
  }
  const themeRow = () => `<div class="themerow"><span class="tl">主題（只換顏色）</span><div class="seg">${THEMES.map(([k, t]) => `<button type="button" data-theme-k="${k}" class="${curTheme() === k ? 'on' : ''}">${t}</button>`).join('')}</div></div>`;
  function themeSheet() {
    const sh = sheet({ title: '主題' });
    sh.body.innerHTML = themeRow() + '<p class="small t2">經典＝原本的顏色；收斂＝低彩度，適合長時間看；高訊號＝只亮要注意的（缺口、逾期、付款條件）。記在這個瀏覽器。</p>';
    sh.body.addEventListener('click', e => { const b = e.target.closest('[data-theme-k]'); if (b) setTheme(b.dataset.themeK); });
  }

  // ---------- 分頁 ----------
  function view(name, def) { S.views[name] = def; }
  function renderTabs() {
    const kcN = S.badge;
    $('#tabs').innerHTML = NAV.map(n => `<button type="button" data-v="${n.k}" class="${S.view === n.k ? 'on' : ''}">${esc(n.t)}${n.k === 'kc' && kcN ? `<span class="badge b-red">${kcN}</span>` : ''}</button>`).join('') +
      `<button type="button" id="themeBtn" class="themebtn">主題：${themeName(curTheme())}</button>`;
    const P = [['home', '總覽'], ['search', '搜尋'], ['stock', '庫存'], ['kc', '預警'], ['more', '更多']];
    const inMore = !['home', 'search', 'stock', 'kc'].includes(S.view);
    $('#ptabs').innerHTML = P.map(([k, t]) => `<button type="button" data-v="${k}" class="${S.view === k || (k === 'more' && inMore) ? 'on' : ''}">${svg(k)}${k === 'kc' && kcN ? `<span class="badge b-red">${kcN}</span>` : ''}<span>${t}</span></button>`).join('');
  }
  function route() {
    const p = readHash();
    if (p.u && p.s) { S.u = p.u; S.s = p.s; S.base = scriptURL(p.u); }
    const v = S.views[p.v] ? p.v : 'home';
    const params = Object.assign({}, p);
    delete params.u; delete params.s; delete params.v; delete params.now;
    const prevDef = S.views[S.view];
    if (prevDef && prevDef.leave && S.view !== v) { try { prevDef.leave(); } catch (e) {} }
    S.view = v; S.params = params;
    document.body.className = 'v-' + v;
    renderTabs();
    closeSheet(true);
    const def = S.views[v];
    const main = $('#main');
    document.title = (NAV.find(n => n.k === v) || NAV[0]).t + '｜高成倉查詢';
    if (def.needData !== false && !S.loaded) {
      if (!S.fail) main.innerHTML = '<div class="boot"><div class="spin"></div><p>載入資料中…（第一次比較久，大約 5～10 秒）</p></div>';
      return;
    }
    // 每次都畫在新的框裡（舊的框連同上面的事件一起丟掉）
    const box = document.createElement('div');
    box.className = 'view';
    main.replaceChildren(box);
    window.scrollTo(0, 0);
    try { def.render(box, params); } catch (e) { box.innerHTML = `<div class="card msgpage"><h2>這一頁出了問題</h2><p>${esc(e.message)}</p></div>`; console.error(e); }
  }
  function moreSheet() {
    const sh = sheet({ title: '全部分頁' });
    sh.body.innerHTML = '<div class="moresheet">' + NAV.map(n => `<button type="button" data-v="${n.k}" class="${S.view === n.k ? 'on' : ''}">${esc(n.t)}</button>`).join('') + '</div>' + themeRow();
    sh.body.addEventListener('click', e => {
      const t = e.target.closest('[data-theme-k]');
      if (t) { setTheme(t.dataset.themeK); return; }
      const b = e.target.closest('button[data-v]'); if (b) { closeSheet(); go(b.dataset.v, {}); }
    });
  }

  // ---------- 明細視窗 ----------
  let curSheet = null;
  function sheet(o) {
    closeSheet(true);
    const shade = document.createElement('div');
    shade.className = 'shade' + (o.cls ? ' ' + o.cls : ''); // 1.2.0 cls＝bottom：手機從下面拉上來的半頁（篩選）
    shade.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="sh"><div class="ttl"></div><button type="button" class="x" aria-label="關閉">✕</button></div><div class="sb"></div></div>`;
    $('.ttl', shade).textContent = o.title || '';
    document.body.appendChild(shade);
    const s = { el: shade, body: $('.sb', shade), setTitle: t => { $('.ttl', shade).textContent = t; }, close: () => closeSheet() };
    shade.addEventListener('mousedown', e => { if (e.target === shade) closeSheet(); });
    $('.x', shade).addEventListener('click', () => closeSheet());
    curSheet = s;
    document.body.style.overflow = 'hidden';
    setTimeout(() => $('.x', shade).focus({ preventScroll: true }), 0);
    return s;
  }
  function closeSheet(quiet) {
    if (!curSheet) return;
    curSheet.el.remove();
    curSheet = null;
    document.body.style.overflow = '';
  }

  // ---------- 匯出內容（客戶銷貨明細、進出明細、庫存總表）：畫面、列印都用這一份 ----------
  function docHTML(doc) {
    if (!doc) return '';
    const al = c => ({ 114: 'r', 99: 'c' }[c.Align] || '');
    let h = `<div class="doc"><h3>${esc(doc.Title)}</h3>`;
    if (doc.Sub && doc.Sub.length) h += '<div class="dsub">' + doc.Sub.map((s, i) => `<div class="${doc.SubTone && doc.SubTone[i] ? 't-' + doc.SubTone[i] : ''}">${esc(s)}</div>`).join('') + '</div>';
    if (!doc.Rows || !doc.Rows.length) {
      h += `<p class="t2">${esc(doc.Empty || '沒有資料。')}</p>`;
    } else {
      h += '<table><thead><tr>' + doc.Cols.map(c => `<th>${esc(c.Title)}</th>`).join('') + '</tr></thead><tbody>';
      let lastG = null, stripe = false;
      doc.Rows.forEach((r, i) => {
        if (doc.Grouped) { if (r.Grp !== lastG) { stripe = !stripe; lastG = r.Grp; } } else stripe = i % 2 === 1;
        const cls = [r.Bold ? 'b' : '', r.Dim ? 'dim' : '', !r.Fill && stripe ? 'stripe' : ''].filter(Boolean).join(' ');
        const bg = r.Fill ? ` style="background:#${r.Fill.toString(16).padStart(6, '0')}"` : '';
        h += `<tr class="${cls}"${bg}>` + doc.Cols.map((c, j) => {
          const cell = (r.Cells || [])[j] || {};
          const k = [al(c), c.Wrap ? '' : 'nw', cell.Tone ? 't-' + cell.Tone : '', cell.Strike ? 'k' : ''].filter(Boolean).join(' ');
          return `<td class="${k}">${esc(cell.S || '')}</td>`;
        }).join('') + '</tr>';
      });
      h += '</tbody></table>';
    }
    if (doc.Note) h += `<div class="dnote">${esc(doc.Note)}</div>`;
    h += `<div class="stamp">${esc(doc.App || '')}｜${esc(new Date().toLocaleString('zh-TW', { hour12: false }))}</div></div>`;
    return h;
  }
  function printDoc(doc) {
    const p = $('#print');
    p.innerHTML = docHTML(doc);
    const st = document.createElement('style');
    st.textContent = `@page { size: A4 ${doc.Landscape ? 'landscape' : 'portrait'}; margin: 12mm; }`;
    p.appendChild(st);
    const t = document.title;
    document.title = doc.File || doc.Title || t;
    // 1.4.0 列印一律經典的顏色（和倉庫工具的匯出、列印一樣）：印的時候先拿掉主題，印完（afterprint）放回去
    const root = document.documentElement, th = root.dataset.theme;
    let done = false;
    const back = () => { if (done) return; done = true; window.removeEventListener('afterprint', back); if (th) root.dataset.theme = th; };
    if (th) { delete root.dataset.theme; window.addEventListener('afterprint', back); setTimeout(back, 120000); }
    setTimeout(() => { window.print(); document.title = t; }, 60);
  }

  // ---------- 啟動 ----------
  function msgPage(title, html) {
    $('#main').innerHTML = `<div class="card msgpage"><h2>${esc(title)}</h2>${html}</div>`;
  }
  function failText(e) {
    const m = (e && e.message) || String(e);
    switch (m) {
      case 'share': return ['這個連結已經停用', '<p>倉庫那邊換了分享連結或停止分享。請向給你連結的人要新的連結。</p>'];
      case 'access': return ['連結不完整', '<p>連結裡少了分享碼。請向給你連結的人重新要一次（用 LINE 傳的整段網址）。</p>'];
      case 'oldscript': return ['倉庫的 Google Apps Script 還是舊版', '<p>查詢網頁要 Apps Script 第 6 版。請倉庫那邊照「查詢網頁更新教學」第 2、3 步更新程式碼、建立新版本。</p>'];
      case 'login': return ['這個網址要登入 Google', '<p>查詢網頁要用 Apps Script「誰可以存取：所有人」那個部署的網址。請倉庫那邊在倉庫工具設定視窗第 ⑥ 步重新複製查詢網頁的分享連結。</p>'];
      case 'op': return ['倉庫的 Google Apps Script 還是舊版', '<p>請倉庫那邊更新 Apps Script 程式碼到第 6 版，再把兩個部署都建立新版本。</p>'];
      case 'timeout': case 'jsonp': return ['連不上 Google', '<p>可能是網路不通，或 Google 那邊暫時沒有回應。請稍後再按「重新整理」。</p><p><button type="button" class="btn pri" onclick="location.reload()">重新整理</button></p>'];
    }
    return ['讀不到資料', `<p>${esc(m)}</p><p><button type="button" class="btn pri" onclick="location.reload()">重新整理</button></p>`];
  }
  async function checkUpdate(manual) {
    if (!S.base || !window.gcq) return;
    S.lastCheck = Date.now();
    try {
      const m = await apiGet({ api: 'meta', s: S.s });
      if (!m.ok) throw new Error(m.err || 'bad');
      S.snap = m.snap || S.snap;
      if (m.meta && m.meta.hash && m.meta.hash !== S.hash) {
        const p = await fetchPack();
        if (!p.none) {
          useData(p.json, p.meta);
          setFail('');
          route();
          toast('資料已更新（' + stampShort(S.info.at) + '）。');
          return;
        }
      }
      setFail('');
      if (manual) toast('已經是最新的資料（' + stampShort(S.info.at) + ' 整理）。');
    } catch (e) {
      if (manual) toast('檢查更新失敗：' + failText(e)[0], { err: true });
      if (e.message === 'share') setFail('這個連結已經停用（倉庫那邊換了分享連結或停止分享），畫面上是之前的資料。');
    }
  }
  async function start() {
    const p = readHash();
    if (p.now) S.nowFix = p.now;
    window.addEventListener('hashchange', route);
    // 1.2.0 轉橫、拉寬視窗跨過手機斷點：照新的寬度重畫（表格⇄卡片）
    if (PHONE.addEventListener) PHONE.addEventListener('change', () => { if (S.view) route(); });
    // 1.4.0 畫面換了內容、轉方向：重新看哪些橫向捲動的列要淡出
    let fadeT = 0;
    const fadeSoon = () => { clearTimeout(fadeT); fadeT = setTimeout(edgeFade, 50); };
    if (window.MutationObserver) new MutationObserver(fadeSoon).observe(document.body, { childList: true, subtree: true });
    window.addEventListener('resize', fadeSoon);
    // 標題列的高度（手機上庫存分析的分頁列黏在它下面）
    const bar = $('#bar');
    const setBarH = () => document.documentElement.style.setProperty('--barh', bar.offsetHeight + 'px');
    if (window.ResizeObserver) new ResizeObserver(setBarH).observe(bar);
    setBarH();
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && curSheet) { e.preventDefault(); closeSheet(); } });
    $('#tabs').addEventListener('click', e => { const b = e.target.closest('button[data-v]'); if (b) go(b.dataset.v, {}); });
    $('#ptabs').addEventListener('click', e => {
      const b = e.target.closest('button[data-v]');
      if (!b) return;
      if (b.dataset.v === 'more') moreSheet(); else go(b.dataset.v, {});
    });
    $('#bar .brand').addEventListener('click', () => go('home', {}));
    $('#gq').addEventListener('keydown', e => {
      if (e.key === 'Enter' && !isComposing(e)) { const q = e.target.value.trim(); if (q) { go('search', { q }); e.target.blur(); } }
    });
    $('#tabs').addEventListener('click', e => { if (e.target.closest('#themeBtn')) themeSheet(); });
    $('#dstat').addEventListener('click', () => checkUpdate(true));
    document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - S.lastCheck > 120000) checkUpdate(false); });
    setInterval(() => { if (!document.hidden) checkUpdate(false); }, 5 * 60000);
    setInterval(() => { if (S.info) renderStatus(); }, 60000);
    if (!p.u || !p.s) {
      S.view = 'home'; renderTabs();
      msgPage('連結不完整', '<p>這是高成倉的查詢網頁：要用倉庫那邊給的「查詢網頁的分享連結」打開（網址後面有 #u=…&s=…）。</p><p>請向給你連結的人要一次，用 LINE 傳來的整段網址點開就好。</p>');
      $('#dstat .t').textContent = '沒有資料';
      return;
    }
    S.u = p.u; S.s = p.s; S.base = scriptURL(p.u);
    route();
    const eng = loadEngine();
    // 上次的資料先拿來用（打開比較快、沒網路也看得到），同時去拿最新的
    let cached = null;
    try { cached = JSON.parse(store.get('pack.' + S.u) || 'null'); } catch (e) { cached = null; }
    const fresh = fetchPack().then(r => ({ r }), e => ({ e }));
    try { await eng; } catch (e) {
      msgPage('這台的瀏覽器跑不動查詢網頁', `<p>需要比較新的瀏覽器（Chrome、Edge、Safari 16.4 以後）。${esc(e.message)}</p>`);
      return;
    }
    if (cached && cached.data && canGunzip()) {
      try {
        useData(await gunzipB64(cached.data), cached.meta);
        S.snap = cached.snap || null;
        renderStatus(); route();
      } catch (e) { S.loaded = false; }
    }
    const f = await fresh;
    if (f.e) {
      const [t, h] = failText(f.e);
      if (S.loaded) {
        setFail(t + '：畫面上是上次（' + stampShort(S.info.at) + '）的資料。');
      } else { msgPage(t, h); $('#dstat .t').textContent = '沒有資料'; }
      return;
    }
    if (f.r.none) {
      if (!S.loaded) msgPage('倉庫的電腦還沒有傳查詢資料', '<p>要用倉庫工具 1.13.0 以後的版本，打開自動同步，等它傳一次（資料有變就會傳）。</p>');
      return;
    }
    if (!S.loaded || f.r.meta.hash !== S.hash) {
      try { useData(f.r.json, f.r.meta); } catch (e) { msgPage('資料讀不懂', `<p>${esc(e.message)}</p>`); return; }
      setFail('');
      route();
    }
    renderStatus();
    S.lastCheck = Date.now();
  }
  function setBadge(n) { if (S.badge !== n) { S.badge = n; renderTabs(); } }

  return { VER, S, $, esc, svg, store, toast, copyText, copyLine, download, debounce, lines, isComposing, go, setParams, route, view, call, xlsx,
    sheet, closeSheet, docHTML, printDoc, start, stampShort, setBadge, checkUpdate, loadEngine, nowISO, nowMs, phone };
})();
// 發票試算（iv.js，和網頁版同一份畫面）要用的：GCW.api 換成引擎和這台瀏覽器的記錄
const GCW = {
  toast: (t, o) => GCQ.toast(t, o),
  copyText: t => GCQ.copyText(t),
  isComposing: e => GCQ.isComposing(e),
  msg: (t) => { GCQ.toast(t, { err: true }); return Promise.resolve(); },
  register: (name, def) => { GCW.tools[name] = def; },
  tools: {},
  api: async (path, body) => {
    await GCQ.loadEngine();
    const S = GCQ.store;
    switch (path) {
      case '/api/iv/boot': {
        let st = null, hist = { name: [], spec: [], unit: [] }, used = false;
        try { st = JSON.parse(S.get('iv.draft') || 'null'); hist = JSON.parse(S.get('iv.hist') || 'null') || hist; used = S.get('iv.used') === '1'; } catch (e) {}
        const today = new Date(GCQ.nowMs() + 8 * 3600000).toISOString().slice(0, 10);
        let banner = null;
        if (st && st.items && st.items.length) {
          if (!st.dateManual) st.date = today;
          if (st.items.some(it => (it.name || it.spec || it.price || it.qty))) banner = { mode: 'restored', tag: '上次的', text: '這是上次打到一半的內容（只存在這個瀏覽器）。要重新開始請按「開新一張」。' };
        } else if (used) {
          st = { date: today, dateManual: false, buyer: '', no: '', merge: false, items: [{ unit: '片' }] };
        } else {
          st = { date: today, dateManual: false, buyer: '', no: '', merge: false, items: GCQ.call('ivExample') };
          banner = { mode: 'example', tag: '範例', text: '先放了一張範例，看看怎麼算；按「開新一張」就清掉。' };
        }
        return { state: st, hist, used, banner };
      }
      case '/api/iv/compute': return GCQ.call('ivCompute', body);
      case '/api/iv/fmt': return GCQ.call('ivFmt', body);
      case '/api/iv/save': {
        S.set('iv.draft', JSON.stringify(body));
        if (body && body.items && body.items.some(it => it.price || it.qty)) S.set('iv.used', '1');
        return { ok: true };
      }
      case '/api/iv/remember': {
        let hist = { name: [], spec: [], unit: [] };
        try { hist = JSON.parse(S.get('iv.hist') || 'null') || hist; } catch (e) {}
        for (const [k, v] of (body.pairs || [])) {
          const t = String(v || '').trim();
          if (!t || !hist[k]) continue;
          hist[k] = [t].concat(hist[k].filter(x => x !== t)).slice(0, 30);
        }
        S.set('iv.hist', JSON.stringify(hist));
        return { hist };
      }
    }
    throw new Error('不支援：' + path);
  }
};
