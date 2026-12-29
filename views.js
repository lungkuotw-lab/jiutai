'use strict';
// 查詢網頁的分頁：總覽、搜尋全部、出貨、入庫、庫存、客戶、品名、分次載・寄庫，和各種明細（出貨單、入庫、分次載、客戶、進出明細）
(() => {
  const { $, esc, call, xlsx, go, setParams, sheet, lines, toast, docHTML, printDoc, debounce, S } = GCQ;
  const grid = GCQ.grid.grid;
  const ICO = {
    xls: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg>',
    prt: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9V3h12v6M6 18H4a1 1 0 0 1-1-1v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6a1 1 0 0 1-1 1h-2"/><rect x="6" y="14" width="12" height="7"/></svg>',
    cpy: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>',
    sr: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>'
  };
  GCQ.ICO = ICO;
  const years = () => (S.info && S.info.years) || [];
  const yearOf = p => { const y = +p.y; return years().some(x => x.year === y) ? y : (years()[0] ? years()[0].year : 0); };
  const yinfo = y => years().find(x => x.year === y) || {};
  const tone = t => ({ red: 'red', orange: 'orange', amber: 'amber', purple: 'purple', blue: 'blue', steel: 'steel', green: 'green' }[t] || 'steel');
  function safe(fn) { try { return fn(); } catch (e) { toast(e.message, { err: true }); return null; } }
  function btn(label, ico, cls) { return `<button type="button" class="btn ${cls || ''}">${ico || ''}${esc(label)}</button>`; }
  // 1.2.0 手機：上面的說明只留第一行（重點），其他收在「更多說明」裡
  function sumLines(arr) {
    if (!GCQ.phone() || !arr || arr.length < 2) return lines(arr);
    return lines(arr.slice(0, 1)) + `<details class="msum"><summary>更多說明（${arr.length - 1} 行）</summary>${lines(arr.slice(1))}</details>`;
  }

  // 1.4.0 庫存頁：說明（合計、寄庫的算法、ERP 欄的說明、都對上的）收成一行「▸ 說明（N 行）：第一句…」，點了展開，記在這個瀏覽器；
  // 要注意的（紅、琥珀、搜尋）一直看得到。電腦、手機都一樣（手機原本「更多說明」那一套不用在這一頁）。
  function stockNoteOpen() { try { return localStorage.getItem('gcq-stocknote') === '1'; } catch (e) { return false; } }
  function foldLines(arr) {
    const all = (arr || []).filter(l => l && l.s), notes = all.filter(l => l.n);
    if (!notes.length) return sumLines(all);
    const open = stockNoteOpen();
    const row = l => `<div class="${l.c ? 'c-' + l.c : ''}${l.b ? ' b' : ''}">${esc(l.s)}</div>`;
    let h = '<div class="lines">', done = false;
    for (const l of all) {
      if (!l.n) { h += row(l); continue; }
      if (done) continue;
      done = true;
      h += `<button type="button" class="sfold${open ? ' open' : ''}" data-fold="stock" aria-expanded="${open}"><span class="tri" aria-hidden="true"></span><b>說明（${notes.length} 行）${open ? '　收起' : ''}</b>${open ? '' : `<span class="first">${esc(notes[0].s)}</span>`}</button>`;
      if (open) h += `<div class="sfnotes">${notes.map(row).join('')}</div>`;
    }
    return h + '</div>';
  }

  // ====================== 明細 ======================
  function infoHTML(info) {
    return '<div class="info">' + (info || []).filter(x => x[1]).map(([k, v]) => `<div class="i"><div class="k">${esc(k)}</div><div class="v">${esc(v)}</div></div>`).join('') + '</div>';
  }
  function openShip(year, id) {
    const r = safe(() => call('ship', { year, id }));
    if (!r) return;
    const sh = sheet({ title: r.title });
    const b = sh.body;
    b.innerHTML = infoHTML(r.info) + (r.status ? `<div class="st-line c-${r.statusTone || 's'}">${esc(r.status)}</div>` : '') +
      (r.note ? `<div class="note-box">備註：${esc(r.note)}</div>` : '') + '<div class="lines-grid"></div>' +
      `<div class="total"><span>${esc(r.qty || '')}</span><span>合計 <b>${esc(r.total)}</b> kg</span></div><div class="btnrow"></div>`;
    const g = grid(b.querySelector('.lines-grid'), { free: true, card: 'shipLines' });
    g.set(r.grid);
    const row = b.querySelector('.btnrow');
    if (r.planId) {
      const x = document.createElement('button'); x.type = 'button'; x.className = 'btn'; x.textContent = '看這張單的分次載';
      x.addEventListener('click', () => openPlan(year, r.planId)); row.appendChild(x);
    }
    if (r.custId) {
      const x = document.createElement('button'); x.type = 'button'; x.className = 'btn'; x.textContent = '看這個客戶';
      x.addEventListener('click', () => openCust(year, r.custId, 0)); row.appendChild(x);
    }
    const c = document.createElement('button'); c.type = 'button'; c.className = 'btn'; c.innerHTML = ICO.cpy + '複製明細';
    c.addEventListener('click', () => g.copyAll()); row.appendChild(c);
  }
  function openIn(year, id) {
    const r = safe(() => call('in', { year, id }));
    if (!r) return;
    const sh = sheet({ title: r.title });
    sh.body.innerHTML = infoHTML(r.info) + (r.note ? `<div class="note-box">備註：${esc(r.note)}</div>` : '') + '<div class="lg"></div>';
    grid(sh.body.querySelector('.lg'), { free: true, card: 'inLines' }).set(r.grid);
  }
  function openPlan(year, id) {
    const r = safe(() => call('plan', { year, id }));
    if (!r) return;
    if (r.openIn) { openIn(year, r.openIn); return; }
    const sh = sheet({ title: r.title });
    const b = sh.body;
    b.innerHTML = `<div class="st-line"><b>${esc(r.head)}</b></div><div class="st-line t2">${esc(r.sum)}${r.flags.length ? '　' + r.flags.map(f => `<span class="badge b-green">${esc(f)}</span>`).join(' ') : ''}</div>` +
      (r.note ? `<div class="note-box">備註：${esc(r.note)}</div>` : '') + '<div class="pg"></div><h3 class="h2" style="margin:14px 0 4px">每一次載貨</h3><div class="card pad loads"></div>';
    grid(b.querySelector('.pg'), { free: true, card: 'planItems' }).set(r.grid);
    const ld = b.querySelector('.loads');
    ld.innerHTML = (r.loads || []).map(l => `<div class="l ${l.c ? 'c-' + l.c : ''}"><button type="button" class="lnk" data-id="${l.id}">${esc(l.s)}</button></div>`).join('') || '<div class="empty">還沒有載過。</div>';
    ld.addEventListener('click', e => { const x = e.target.closest('[data-id]'); if (x) openShip(year, +x.dataset.id); });
  }
  function docButtons(row, args, docFn) {
    const a = document.createElement('button'); a.type = 'button'; a.className = 'btn dl'; a.innerHTML = ICO.xls + '匯出 Excel'; // dl：手機上不顯示
    a.addEventListener('click', () => xlsx(args()));
    const p = document.createElement('button'); p.type = 'button'; p.className = 'btn dl'; p.innerHTML = ICO.prt + '列印／存 PDF';
    p.addEventListener('click', () => { const d = docFn(); if (d) printDoc(d); });
    row.append(a, p);
  }
  function openCust(year, id, month) {
    const r = safe(() => call('cust', { year, id, month }));
    if (!r) return;
    const sh = sheet({ title: r.title });
    const b = sh.body;
    const mopts = ['<option value="0">' + esc(r.roc + ' 年整年') + '</option>'].concat((r.months || []).map(m => `<option value="${m}"${m === r.month ? ' selected' : ''}>${m} 月</option>`));
    const docPart = `<div class="tools"><b>銷貨明細</b><select class="sel cm">${mopts.join('')}</select><span class="grow"></span><span class="btnrow" style="margin:0"></span></div>` +
      `<div class="docbox">${docHTML(r.doc)}</div>`;
    const shipPart = `<h3 class="h2" style="margin:16px 0 4px">${esc(r.roc)} 年出貨給這個客戶的單</h3><div class="st-line t2">${esc(r.shipSum || '')}</div><div class="cg"></div>`;
    b.innerHTML = (r.note ? `<div class="note-box">備註：${esc(r.note)}</div>` : '') + (r.loan ? `<div class="st-line c-a">${esc(r.loan)}</div>` : '') +
      // 1.2.0 手機：先看出貨的單（卡片），銷貨明細表收起來（要看再點開）
      (GCQ.phone() ? shipPart + `<details class="mdoc"><summary>銷貨明細表（可以選月份）</summary>${docPart}</details>` : docPart + shipPart);
    const sel = b.querySelector('.cm');
    const cur = () => +sel.value;
    sel.addEventListener('change', () => {
      const d = safe(() => call('doc', { what: 'cust', year, id, month: cur() }));
      if (d) b.querySelector('.docbox').innerHTML = docHTML(d);
    });
    docButtons(b.querySelector('.btnrow'), () => ({ what: 'cust', year, id, month: cur() }), () => safe(() => call('doc', { what: 'cust', year, id, month: cur() })));
    const g = grid(b.querySelector('.cg'), { free: true, card: 'custShips', onOpen: row => openShip(year, row.k) });
    g.set(Object.assign({}, r.ships, { mk: r.mk }));
  }
  function openCard(year, pid) {
    const r = safe(() => call('card', { year, id: pid }));
    if (!r) return;
    const sh = sheet({ title: r.title });
    const b = sh.body;
    const p = r.prod || {};
    b.innerHTML = infoHTML([['規格', p.code], ['類別', p.cat], ['單位', p.unit], ['單重 kg', p.kg], ['狀態', p.off ? '停用' : '']]) +
      (p.note ? `<div class="note-box">備註：${esc(p.note)}</div>` : '') +
      lines((r.sum || []).map((s, i) => ({ s, b: i === 0 }))) + '<div class="btnrow dlrow"></div><div class="kg"></div>';
    docButtons(b.querySelector('.dlrow'), () => ({ what: 'card', year, id: pid }), () => safe(() => call('doc', { what: 'card', year, id: pid })));
    grid(b.querySelector('.kg'), { free: true, card: 'card' }).set(r.grid);
  }
  function openCount(year, id) {
    const r = safe(() => call('count', { year, id }));
    if (!r) return;
    const sh = sheet({ title: r.title });
    sh.body.innerHTML = infoHTML(r.info) + `<div class="st-line">${esc(r.sum)}</div>` + (r.note ? `<div class="note-box">備註：${esc(r.note)}</div>` : '') + '<div class="cg"></div>';
    grid(sh.body.querySelector('.cg'), { free: true, card: 'count', onOpen: row => openCard(year, row.k), openLabel: '看進出明細' }).set(r.grid);
  }
  GCQ.open = { ship: openShip, in: openIn, plan: openPlan, cust: openCust, card: openCard, count: openCount };

  // ====================== 出入庫的分頁（表格和網頁版一樣） ======================
  const TABS = {
    ship: { tab: '出貨', months: true, ph: '搜尋 單號／客戶／規格', open: (y, r) => openShip(y, r.k), openLabel: '開啟這張單' },
    in: { tab: '入庫', months: true, ph: '搜尋 規格／品名／備註', open: (y, r) => openIn(y, r.k), openLabel: '開啟這筆入庫' },
    stock: { tab: '庫存', ph: '搜尋 規格／類別', chk: '顯示全部規格', open: (y, r) => openCard(y, r.k), openLabel: '看進出明細' },
    cust: { tab: '客戶', ph: '搜尋 客戶名稱', chk: '顯示停用的', open: (y, r) => openCust(y, r.k, 0), openLabel: '看這個客戶' },
    prod: { tab: '品名', ph: '搜尋 規格／類別', chk: '顯示停用的', open: (y, r) => openCard(y, r.k), openLabel: '看進出明細' },
    plan: { tab: '分次載', chk: '也顯示已經載完的', open: (y, r) => openPlan(y, r.k), openLabel: '開啟這張單' }
  };
  function gcTab(key) {
    const T = TABS[key];
    let st = null;
    return {
      render(el, params) {
        const y = yearOf(params);
        const yi = yinfo(y);
        st = { y, m: +params.m || yi.start || 1, q: params.q || '', chk: params.all === '1' };
        const ys = years();
        let h = '<div class="tools">';
        if (ys.length > 1) h += `<select class="sel yr" aria-label="年度">${ys.map(x => `<option value="${x.year}"${x.year === y ? ' selected' : ''}>${x.roc} 年</option>`).join('')}</select>`;
        if (T.months) {
          const has = new Set(yi.months || []);
          h += `<span class="month"><button type="button" class="mp" aria-label="上個月">‹</button><select class="mo" aria-label="月份">${Array.from({ length: 12 }, (_, i) => i + 1).map(m => `<option value="${m}"${m === st.m ? ' selected' : ''}>${m} 月${key === 'ship' && !has.has(m) ? '（沒有）' : ''}</option>`).join('')}</select><button type="button" class="mn" aria-label="下個月">›</button></span>`;
        }
        if (T.ph) h += `<label class="search">${ICO.sr}<input class="inp q" type="search" placeholder="${esc(T.ph)}" value="${esc(st.q)}" autocomplete="off" spellcheck="false" enterkeyhint="search"></label>`;
        if (T.chk) h += `<label class="chk"><input type="checkbox" class="all"${st.chk ? ' checked' : ''}>${esc(T.chk)}</label>`;
        h += `<span class="grow"></span><span class="xb"></span></div><div class="pills" hidden></div><div class="sum"></div><div class="gh${key === 'prod' || key === 'cust' ? ' narrow' : ''}"></div>`; // 1.4.0 欄少的表最寬 1360px
        el.innerHTML = h;
        const xb = el.querySelector('.xb');
        if (key === 'ship') {
          xb.innerHTML = btn('匯出這個月', ICO.xls, 'dl') + ' ' + btn('匯出整年', ICO.xls, 'dl');
          const [b1, b2] = xb.querySelectorAll('button');
          b1.title = '和倉庫工具一樣的月表：左邊出貨、右邊進貨，一天黃一天白、每月總重';
          b2.title = '整年：每個月一張工作表，另外附總覽、品名、分次載';
          b1.addEventListener('click', () => xlsx({ what: 'ledger', year: st.y, month: st.m }));
          b2.addEventListener('click', () => xlsx({ what: 'ledger', year: st.y }));
        } else if (key === 'stock') {
          xb.innerHTML = btn('匯出 Excel', ICO.xls, 'dl') + ' ' + btn('列印／存 PDF', ICO.prt, 'dl');
          if (S.info && S.info.count && GCQ.cnt) { // 1.3.0 手機盤點（手機上也看得到，不放在匯出那一區）
            xb.insertAdjacentHTML('beforebegin', btn('手機盤點', '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/></svg>', 'pri cntb'));
            el.querySelector('.cntb').addEventListener('click', () => GCQ.cnt.open(st.y));
          }
          const [b1, b2] = xb.querySelectorAll('button');
          b1.addEventListener('click', () => xlsx({ what: 'stock', year: st.y, q: st.q, all: st.chk }));
          b2.addEventListener('click', () => { const d = safe(() => call('doc', { what: 'stock', year: st.y, q: st.q, all: st.chk })); if (d) printDoc(d); });
        } else if (key === 'prod' || key === 'cust') { // 1.4.0 品名總表、客戶總表（停用的也匯出；有打搜尋時只匯出符合的）
          const what = key === 'prod' ? 'prod' : 'custs';
          xb.innerHTML = btn('匯出 Excel', ICO.xls, 'dl') + ' ' + btn('列印／存 PDF', ICO.prt, 'dl');
          const [b1, b2] = xb.querySelectorAll('button');
          b1.addEventListener('click', () => xlsx({ what, year: st.y, q: st.q }));
          b2.addEventListener('click', () => { const d = safe(() => call('doc', { what, year: st.y, q: st.q })); if (d) printDoc(d); });
        }
        const g = grid(el.querySelector('.gh'), { name: key, onOpen: r => T.open(st.y, r), openLabel: T.openLabel });
        const refresh = () => {
          const r = safe(() => call('gc', { year: st.y, tab: T.tab, month: st.m, q: st.q, chk: st.chk }));
          if (!r) return;
          st.m = r.month;
          el.querySelector('.sum').innerHTML = key === 'stock' ? foldLines(r.summary) : sumLines(r.summary);
          const pl = el.querySelector('.pills');
          if (r.extra && r.extra.pills && r.extra.pills.length) {
            pl.hidden = false;
            pl.innerHTML = '<span class="t2" style="font-size:13px;align-self:center">盤點：</span>' + r.extra.pills.map(p => `<button type="button" class="pill${p.on ? ' on' : ''}" data-count="${p.id}" title="${p.on ? '目前的庫存從這次盤點算起；按一下看這次盤點' : '按一下看這次盤點'}">${esc(p.label)}</button>`).join('');
          } else pl.hidden = true;
          g.set(r.mk ? Object.assign({}, r.grid, { mk: r.mk }) : r.grid); // 1.2.0 出貨：每張單的合計重量（手機卡片）
        };
        const save = () => setParams({ y: st.y === (years()[0] || {}).year ? '' : st.y, m: T.months ? st.m : '', q: st.q, all: st.chk });
        const yr = el.querySelector('.yr');
        if (yr) yr.addEventListener('change', () => { go(key, { y: +yr.value }); });
        const mo = el.querySelector('.mo');
        if (mo) {
          const setM = m => { st.m = Math.min(12, Math.max(1, m)); mo.value = st.m; el.querySelector('.mp').disabled = st.m <= 1; el.querySelector('.mn').disabled = st.m >= 12; refresh(); save(); };
          mo.addEventListener('change', () => setM(+mo.value));
          el.querySelector('.mp').addEventListener('click', () => setM(st.m - 1));
          el.querySelector('.mn').addEventListener('click', () => setM(st.m + 1));
          el.querySelector('.mp').disabled = st.m <= 1; el.querySelector('.mn').disabled = st.m >= 12;
        }
        const q = el.querySelector('.q');
        if (q) {
          const run = debounce(() => { st.q = q.value.trim(); refresh(); save(); }, 220);
          q.addEventListener('input', run);
          q.addEventListener('keydown', e => { if (e.key === 'Escape' && q.value) { e.stopPropagation(); q.value = ''; st.q = ''; refresh(); save(); } });
        }
        el.querySelector('.pills').addEventListener('click', e => { const b = e.target.closest('[data-count]'); if (b) openCount(st.y, +b.dataset.count); });
        el.querySelector('.sum').addEventListener('click', e => { // 1.4.0 庫存頁的說明收起／展開
          if (!e.target.closest('[data-fold=stock]')) return;
          try { localStorage.setItem('gcq-stocknote', stockNoteOpen() ? '0' : '1'); } catch (er) { /* 不能記：只有這次 */ }
          refresh();
        });
        const all = el.querySelector('.all');
        if (all) all.addEventListener('change', () => { st.chk = all.checked; refresh(); save(); });
        refresh();
        if (q && matchMedia('(pointer: fine)').matches && !st.q) setTimeout(() => q.focus({ preventScroll: true }), 0);
      }
    };
  }
  for (const k of Object.keys(TABS)) GCQ.view(k, gcTab(k));

  // ====================== 總覽 ======================
  function shipRow(s) {
    return `<button type="button" class="row num" data-ship="${s.id}" data-y="${s.year}"><span><b>${esc(s.no)}</b> ${esc(s.cust)}${s.void ? ' <span class="badge b-red">作廢</span>' : ''}</span><span class="t2">${esc([s.qty, s.kg === '轉撥' ? '轉撥' : s.kg + ' kg'].filter(Boolean).join('・'))}</span></button>`;
  }
  GCQ.view('home', {
    render(el) {
      const h = safe(() => call('home', {}));
      if (!h) return;
      const al = h.alerts || null, od = h.orders || null;
      const alT = al ? (al.late ? 1 : al.today ? 2 : al.soon ? 3 : 0) : 0; // 1.12.0 最急的是哪一種，數字就是那個顏色（和依規格那顆一樣）
      GCQ.setBadge(al ? al.n : 0, alT);
      const kpi = (cls, lab, val, sub, nav) => `<button type="button" class="card kpi ${cls}" data-nav="${nav}"><span class="lab">${esc(lab)}</span><span class="val">${esc(val)}</span><span class="sub t2">${esc(sub)}</span></button>`;
      let k = '<div class="kpis">';
      k += kpi('', '今天出貨', h.todayShips ? h.todayShips.n + ' 張' : '—', h.todayShips ? h.todayShips.kg + ' kg' : '', 'ship');
      k += kpi('', h.month ? h.month.m + ' 月出貨' : '這個月出貨', h.month ? h.month.n + ' 張' : '—', h.month ? h.month.kg + ' kg' : '', 'ship');
      k += kpi(['', 'red', 'orange', 'yellow'][alT], '庫存預警', al ? al.n + ' 項' : '—', al ? `來不及 ${al.late}・今天要提 ${al.today}・近期 ${al.soon}` : (h.kcNote ? '沒有庫存分析' : ''), 'kc');
      k += kpi('', '未交訂單', od ? od.n + ' 筆' : '—', od ? `不足 ${od.short}・待確認 ${od.unconf}` : '', 'kcspec');
      k += '</div>';
      const notes = (h.notes || []).map(n => `<button type="button" class="n" data-tab="${esc(n.tab)}" data-arg="${esc(n.arg)}"><span class="dot d-${tone(n.tone)}"></span><span>${esc(n.text)}</span></button>`).join('');
      const sl = h.shipList || { label: '今天的出貨', items: [] };
      const ships = (sl.items || []).map(shipRow).join('') || '<div class="empty">今天還沒有出貨。</div>';
      const ins = (h.ins || []).map(r => `<button type="button" class="row" data-in="${r.id}"><span><b>${esc(r.kind)}</b> ${esc(r.text)}</span></button>`).join('');
      const info = S.info || {};
      const snapAt = S.snap && S.snap.at ? S.snap.at : '';
      const meta = [`資料時間：${esc(info.at)}（${esc(info.pc || '')} 整理）`, snapAt ? `倉庫電腦最後一次連線：${esc(snapAt)}` : '', `今天：${esc(info.todayText || '')}`,
        `版本：查詢網頁 ${esc(GCQ.VER)}${info.ver && info.ver !== GCQ.VER ? '（引擎 ' + esc(info.ver) + '）' : ''}${info.app ? '・資料來自 ' + esc(info.app) : ''}`, // 1.1.0 看得到兩邊的版本
        // 1.4.1 這次打開花了多久（程式、資料、整理各幾秒）；慢的時候按「複製詳細資料」傳給倉庫
        GCQ.bootSum() ? `<span class="t3">${esc(GCQ.bootSum())}</span> <button type="button" class="lnk" data-act="bootcopy">複製詳細資料</button>` : '']
        .concat((info.kcFiles || []).map(f => '庫存分析的檔：' + esc(f))).concat(info.kcNote ? ['庫存分析：' + esc(info.kcNote)] : [])
        .concat((info.errs || []).map(e => `<span class="c-a">${esc(e)}</span>`)).filter(Boolean);
      el.innerHTML = `<div class="home"><div>${k}
        <section class="card sec"><div class="head"><h2 class="h2">提醒</h2></div><div class="notes">${notes || '<div class="empty">目前沒有要特別注意的。</div>'}</div></section>
        <section class="card sec"><div class="head"><h2 class="h2">${esc(sl.label)}${sl.sub ? `<span class="hsub">${esc(sl.sub)}</span>` : ''}</h2><button type="button" class="lnk" data-nav="ship">出貨查詢</button></div><div class="list">${ships}</div></section>
        ${ins ? `<section class="card sec"><div class="head"><h2 class="h2">今天的入庫</h2><button type="button" class="lnk" data-nav="in">入庫查詢</button></div><div class="list">${ins}</div></section>` : ''}
        </div><aside>
        <section class="card sec"><div class="head"><h2 class="h2">資料</h2></div><div class="meta">${meta.map(m => `<div>${m}</div>`).join('')}</div>
          <p class="meta t3" style="margin-top:8px">這是倉庫電腦整理好傳上來的資料，只能看、不能改。倉庫那邊資料有變就會更新（電腦開著時最慢約 30 分鐘），這個網頁每 5 分鐘自動檢查一次，也可以按右上角的時間馬上檢查。</p></section>
        <section class="card sec"><div class="head"><h2 class="h2">常用</h2></div><div class="list">
          <button type="button" class="row" data-nav="kc"><span>庫存預警、可接單、缺口</span><span class="t2">庫存分析 ›</span></button>
          <button type="button" class="row" data-nav="kcdate"><span>交期：逾期、今天、下一個上班日要交的</span><span class="t2">›</span></button>
          <button type="button" class="row" data-nav="stock"><span>每個規格的實物、寄庫、有帳</span><span class="t2">庫存 ›</span></button>
          <button type="button" class="row" data-nav="plan"><span>分次載還沒載完的、斗六寄庫</span><span class="t2">›</span></button>
          <button type="button" class="row" data-nav="dem"><span>跟斗六叫了哪些貨、哪天到</span><span class="t2">需求單 ›</span></button>
          <button type="button" class="row" data-nav="cw"><span>貨放在哪一格</span><span class="t2">儲位 ›</span></button>
          <button type="button" class="row" data-nav="iv"><span>二聯式發票試算</span><span class="t2">›</span></button>
        </div></section></aside></div>`;
      el.addEventListener('click', e => {
        if (e.target.closest('[data-act="bootcopy"]')) { GCQ.copyText(GCQ.bootDetail()).then(() => GCQ.toast('已複製詳細資料，可以貼到 LINE 給倉庫。')); return; }
        const s = e.target.closest('[data-ship]'); if (s) { openShip(+s.dataset.y, +s.dataset.ship); return; }
        const i = e.target.closest('[data-in]'); if (i) { openIn(years()[0].year, +i.dataset.in); return; }
        const n = e.target.closest('[data-nav]');
        if (n) {
          const v = n.dataset.nav;
          if (v === 'kcspec') go('kc', { t: 'spec' }); else if (v === 'kcdate') go('kc', { t: 'cust', g: 'date' }); else go(v, {});
          return;
        }
        const t = e.target.closest('[data-tab]');
        if (t) {
          const tab = t.dataset.tab, arg = t.dataset.arg;
          if (tab === 'plan') openPlan(years()[0].year, +arg);
          else if (tab === 'kcspec') go('kc', { t: 'spec', spec: arg });
          else if (tab === 'kc') go('kc', {});
          else if (tab === '分次載') go('plan', {});
          else if (tab === '庫存') go('stock', {});
        }
      });
    }
  });

  // ====================== 搜尋全部 ======================
  function hi(text, q) {
    const t = String(text || '');
    if (!q) return esc(t);
    const words = q.split(/\s+/).filter(w => w && !/^\d+$/.test(w));
    if (!words.length) return esc(t);
    let out = esc(t);
    for (const w of words) {
      const ew = esc(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      out = out.replace(new RegExp(ew, 'gi'), m => `<mark>${m}</mark>`);
    }
    return out;
  }
  GCQ.view('search', {
    render(el, params) {
      el.innerHTML = `<div class="sbox"><label class="search">${ICO.sr}<input class="inp sq" type="search" placeholder="搜尋客戶、規格（例如 6 15）、單號、工程、儲位…" autocomplete="off" spellcheck="false" enterkeyhint="search"></label></div><div class="sres"></div>`;
      const inp = el.querySelector('.sq'), res = el.querySelector('.sres');
      inp.value = params.q || '';
      const run = () => {
        const q = inp.value.trim();
        setParams({ q });
        if (!q) { res.innerHTML = '<div class="card msgpage" style="margin:0"><p>一個框找全部：出貨單（單號、客戶、規格、備註）、客戶、規格的庫存、未交訂單（客戶、訂單、工程、規格、業務）、需求單（哪一天提了多少）、分次載、儲位。規格可以只打數字，例如「6 15」。</p></div>'; return; }
        const r = safe(() => call('search', { q }));
        if (!r) return;
        if (!r.groups.length) { res.innerHTML = `<div class="card msgpage" style="margin:0"><p>找不到「${esc(q)}」。規格可以只打數字（例如 6 15），客戶可以只打一部分。</p></div>`; return; }
        res.innerHTML = '<div class="sgroups">' + r.groups.map(g => {
          let items = '';
          for (const it of g.items) {
            switch (g.key) {
              case 'ship': items += `<button type="button" class="row" data-k="ship" data-y="${it.year}" data-id="${it.id}"><span><b>${hi(it.no, q)}</b>　${hi(it.cust, q)}${it.void ? ' <span class="badge b-red">作廢</span>' : ''}</span><span class="r num">${esc(it.date)}</span><span class="s">${hi(it.specs, q)}｜${esc(it.qty)}${it.kg !== '轉撥' ? '・' + esc(it.kg) + ' kg' : '・轉撥'}${it.status ? '｜' + hi(it.status, q) : ''}</span></button>`; break;
              case 'cust': items += `<button type="button" class="row" data-k="cust" data-y="${it.year}" data-id="${it.id}"><span><b>${hi(it.name, q)}</b>${it.off ? ' <span class="badge b-gray">停用</span>' : ''}</span><span class="r">今年 ${it.ships} 張${it.last ? '・最近 ' + esc(it.last) : ''}</span>${it.note ? `<span class="s">${hi(it.note, q)}</span>` : ''}</button>`; break;
              case 'prod': items += `<button type="button" class="row" data-k="prod" data-y="${it.year}" data-id="${it.pid}"><span><b>${esc(it.code)}</b>　<span class="t2">${hi(it.cat, q)}</span>${it.off ? ' <span class="badge b-gray">停用</span>' : ''}</span><span class="r num">${it.now != null ? `實物 ${esc(it.now)}${it.consign !== '0' ? '・寄庫 ' + esc(it.consign) : ''}・有帳 ${esc(it.own)} ${esc(it.unit)}` : ''}</span></button>`; break;
              case 'order': items += `<button type="button" class="row" data-k="order" data-spec="${esc(it.spec)}"><span><b>${hi(it.cust, q)}</b>　${hi(it.order, q)}</span><span class="r ${it.tone === 'short' ? 'c-r' : 'c-g'}">${esc(it.status)}</span><span class="s">${esc(it.spec)}｜${esc(it.qty)}｜預交 <span class="${it.past ? 'c-r' : ''}">${esc(it.date)}</span>${it.proj ? '｜' + hi(it.proj, q) : ''}</span></button>`; break;
              case 'plan': items += `<button type="button" class="row" data-k="plan" data-y="${it.year}" data-id="${it.id}"><span><b>${hi(it.no, q)}</b>　${hi(it.cust, q)}</span><span class="r">${esc(it.text)}</span></button>`; break;
              case 'dem': items += `<button type="button" class="row" data-k="dem" data-uid="${esc(it.uid)}"><span><b>${esc(it.spec)}</b></span><span class="r"></span><span class="s">${esc(it.text)}</span></button>`; break; // 1.10.0 需求單
              case 'slot': items += `<button type="button" class="row" data-k="slot" data-code="${esc(it.code)}"><span><b>${esc(it.code)}</b></span><span class="r"></span><span class="s">${hi(it.text || '（空）', q)}</span></button>`; break;
            }
          }
          const more = g.n > g.items.length ? `還有 ${g.n - g.items.length} 筆` : '';
          return `<section class="card sg"><div class="head"><h2 class="h2">${esc(g.title)}</h2><span class="badge b-blue">${g.n}</span></div>${items}<div class="more">${more ? `<span class="t2">${more}，</span>` : ''}<button type="button" class="lnk" data-more="${g.key}">到「${esc({ ship: '出貨', cust: '客戶', prod: '庫存', order: '庫存分析', plan: '分次載・寄庫', slot: '儲位', dem: '需求單' }[g.key])}」看</button></div></section>`;
        }).join('') + '</div>';
      };
      const deb = debounce(run, 250);
      inp.addEventListener('input', deb);
      inp.addEventListener('keydown', e => { if (e.key === 'Enter' && !GCQ.isComposing(e)) { run(); inp.blur(); } });
      res.addEventListener('click', e => {
        const b = e.target.closest('[data-k]');
        const q = inp.value.trim();
        if (b) {
          const y = +b.dataset.y, id = +b.dataset.id;
          switch (b.dataset.k) {
            case 'ship': openShip(y, id); break;
            case 'cust': openCust(y, id, 0); break;
            case 'prod': openCard(y, id); break;
            case 'plan': openPlan(y, id); break;
            case 'order': go('kc', { t: 'spec', spec: b.dataset.spec }); break;
            case 'slot': go('cw', { q }); break;
            case 'dem': go('dem', { d: b.dataset.uid }); break;
          }
          return;
        }
        const m = e.target.closest('[data-more]');
        if (m) {
          const k = m.dataset.more;
          const map = { ship: ['ship', { q }], cust: ['cust', { q }], prod: ['stock', { q, all: true }], order: ['kc', { t: 'spec', q }], plan: ['plan', { all: true }], slot: ['cw', { q }], dem: ['dem', { q }] };
          const [v, p] = map[k];
          go(v, p);
        }
      });
      run();
      if (!params.q) setTimeout(() => inp.focus(), 0);
    }
  });
})();
