'use strict';
// 查詢網頁的「庫存分析」：預警、依規格（可接單）、依客戶／交期、缺口、變化，和倉庫工具的庫存分析分頁同一份程式算的。
// 搜尋、篩選、勾選出貨組 LINE 訊息、複製 LINE 文字、匯出 Excel 都和網頁版一樣。
(() => {
  const { esc, call, xlsx, go, setParams, sheet, toast, copyLine, copyText, debounce, S } = GCQ;
  const LV = { 0: 'b-red', 1: 'b-amber', 2: 'b-blue', 3: 'b-gray', 4: 'b-purple', '-1': 'b-green', '-2': 'b-gray' };
  const TABTONE = { 1: 'b-red', 2: 'b-amber', 3: 'b-blue', 4: 'b-purple' };
  const RIGHT = { ok: 'c-g', short: 'c-r', zero: 'c-s', none: 'c-m' };
  const TAG = { short: 'b-red', ok: 'b-green', amber: 'b-amber' };
  let ui = null;

  function safe(fn) { try { return fn(); } catch (e) { toast(e.message, { err: true }); return null; } }
  function cellHTML(c) {
    const t = (c.t || []).map(x => `<div class="${c.c ? 'c-' + c.c : ''}">${esc(x)}</div>`).join('');
    const s = (c.sub || []).map(x => `<div class="sub ${c.sc ? 'c-' + c.sc : 't2'}">${esc(x)}</div>`).join('');
    return t + s;
  }
  function head(w) {
    const h = w.head || {};
    const chips = (h.chips || []).map(c => `<span class="pill ${c.lv === 'ok' ? '' : ''}"><span class="dot ${c.lv === 'ok' ? 'ok' : c.lv === 'warn' ? 'warn' : 'bad'}"></span>${esc(c.text)}</span>`).join('');
    const sk = (h.skipped || []).length;
    return `<div class="pills kchead">${chips}<span class="pill">${esc(h.info || '')}</span>${sk ? `<button type="button" class="pill lnkpill" data-a="skipped">沒納入 ${sk} 筆 ›</button>` : ''}</div>`;
  }
  function tabsHTML(w) {
    return '<div class="ktabs" role="tablist">' + (w.tabs || []).map(t => `<button type="button" role="tab" data-tab="${t.key}" class="${w.tab === t.key ? 'on' : ''}">${esc(t.label)}${t.n ? `<span class="badge ${TABTONE[t.tone] || 'b-gray'}">${esc(t.n)}</span>` : ''}</button>`).join('') + '</div>';
  }

  // ---------- 預警 ----------
  function alertsHTML(w) {
    const a = w.alerts;
    if (!a) return '<div class="empty">沒有預警的資料。</div>';
    let h = `<div class="kinfo"><b>${esc(a.title)}</b>　<span class="t2">${esc(a.info)}</span></div>`;
    h += '<div class="pills">' + (a.chips || []).map(c => `<span class="pill"><span class="badge ${LV[c.lv] || 'b-gray'}">${c.n}</span>${esc(c.text.replace(/ \d+$/, ''))}</span>`).join('') + '</div>';
    if (a.none) h += `<div class="card pad" style="margin-bottom:10px">${esc(a.none)}</div>`;
    if ((a.items || []).length) {
      h += `<div class="card ktable"><table><thead><tr><th style="width:96px">狀況</th><th>規格</th><th class="ar">目前庫存</th><th class="ac">首筆不足日</th><th class="ar">需補</th><th class="ac">最晚提需求日</th><th>已提需求</th></tr></thead><tbody>`;
      for (const it of a.items) {
        const c = it.cells || [];
        h += `<tr data-spec="${esc(it.spec)}" class="click"><td><span class="badge ${LV[it.lv] || 'b-gray'}">${esc(it.label)}</span></td><td class="spec">${cellHTML(c[0] || {})}</td><td class="ar">${cellHTML(c[1] || {})}</td><td class="ac">${cellHTML(c[2] || {})}</td><td class="ar">${cellHTML(c[3] || {})}</td><td class="ac">${cellHTML(c[4] || {})}</td><td>${cellHTML(c[5] || {})}</td></tr>`;
      }
      h += '</tbody></table></div>';
    }
    if (a.later) h += `<p class="t2 small">另外 ${a.later} 個規格還有時間提需求（到時候會出現在這裡）。</p>`;
    if (a.beyond) h += `<p class="c-a small">${esc(a.beyond)}</p>`;
    h += `<p class="t3 small">${esc(a.desc || '')}</p><p class="small t2">${esc(w.overview || '')}</p>`;
    if (a.text) h += `<div class="btnrow"><button type="button" class="btn line" data-a="alertCopy">${GCQ.ICO.cpy}複製預警（LINE）</button></div>`;
    return h;
  }

  // ---------- 依規格／依客戶／交期 ----------
  function filterHTML(w) {
    const f = w.filter || {};
    const sales = ['<option value="">全部業務</option>'].concat((w.salesOpts || []).map(s => `<option${s === f.sales ? ' selected' : ''}>${esc(s)}</option>`));
    let h = `<div class="tools kfilter"><label class="search">${GCQ.ICO.sr}<input class="inp kq" type="search" placeholder="搜尋規格，例如 6 15 或 #4；也可以打客戶、訂單、工程" value="${esc(f.q || '')}" autocomplete="off" spellcheck="false" enterkeyhint="search"></label>`;
    h += `<label class="chk"><input type="checkbox" class="ksh"${f.short ? ' checked' : ''}>只看不足</label><label class="chk"><input type="checkbox" class="kun"${f.unconf ? ' checked' : ''}>只看待確認</label>`;
    if (w.holdN || f.manual) h += `<label class="chk"><input type="checkbox" class="kma"${f.manual ? ' checked' : ''}>只看手動備妥（${w.holdN || 0}）</label>`;
    h += `<select class="sel ksa" aria-label="業務">${sales.join('')}</select>`;
    if (f.active) h += '<button type="button" class="btn sm" data-a="clear">清除篩選</button>';
    if (w.tab === 'cust') {
      h += `<span class="seg"><button type="button" data-g="" class="${w.custGroup !== 'date' ? 'on' : ''}">依客戶</button><button type="button" data-g="date" class="${w.custGroup === 'date' ? 'on' : ''}">依交期</button></span>`;
      // 1.1.0 組裡的排序（只在這支手機上；預設和倉庫電腦設的一樣）
      h += `<select class="sel kso" aria-label="排序">${(w.sorts || []).map(o => `<option value="${esc(o.k)}"${o.k === (w.sort || '') ? ' selected' : ''}>排序：${esc(o.t)}</option>`).join('')}</select>`;
    }
    h += '</div>';
    return h;
  }
  const READY = { ok: 'b-green', short: 'b-red', hold: 'b-gray' };
  function rowHTML(r, cols, kind) {
    const cells = cols.map((c, i) => {
      let cls = ['al', 'ac', 'ar'][c.a] || 'al';
      if (c.k === 'date' && r.past) cls += ' c-r'; else if (c.k === 'date' && r.nod) cls += ' c-m';
      if (c.k === 'gap' && r.gap) cls += ' c-r b';
      if (c.k === 'after' && r.zero) cls += ' c-s';
      if (c.k === 'status') cls += r.tone === 'short' ? ' c-r b' : r.tone === 'hold' ? ' c-m b' : ' c-g';
      const full = r.f && r.f[i] ? ` title="${esc(r.f[i])}"` : '';
      let v = esc(r.c[i] || '');
      if (c.k === 'ready') v = `<span class="badge ${READY[r.rt] || 'b-gray'}${r.h ? ' man' : ''}">${v}</span>`; // 1.1.0 備妥（倉庫電腦設的；這裡只能看）
      if (c.k === 'order' && r.unc) v += ' <span class="badge b-amber">待確認</span>';
      return `<td class="${cls}"${full}>${v}</td>`;
    }).join('');
    const chk = ui.line ? `<td class="ck"><input type="checkbox" data-i="${r.i}"${ui.sel.has(r.i) ? ' checked' : ''} aria-label="勾選這筆"></td>` : '';
    return `<tr data-i="${r.i}" data-spec="${esc(r.spec)}" class="${r.ins ? 'ins' : ''}">${chk}${cells}</tr>`;
  }
  function listHTML(w) {
    const L = w.list;
    if (!L) return '';
    let h = filterHTML(w) + `<p class="small t2 ksum">${esc(L.summary.replace('；「備妥」點一下可以切換', ''))}</p>`;
    if (L.holdSum) h += `<p class="small c-a">${esc(L.holdSum)}（倉庫電腦設的）</p>`;
    if (!L.groups.length) return h + `<div class="card pad">${esc(L.empty)}</div>`;
    const many = L.groups.length > 8 && !(w.filter && w.filter.active);
    h += `<div class="kgroups">`;
    for (const g of L.groups) {
      const open = ui.open.has(g.key) || (!many && !ui.closed.has(g.key)) || ui.allOpen;
      const pill = g.pill ? `<span class="badge ${LV[g.lv] || 'b-gray'}">${esc(g.pill)}</span>` : '';
      const tags = (g.tags || []).map(t => `<span class="badge ${TAG[t.tone] || 'b-gray'}">${esc(t.text)}</span>`).join(' ');
      h += `<section class="card kg${open ? ' open' : ''}${g.over ? ' over' : ''}" data-key="${esc(g.key)}"><button type="button" class="kgh" aria-expanded="${open}">
        <span class="arw">${open ? '▾' : '▸'}</span><span class="kt"><b>${esc(g.title)}</b> ${pill} ${tags}</span>${g.right ? `<span class="kr ${RIGHT[g.tone] || ''}">${esc(g.right)}</span>` : ''}
        <span class="ks t2">${esc(g.sum)}</span></button>`;
      if (open) {
        if ((g.info || []).length || g.copy) {
          h += '<div class="kinfo2">' + (g.info || []).map(l => `<div class="${l.tone === 'red' || l.tone === 'short' ? 'c-r' : l.tone === 'amber' ? 'c-a' : l.tone === 'green' ? 'c-g' : ''}"><span class="t2">${esc(l.label)}</span>　${esc(l.text)}</div>`).join('');
          if (g.copy) h += `<button type="button" class="btn sm line" data-copy="${esc(g.key)}">${GCQ.ICO.cpy}複製可接單（LINE）</button>`;
          h += '</div>';
        }
        if (g.rows.length) {
          h += `<div class="ktw"><table class="krows"><thead><tr>${ui.line ? '<th class="ck"></th>' : ''}${L.cols.map(c => `<th class="${['al', 'ac', 'ar'][c.a]}">${esc(c.t)}</th>`).join('')}</tr></thead><tbody>${g.rows.map(r => rowHTML(r, L.cols, L.kind)).join('')}</tbody></table></div>`;
        } else if (g.all === 0) h += '<p class="small t2" style="padding:0 14px 10px">這個規格沒有未交訂單。</p>';
      }
      h += '</section>';
    }
    h += '</div>';
    if (many) h += `<p class="small"><button type="button" class="lnk" data-a="openAll">${ui.allOpen ? '全部收起來' : '全部展開'}</button></p>`;
    return h;
  }

  // ---------- 缺口 ----------
  function shortHTML(w) {
    const s = w.short || {};
    if (s.none) return `<div class="card pad">${esc(s.none)}</div>`;
    let h = `<div class="kinfo"><b>${esc(s.title)}</b>　<span class="t2">${esc(s.info)}</span></div>`;
    if (s.unconfirmed) h += '<p class="c-a small">不夠扣的訂單裡有「待確認」的單，確認後缺口可能會變。</p>';
    h += `<div class="card ktable"><table><thead><tr><th>規格</th><th class="ar">合計缺</th><th class="ac">開始不足</th><th>不夠扣的訂單</th></tr></thead><tbody>`;
    for (const r of s.rows || []) {
      h += `<tr data-spec="${esc(r.spec)}" class="click"><td class="spec"><b>${esc(r.spec)}</b>${(r.sub || []).map(x => `<div class="sub t2">${esc(x)}</div>`).join('')}</td><td class="ar c-r b">${esc(r.total)}</td><td class="ac">${esc(r.when)}</td><td>${(r.orders || []).map(o => `<div>${esc(o)}</div>`).join('')}</td></tr>`;
    }
    h += '</tbody></table></div>';
    if (s.message) h += `<h3 class="h2" style="margin:14px 0 6px">要貼到 LINE 的內容</h3><textarea class="memo" readonly spellcheck="false">${esc(s.message)}</textarea><div class="btnrow"><button type="button" class="btn line" data-a="shortCopy">${GCQ.ICO.cpy}複製到 LINE</button></div>`;
    return h;
  }

  // ---------- 變化 ----------
  function diffHTML(w) {
    const d = w.diff || {};
    if (d.err) return `<div class="card pad c-r">${esc(d.err)}</div>`;
    if (d.first) return `<div class="card pad">${esc(d.first)}</div>`;
    let h = `<p class="small t2">${esc(d.base || '')}</p>`;
    if (d.exclude) h += `<p class="small c-a">${esc(d.exclude)}</p>`;
    h += '<div class="pills">' + (d.chips || []).map(c => `<span class="pill${c.kind === 'bad' ? ' c-r' : c.kind === 'good' ? ' c-g' : ''}">${esc(c.text)}</span>`).join('') + '</div>';
    if (d.none) return h + `<div class="card pad">${esc(d.none)}</div>`;
    for (const s of d.sections || []) {
      const open = ui.dopen.has(s.key) ? ui.dopen.get(s.key) : s.open;
      h += `<section class="card kg${open ? ' open' : ''}" data-dkey="${esc(s.key)}"><button type="button" class="kgh dgh"><span class="arw">${open ? '▾' : '▸'}</span><span class="kt"><b>${esc(s.title)}</b> <span class="badge b-gray">${s.n}</span></span></button>`;
      if (open) h += `<div class="ktw"><table class="krows"><thead><tr>${s.head.map((x, i) => `<th style="width:${s.pct[i]}%">${esc(x)}</th>`).join('')}</tr></thead><tbody>${s.rows.map(r => `<tr>${r.map(x => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
      h += '</section>';
    }
    if (d.text) h += `<div class="btnrow"><button type="button" class="btn line" data-a="diffCopy">${GCQ.ICO.cpy}複製變化摘要（LINE）</button></div>`;
    return h;
  }

  // ---------- 勾選出貨 → LINE 訊息 ----------
  function lineBar() {
    let bar = document.querySelector('.linebar');
    if (!ui.line) { if (bar) bar.remove(); return; }
    if (!bar) {
      bar = document.createElement('div');
      bar.className = 'linebar';
      document.body.appendChild(bar);
      bar.addEventListener('click', e => {
        const b = e.target.closest('[data-l]');
        if (!b) return;
        if (b.dataset.l === 'make') lineDialog();
        if (b.dataset.l === 'off') { ui.line = false; ui.sel.clear(); paint(); }
        if (b.dataset.l === 'none') { ui.sel.clear(); paint(); }
      });
    }
    bar.innerHTML = `<span>已勾選 <b>${ui.sel.size}</b> 筆</span><button type="button" class="btn pri sm" data-l="make"${ui.sel.size ? '' : ' disabled'}>組 LINE 訊息</button><button type="button" class="btn sm" data-l="none">全部取消勾選</button><button type="button" class="btn sm" data-l="off">關閉勾選</button>`;
  }
  function lineDialog() {
    const r = safe(() => call('kcLineGroups', { sel: [...ui.sel] }));
    if (!r) return;
    const sh = sheet({ title: '請確認本次出貨數量' });
    const b = sh.body;
    let h = '<p class="small t2">每一筆預設是未交數量，這次只載一部分就改成這次的數量；按「產生訊息」，再複製貼到 LINE。</p>';
    for (const g of r.groups) {
      h += `<section class="card pad" style="margin-bottom:10px"><div><b>${esc(g.cust)}</b>　<span class="t2">${esc(g.proj)}</span>${g.pending ? ' <span class="badge b-amber">有待確認的訂單</span>' : ''}</div>`;
      for (const it of g.items) h += `<label class="lrow"><span class="ls">${esc(it.spec)}</span><input class="inp lq" inputmode="decimal" data-i="${it.i}" value="${esc(it.demand)}"><span class="t2">${esc(it.unit)}（未交 ${esc(it.demand)}）</span></label>`;
      h += '</section>';
    }
    h += `<div class="btnrow"><button type="button" class="btn pri" data-l="build">產生訊息</button></div><p class="c-r small lbad" hidden></p><textarea class="memo lmemo" spellcheck="false" hidden></textarea><div class="btnrow lcp" hidden><button type="button" class="btn line" data-l="copy">${GCQ.ICO.cpy}複製訊息</button></div>`;
    b.innerHTML = h;
    b.addEventListener('click', async e => {
      const x = e.target.closest('[data-l]');
      if (!x) return;
      if (x.dataset.l === 'build') {
        const ins = [...b.querySelectorAll('.lq')];
        ins.forEach(i => i.classList.remove('bad'));
        const res = safe(() => call('kcLineBuild', { entries: ins.map(i => ({ i: +i.dataset.i, text: i.value })) }));
        if (!res) return;
        const bad = b.querySelector('.lbad');
        if (res.bad) { res.bad.forEach(n => ins[n] && ins[n].classList.add('bad')); bad.hidden = false; bad.textContent = res.block; return; }
        bad.hidden = true;
        const m = b.querySelector('.lmemo');
        m.hidden = false; m.value = res.text;
        b.querySelector('.lcp').hidden = false;
        m.scrollIntoView({ block: 'nearest' });
      } else if (x.dataset.l === 'copy') {
        copyLine(b.querySelector('.lmemo').value, ' LINE 訊息');
      }
    });
  }

  // ---------- 畫面 ----------
  let root = null, ws = null;
  function paint() {
    if (!root || !ws) return;
    const w = ws;
    GCQ.setBadge((w.tabs || []).filter(t => t.key === 'alert').map(t => +t.n || 0)[0] || 0);
    let h = head(w) + `<div class="kbar">${tabsHTML(w)}<span class="grow"></span>`;
    if (w.tab === 'spec' || w.tab === 'cust') h += `<button type="button" class="btn sm${ui.line ? ' pri' : ' line'}" data-a="line">${ui.line ? '關閉 LINE 勾選' : '勾選出貨 → LINE'}</button>`;
    if (w.tab === 'spec' || w.tab === 'cust') h += `<button type="button" class="btn sm" data-a="export">${GCQ.ICO.xls}匯出 Excel（${esc(w.exportWhat || '')}）</button>`;
    h += '</div><div class="kbody">';
    switch (w.tab) {
      case 'alert': h += alertsHTML(w); break;
      case 'spec': case 'cust': h += listHTML(w); break;
      case 'short': h += shortHTML(w); break;
      case 'diff': h += diffHTML(w); break;
    }
    h += '</div>';
    const keepQ = root.querySelector('.kq') === document.activeElement;
    root.innerHTML = h;
    if (keepQ) { const q = root.querySelector('.kq'); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }
    lineBar();
    if (ui.scrollTo) {
      const el = root.querySelector(`[data-key="${CSS.escape(ui.scrollTo)}"]`);
      ui.scrollTo = '';
      if (el) setTimeout(() => el.scrollIntoView({ block: 'start', behavior: 'smooth' }), 30);
    }
  }
  function apply(args) {
    const w = safe(() => call('kc', args || {}));
    if (!w) return;
    if (w.none) { root.innerHTML = `<div class="card msgpage"><h2>沒有庫存分析</h2><p>${esc(w.none)}</p></div>`; return; }
    ws = w;
    if (w.openSpec) { ui.open.add(w.openSpec); ui.scrollTo = w.openSpec; }
    const f = w.filter || {};
    setParams({ t: w.tab === 'alert' ? '' : w.tab, q: f.q || '', sh: f.short, un: f.unconf, sa: f.sales || '', g: w.custGroup === 'date' ? 'date' : '' });
    paint();
  }
  function filterNow() {
    const q = root.querySelector('.kq');
    apply({ op: 'filter', q: q ? q.value : '', short: !!(root.querySelector('.ksh') || {}).checked, unconf: !!(root.querySelector('.kun') || {}).checked, sales: (root.querySelector('.ksa') || {}).value || '', manual: !!(root.querySelector('.kma') || {}).checked });
  }
  const filterSoon = debounce(filterNow, 260);

  GCQ.view('kc', {
    render(el, params) {
      root = el;
      const old = document.querySelector('.linebar');
      if (old) old.remove();
      ui = { open: new Set(), closed: new Set(), allOpen: false, line: false, sel: new Set(), dopen: new Map(), scrollTo: '' };
      if (!S.info.kc) { el.innerHTML = `<div class="card msgpage"><h2>沒有庫存分析</h2><p>${esc(S.info.kcNote || '')}</p></div>`; return; }
      // 網址帶的分頁、篩選、交期、規格
      safe(() => call('kc', { op: 'group', group: params.g === 'date' ? 'date' : '' }));
      safe(() => call('kc', { op: 'filter', q: params.q || '', short: params.sh === '1', unconf: params.un === '1', sales: params.sa || '' }));
      if (params.spec) apply({ op: 'gotoSpec', spec: params.spec });
      else apply({ op: 'tab', tab: params.t || 'alert' });
      el.addEventListener('click', e => {
        const t = e.target.closest('[data-tab]');
        if (t) { ui.line = false; ui.sel.clear(); apply({ op: 'tab', tab: t.dataset.tab }); return; }
        const g = e.target.closest('.seg [data-g]');
        if (g) { apply({ op: 'group', group: g.dataset.g }); return; }
        const cp = e.target.closest('[data-copy]');
        if (cp) {
          const grp = ((ws.list || {}).groups || []).find(x => x.key === cp.dataset.copy);
          if (grp) copyLine(grp.copy, '可接單');
          return;
        }
        const a = e.target.closest('[data-a]');
        if (a) {
          switch (a.dataset.a) {
            case 'clear': apply({ op: 'clear' }); return;
            case 'alertCopy': copyLine(ws.alerts && ws.alerts.text, '預警'); return;
            case 'shortCopy': copyLine(ws.short && ws.short.message, '缺口'); return;
            case 'diffCopy': copyLine(ws.diff && ws.diff.text, '變化摘要'); return;
            case 'export': xlsx({ what: 'kc' }); return;
            case 'openAll': ui.allOpen = !ui.allOpen; if (!ui.allOpen) { ui.open.clear(); } paint(); return;
            case 'line': ui.line = !ui.line; if (!ui.line) ui.sel.clear(); paint(); if (ui.line) toast('在訂單前面打勾，再按下面的「組 LINE 訊息」。'); return;
            case 'skipped': {
              const sk = (ws.head || {}).skipped || [];
              const sh = sheet({ title: '沒納入分析的 ' + sk.length + ' 筆' });
              sh.body.innerHTML = '<div class="card ktable"><table><thead><tr><th>客戶</th><th>訂單</th><th>規格</th><th>原因</th></tr></thead><tbody>' + sk.map(r => `<tr>${r.map(x => `<td>${esc(x)}</td>`).join('')}</tr>`).join('') + '</tbody></table></div>';
              return;
            }
          }
        }
        const gh = e.target.closest('.kgh');
        if (gh) {
          const sec = gh.closest('[data-key],[data-dkey]');
          if (sec.dataset.dkey) { const k = sec.dataset.dkey; ui.dopen.set(k, !sec.classList.contains('open')); paint(); return; }
          const k = sec.dataset.key;
          if (sec.classList.contains('open')) { ui.open.delete(k); ui.closed.add(k); } else { ui.open.add(k); ui.closed.delete(k); }
          paint();
          return;
        }
        const ck = e.target.closest('input[type=checkbox][data-i]');
        if (ck) { const i = +ck.dataset.i; if (ck.checked) ui.sel.add(i); else ui.sel.delete(i); lineBar(); return; }
        const tr = e.target.closest('tr[data-spec]');
        if (tr && !ui.line) {
          if (ws.tab === 'alert' || ws.tab === 'short' || ws.tab === 'cust') apply({ op: 'gotoSpec', spec: tr.dataset.spec });
        }
      });
      el.addEventListener('input', e => { if (e.target.classList.contains('kq')) filterSoon(); });
      el.addEventListener('change', e => {
        if (e.target.matches('.ksh,.kun,.ksa,.kma')) filterNow();
        if (e.target.matches('.kso')) apply({ op: 'sort', sort: e.target.value, desc: false });
      });
      el.addEventListener('keydown', e => { if (e.target.classList.contains('kq') && e.key === 'Escape' && e.target.value) { e.target.value = ''; filterNow(); } });
      el.addEventListener('contextmenu', e => {
        const tr = e.target.closest('tr[data-i]');
        if (!tr) return;
        e.preventDefault();
        const cells = [...tr.querySelectorAll('td:not(.ck)')].map(td => (td.getAttribute('title') || td.textContent).trim());
        const r = findRow(+tr.dataset.i);
        const items = [['複製這一列', async () => { if (await copyText(cells.join('\t'))) toast('已複製這一列。'); }]];
        if (r) items.push(['複製完整訂單號', async () => { if (await copyText(r.order)) toast('已複製「' + r.order + '」。'); }]);
        items.push(['看這個規格的可接單', () => apply({ op: 'gotoSpec', spec: tr.dataset.spec })]);
        GCQ.grid.menu(e.clientX, e.clientY, items);
      });
    }
  });
  function findRow(i) {
    for (const g of ((ws && ws.list) || {}).groups || []) for (const r of g.rows) if (r.i === i) {
      const cols = ws.list.cols; const k = cols.findIndex(c => c.k === 'order');
      return { order: k >= 0 ? r.c[k] : '' };
    }
    return null;
  }
})();
