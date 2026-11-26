'use strict';
// 表格（和網頁版、倉庫工具一樣的表格內容）：點一格選起來；Ctrl+C 複製這一格、Ctrl+Shift+C 這一筆；按右鍵（手機長按）
// 有「複製「這一格」」「複製數字」「複製這一筆」「複製整張表（含標題）」；雙擊、Enter（手機點一下）開明細。
// 1.2.0 手機（寬度 760 以下）：有樣板的表格（出貨、入庫、庫存、客戶、品名、分次載和各種明細）改畫成卡片，
// 一張單（一筆）一張卡；資料和電腦版一樣（引擎給的同一份表格），點一下開明細、長按有複製選單。
GCQ.grid = (() => {
  const { esc, copyText, toast } = GCQ;
  const UNITS = ['片', '支', '捲', 'kg', 'KG', 'Kg', '公斤', '噸', '%', '張', '筆', '個', '天', '元', 'm2', '㎡', 'm', 'M'];
  function copyPreview(s, n) {
    const t = String(s || '').replace(/[\r\n\t　]/g, ' ').split(/\s+/).filter(Boolean).join(' ');
    const r = Array.from(t);
    return n > 0 && r.length > n ? r.slice(0, Math.max(n - 1, 1)).join('').trim() + '…' : t;
  }
  // plainNumber：數字拿掉單位和千分位（「1,234.5 kg」→「1234.5」）；不是單純的數字或不會不一樣就回 null（照倉庫工具 copy_text.go）
  function plainNumber(s) {
    const t = String(s || '').trim();
    let num = t;
    for (const u of UNITS) if (num.endsWith(u)) { num = num.slice(0, -u.length).trim(); break; }
    num = num.replace('−', '-');
    const neg = num.startsWith('-');
    if (neg) num = num.slice(1);
    if (!/^(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$/.test(num)) return null;
    const out = (neg ? '-' : '') + num.replace(/,/g, '');
    return out === t ? null : out;
  }
  let openMenuEl = null;
  function closeMenu() { if (openMenuEl) { openMenuEl.remove(); openMenuEl = null; } }
  document.addEventListener('mousedown', e => { if (openMenuEl && !openMenuEl.contains(e.target)) closeMenu(); }, true);
  document.addEventListener('touchstart', e => { if (openMenuEl && !openMenuEl.contains(e.target)) closeMenu(); }, { capture: true, passive: true });
  window.addEventListener('scroll', closeMenu, true);
  // menu(x, y, items)：items＝[[字, fn, 快速鍵], null（分隔線）]
  function menu(x, y, items) {
    closeMenu();
    const m = document.createElement('div');
    m.className = 'ctxmenu';
    for (const it of items) {
      if (!it) { const hr = document.createElement('div'); hr.className = 'sep'; m.appendChild(hr); continue; }
      const [label, fn, kb] = it;
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = label;
      if (kb) { const k = document.createElement('span'); k.className = 'kb'; k.textContent = kb; b.appendChild(k); }
      b.addEventListener('click', () => { closeMenu(); fn(); });
      m.appendChild(b);
    }
    document.body.appendChild(m);
    const W = window.innerWidth, H = window.innerHeight;
    m.style.left = Math.max(8, Math.min(x, W - m.offsetWidth - 8)) + 'px';
    m.style.top = Math.max(8, Math.min(y, H - m.offsetHeight - 8)) + 'px';
    openMenuEl = m;
    m.addEventListener('keydown', e => {
      const bs = [...m.querySelectorAll('button')];
      const i = bs.indexOf(document.activeElement);
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); bs[(i + (e.key === 'ArrowDown' ? 1 : bs.length - 1)) % bs.length].focus(); }
    });
    const f = m.querySelector('button');
    if (f && matchMedia('(pointer: fine)').matches) f.focus();
    return m;
  }
  async function copyValue(v) {
    if (await copyText(v)) toast(`已複製「${copyPreview(v, 24)}」。`, { ms: 2500 });
    else toast('沒辦法複製到剪貼簿，請再試一次。', { err: true });
  }

  // ---------- 1.2.0 手機卡片的樣板 ----------
  // R＝一筆（同一個 k 連在一起的列）：R.rows＝[{i, c（補好的每一格）, r（原本的列）}]；X＝整張表（X.cols、X.mk＝出貨單的合計重量）
  const fgc = (r, c) => (r.fg && r.fg[c] ? ' f-' + r.fg[c] : '');
  const stk = (r, c) => (r.st && r.st.includes(c) ? ' st' : '');
  const qu = (q, u) => (q ? esc(q) + (u ? ' ' + esc(u) : '') : '');
  const spW = t => esc(t).replace(/\*/g, '*<wbr>'); // 規格太長時在「*」斷行
  const join = (a, sep) => a.filter(Boolean).join(sep || '・');
  const line = (left, right) => `<div class="ln"><span class="s">${left}</span><span class="n">${right || ''}</span></div>`;
  const noteLine = (t, cls) => (t ? `<div class="nt${cls || ''}">${esc(t)}</div>` : '');
  function shipCard(R, X, withCust) {
    const f = R.rows[0], c = f.c, r = f.r;
    const kgv = X.mk ? X.mk[R.k] : '';
    const kg = kgv ? `<span class="q${kgv === '轉撥' ? ' c-m' : ''}">${esc(kgv === '轉撥' ? '轉撥' : kgv + ' kg')}</span>` : '';
    const L = withCust ? { no: 1, src: 2, cust: 3, spec: 4, qty: 5, unit: 6, st: 8 } : { date: 0, no: 1, src: 2, spec: 3, qty: 4, unit: 5, st: 7 };
    let h = `<div class="r1"><span class="t1"><span class="no${fgc(r, L.no)}">${esc(c[L.no])}</span>${withCust ? esc(c[L.cust]) : `<span class="t2 dt">${esc(c[L.date])}</span>`}</span>${kg}</div>`;
    for (const x of R.rows) if (x.c[L.spec]) h += line(`<span class="${stk(x.r, L.spec)}">${spW(x.c[L.spec])}</span>`, `<span class="${stk(x.r, L.qty)}">${qu(x.c[L.qty], x.c[L.unit])}</span>`);
    const src = c[L.src] ? esc(c[L.src]) + '接單' : '';
    h += `<div class="ft"><span class="t2">${src}</span>${c[L.st] ? `<span class="stt${fgc(r, L.st)}">${esc(c[L.st])}</span>` : ''}</div>`;
    return h;
  }
  const CARDS = {
    // 出貨：日期一組（右邊是那天的小計），每張單一張卡：單號 客戶／合計重量、每一行規格和數量、接單和狀態
    ship: { day: 0, key: R => R.rows[0].c[1], card: (R, X) => shipCard(R, X, true) },
    // 客戶視窗下面「今年出貨給這個客戶的單」
    custShips: { key: R => R.rows[0].c[1], card: (R, X) => shipCard(R, X, false) },
    // 入庫：日期一組；類型、每一行規格和數量、備註
    in: { day: 0, card(R) {
      const f = R.rows[0];
      let h = `<div class="r1"><span class="t1"><span class="badge${f.r.fg && f.r.fg[1] === 'a' ? ' b-amber' : ' b-blue'}">${esc(f.c[1])}</span></span></div>`;
      for (const x of R.rows) h += line(`${spW(x.c[3])}${x.c[2] ? `<span class="t2 cat${fgc(x.r, 2)}">${esc(x.c[2])}</span>` : ''}`, `<span class="${fgc(x.r, 4)}">${qu(x.c[4], x.c[5])}</span>`);
      const notes = [...new Set(R.rows.map(x => x.c[6]).filter(Boolean))];
      return h + noteLine(notes.join('；'));
    } },
    // 庫存：一個規格一張卡：實物（大字）、盤點起點和進出、寄庫和有帳、重量、說明
    stock: { key: R => R.rows[0].c[0], card(R, X) {
      const { c, r } = R.rows[0];
      const base = (X.cols[3] && X.cols[3].t) || '盤點';
      let h = `<div class="r1"><span class="t1 sp">${spW(c[0])}</span><span class="q${fgc(r, 7)}">${qu(c[7], c[2])}</span></div>`;
      h += `<div class="rt t2 tn">${esc(join([c[1], base + ' ' + c[3], c[4] ? '＋入 ' + c[4] : '', c[5] ? '－出 ' + c[5] : '', c[6] ? '調整 ' + c[6] : ''], '　'))}</div>`;
      const own = c[8] ? `<span class="f-p">寄庫 ${esc(c[8])}</span>・<span class="${fgc(r, 9).trim()}">有帳 ${esc(c[9])}</span>` : '';
      if (own || c[10]) h += `<div class="rt tn">${own}${own && c[10] ? '　' : ''}${c[10] ? `<span class="t2">約 ${esc(c[10])} kg</span>` : ''}</div>`;
      return h + noteLine(c[11], fgc(r, 11));
    } },
    // 客戶：名稱／今年張數、最近出貨和接單點、備註
    cust: { key: R => R.rows[0].c[0], card(R) {
      const { c, r } = R.rows[0];
      let h = `<div class="r1"><span class="t1">${esc(c[0])}${c[5] ? ` <span class="badge b-red">${esc(c[5])}</span>` : ''}</span><span class="q2">${c[1] && c[1] !== '0' ? '今年 ' + esc(c[1]) + ' 張' : '<span class="t2">今年還沒有</span>'}</span></div>`;
      if (c[2] || c[3]) h += `<div class="rt t2">${esc(join([c[2] ? '最近 ' + c[2] : '', c[3] ? c[3] + '接單' : '']))}</div>`;
      return h + noteLine(c[4], fgc(r, 4));
    } },
    // 品名：規格／單重、類別、單位、來源、公式理論重和差異、用了幾筆、狀態
    prod: { key: R => R.rows[0].c[0], card(R) {
      const { c, r } = R.rows[0];
      let h = `<div class="r1"><span class="t1 sp">${spW(c[0])}</span><span class="q2${fgc(r, 3)}">${c[3] ? esc(c[3]) + ' kg' : ''}</span></div>`;
      const f = c[5] && c[5] !== '（非網片）' ? `公式 ${esc(c[5])}${c[6] ? `（<span class="${fgc(r, 6).trim()}">${esc(c[6])}</span>）` : ''}` : (c[5] ? esc(c[5]) : '');
      h += `<div class="rt t2">${join([esc(c[1]), esc(c[2]), c[4] ? esc(c[4]) : '', f, c[7] === '是' ? '試片' : '', c[8] && c[8] !== '0' ? '用了 ' + esc(c[8]) + ' 筆' : ''])}</div>`;
      return h + noteLine(c[9], fgc(r, 9));
    } },
    // 分次載・斗六寄庫：單號 客戶、每一行規格的訂購／已載／剩餘、載了幾次、結單付款、備註
    plan: { key: R => R.rows[0].c[0], card(R) {
      const { c, r } = R.rows[0];
      let h = `<div class="r1"><span class="t1"><span class="no${fgc(r, 0)}">${esc(c[0])}</span>${esc(c[1])}</span></div>`;
      for (const x of R.rows) if (x.c[2]) h += line(spW(x.c[2]), `<span class="t2">訂 ${esc(x.c[3])}・載 ${esc(x.c[4])}・</span><span class="${fgc(x.r, 5).trim()}">剩 ${esc(x.c[5])}</span>`);
      const flags = join([c[6] && c[6] !== '0' ? '載了 ' + c[6] + ' 次' : '還沒載', c[7] ? '最近 ' + c[7] : '', c[8] === '是' ? '已結單' : '', c[9] === '是' ? '已付款' : '']);
      return h + `<div class="ft"><span class="t2">${esc(flags)}</span></div>` + noteLine(c[10], fgc(r, 10));
    } },
    // 進出明細：日期 類型 單號／入出、客戶或說明／結存、備註；盤點那一列底色不一樣
    card: { key: R => R.rows[0].c[2], card(R) {
      const { c, r } = R.rows[0];
      const mv = c[4] ? `<span class="c-g">＋${esc(c[4])}</span>` : c[5] ? `<span class="c-r">－${esc(c[5])}</span>` : '';
      let h = `<div class="r1"><span class="t1"><span class="dt">${esc(c[0])}</span><span class="badge${fgc(r, 1) ? ' b-purple' : ' b-gray'}">${esc(c[1])}</span>${c[2] ? `<span class="no2 t2">${esc(c[2])}</span>` : ''}</span><span class="q">${mv}</span></div>`;
      h += `<div class="r2"><span class="s2${fgc(r, 3)}">${esc(c[3])}</span><span class="t2 tn${fgc(r, 6)}">結存 ${esc(c[6])}</span></div>`;
      return h + noteLine(c[7]);
    } },
    // 出貨單明細的每一行
    shipLines: { key: R => R.rows[0].c[0], card(R) {
      const { c, r } = R.rows[0];
      let h = `<div class="r1"><span class="t1 sp${stk(r, 0)}">${spW(c[0])}</span><span class="q${stk(r, 2)}">${qu(c[2], c[3])}</span></div>`;
      h += `<div class="r2"><span class="t2">${esc(join([c[1], c[4] ? '單重 ' + c[4] + ' kg' : '']))}</span><span class="kg${fgc(r, 5)}${stk(r, 5)}">${c[5] ? esc(c[5]) + ' kg' : ''}</span></div>`;
      return h + noteLine(c[6]);
    } },
    // 入庫明細的每一行
    inLines: { key: R => R.rows[0].c[1], card(R) {
      const { c } = R.rows[0];
      return `<div class="r1"><span class="t1 sp">${spW(c[1])}</span><span class="q">${qu(c[2], c[3])}</span></div><div class="rt t2">${esc(c[0])}</div>` + noteLine(c[4]);
    } },
    // 分次載明細的每一個規格
    planItems: { key: R => R.rows[0].c[0], card(R) {
      const { c, r } = R.rows[0];
      return `<div class="r1"><span class="t1 sp">${spW(c[0])}</span><span class="q${fgc(r, 3)}">剩 ${qu(c[3], c[4])}</span></div><div class="rt t2">訂購 ${esc(c[1])}・已載 ${esc(c[2])}</div>`;
    } },
    // 盤點的每一個規格
    count: { key: R => R.rows[0].c[0], card(R) {
      const { c, r } = R.rows[0];
      return `<div class="r1"><span class="t1 sp">${spW(c[0])}</span><span class="q">${qu(c[2], c[1])}</span></div>` +
        (c[3] ? `<div class="rt t2">帳上推算 ${esc(c[3])}・<span class="${fgc(r, 4).trim()}">盤差 ${esc(c[4])}</span></div>` : '');
    } }
  };
  // 一天的標題右邊：出貨的小計（「11/2 小計　3 張單」＋重量）
  const subText = sr => join([String(sr.c[3] || '').replace(/^.*?小計\s*/, ''), sr.c[7] ? sr.c[7] + ' kg' : '']);

  // grid(host, {onOpen, free, name}) → {set(data), el, copyAll}
  function grid(host, o) {
    o = o || {};
    const el = document.createElement('div');
    el.className = 'grid' + (o.free ? ' free' : '');
    el.tabIndex = 0;
    if (o.name) el.dataset.name = o.name;
    el.innerHTML = '<div class="gs"><table><colgroup></colgroup><thead><tr></tr></thead><tbody></tbody></table><div class="ge" hidden></div></div><div class="gc" hidden></div>';
    host.appendChild(el);
    const sc = el.querySelector('.gs'), tbl = el.querySelector('table'), cg = el.querySelector('colgroup'), thr = el.querySelector('thead tr'),
      tb = el.querySelector('tbody'), ge = el.querySelector('.ge'), gc = el.querySelector('.gc');
    let data = { cols: [], rows: [], empty: '', day: [], rec: [], mk: {} }, sel = -1, selCol = -1;
    const tpl = CARDS[o.card || o.name] || null;
    const cardMode = () => !!tpl && GCQ.phone();
    const al = a => ({ l: 'al', r: 'ar', c: 'ac' }[a] || 'al');

    function layout() {
      const W = sc.clientWidth;
      if (!W || !data.cols.length) return;
      const k = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 * (window.innerWidth <= 760 ? 0.92 : 1);
      const out = data.cols.map(c => c.min * k);
      const minSum = out.reduce((a, b) => a + b, 0);
      let wSum = 0;
      data.cols.forEach(c => { wSum += c.w; });
      const free = W - minSum - 1;
      if (free > 0 && wSum > 0) {
        let used = 0;
        data.cols.forEach((c, i) => { const add = Math.floor(free * c.w / wSum); out[i] += add; used += add; });
        out[out.length - 1] += free - used;
      }
      tbl.style.width = Math.max(W - 1, minSum) + 'px';
      [...cg.children].forEach((col, i) => { col.style.width = Math.max(0, out[i]) + 'px'; });
    }
    if (window.ResizeObserver) new ResizeObserver(() => layout()).observe(sc);

    // 1.2.0 手機：一筆一張卡
    function records() {
      const out = [];
      data.rows.forEach((r, i) => {
        if (r.sub) { out.push({ sub: true, c: filled(i), r, i }); return; }
        const last = out[out.length - 1];
        const x = { i, c: filled(i), r };
        if (last && !last.sub && r.k && last.k === r.k) last.rows.push(x);
        else out.push({ k: r.k, rows: [x] });
      });
      return out;
    }
    function cardHTML(R) {
      const r = R.rows[0].r;
      const can = !!(o.onOpen && r.k);
      const cls = 'mc' + (r.dim ? ' dim' : '') + (r.bg === 'c' ? ' mc-c' : '') + (can ? ' open' : '');
      return `<div class="${cls}" data-i="${R.rows[0].i}"${can ? ' role="button" tabindex="0"' : ''}>${tpl.card(R, data)}</div>`;
    }
    function renderCards() {
      const recs = records();
      const h = [];
      if (tpl.day != null) {
        // 照日期分組；出貨的小計列放到那一天的標題右邊
        const groups = [];
        for (const R of recs) {
          if (R.sub) { if (groups.length) groups[groups.length - 1].sub = R; continue; }
          const d = R.rows[0].c[tpl.day];
          if (!groups.length || groups[groups.length - 1].d !== d) groups.push({ d, recs: [] });
          groups[groups.length - 1].recs.push(R);
        }
        for (const g of groups) {
          h.push(`<div class="mday"><b>${esc(g.d)}</b><span class="t2">${esc(g.sub ? subText(g.sub) : g.recs.length + ' 筆')}</span></div>`);
          for (const R of g.recs) h.push(cardHTML(R));
        }
      } else {
        for (const R of recs) if (!R.sub) h.push(cardHTML(R));
      }
      gc.innerHTML = h.join('') || `<div class="card pad t2">${esc(data.empty || '沒有資料。')}</div>`;
    }
    function render() {
      const cm = cardMode();
      el.classList.toggle('cm', cm);
      sc.hidden = cm; gc.hidden = !cm;
      if (cm) { renderCards(); return; }
      cg.innerHTML = data.cols.map(() => '<col>').join('');
      thr.innerHTML = data.cols.map(c => `<th class="${al(c.a)}">${esc(c.t)}</th>`).join('');
      const nc = data.cols.length;
      const h = [];
      data.rows.forEach((r, i) => {
        const cls = (r.bg ? 'bg-' + r.bg : '') + (r.sub ? ' sub' : '') + (r.dim ? ' dim' : '') + (r.b ? ' bold' : '') + (i === sel ? ' sel' : '') + (!r.sub && o.onOpen && r.k ? ' open' : '');
        h.push(`<tr data-i="${i}" class="${cls}">`);
        for (let c = 0; c < nc; c++) {
          const v = (r.c || [])[c] || '';
          const fg = r.fg && r.fg[c] ? ' f-' + r.fg[c] : '';
          const st = r.st && r.st.includes(c) ? ' st' : '';
          h.push(`<td class="${al(data.cols[c].a)}${fg}${st}"${v ? ` title="${esc(v)}"` : ''}>${v ? '<span>' + esc(v) + '</span>' : ''}</td>`);
        }
        h.push('</tr>');
      });
      tb.innerHTML = h.join('');
      markCell();
      ge.hidden = data.rows.length > 0;
      ge.textContent = data.empty || '';
      layout();
    }
    function set(d) {
      const oldKey = sel >= 0 && data.rows[sel] ? data.rows[sel].k : 0;
      data = { cols: d.cols || [], rows: d.rows || [], empty: d.empty || '', day: d.day || [], rec: d.rec || [], mk: d.mk || {} };
      sel = -1;
      if (oldKey) for (let i = 0; i < data.rows.length; i++) if (data.rows[i].k === oldKey && !data.rows[i].sub) { sel = i; break; }
      render();
    }
    const rowEl = i => tb.children[i];
    function markCell() {
      const old = tb.querySelector('td.cur');
      if (old) old.classList.remove('cur');
      const tr = sel >= 0 ? rowEl(sel) : null;
      const td = tr && selCol >= 0 ? tr.children[selCol] : null;
      if (td) td.classList.add('cur');
    }
    function setSel(i, scroll) {
      if (i < -1 || i >= data.rows.length) return;
      if (sel >= 0 && rowEl(sel)) rowEl(sel).classList.remove('sel');
      sel = i;
      if (sel >= 0 && rowEl(sel)) rowEl(sel).classList.add('sel');
      markCell();
      if (scroll !== false && sel >= 0) {
        const tr = rowEl(sel), hh = thr.offsetHeight;
        if (tr.offsetTop - hh < sc.scrollTop) sc.scrollTop = tr.offsetTop - hh;
        else if (tr.offsetTop + tr.offsetHeight > sc.scrollTop + sc.clientHeight) sc.scrollTop = tr.offsetTop + tr.offsetHeight - sc.clientHeight;
      }
    }
    function next(from, dir) {
      let i = from;
      for (;;) { i += dir; if (i < 0 || i >= data.rows.length) return from; if (!data.rows[i].sub) return i; }
    }
    // filled：只在第一列顯示的欄（日期、單號…），複製時從上面補上，每一列都完整（照網頁版）
    function filled(i) {
      const r = data.rows[i];
      const cells = (r.c || []).map(v => String(v || '').trim());
      while (cells.length < data.cols.length) cells.push('');
      if (r.sub) return cells;
      const fill = (col, sameRec) => {
        if (col >= cells.length || cells[col] !== '') return;
        for (let j = i - 1; j >= 0; j--) {
          const up = data.rows[j];
          if (up.sub) return;
          if (sameRec && up.k !== r.k) return;
          const v = String((up.c || [])[col] || '').trim();
          if (v) { cells[col] = v; return; }
        }
      };
      for (const c of data.day) fill(c, false);
      for (const c of data.rec) fill(c, true);
      return cells;
    }
    async function copyRecord() {
      if (sel < 0) return;
      const key = data.rows[sel].k;
      const out = [];
      const add = i => out.push(filled(i).join('\t').replace(/\t+$/, ''));
      if (!key) add(sel); else data.rows.forEach((r, i) => { if (r.k === key && !r.sub) add(i); });
      if (await copyText(out.join('\r\n'))) toast(`已複製 ${out.length} 列，可以貼到 Excel 或 LINE。`);
      else toast('沒辦法複製到剪貼簿，請再試一次。', { err: true });
    }
    async function copyAll() {
      if (!data.rows.length) { toast('表格是空的。'); return; }
      const out = [data.cols.map(c => c.t).join('\t')];
      data.rows.forEach((r, i) => out.push(filled(i).join('\t').replace(/\t+$/, '')));
      if (await copyText(out.join('\r\n'))) toast(`已複製 ${out.length} 列（含標題），可以貼到 Excel 或 LINE。`);
      else toast('沒辦法複製到剪貼簿，請再試一次。', { err: true });
    }
    const cellValue = (i, c) => (i < 0 || c < 0 || i >= data.rows.length ? '' : filled(i)[c] || '');
    function openMenu(x, y, rRow, rCol) {
      if (!data.rows.length) return;
      const items = [];
      const v = rRow >= 0 ? cellValue(rRow, rCol) : '';
      if (v) {
        items.push([`複製「${copyPreview(v, 20)}」`, () => copyValue(v), 'Ctrl+C']);
        const n = plainNumber(v);
        if (n !== null) items.push([`複製數字「${n}」`, () => copyValue(n)]);
        items.push(null);
      }
      if (sel >= 0 && (rRow < 0 || rRow === sel)) items.push(['複製這一筆', copyRecord, 'Ctrl+Shift+C']);
      if (o.onOpen && sel >= 0 && data.rows[sel] && data.rows[sel].k && !data.rows[sel].sub) items.push([o.openLabel || '看明細', () => o.onOpen(data.rows[sel], sel), 'Enter']);
      items.push(['複製整張表（含標題）', copyAll]);
      menu(x, y, items);
    }
    const pick = e => {
      const tr = e.target.closest('tbody tr');
      if (!tr) return null;
      const td = e.target.closest('td');
      return { i: +tr.dataset.i, c: td ? td.cellIndex : -1 };
    };
    let touchTimer = 0, touchMoved = false, longFired = false, touchPt = null;
    tb.addEventListener('touchstart', e => {
      const p = pick(e);
      if (!p) return;
      touchMoved = false; longFired = false;
      const t = e.touches[0];
      touchPt = { x: t.clientX, y: t.clientY };
      clearTimeout(touchTimer);
      touchTimer = setTimeout(() => {
        longFired = true;
        if (!data.rows[p.i].sub) { selCol = p.c; setSel(p.i, false); }
        openMenu(touchPt.x, touchPt.y, p.i, p.c);
      }, 520);
    }, { passive: true });
    tb.addEventListener('touchmove', e => {
      const t = e.touches[0];
      if (touchPt && Math.hypot(t.clientX - touchPt.x, t.clientY - touchPt.y) > 10) { touchMoved = true; clearTimeout(touchTimer); }
    }, { passive: true });
    tb.addEventListener('touchend', e => {
      clearTimeout(touchTimer);
      if (longFired) { e.preventDefault(); return; }
      if (touchMoved) return;
      const p = pick(e);
      if (!p || data.rows[p.i].sub) return;
      e.preventDefault();
      selCol = p.c;
      setSel(p.i, false);
      if (o.onOpen && data.rows[p.i].k) o.onOpen(data.rows[p.i], p.i);
    });
    tb.addEventListener('mousedown', e => {
      const p = pick(e);
      if (!p) return;
      el.focus({ preventScroll: true });
      if (e.button !== 0) return;
      if (!data.rows[p.i].sub) { selCol = p.c; if (p.i !== sel) setSel(p.i, false); else markCell(); }
    });
    tb.addEventListener('dblclick', e => {
      const p = pick(e);
      if (p && !data.rows[p.i].sub && o.onOpen && data.rows[p.i].k) o.onOpen(data.rows[p.i], p.i);
    });
    el.addEventListener('contextmenu', e => {
      if (gc.contains(e.target)) return; // 卡片自己處理
      if (longFired) { e.preventDefault(); return; }
      e.preventDefault();
      const p = pick(e);
      if (p && !data.rows[p.i].sub) { selCol = p.c; if (p.i !== sel) setSel(p.i, false); else markCell(); }
      openMenu(e.clientX, e.clientY, p ? p.i : -1, p ? p.c : -1);
    });
    el.addEventListener('keydown', e => {
      if (e.target !== el || GCQ.isComposing(e)) return;
      const n = data.rows.length;
      if (!n) return;
      let i = sel;
      const ctrl = e.ctrlKey || e.metaKey;
      switch (e.key) {
        case 'ArrowUp': i = i < 0 ? next(-1, 1) : next(i, -1); break;
        case 'ArrowDown': i = next(i, 1); break;
        case 'Home': i = next(-1, 1); break;
        case 'End': i = next(n, -1); break;
        case 'Enter':
          if (sel >= 0 && o.onOpen && data.rows[sel].k) { e.preventDefault(); o.onOpen(data.rows[sel], sel); }
          return;
        case 'c': case 'C':
          if (ctrl && sel >= 0 && !window.getSelection().toString()) {
            e.preventDefault();
            if (selCol >= 0 && !e.shiftKey) { const v = cellValue(sel, selCol); if (v) copyValue(v); else toast('這一格是空的，沒有複製。要整筆請按 Ctrl+Shift+C 或按右鍵。'); }
            else copyRecord();
          }
          return;
        case 'ArrowLeft': case 'ArrowRight':
          if (sel < 0 || ctrl) return;
          e.preventDefault();
          selCol = Math.max(0, Math.min(data.cols.length - 1, (selCol < 0 ? 0 : selCol + (e.key === 'ArrowRight' ? 1 : -1))));
          markCell();
          return;
        case 'ContextMenu': {
          e.preventDefault();
          const tr = rowEl(Math.max(sel, 0)), r = (tr || el).getBoundingClientRect();
          openMenu(r.left + 40, r.top + r.height, sel, selCol);
          return;
        }
        default: return;
      }
      e.preventDefault();
      if (i !== sel && i >= 0 && i < n) setSel(i);
    });
    // ---------- 1.2.0 卡片：點一下開明細；長按（電腦按右鍵）有複製選單 ----------
    function cardMenu(x, y, i) {
      if (i < 0 || i >= data.rows.length) return;
      sel = i; selCol = -1;
      const R = data.rows[i];
      const items = [];
      const kv = tpl.key ? String(tpl.key({ k: R.k, rows: [{ i, c: filled(i), r: R }] }) || '').trim() : '';
      if (kv) items.push([`複製「${copyPreview(kv, 20)}」`, () => copyValue(kv)]);
      items.push(['複製這一筆', copyRecord]);
      if (o.onOpen && R.k && !R.sub) items.push([o.openLabel || '看明細', () => o.onOpen(R, i)]);
      items.push(null, ['複製整張表（含標題）', copyAll]);
      menu(x, y, items);
    }
    const cardAt = e => { const c = e.target.closest('.mc'); return c && gc.contains(c) ? +c.dataset.i : -1; };
    let cTimer = 0, cLong = false, cPt = null;
    gc.addEventListener('touchstart', e => {
      const i = cardAt(e);
      if (i < 0) return;
      cLong = false;
      const t = e.touches[0];
      cPt = { x: t.clientX, y: t.clientY };
      clearTimeout(cTimer);
      cTimer = setTimeout(() => { cLong = true; cardMenu(cPt.x, cPt.y, i); }, 520);
    }, { passive: true });
    gc.addEventListener('touchmove', e => {
      const t = e.touches[0];
      if (cPt && Math.hypot(t.clientX - cPt.x, t.clientY - cPt.y) > 10) clearTimeout(cTimer);
    }, { passive: true });
    gc.addEventListener('touchend', e => { clearTimeout(cTimer); if (cLong) e.preventDefault(); });
    gc.addEventListener('click', e => {
      if (cLong) { cLong = false; return; }
      const i = cardAt(e);
      if (i < 0) return;
      const R = data.rows[i];
      sel = i;
      if (o.onOpen && R.k && !R.sub) o.onOpen(R, i);
    });
    gc.addEventListener('keydown', e => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const i = cardAt(e);
      if (i >= 0 && o.onOpen && data.rows[i].k) { e.preventDefault(); o.onOpen(data.rows[i], i); }
    });
    gc.addEventListener('contextmenu', e => {
      e.preventDefault();
      if (cLong) return;
      const i = cardAt(e);
      if (i >= 0) cardMenu(e.clientX, e.clientY, i);
    });
    return { el, set, copyAll, rows: () => data.rows, focus() { el.focus({ preventScroll: true }); } };
  }
  return { grid, menu, closeMenu, copyPreview, plainNumber };
})();
