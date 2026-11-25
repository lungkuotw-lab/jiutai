'use strict';
// 表格（和網頁版、倉庫工具一樣的表格內容）：點一格選起來；Ctrl+C 複製這一格、Ctrl+Shift+C 這一筆；按右鍵（手機長按）
// 有「複製「這一格」」「複製數字」「複製這一筆」「複製整張表（含標題）」；雙擊、Enter（手機點一下）開明細。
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

  // grid(host, {onOpen, free, name}) → {set(data), el, copyAll}
  function grid(host, o) {
    o = o || {};
    const el = document.createElement('div');
    el.className = 'grid' + (o.free ? ' free' : '');
    el.tabIndex = 0;
    if (o.name) el.dataset.name = o.name;
    el.innerHTML = '<div class="gs"><table><colgroup></colgroup><thead><tr></tr></thead><tbody></tbody></table><div class="ge" hidden></div></div>';
    host.appendChild(el);
    const sc = el.querySelector('.gs'), tbl = el.querySelector('table'), cg = el.querySelector('colgroup'), thr = el.querySelector('thead tr'),
      tb = el.querySelector('tbody'), ge = el.querySelector('.ge');
    let data = { cols: [], rows: [], empty: '', day: [], rec: [] }, sel = -1, selCol = -1;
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

    function render() {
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
      data = { cols: d.cols || [], rows: d.rows || [], empty: d.empty || '', day: d.day || [], rec: d.rec || [] };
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
    return { el, set, copyAll, rows: () => data.rows, focus() { el.focus({ preventScroll: true }); } };
  }
  return { grid, menu, closeMenu, copyPreview, plainNumber };
})();
