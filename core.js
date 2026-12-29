'use strict';
// 高成倉查詢網頁：共用的部分（讀連結、從 Apps Script 拿資料包、載入引擎、分頁切換、提示、複製、選單、明細視窗、下載、列印）。
// 畫面上的表格、合計、搜尋、匯出檔都是引擎（engine.wasm，和倉庫工具同一份程式）算的，這裡只負責畫出來。
const GCQ = (() => {
  const VER = '1.12.0';
  const ENGINE = '1.12.0'; // 引擎（engine.wasm，qengine.go 的 queryViewerVersion）；1.12.0 引擎也換了（清單的規格寫短、需求單改過什麼）；1.11.1 引擎也換了（和倉庫工具 1.23.1 同一份程式）。只改網頁時引擎可以不換
  const $ = (s, el) => (el || document).querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const NAV = [
    { k: 'home', t: '總覽' }, { k: 'search', t: '搜尋' }, { k: 'ship', t: '出貨' }, { k: 'in', t: '入庫' }, { k: 'stock', t: '庫存' },
    { k: 'cust', t: '客戶' }, { k: 'prod', t: '品名' }, { k: 'plan', t: '分次載・寄庫' }, { k: 'kc', t: '庫存分析' }, { k: 'dem', t: '需求單' }, { k: 'cw', t: '儲位' },
    { k: 'iv', t: '發票試算' }];
  const ICON = {
    home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
    stock: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>',
    kc: '<path d="M12 3l9 16H3z"/><path d="M12 10v4M12 17v.5"/>',
    more: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    // 1.5.0 Mac 風版面的側邊欄（一般的線條圖示）
    ship: '<path d="M2.5 6.5h11v9h-11z"/><path d="M13.5 9.5h4l3 3.2v2.8h-7"/><circle cx="6.5" cy="17" r="1.8"/><circle cx="17" cy="17" r="1.8"/>',
    in: '<path d="M12 3.5v9"/><path d="M8 9l4 4 4-4"/><path d="M4 13.5v5a1.5 1.5 0 0 0 1.5 1.5h13a1.5 1.5 0 0 0 1.5-1.5v-5"/>',
    cust: '<circle cx="12" cy="8" r="3.6"/><path d="M4.5 20c1.3-3.8 4.1-5.8 7.5-5.8s6.2 2 7.5 5.8"/>',
    prod: '<path d="M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3-8.7 8.7z"/><circle cx="8" cy="8" r="1.4"/>',
    plan: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4M8 14h3M8 17h6"/>',
    cw: '<path d="M12 21s-6.5-5.6-6.5-10.5a6.5 6.5 0 0 1 13 0C18.5 15.4 12 21 12 21z"/><circle cx="12" cy="10.5" r="2.3"/>',
    iv: '<path d="M6 3h12v18l-2.5-1.6L13 21l-2.5-1.6L8 21l-2-1.3z"/><path d="M9 8h6M9 11.5h6M9 15h3.5"/>',
    dem: '<path d="M6 3h9l4 4v14H6z"/><path d="M14.5 3.5V8H19"/><path d="M9.5 12h6M9.5 16h6"/>', // 1.10.0
    look: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" stroke="none"/>',
    app: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>'
  };
  const svg = (k, n) => `<svg width="${n || 22}" height="${n || 22}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k] || ''}</svg>`;

  const S = { u: '', s: '', base: '', info: null, meta: null, snap: null, hash: '', loaded: false, view: '', params: {}, views: {},
    engine: null, nowFix: '', badge: 0, lastCheck: 0, fail: '', updating: false };

  // ---------- 小工具 ----------
  const store = {
    get(k) { try { return localStorage.getItem('gcq.' + k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem('gcq.' + k, v); return true; } catch (e) { return false; } },
    del(k) { try { localStorage.removeItem('gcq.' + k); } catch (e) {} }
  };
  // ---------- 1.4.1 打開時一步一步記下來 ----------
  // 等的時候畫面寫正在做哪一步、已經幾秒、下載了多少（不再寫「大約 5～10 秒」）；打開以後總覽寫這次花了幾秒（可以複製詳細資料）。
  // gcq.boot 記在這台瀏覽器：上次整理「這台存的資料」時畫面就卡死（沒有走完），這次自動略過那份暫存。
  const BOOT = { on: true, t0: Date.now(), k: 'init', eng: '準備查詢程式', data: '', work: '', dl: null, pk: null, log: [], errs: [], last: null, timer: 0,
    m: {}, from: { eng: '', data: '' }, size: { eng: 0, pack: 0 }, sum: '' };
  try { BOOT.last = JSON.parse(store.get('boot') || 'null'); } catch (e) { BOOT.last = null; }
  window.addEventListener('error', e => { BOOT.errs.push(((e && e.message) || 'error') + (e && e.filename ? '（' + String(e.filename).split('/').pop().split('?')[0] + ':' + e.lineno + '）' : '')); });
  window.addEventListener('unhandledrejection', e => { const r = e && e.reason; BOOT.errs.push('promise：' + ((r && r.message) || String(r))); });
  const bootSec = () => Math.round((Date.now() - BOOT.t0) / 1000);
  const mb = n => (n / 1048576).toFixed(n < 1048576 ? 2 : 1);
  const mark = k => { if (!BOOT.m[k]) BOOT.m[k] = Date.now(); };
  function bootText() {
    let eng = BOOT.eng, data = BOOT.data;
    if (BOOT.dl && eng.startsWith('下載')) eng += ' ' + mb(BOOT.dl[0]) + (BOOT.dl[1] ? '／' + mb(BOOT.dl[1]) : '') + ' MB';
    if (BOOT.pk != null && data.startsWith('跟 Google 拿資料')) data += ' ' + mb(BOOT.pk) + ' MB';
    return [eng, data, BOOT.work].filter(Boolean).join('・') || '準備中';
  }
  function bootStep(k, part, text) {
    if (!BOOT.on) return;
    BOOT.k = k; BOOT[part] = text;
    BOOT.log.push(k + ' ' + ((Date.now() - BOOT.t0) / 1000).toFixed(1) + 's');
    store.set('boot', JSON.stringify({ k, text: bootText(), t: Date.now(), v: VER }));
    paintBoot();
  }
  const secs = (a, b) => (a && b ? Math.max(0, (b - a) / 1000) : 0);
  function bootEnd(ok) {
    if (!BOOT.on) return;
    BOOT.on = false;
    if (BOOT.timer) clearInterval(BOOT.timer);
    BOOT.timer = 0;
    store.del('boot');
    const m = BOOT.m, shown = m.shown || Date.now();
    const f1 = x => x.toFixed(x < 10 ? 1 : 0);
    const parts = ['程式 ' + f1(secs(BOOT.t0, m.engReady)) + ' 秒' + (BOOT.from.eng ? '（' + BOOT.from.eng + '）' : '')];
    if (m.dataStart) parts.push('資料 ' + f1(secs(m.dataStart, m.dataDone || shown)) + ' 秒' + (BOOT.from.data ? '（' + BOOT.from.data + '）' : ''));
    if (m.workStart) parts.push('整理 ' + f1(secs(m.workStart, m.workDone || shown)) + ' 秒');
    BOOT.sum = ok ? '這次打開 ' + f1(secs(BOOT.t0, shown)) + ' 秒：' + parts.join('・') : '';
  }
  function bootDetail() {
    const m = BOOT.m, at = k => (m[k] ? ((m[k] - BOOT.t0) / 1000).toFixed(1) + 's' : '—');
    return ['高成倉查詢網頁 ' + VER + '（引擎 ' + ENGINE + '）', '網址：' + location.origin + location.pathname, '瀏覽器：' + navigator.userAgent,
      BOOT.on ? '現在：' + bootText() + '（' + bootSec() + ' 秒）' : (BOOT.sum || '沒有打開完成'),
      '時間點：程式開始下載 ' + at('engStart') + '、程式下載好 ' + at('engDl') + '、程式好了 ' + at('engReady') + '、開始拿資料 ' + at('dataStart') +
        '、資料拿到 ' + at('dataDone') + '、開始整理 ' + at('workStart') + '、整理好 ' + at('workDone') + '、畫面出來 ' + at('shown'),
      '程式：' + (BOOT.from.eng || '—') + (BOOT.size.eng ? '（' + mb(BOOT.size.eng) + ' MB）' : '') + '；資料：' + (BOOT.from.data || '—') +
        (BOOT.size.pack ? '（' + mb(BOOT.size.pack) + ' MB）' : ''),
      '步驟：' + BOOT.log.join('、'),
      BOOT.last ? '上次打開時停在：' + BOOT.last.text + '（' + new Date(BOOT.last.t).toLocaleString('zh-TW') + '）' : '',
      BOOT.errs.length ? '錯誤：' + BOOT.errs.slice(-6).join('｜') : '錯誤：沒有'].filter(Boolean).join('\n');
  }
  async function clearLocal() {
    try { for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k && (k.startsWith('gcq.pack.') || k === 'gcq.boot')) localStorage.removeItem(k); } } catch (e) { /* 不能清 */ }
    const ks = await idb.keys();
    for (const k of ks || []) await idb.del(k);
  }
  function paintBoot() {
    const box = document.querySelector('#main .boot');
    if (!box || !BOOT.on) return;
    let st = box.querySelector('.bstep');
    if (!st) { st = document.createElement('p'); st.className = 'bstep'; box.appendChild(st); }
    st.textContent = bootText() + '（已經 ' + bootSec() + ' 秒）';
    let h = box.querySelector('.bhelp');
    if (!h && bootSec() >= 30) {
      h = document.createElement('div');
      h.className = 'bhelp card';
      h.innerHTML = '<p><b>比平常久</b>：現在在「<span class="bwhere"></span>」。</p>' +
        '<p>下載的數字有在增加就是網路比較慢，可以再等一下；數字停住不動，先按「重新整理」，還是一樣再按「清除這台的暫存再試」（只清這個瀏覽器存的查詢程式和資料，倉庫的資料不會動）。也可以按「複製詳細資料」用 LINE 傳給倉庫。</p>' +
        '<p class="bbtn"><button type="button" class="btn pri" data-b="reload">重新整理</button><button type="button" class="btn" data-b="clear">清除這台的暫存再試</button><button type="button" class="btn" data-b="copy">複製詳細資料</button></p>';
      h.addEventListener('click', e => {
        const b = e.target.closest('[data-b]');
        if (!b) return;
        if (b.dataset.b === 'reload') location.reload();
        else if (b.dataset.b === 'clear') clearLocal().then(() => location.reload());
        else copyText(bootDetail()).then(() => toast('已複製詳細資料，可以貼到 LINE 給倉庫。'));
      });
      box.appendChild(h);
    }
    if (h) h.querySelector('.bwhere').textContent = bootText();
  }

  // ---------- 1.4.1 這台瀏覽器的大暫存（IndexedDB）：查詢程式、資料包放這裡（localStorage 只有大約 5 MB，資料包大了就存不進去，每次都要重新下載） ----------
  const idb = (() => {
    let dbp = null;
    const open = () => dbp || (dbp = new Promise((res, rej) => {
      let rq;
      try { rq = indexedDB.open('gcq', 1); } catch (e) { rej(e); return; }
      const t = setTimeout(() => rej(new Error('idb timeout')), 3000);
      rq.onupgradeneeded = () => { try { rq.result.createObjectStore('kv'); } catch (e) { /* 已經有 */ } };
      rq.onsuccess = () => { clearTimeout(t); res(rq.result); };
      rq.onerror = () => { clearTimeout(t); rej(rq.error || new Error('idb')); };
      rq.onblocked = () => { clearTimeout(t); rej(new Error('idb blocked')); };
    }).catch(e => { BOOT.errs.push('暫存（IndexedDB）不能用：' + e.message); throw e; }));
    function op(mode, fn) {
      return open().then(db => new Promise((res, rej) => {
        const tx = db.transaction('kv', mode), st = tx.objectStore('kv');
        let out;
        const rq = fn(st);
        if (rq) rq.onsuccess = () => { out = rq.result; };
        tx.oncomplete = () => res(out);
        tx.onerror = tx.onabort = () => rej(tx.error || new Error('idb'));
      }));
    }
    return {
      get: k => op('readonly', st => st.get(k)).catch(() => undefined),
      set: (k, v) => op('readwrite', st => st.put(v, k)).then(() => true, () => false),
      del: k => op('readwrite', st => st.delete(k)).then(() => true, () => false),
      keys: () => op('readonly', st => st.getAllKeys()).catch(() => [])
    };
  })();
  async function cacheGet() {
    let c = await idb.get('pack-' + S.u);
    if (!c || !(c.data || c.json)) { try { c = JSON.parse(store.get('pack.' + S.u) || 'null'); } catch (e) { c = null; } }
    // data＝壓縮過的（要瀏覽器會解壓縮才能用）；json＝沒壓縮的（1.4.1 不會解壓縮的舊瀏覽器也存一份）
    return c && ((c.data && canGunzip()) || c.json) ? c : null;
  }
  async function cacheSet(c) {
    if (await idb.set('pack-' + S.u, c)) { store.del('pack.' + S.u); return; } // 舊的 localStorage 那份不用了
    store.set('pack.' + S.u, JSON.stringify(c));
  }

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
    const big = params.api === 'pack';
    let text = null;
    // 1.4.1 Google 45 秒都沒有送東西過來才算逾時（畫面寫「連不上 Google」，可以重新整理）；資料包有在收就一直等，邊收邊寫收到多少
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    let to = 0;
    const arm = () => { if (ctl) { clearTimeout(to); to = setTimeout(() => ctl.abort(), window.__gcqStallMs || 45000); } }; // __gcqStallMs：測試用
    arm();
    try {
      const r = await fetch(url, { credentials: 'omit', redirect: 'follow', cache: 'no-store', signal: ctl ? ctl.signal : undefined });
      if (big && r.body && r.body.getReader && typeof TextDecoder === 'function') {
        const rd = r.body.getReader(), parts = [];
        let n = 0;
        BOOT.pk = 0;
        for (;;) {
          const { done, value } = await rd.read();
          if (done) break;
          parts.push(value);
          n += value.byteLength;
          BOOT.pk = n;
          arm();
        }
        const all = new Uint8Array(n);
        let o = 0;
        for (const x of parts) { all.set(x, o); o += x.byteLength; }
        text = new TextDecoder().decode(all);
        BOOT.size.pack = n;
      } else text = await r.text();
    } catch (e) {
      if (ctl && ctl.signal.aborted) throw new Error('timeout');
      text = null; // 瀏覽器不讓讀（CORS）或沒有網路：改用 JSONP
    } finally {
      clearTimeout(to);
    }
    if (text != null) {
      const t = text.trim();
      if (t.startsWith('{')) return JSON.parse(t);
      if (/accounts\.google\.com|ServiceLogin|signin/i.test(t)) throw new Error('login');
      if (/<html|<!doctype/i.test(t)) throw new Error('oldscript');
      throw new Error('bad');
    }
    if (big) BOOT.from.data = 'JSONP';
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
    mark('dataStart');
    bootStep('fetch', 'data', '跟 Google 拿資料');
    let r;
    try {
      r = await apiGet(canGunzip() ? { api: 'pack', s: S.s } : { api: 'pack', s: S.s, raw: '1' });
    } catch (e) { bootStep('fetchfail', 'data', ''); throw e; }
    mark('dataDone');
    if (!BOOT.from.data) BOOT.from.data = 'Google';
    bootStep('fetched', 'data', '');
    if (!r.ok) throw new Error(r.err || 'bad');
    S.snap = r.snap || null;
    if (r.none) return { none: true };
    const json = r.json || await gunzipB64(r.data);
    if (r.data) await cacheSet({ meta: r.meta, snap: r.snap, data: r.data, t: Date.now() });
    else if (r.json) await cacheSet({ meta: r.meta, snap: r.snap, json: r.json, t: Date.now() }); // 1.4.1 舊瀏覽器也存
    return { meta: r.meta, json };
  }

  // ---------- 引擎 ----------
  // 1.4.1 下載過的查詢程式存在這台（IndexedDB，照引擎版本），下次打開直接用、不用再下載 2 MB；存的那份壞了就刪掉重新下載
  async function downloadEngine() {
    const counted = r => {
      BOOT.dl = [0, +(r.headers.get('content-length') || 0)];
      if (typeof TransformStream !== 'function' || !r.body) return r.body;
      return r.body.pipeThrough(new TransformStream({ transform(ch, c) { BOOT.dl[0] += ch.byteLength; c.enqueue(ch); } }));
    };
    bootStep('engine', 'eng', '下載查詢程式');
    let buf = null;
    if (canGunzip()) {
      try {
        const r = await fetch('engine.wasm.gz?v=' + ENGINE);
        if (!r.ok) throw new Error('http ' + r.status);
        buf = await new Response(counted(r).pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
        BOOT.size.eng = BOOT.dl[0];
      } catch (e) { buf = null; BOOT.errs.push('engine.wasm.gz：' + e.message); }
    }
    if (!buf) {
      const r = await fetch('engine.wasm?v=' + ENGINE);
      if (!r.ok) throw new Error('engine ' + r.status);
      buf = await new Response(counted(r)).arrayBuffer();
      BOOT.size.eng = BOOT.dl[0];
    }
    mark('engDl');
    return buf;
  }
  async function runEngine(buf) {
    const go = new Go();
    const ready = new Promise(res => { window.gcqReady = res; });
    bootStep('start', 'eng', '啟動查詢程式');
    const res = await WebAssembly.instantiate(buf, go.importObject);
    // 1.4.1 程式在準備好之前就結束（當掉）：不要一直等，直接說
    let up = false;
    const dead = Promise.resolve(go.run(res.instance)).then(() => { if (!up) throw new Error('程式啟動到一半就結束了'); },
      e => { if (!up) throw e; });
    await Promise.race([ready.then(() => { up = true; }), dead]);
  }
  function loadEngine() {
    if (S.engine) return S.engine;
    S.engine = (async () => {
      mark('engStart');
      const key = 'engine-' + ENGINE;
      const hit = await idb.get(key);
      let done = false;
      if (hit && hit.byteLength > 1000000) {
        BOOT.from.eng = '這台存的';
        BOOT.size.eng = hit.byteLength;
        try { await runEngine(hit); done = true; } catch (e) {
          BOOT.errs.push('這台存的查詢程式不能用：' + e.message);
          await idb.del(key);
          if (window.gcq) throw e; // 程式已經跑起來又出事：不要再跑第二份
        }
      }
      if (!done) {
        const buf = await downloadEngine();
        BOOT.from.eng = '下載';
        await runEngine(buf);
        // 存起來給下次（舊版本的刪掉）；存不了就算了（私密瀏覽、空間不夠）
        idb.keys().then(ks => Promise.all((ks || []).filter(k => typeof k === 'string' && k.startsWith('engine-') && k !== key).map(k => idb.del(k))))
          .then(() => idb.set(key, buf));
      }
      mark('engReady');
      bootStep('ready', 'eng', '');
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
    el.querySelector('.t').textContent = '資料 ' + stampShort(S.info.at) + (S.updating ? '・更新中…' : ''); // 1.4.1 先顯示這台存的，最新的還在拿
    el.title = `資料是倉庫電腦（${S.info.pc || ''}）${S.info.at} 整理的` + (S.snap && S.snap.at ? `；倉庫電腦最後一次連線 ${S.snap.at}` : '') + '。按一下檢查有沒有更新。';
    const b = $('#banner');
    if (S.fail) { b.className = 'err'; b.hidden = false; b.textContent = S.fail; return; }
    if (tone === 'bad') {
      b.className = ''; b.hidden = false;
      b.textContent = `倉庫電腦最後一次傳資料是 ${ago(seen)}（${(S.snap && S.snap.at) || S.info.at}），可能還沒開機或沒連上網路：畫面上的是那時候的資料。`;
    } else b.hidden = true;
  }
  function setFail(msg) { S.fail = msg || ''; renderStatus(); }

  // ---------- 1.4.0 主題（只換顏色；記在這個瀏覽器：手機在「更多」、電腦在分頁列最右邊）。1.8.0 加護眼、深夜，和白天晚上自動切換（theme_auto.js） ----------
  const THEMES = [['classic', '經典'], ['refined', '收斂'], ['signal', '高訊號'], ['paper', '護眼'], ['night', '深夜']];
  const who = () => (window.matchMedia && matchMedia('(pointer: coarse)').matches ? '這支手機' : '這台電腦');
  const curTheme = () => KHAuto.shown() || KHAuto.current(); // 畫面上現在的
  function themeName(k) { return (THEMES.find(x => x[0] === k) || THEMES[0])[1]; }
  const themeText = () => '主題：' + (KHAuto.auto().on ? '自動' : themeName(curTheme()));
  const autoBrief = () => KHAuto.brief(KHAuto.auto(), KHAuto.now(), KHAuto.sysDark(), who());
  function setTheme(k) { if (KHAuto.setManual(k)) toast('已關掉自動切換，一直用「' + themeName(k) + '」'); }
  // 換好以後：開著的外觀、主題鈕的字、手機最上面那一條的顏色、畫布（儲位）
  function themeShown(k, real) {
    const on = KHAuto.auto().on;
    for (const b of document.querySelectorAll('[data-theme-k]')) b.classList.toggle('on', b.dataset.themeK === k);
    for (const b of document.querySelectorAll('[data-auto-k]')) b.classList.toggle('on', b.dataset.autoK === (on ? 'on' : 'off'));
    for (const e of document.querySelectorAll('.kanow')) e.textContent = autoBrief();
    const tb = $('#themeBtn'); if (tb) tb.textContent = themeText();
    paintBar();
    if (real) window.dispatchEvent(new Event('gcq-theme')); // 畫布（儲位）要重畫
  }
  function setAuto(a) { KHAuto.setAuto(a); themeShown(KHAuto.shown(), false); }
  // 手機瀏覽器最上面那一條（時間、訊號）的底色
  function paintBar() {
    const m = document.querySelector('meta[name="theme-color"]'), t = KHAuto.shown();
    if (m) m.content = t === 'night' ? '#161C25' : t === 'paper' ? (isMac() ? '#F1E9D7' : '#3B3125') : isMac() ? '#F2F4F7' : '#1B1F24';
  }
  const themeRow = () => `<div class="themerow karow"><span class="tl">主題自動切換</span><div class="seg">${[['off', '關'], ['on', '開']].map(([k, t]) => `<button type="button" data-auto-k="${k}" class="${(KHAuto.auto().on ? 'on' : 'off') === k ? 'on' : ''}">${t}</button>`).join('')}</div><button type="button" class="kaset" data-a="autoset">設定…</button><small class="kanow">${esc(autoBrief())}</small></div>` +
    `<div class="themerow"><span class="tl">主題（只換顏色）</span><div class="seg five">${THEMES.map(([k, t]) => `<button type="button" data-theme-k="${k}" class="${curTheme() === k ? 'on' : ''}">${t}</button>`).join('')}</div></div>`;
  // 自動切換的設定
  function autoSheet() {
    closeLook();
    const sh = sheet({ title: '主題自動切換' });
    const box = document.createElement('div');
    sh.body.appendChild(box);
    const pn = KHAuto.panel(box, { who: who() });
    const foot = document.createElement('div');
    foot.className = 'ka-b';
    foot.innerHTML = '<button type="button" class="btn">取消</button><button type="button" class="btn pri">好，開始自動切換</button>';
    foot.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.classList.contains('pri')) setAuto(pn.value()); closeSheet(); });
    sh.body.appendChild(foot);
  }
  // 1.5.0 主題鈕打開「外觀」：版面＋主題（主題鈕的字照舊，原本的版面一個像素都不變）
  function themeSheet() {
    const sh = sheet({ title: '外觀' });
    sh.body.innerHTML = layoutRow() + kcOldRow() + themeRow() + '<p class="small t2">版面：原本＝上面一排分頁；Mac 風＝電腦是左邊側邊欄、圓角卡片，手機是 iPhone 的樣子（大標題、半透明的上下兩條）。' +
      '庫存分析（Mac 風才有）：新的＝第一頁是今天要處理，左邊清單、右邊詳細（手機點進去看、按返回）；舊的＝和以前一樣的卡片。' +
      '主題只換顏色：經典＝原本的顏色；收斂＝低彩度，適合長時間看；高訊號＝只亮要注意的（缺口、逾期、付款條件）；護眼＝米黃底、深色字；深夜＝黑底、淺色字。自動切換開著，白天、晚上會自己換。版面和主題可以自由搭配，記在這個瀏覽器；列印照舊用經典的樣子。</p>';
    sh.body.addEventListener('click', lookClick);
  }
  function lookClick(e) {
    if (e.target.closest('[data-a=autoset]')) { autoSheet(); return; } // 1.8.0
    const au = e.target.closest('[data-auto-k]');
    if (au) { const a = KHAuto.auto(); if (au.dataset.autoK === 'on') { if (!a.on) setAuto(Object.assign(a, { on: true })); } else if (a.on) KHAuto.setManual(KHAuto.manual()); return; }
    const l = e.target.closest('[data-layout-k]');
    if (l) { setLayout(l.dataset.layoutK); return; }
    const k = e.target.closest('[data-kcold-k]'); // 1.6.0 庫存分析：新的／舊的
    if (k) { if (GCQ.setKcOld) GCQ.setKcOld(k.dataset.kcoldK === 'old'); else { try { if (k.dataset.kcoldK === 'old') localStorage.setItem('gcq-kcold', '1'); else localStorage.removeItem('gcq-kcold'); } catch (err) { /* 不能記 */ } } for (const b of document.querySelectorAll('[data-kcold-k]')) b.classList.toggle('on', b === k); return; }
    const b = e.target.closest('[data-theme-k]');
    if (b) setTheme(b.dataset.themeK);
  }

  // ---------- 1.5.0 版面（原本／Mac 風；和主題分開選，記在這個瀏覽器）：Mac 風在電腦是左邊側邊欄、圓角卡片，手機是 iPhone 的樣子 ----------
  const LAYOUTS = [['classic', '原本'], ['mac', 'Mac 風']];
  const isMac = () => document.documentElement.dataset.layout === 'mac';
  // 1.6.0 庫存分析：新的（左邊清單、右邊詳細）／舊的（卡片）；只有 Mac 風才有，記在這個瀏覽器
  const kcOldNow = () => { try { return localStorage.getItem('gcq-kcold') === '1'; } catch (e) { return false; } };
  const kcOldRow = () => `<div class="themerow kcrow"${isMac() ? '' : ' hidden'}><span class="tl">庫存分析</span><div class="seg">${[['new', '新的'], ['old', '舊的']].map(([k, t]) => `<button type="button" data-kcold-k="${k}" class="${(kcOldNow() ? 'old' : 'new') === k ? 'on' : ''}">${t}</button>`).join('')}</div></div>`;
  const layoutRow = () => `<div class="themerow"><span class="tl">版面</span><div class="seg">${LAYOUTS.map(([k, t]) => `<button type="button" data-layout-k="${k}" class="${(isMac() ? 'mac' : 'classic') === k ? 'on' : ''}">${t}</button>`).join('')}</div></div>`;
  function setLayout(k) {
    const root = document.documentElement;
    if (k === 'mac') root.dataset.layout = 'mac'; else { k = 'classic'; delete root.dataset.layout; }
    try { localStorage.setItem('gcq-layout', k); } catch (e) { /* 這支瀏覽器不能記：只有這次 */ }
    for (const b of document.querySelectorAll('[data-layout-k]')) b.classList.toggle('on', b.dataset.layoutK === k);
    for (const r of document.querySelectorAll('.kcrow')) r.hidden = k !== 'mac'; // 1.6.0 庫存分析的新／舊只有 Mac 風才有
    paintChrome();
    if (S.view === 'kc' && GCQ.kcRelayout) GCQ.kcRelayout();
  }
  // 版面換了：手機上面那條的顏色、側邊欄、頁名
  function paintChrome() {
    const mac = isMac();
    paintBar();
    const side = $('#side');
    if (mac && side && !side.firstChild) buildSide();
    renderSide();
    paintTitle();
    if (!mac) closeLook();
  }
  const SIDE = [['', ['home', 'search']], ['查詢', ['ship', 'in', 'stock', 'cust', 'prod', 'plan']], ['分析・工具', ['kc', 'dem', 'cw', 'iv']]];
  function buildSide() {
    const t = k => (NAV.find(n => n.k === k) || { t: k }).t;
    $('#side').innerHTML = `<button type="button" class="sb-brand" data-v="home" title="回總覽"><span class="ic">${svg('app', 18)}</span><span class="nm"><b>高成倉查詢</b><small>只能看・查詢網頁 ${VER}</small></span></button>` +
      SIDE.map(([h, ks]) => (h ? `<div class="sb-h">${h}</div>` : '') + ks.map(k => `<button type="button" class="sb-i" data-v="${k}" title="${esc(t(k))}" aria-label="${esc(t(k))}">${svg(k, 18)}<span class="tx">${esc(t(k))}</span></button>`).join('')).join('') +
      `<div class="sb-foot"><button type="button" class="sb-look" data-a="look" aria-haspopup="dialog" aria-expanded="false" title="外觀：版面、主題" aria-label="外觀">${svg('look', 16)}<span>外觀</span></button></div>`;
  }
  // 側邊欄跟著分頁走：選到的那一頁、庫存分析的紅色數字
  function renderSide() {
    const side = $('#side');
    if (!side || !side.firstChild) return;
    for (const b of side.querySelectorAll('.sb-i')) {
      const on = b.dataset.v === S.view;
      b.classList.toggle('on', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
      if (b.dataset.v !== 'kc') continue;
      let bd = b.querySelector('.badge');
      if (S.badge) {
        if (!bd) { bd = document.createElement('span'); b.appendChild(bd); }
        bd.className = 'badge ' + badgeCls();
        bd.textContent = S.badge;
      } else if (bd) bd.remove();
      b.setAttribute('aria-label', '庫存分析' + (S.badge ? '（' + S.badge + ' 項預警）' : ''));
    }
  }
  // 頁名：電腦在上面那條的左邊，手機是內容最上面的大標題（Mac 風才有）
  function paintTitle() {
    const mac = isMac();
    const t = (NAV.find(n => n.k === S.view) || NAV[0]).t;
    const bt = $('#bar .btitle');
    if (bt) bt.textContent = mac ? t : '';
    const main = $('#main');
    let lt = $('#main > .ltitle');
    if (mac && $('#main > .view')) {
      if (!lt) { lt = document.createElement('h1'); lt.className = 'ltitle'; main.prepend(lt); }
      lt.textContent = t;
    } else if (lt) lt.remove();
  }
  // 外觀（Mac 風的電腦：側邊欄下面的鈕，旁邊跳出小視窗）
  let lookPop = null;
  function openLook(anchor) {
    if (lookPop) { closeLook(); return; }
    const p = document.createElement('div');
    p.className = 'lpop';
    p.setAttribute('role', 'dialog');
    p.setAttribute('aria-label', '外觀');
    const seg = (name, list, cur, attr) => `<div class="row"><span>${name}</span><div class="sg" role="group" aria-label="${name}">${list.map(([k, t]) => `<button type="button" ${attr}="${k}" class="${cur === k ? 'on' : ''}">${t}</button>`).join('')}</div></div>`;
    p.innerHTML = '<h3>外觀</h3>' + seg('版面', LAYOUTS, isMac() ? 'mac' : 'classic', 'data-layout-k') +
      seg('庫存分析', [['new', '新的'], ['old', '舊的']], kcOldNow() ? 'old' : 'new', 'data-kcold-k').replace('<div class="row">', '<div class="row kcrow">') + seg('主題', THEMES, curTheme(), 'data-theme-k') +
      `<div class="row karow"><span>自動</span><div class="sg" role="group" aria-label="主題自動切換">${[['off', '關'], ['on', '開']].map(([k, t]) => `<button type="button" data-auto-k="${k}" class="${(KHAuto.auto().on ? 'on' : 'off') === k ? 'on' : ''}">${t}</button>`).join('')}</div><button type="button" class="kaset" data-a="autoset">設定…</button><small class="kanow">${esc(autoBrief())}</small></div>` +
      '<p>版面和主題分開選，可以自由搭配；主題只換顏色。庫存分析：新的＝今天要處理、左邊清單右邊詳細；舊的＝以前的卡片。列印照舊用經典的樣子。記在這個瀏覽器。</p>';
    document.body.appendChild(p);
    lookPop = { el: p, anchor };
    anchor.setAttribute('aria-expanded', 'true');
    placeLook();
    p.addEventListener('click', lookClick);
    setTimeout(() => { const b = p.querySelector('button.on') || p.querySelector('button'); if (b && lookPop && lookPop.el === p) b.focus({ preventScroll: true }); }, 0);
  }
  function placeLook() {
    if (!lookPop) return;
    const p = lookPop.el, a = lookPop.anchor.getBoundingClientRect();
    const w = p.offsetWidth, h = p.offsetHeight;
    let x = a.right + 10, y = a.bottom - h;
    if (x + w > innerWidth - 8) x = Math.max(8, innerWidth - 8 - w);
    y = Math.max(8, Math.min(y, innerHeight - 8 - h));
    p.style.left = x + 'px';
    p.style.top = y + 'px';
  }
  function closeLook(focusBack) {
    if (!lookPop) return;
    const { el, anchor } = lookPop;
    lookPop = null;
    el.remove();
    anchor.setAttribute('aria-expanded', 'false');
    if (focusBack && anchor.isConnected && anchor.offsetParent) anchor.focus({ preventScroll: true });
  }

  // ---------- 分頁 ----------
  function view(name, def) { S.views[name] = def; }
  function renderTabs() {
    const kcN = S.badge;
    $('#tabs').innerHTML = NAV.map(n => `<button type="button" data-v="${n.k}" class="${S.view === n.k ? 'on' : ''}">${esc(n.t)}${n.k === 'kc' && kcN ? `<span class="badge ${badgeCls()}">${kcN}</span>` : ''}</button>`).join('') +
      `<button type="button" id="themeBtn" class="themebtn">${themeText()}</button>`;
    const P = [['home', '總覽'], ['search', '搜尋'], ['stock', '庫存'], ['kc', '庫存分析'], ['more', '更多']];
    const inMore = !['home', 'search', 'stock', 'kc'].includes(S.view);
    $('#ptabs').innerHTML = P.map(([k, t]) => `<button type="button" data-v="${k}" class="${S.view === k || (k === 'more' && inMore) ? 'on' : ''}">${svg(k)}${k === 'kc' && kcN ? `<span class="badge ${badgeCls()}">${kcN}</span>` : ''}<span>${t}</span></button>`).join('');
    renderSide();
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
      if (!S.fail) main.innerHTML = '<div class="boot"><div class="spin"></div><p>打開中…</p></div>'; // 1.4.1 不寫「大約 5～10 秒」：下面一行寫正在做哪一步、已經幾秒
      paintBoot();
      paintTitle();
      return;
    }
    // 每次都畫在新的框裡（舊的框連同上面的事件一起丟掉）
    const box = document.createElement('div');
    box.className = 'view';
    main.replaceChildren(box);
    window.scrollTo(0, 0);
    try { def.render(box, params); } catch (e) { box.innerHTML = `<div class="card msgpage"><h2>這一頁出了問題</h2><p>${esc(e.message)}</p></div>`; console.error(e); }
    paintTitle();
  }
  function moreSheet() {
    const sh = sheet({ title: '全部分頁' });
    sh.body.innerHTML = '<div class="moresheet">' + NAV.map(n => `<button type="button" data-v="${n.k}" class="${S.view === n.k ? 'on' : ''}">${esc(n.t)}</button>`).join('') + '</div>' + layoutRow() + themeRow();
    sh.body.addEventListener('click', e => {
      if (e.target.closest('[data-theme-k], [data-layout-k], [data-kcold-k], [data-auto-k], [data-a=autoset]')) { lookClick(e); return; }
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
      case 'share': return ['這個連結已經停用', '<p>倉庫那邊換了分享連結或停止分享。請向給您連結的人要新的連結。</p>'];
      case 'access': return ['連結不完整', '<p>連結裡少了分享碼。請向給您連結的人重新要一次（用 LINE 傳的整段網址）。</p>'];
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
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      if (lookPop) { e.preventDefault(); closeLook(true); } else if (curSheet) { e.preventDefault(); closeSheet(); }
    });
    // 1.5.0 Mac 風版面：側邊欄、外觀的小視窗
    // 1.8.0 白天晚上自動切換：每 15 秒看一次（手機回到這一頁時馬上看）；正在滑、正在打字、開著視窗（明細、更多、外觀）先等
    KHAuto.start({ now: nowMs, changed: themeShown, busy: () => !!document.querySelector('.shade, .lpop') });
    window.addEventListener('beforeprint', () => { if (['paper', 'night'].includes(KHAuto.shown())) delete document.documentElement.dataset.theme; });
    window.addEventListener('afterprint', () => { if (KHAuto.shown() !== 'classic') document.documentElement.dataset.theme = KHAuto.shown(); });
    paintChrome();
    const side = $('#side');
    if (side) side.addEventListener('click', e => {
      const a = e.target.closest('[data-a="look"]');
      if (a) { openLook(a); return; }
      const b = e.target.closest('button[data-v]');
      if (b) { closeLook(); go(b.dataset.v, {}); }
    });
    document.addEventListener('pointerdown', e => { if (lookPop && !lookPop.el.contains(e.target) && !lookPop.anchor.contains(e.target)) closeLook(); });
    window.addEventListener('resize', () => placeLook());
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
      msgPage('連結不完整', '<p>這是高成倉的查詢網頁：要用倉庫那邊給的「查詢網頁的分享連結」打開（網址後面有 #u=…&s=…）。</p><p>請向給您連結的人要一次，用 LINE 傳來的整段網址點開就好。</p>');
      $('#dstat .t').textContent = '沒有資料';
      return;
    }
    S.u = p.u; S.s = p.s; S.base = scriptURL(p.u);
    BOOT.timer = setInterval(paintBoot, 1000);
    route();
    const eng = loadEngine();
    // 上次的資料先拿來用（打開比較快、沒網路也看得到）
    let cached = await cacheGet();
    // 1.4.1 上次整理這份暫存時畫面就卡死了（沒有走完）：這次不用它，重新跟 Google 拿
    if (cached && BOOT.last && BOOT.last.k === 'cache') { BOOT.errs.push('上次整理這台存的資料沒有走完：這次略過'); cached = null; }
    // 1.4.1 有暫存：先問 Google 資料有沒有更新（很小），沒更新就不用再下載整包
    const fresh = (cached && cached.meta && cached.meta.hash
      ? (async () => {
        mark('dataStart');
        bootStep('meta', 'data', '問 Google 資料有沒有更新');
        const m = await apiGet({ api: 'meta', s: S.s });
        if (!m.ok) throw new Error(m.err || 'bad');
        if (m.meta && m.meta.hash === cached.meta.hash) {
          mark('dataDone');
          BOOT.from.data = '這台存的，Google 上沒有更新';
          bootStep('same', 'data', '');
          return { same: true, snap: m.snap || null };
        }
        BOOT.m.dataStart = 0;
        return fetchPack();
      })()
      : fetchPack()).then(r => ({ r }), e => ({ e }));
    try { await eng; } catch (e) {
      bootEnd(false);
      msgPage('這台的瀏覽器跑不動查詢網頁', `<p>需要比較新的瀏覽器（Chrome、Edge、Safari 16.4 以後）。${esc(e.message)}</p>`);
      return;
    }
    if (cached) {
      mark('workStart');
      bootStep('cache', 'work', '整理這台存的資料');
      try {
        useData(cached.json || await gunzipB64(cached.data), cached.meta);
        S.snap = cached.snap || null;
        mark('workDone');
        bootStep('cached', 'work', '');
        mark('shown');
        bootEnd(true);
        S.updating = true;
        renderStatus(); route();
      } catch (e) { S.loaded = false; BOOT.errs.push('這台存的資料讀不懂：' + e.message); bootStep('cachebad', 'work', ''); BOOT.m.workStart = 0; }
    }
    const f = await fresh;
    S.updating = false;
    if (f.e) {
      const [t, h] = failText(f.e);
      if (S.loaded) {
        setFail(t + '：畫面上是上次（' + stampShort(S.info.at) + '）的資料。');
      } else { bootEnd(false); msgPage(t, h); $('#dstat .t').textContent = '沒有資料'; }
      return;
    }
    if (f.r.same) {
      S.snap = f.r.snap || S.snap;
      renderStatus();
      S.lastCheck = Date.now();
      return;
    }
    if (f.r.none) {
      if (!S.loaded) { bootEnd(false); msgPage('倉庫的電腦還沒有傳查詢資料', '<p>要用倉庫工具 1.13.0 以後的版本，打開自動同步，等它傳一次（資料有變就會傳）。</p>'); }
      return;
    }
    if (!S.loaded || f.r.meta.hash !== S.hash) {
      const first = !S.loaded;
      if (first) { mark('workStart'); bootStep('parse', 'work', '整理資料'); }
      try { useData(f.r.json, f.r.meta); } catch (e) {
        if (first) { bootEnd(false); msgPage('資料讀不懂', `<p>${esc(e.message)}</p>`); } else setFail('新的資料讀不懂（' + e.message + '）：畫面上是上次的資料。');
        return;
      }
      setFail('');
      if (first) { mark('workDone'); mark('shown'); bootEnd(true); }
      route();
      if (!first) toast('資料已更新（' + stampShort(S.info.at) + '）。');
    }
    renderStatus();
    S.lastCheck = Date.now();
  }
  // 1.12.0 數字的顏色＝最急的那一種（1 來不及、2 今天要提、3 近期要提），和庫存分析裡「依規格」那顆一樣
  function badgeCls() { return ['b-count', 'b-red', 'b-orange', 'b-yellow'][S.badgeT] || 'b-red'; }
  function setBadge(n, t) { if (S.badge !== n || S.badgeT !== t) { S.badge = n; S.badgeT = t; renderTabs(); } }

  return { VER, S, $, esc, svg, store, toast, copyText, copyLine, download, debounce, lines, isComposing, go, setParams, route, view, call, xlsx,
    sheet, closeSheet, docHTML, printDoc, start, stampShort, setBadge, checkUpdate, loadEngine, nowISO, nowMs, phone,
    ENGINE, bootSum: () => BOOT.sum, bootDetail, setLayout, isMac };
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
