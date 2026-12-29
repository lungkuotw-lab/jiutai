'use strict';
// 查詢網頁的「庫存分析」：預警、依規格（可接單）、依客戶／交期、缺口、變化，和倉庫工具的庫存分析分頁同一份程式算的。
// 搜尋、篩選、勾選出貨組 LINE 訊息、複製 LINE 文字、匯出 Excel 都和網頁版一樣。
// 1.2.0 手機（寬度 760 以下）改成卡片（下面「手機：卡片」那一段）；電腦的畫面不變。
// 1.3.0（倉庫工具 1.15.0）：收貨人一、二——訂單詳細（電腦：表格右鍵；手機：點訂單卡片）、取貨看板、「欄位」選單（記在這台）、
// 狀態旁的紅框（匯款後出貨）和同車／疑似重複（同一天、收貨人和備註幾乎一樣的訂單），都是引擎算好的（kcOrder、kcPickup）。
// 收貨人、備註改過（倉庫電腦比對每次匯出的檔）：變化分頁最上面、狀態旁「改過」、訂單詳細「最近改過」（改的字標出來＋重點），
// 還沒看過的在最上面一直留著，按「知道了」才收（記在這台裝置）。
// 1.6.0（倉庫工具 1.18.0）：Mac 風多「新的」（預設）：今天要處理、依規格（併進預警）、依客戶、缺口、變化，左邊清單、右邊詳細；
// 手機是清單 → 點進去 → 返回。「舊的」就是 1.5.1 的卡片；原本的版面不動。
(() => {
  const { esc, call, xlsx, go, setParams, sheet, toast, copyLine, copyText, debounce, S } = GCQ;
  // 1.12.0 顏色和倉庫工具、網頁版同一張表：來不及紅、今天要提橘、近期要提黃（以前是藍的）、還有時間綠、已提需求藍、變化紫、只是總數灰
  const LV = { 0: 'b-red', 1: 'b-orange', 2: 'b-yellow', 3: 'b-green', 4: 'b-blue', '-1': 'b-green', '-2': 'b-gray' };
  const TABTONE = { 0: 'b-count', 1: 'b-red', 2: 'b-orange', 3: 'b-yellow', 4: 'b-purple' };
  const RIGHT = { ok: 'c-g', short: 'c-r', zero: 'c-s', none: 'c-m' };
  const TAG = { short: 'b-red', ok: 'b-green', amber: 'b-amber' };
  let ui = null;
  // 1.15.0（12/01）方案二：訂單抬頭的六格圖示（付款、載貨、收貨人、備註、改過、同車；倉庫工具、網頁版、查詢網頁、手機同一套）
  const SV = (body, label) => `<svg viewBox="0 0 20 20" class="bi" role="img" aria-label="${label}">${body}</svg>`;
  const NOTE = c => `<path d="M4 2.5h8.5l3.5 3.5v11.5H4z" fill="#fff" stroke="${c}" stroke-width="1.6" stroke-linejoin="round"/><path d="M7 8.5h6M7 11.5h6M7 14.5h4" stroke="${c}" stroke-width="1.5" stroke-linecap="round"/>`;
  const IC = {
    pay: {
      red: SV('<rect x="1.5" y="5" width="17" height="10" rx="2" fill="#C8242A"/><circle cx="10" cy="10" r="2.7" fill="none" stroke="#fff" stroke-width="1.6"/>', '付款：匯款後出貨'),
      green: SV('<rect x="1.5" y="5" width="17" height="10" rx="2" fill="#1F7A45"/><path d="M6.6 10.1l2.3 2.3 4.5-4.7" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>', '付款：已匯款'),
      amber: SV('<rect x="2" y="5.5" width="16" height="9" rx="2" fill="#FFF4E0" stroke="#9A5B00" stroke-width="1.5"/><circle cx="10" cy="10" r="2.5" fill="none" stroke="#9A5B00" stroke-width="1.5"/>', '付款：隨貨收款')
    },
    truck: {
      ok: SV('<path d="M1.5 5.5h10.5v8H1.5z" fill="#1F4E79"/><path d="M12 8h3.4l3 3.2v2.3H12z" fill="#1F4E79"/><circle cx="5.2" cy="14.6" r="2" fill="#fff" stroke="#1F4E79" stroke-width="1.5"/><circle cx="14.8" cy="14.6" r="2" fill="#fff" stroke="#1F4E79" stroke-width="1.5"/>', '載貨：有寫人或車牌'),
      wait: SV('<path d="M1.5 5.5h10.5v8H1.5zM12 8h3.4l3 3.2v2.3H12z" fill="#FFF4E0" stroke="#9A5B00" stroke-width="1.3" stroke-dasharray="2.2 1.6" stroke-linejoin="round"/><circle cx="5.2" cy="14.6" r="1.8" fill="#fff" stroke="#9A5B00" stroke-width="1.3"/><circle cx="14.8" cy="14.6" r="1.8" fill="#fff" stroke="#9A5B00" stroke-width="1.3"/><text x="6.8" y="12" font-size="7" font-weight="700" fill="#9A5B00" text-anchor="middle" font-family="Arial, sans-serif">?</text>', '載貨：車還沒定')
    },
    person: {
      1: SV('<circle cx="9" cy="6.3" r="3.1" fill="none" stroke="#5B6470" stroke-width="1.6"/><path d="M3 17c.7-3.4 3.1-5.2 6-5.2s5.3 1.8 6 5.2" fill="none" stroke="#5B6470" stroke-width="1.6" stroke-linecap="round"/>', '收貨人'),
      2: SV('<circle cx="8" cy="6.3" r="3.1" fill="none" stroke="#5B6470" stroke-width="1.6"/><path d="M2.4 17c.7-3.4 3-5.2 5.6-5.2 1.3 0 2.5.4 3.4 1.2" fill="none" stroke="#5B6470" stroke-width="1.6" stroke-linecap="round"/><circle cx="15" cy="14.5" r="4.3" fill="#1F4E79"/><rect x="13.6" y="11.9" width="2.8" height="5.2" rx="0.8" fill="#fff"/>', '收貨人（有電話）')
    },
    note: { red: SV(NOTE('#C8242A'), '備註：要先確認'), amber: SV(NOTE('#9A5B00'), '備註：出貨注意'), blue: SV(NOTE('#1E5A8A'), '備註：提醒') },
    chg: SV('<path d="M3.5 16.5l1-4.2 8.6-8.6 3.2 3.2-8.6 8.6z" fill="#FFF4E0" stroke="#9A5B00" stroke-width="1.6" stroke-linejoin="round"/><path d="M11.4 5.4l3.2 3.2" stroke="#9A5B00" stroke-width="1.6"/>', '3 天內改過'),
    mate: {
      blue: SV('<rect x="1.8" y="6.8" width="9" height="6.4" rx="3.2" fill="none" stroke="#1E5A8A" stroke-width="1.7"/><rect x="9.2" y="6.8" width="9" height="6.4" rx="3.2" fill="none" stroke="#1E5A8A" stroke-width="1.7"/>', '同車'),
      amber: SV('<path d="M10 2.8l8 14.2H2z" fill="#FFF4E0" stroke="#9A5B00" stroke-width="1.6" stroke-linejoin="round"/><path d="M10 8v4.2" stroke="#9A5B00" stroke-width="1.8" stroke-linecap="round"/><circle cx="10" cy="14.6" r="1.05" fill="#9A5B00"/>', '疑似重複')
    }
  };
  const tipOf = b => (b.tip || []).map(t => t.k + '　' + t.t).join('\n');
  // 六格固定位置（沒有的那格留空，眼睛好找）
  function stripHTML(b) {
    const slot = x => `<span class="slot">${x || ''}</span>`;
    const ics = [b.pay && IC.pay[b.pay], b.truck && IC.truck[b.truck], b.person && IC.person[b.person], b.note && IC.note[b.note], b.chg && IC.chg, b.mate && IC.mate[b.mtone || 'blue']];
    const empty = !ics.some(Boolean); // 六格都沒有（例如舊格式的檔）：框不顯示，位置留著
    return `<span class="bstrip${empty ? ' empty' : ''}" title="${esc(tipOf(b))}">` + ics.map(slot).join('') + '</span>';
  }
  function chipsHTML(b) {
    let h = '';
    if (b.pay) h += `<span class="bchip p-${esc(b.pay)}">${esc(b.payT)}</span>`;
    if (b.truck === 'wait') h += '<span class="bchip w">車還沒定</span>';
    if (b.mate) h += `<span class="bchip m-${esc(b.mtone || 'blue')}">${esc(b.mate)}</span>`;
    if (b.wh && !b.whOK) h += `<span class="bchip whk" title="訂單的庫別要確認（打開訂單詳細看別的倉的明細）">${esc(b.wh)}</span>`; // 1.7.0（倉庫工具 1.19.0）
    return h;
  }
  // 1.7.0（倉庫工具 1.19.0）訂單要確認：一句話、別的倉的明細（最多 5 筆）、費用。查詢網頁只能看（業務確認過了在倉庫電腦按）
  function whStateHTML(c) {
    if (c.ack) return `<div class="whs ok">✓ ${esc(c.ackT)}：${esc(c.t)}</div>`;
    if (c.ackx) return `<div class="whs">⚠ ${esc(c.t)}（業務確認過以後內容又改了）</div>`;
    return `<div class="whs">⚠ ${esc(c.t)}</div>`;
  }
  function whLinesHTML(c) {
    let h = '';
    const o = c.other || [];
    if (o.length) {
      h += `<div class="whh t2 small">${(c.why || []).includes('rev') ? '明細（都不在高成倉）' : '同一張單別的倉的明細（高成倉不用備）'}</div>`;
      h += o.slice(0, 5).map(l => `<span class="ln whl"><span class="whw">${esc(l.w)}</span> ${spWD(l.s || '')} <b>${esc(String(l.q))}</b> ${esc(l.u || '')}${l.d ? ` <span class="t2">預交 ${esc(l.d)}</span>` : ''}</span>`).join('');
      if (o.length > 5) h += `<span class="ln t2">……還有 ${o.length - 5} 筆</span>`;
    }
    if ((c.fees || []).length) h += `<div class="whf t2 small">費用：${c.fees.map(f => esc(f.n) + '（' + esc(f.note || '') + '）').join('、')}</div>`;
    return h;
  }
  // 客戶名稱帶客戶代號、統一編號（右鍵、手機長按：複製）
  const custAttr = hd => (hd && (hd.code || hd.tax) ? ` data-cc="${esc(hd.c || '')}" data-code="${esc(hd.code || '')}" data-tax="${esc(hd.tax || '')}"` : '');
  const pcHTML = r => (r.smp ? `<span class="ksmp" title="專案代號：${esc(r.pc)}（樣品列，記得備樣品）">${esc(r.pc || '樣品')}</span>` : r.pc ? `<span class="kpc" title="專案代號">${esc(r.pc)}</span>` : '');
  // 今天、下一個上班日要出但車還沒定（收貨人二只寫「載貨-」）
  // 1.6.1 新的「今天要處理」不提定車（使用者：定不定車不影響出貨；網頁版一樣）
  // 1.3.0 方案二：訂單抬頭（電腦的表格）
  function headRowHTML(r, n) {
    const hd = r.hd, b = hd.b || {};
    let h = `<span class="ono">${esc(hd.o)}</span>`;
    if (hd.unc) h += '<span class="badge b-amber">待確認</span>';
    if (hd.c) h += `<b class="ocu"${custAttr(hd)}>${esc(hd.c)}</b>`;
    if (hd.p) h += `<span class="opr t2"${hd.pf ? ` title="${esc(hd.pf)}"` : ''}>｜${esc(hd.p)}</span>`;
    if (b.pc) h += `<span class="kpc" title="專案代號（整張單都一樣）">${esc(b.pc)}</span>`;
    h += stripHTML(b) + chipsHTML(b);
    const who = [b.who ? `<b>${esc(b.who)}</b>` : '', ...(b.extra || []).map(esc)].filter(Boolean).join('　');
    if (who) h += `<span class="owho">${who}</span>`;
    h += `<span class="grow"></span>${hd.s ? `<span class="osa t2">業務 ${esc(hd.s)}</span>` : ''}`;
    const ex = (hd.ex || []).map(x => `<span class="ox"><span class="t3">${esc(x.t)}</span> ${esc(x.v)}</span>`).join('');
    return `<tr class="oh2" data-oi="${r.i}"><td colspan="${n}"><div class="ohl">${h}</div>${ex ? `<div class="oex">${ex}</div>` : ''}</td></tr>`;
  }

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
    return `<div class="pills kchead">${chips}<span class="pill"${h.whInfo ? ` title="${esc(h.whInfo)}"` : ''}>${esc(h.info || '')}</span>${sk ? `<button type="button" class="pill lnkpill" data-a="skipped">沒納入 ${sk} 筆 ›</button>` : ''}</div>`;
  }
  // 1.12.0 Mac 風的電腦：頁名旁邊一句「今天 08:00 的檔‧納入 21 筆」，兩個檔的細節滑過去看；別的畫面收掉
  function barStat(w) {
    const el = document.querySelector('#bar .bstat'), ln = w && w.head && w.head.line;
    if (!el) return false;
    const on = !!(ln && root && root.isConnected && !GCQ.phone() && GCQ.isMac() && newOn()); // 已經換到別頁：不要又寫上去
    el.hidden = !on;
    el.innerHTML = on ? `<span class="dot ${ln.lv === 'ok' ? 'ok' : ln.lv === 'warn' ? 'warn' : 'bad'}"></span><span class="t">${esc(ln.text)}</span>` : '';
    el.title = on ? ln.detail : '';
    return on;
  }
  // 1.12.0 搜尋框的提示放不下時寫短的，不要切掉一半
  const HINTS = ['搜尋規格，例如 6 15 或 #4；也可以打客戶、訂單、工程', '搜尋規格、客戶、訂單、工程', '搜尋規格、客戶、訂單', '搜尋規格、客戶', '搜尋'];
  let hintCv = null;
  function fitHint() {
    const q = root && root.querySelector('.kfilter .kq'); if (!q) return;
    const cs = getComputedStyle(q), room = q.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 2; if (!(room > 0)) return;
    hintCv = hintCv || document.createElement('canvas').getContext('2d'); hintCv.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const t = HINTS.find(x => hintCv.measureText(x).width <= room) || ''; if (q.placeholder !== t) q.placeholder = t;
  }
  window.addEventListener('resize', fitHint);
  function tabsHTML(w) {
    return '<div class="ktabs" role="tablist">' + visTabs(w).map(t => `<button type="button" role="tab" data-tab="${t.key}" class="${w.tab === t.key ? 'on' : ''}">${esc(t.label)}${t.n ? `<span class="badge ${TABTONE[t.tone] || 'b-gray'}">${esc(t.n)}</span>` : ''}</button>`).join('') + '</div>';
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
  // 1.2.1 電腦版的訂單表：短欄（日期、訂單、客戶、數量、重量、業務、備妥、狀態…）一行不斷字，工程最多兩行、規格在「*」斷行；
  // 每一組用同一份欄寬（上下對齊）。交期的逾期那一組，「逾期 N 天」從狀態移到客戶旁邊的紅色標籤（狀態只剩可出／缺 N）。
  // 複製這一列照舊：客戶、狀態的 title 是原本的字。
  const FLEX = { spec: ['cust'], cust: ['spec'], date: ['spec'] }; // 分剩下寬度的欄（1.3.0 方案二：依客戶、交期的工程在抬頭）
  const OVERDUE = /‧逾期 (\d+) 天$/;
  const spWD = t => esc(t).replace(/\*/g, '*<wbr>');
  const spLT = s => { const a = s.split('*'), n = a.length - 2; return a.length === 4 || a.length === 6 ? esc(a.slice(0, n).join('*') + '*') + '<wbr>' + esc(a.slice(n).join('*')) : spWD(s); }; // 1.12.0 左邊清單：放不下就在長寬前面折
  function rowHTML(r, cols, kind, g) {
    const si = cols.findIndex(c => c.k === 'status');
    // 逾期 N 天移到客戶旁邊：只有表格裡有客戶欄才這樣（1.3.0 方案二的客戶在抬頭：狀態照樣寫逾期 N 天）
    const od = kind === 'date' && g && g.over && si >= 0 && cols.some(c => c.k === 'cust') ? OVERDUE.exec(r.c[si] || '') : null;
    const cells = cols.map((c, i) => {
      let cls = ['al', 'ac', 'ar'][c.a] || 'al';
      if (c.k === 'date' && r.past) cls += ' c-r past'; else if (c.k === 'date' && r.nod) cls += ' c-m'; // 1.7.1 past：逾期的日期，收斂起琥珀
      if (c.k === 'gap' && r.gap) cls += ' c-r b';
      if (c.k === 'after' && r.zero) cls += ' c-s';
      if (c.k === 'status') cls += r.tone === 'short' ? ' c-r b' : r.tone === 'hold' ? ' c-m b sth' : ' c-g';
      const text = r.c[i] || '';
      let title = r.f && r.f[i] ? r.f[i] : '';
      let v = esc(text);
      if (c.k === 'proj') { v = `<div class="clamp2">${v}</div>`; title = title || text; }
      else if (c.k === 'spec') { v = spWD(text) + pcHTML(r); cls += ' spw'; } // 1.3.0 這一列的專案代號、樣品
      else if (c.k === 'order' || (c.k === 'cust' && kind === 'date')) {
        cls += ' wrapb'; // 字本身不斷；後面的標籤（待確認、逾期）位子不夠時排到下一行
        v = `<span class="on">${v}</span>`;
        if (c.k === 'cust') title = title || text;
      } else {
        cls += ' nw';
        if (c.k === 'cust' || c.k === 'sales' || c.k === 'status') title = title || text; // 這幾欄特別長時會「…」，滑鼠停著看全文
      }
      if (od && c.k === 'status') { v = esc(text.replace(OVERDUE, '')); title = text; }
      else if (c.k === 'status') v = v.replace(/‧([^‧<]+)/g, (m, t) => `<span class="${t.startsWith('逾期') ? 'c-late ' : ''}ln2"><i>‧</i>${t}</span>`); // 1.7.1 「可出‧逾期 5 天」：逾期收斂起琥珀；位子不夠時換到下一行（.tight.two）
      if (od && c.k === 'cust') v += ` <span class="badge b-red od">逾期 ${od[1]} 天</span>`;
      if (c.k === 'ready') v = `<span class="badge ${READY[r.rt] || 'b-gray'}${r.rt === 'hold' ? ' rh' : ''}${r.h ? ' man' : ''}">${v}</span>`; // 1.1.0 備妥（倉庫電腦設的；這裡只能看）；1.4.0 rh＝未備妥（收斂、高訊號是紅）
      if (c.k === 'order' && kind === 'spec') v += statusTags(r); // 1.3.0 紅框、同車（依客戶、交期的在訂單抬頭）；1.4.0 依規格的跟在訂單後面，狀態欄只放可出、缺 N、逾期 N 天
      if (XKEYS.has(c.k)) { v = `<div class="clamp2">${esc(text)}</div>`; title = text; cls = cls.replace(' nw', ''); } // 1.3.0 多顯示的欄位：最多兩行
      if (c.k === 'order' && r.unc) v += ' <span class="badge b-amber">待確認</span>';
      if (c.k === 'cust' && r.sl) v += `<span class="sl t2">${esc(r.sl)}</span>`; // 1.7.1 位子不夠：業務寫在客戶下面、重量寫在未交下面
      if (c.k === 'qty' && r.wl) v += `<span class="sl t2">${esc(r.wl)}</span>`;
      return `<td class="${cls}"${title ? ` title="${esc(title)}"` : ''}>${v}</td>`;
    }).join('');
    const chk = ui.line ? `<td class="ck"><input type="checkbox" data-i="${r.i}"${ui.sel.has(r.i) ? ' checked' : ''} aria-label="勾選這筆"></td>` : '';
    const hd = r.hd && kind !== 'spec' ? headRowHTML(r, cols.length + (ui.line ? 1 : 0)) : ''; // 1.3.0 方案二：一張訂單一列抬頭
    return hd + `<tr data-i="${r.i}" data-spec="${esc(r.spec)}" class="${r.ins ? 'ins' : ''}${r.hd ? ' first' : ''}">${chk}${cells}</tr>`;
  }
  // 欄寬：短欄量每一格的字有多寬（和畫面同一個字型），取最大的；規格也量（放得下就一行，不夠才在「*」斷行），
  // 工程分剩下的寬度（最多兩行）。所有組共用同一份，上下對齊。視窗太窄時表格在框裡左右捲，不把短欄擠成兩行。
  let measureCtx = null;
  function colPlan(L, boxW, tight, chips) { // 1.7.1 chips：訂單號那一欄至少放得下一個小標籤（新的 Mac 風；標籤排到下一行才不會被切掉）
    const flex = FLEX[L.kind] || [];
    if (!measureCtx) { try { measureCtx = document.createElement('canvas').getContext('2d'); } catch (e) { measureCtx = null; } }
    const fam = getComputedStyle(document.body).fontFamily;
    const tw = (t, px, bold) => {
      if (!measureCtx) return String(t || '').length * px; // 量不到就用字數估
      measureCtx.font = `${bold ? 700 : 400} ${px}px ${fam}`;
      return measureCtx.measureText(String(t || '')).width;
    };
    const badge = t => tw(t, 12, true) + 16; // .badge：12px 粗體＋左右 7px
    const PAD = tight ? 13 : 24; // 左右各 10px（1.7.1 位子不夠時 5px）＋一點餘裕
    const w = L.cols.map(c => Math.ceil(tw(c.t, 13, true) + PAD));
    const extra = L.cols.map(() => 0); // 後面標籤要多的寬度（待確認、逾期 N 天）
    let projMax = 0; // 工程最長的那個一行要多寬
    const si = L.cols.findIndex(c => c.k === 'status');
    for (const g of L.groups) for (const r of g.rows) {
      const od = L.kind === 'date' && g.over && si >= 0 ? OVERDUE.exec(r.c[si] || '') : null;
      L.cols.forEach((c, i) => {
        if (c.k === 'proj') { projMax = Math.max(projMax, Math.ceil(tw(r.c[i] || '', 14, false) + PAD)); return; }
        const t = r.c[i] || '';
        let x;
        if (c.k === 'ready') x = badge(t);
        else if (c.k === 'status' && tight > 1) x = Math.max(...t.split('‧').map(q => tw(q, 14, true)));
        else if (c.k === 'status') x = tw(od ? t.replace(OVERDUE, '') : t, 14, true) + (L.kind !== 'spec' ? (r.pay ? badge(r.pay) + 5 : 0) + (r.mate ? badge(r.mate) + 5 : 0) : 0);
        else x = tw(t, 14, false);
        w[i] = Math.max(w[i], Math.ceil(x + PAD));
        if (c.k === 'cust' && r.sl || c.k === 'qty' && r.wl) w[i] = Math.max(w[i], Math.ceil(tw(r.sl && c.k === 'cust' ? r.sl : r.wl, 12.5, false) + PAD));
        if (c.k === 'order' && chips && L.kind === 'spec') for (const tg of [r.pay, r.mate, r.chg, r.unc ? '待確認' : '']) if (tg) w[i] = Math.max(w[i], Math.ceil(badge(tg) + PAD + 2));
        if (c.k === 'order') { // 待確認（1.4.0 依規格的紅框、同車、改過也跟在訂單號後面）：位子不夠就排到下一行
          let tags = r.unc ? 5 + badge('待確認') : 0;
          if (L.kind === 'spec') for (const tg of [r.pay, r.mate, r.chg]) if (tg) tags += 5 + badge(tg);
          if (tags) extra[i] = Math.max(extra[i], Math.ceil(x + tags + PAD) - w[i]);
        }
        if (c.k === 'cust' && od) extra[i] = Math.max(extra[i], Math.ceil(x + 6 + badge(`逾期 ${od[1]} 天`) + PAD) - w[i]);
      });
    }
    const cap = { cust: 240, status: 340, sales: 160, spec: 340, recv2: 220, recv1: 220, dest: 200, note: 240 }; // 特別長的才「…」（規格是斷行；多顯示的欄位兩行）
    const widths = L.cols.map((c, i) => (flex.includes(c.k) ? 0 : Math.min(w[i], cap[c.k] || 420)));
    const pi = L.cols.findIndex(c => c.k === 'proj');
    const qi = L.cols.findIndex(c => c.k === 'spec');
    const ci = L.cols.findIndex(c => c.k === 'cust');
    const oi = L.cols.findIndex(c => c.k === 'order');
    const sum = () => widths.reduce((a, b) => a + b, 0) + (ui.line ? 36 : 0);
    let min;
    // 位子照這個順序分：規格放一行 → 工程 200 → 逾期標籤跟在客戶後面 → 工程放到一行（最多約 330）→ 待確認標籤跟在訂單號後面；
    // 沒分到位子的標籤排到下一行。不夠就縮規格（最窄 160，在「*」斷行），再窄就左右捲。
    if (pi >= 0 && qi >= 0) {
      const specW = Math.min(w[qi], cap.spec);
      widths[qi] = 0;
      let free = (boxW || 0) - sum() - specW - 200;
      if (ci >= 0 && extra[ci] > 0 && free >= extra[ci]) { widths[ci] += extra[ci]; free -= extra[ci]; }
      free -= Math.max(0, Math.min(projMax, 330) - 200); // 留給工程（放得下就一行）
      if (oi >= 0 && extra[oi] > 0 && free >= extra[oi]) { widths[oi] += extra[oi]; free -= extra[oi]; }
      const room = (boxW || 0) - sum() - 200; // 規格最多能拿多少（工程至少 200）
      widths[qi] = Math.max(160, Math.min(specW, room));
      min = sum() - widths[qi] + 160 + 160;
    } else if (ci >= 0) {
      // 依規格：客戶分剩下的
      let free = (boxW || 0) - sum() - Math.max(tight ? 90 : 120, Math.min(w[ci] || 0, cap.cust));
      if (oi >= 0 && extra[oi] > 0 && free >= extra[oi]) widths[oi] += extra[oi];
      min = sum() + (tight ? Math.min(Math.max(90, w[ci]), 150) : Math.max(120, Math.min(w[ci], cap.cust)));
    } else min = sum() + 220; // 1.3.0 方案二：規格分剩下的
    const wrap2 = L.kind !== 'spec' && qi >= 0 && (boxW || 0) - sum() < Math.min(w[qi], cap.spec); // 1.9.0 規格寫不下一行
    const colgroup = '<colgroup>' + (ui.line ? '<col style="width:36px">' : '') + widths.map(x => (x ? `<col style="width:${x}px">` : '<col>')).join('') + '</colgroup>';
    return { colgroup, min, wrap2 };
  }
  function listHTML(w) {
    const L = w.list;
    if (!L) return '';
    const many = L.groups.length > 8 && !(w.filter && w.filter.active);
    const isOpen = g => ui.open.has(g.key) || (!many && !ui.closed.has(g.key)) || ui.allOpen;
    // 1.5.1 Mac 風（電腦）：說明那一行後面一顆「全部展開／全部收起」（和倉庫工具 1.17.1 一樣；原本的版面不顯示，照舊最下面的連結）
    const oa = L.groups.length > 1 ? ` <button type="button" class="lnk kopenall" data-a="openAll2">${L.groups.every(isOpen) ? '全部收起' : '全部展開'}</button>` : '';
    let h = filterHTML(w) + `<p class="small t2 ksum">${esc(L.summary.replace('；「備妥」點一下可以切換', ''))}${oa}</p>`;
    if (L.holdSum) h += `<p class="small c-a">${esc(L.holdSum)}（倉庫電腦設的）</p>`;
    if (!L.groups.length) return h + `<div class="card pad">${esc(L.empty)}</div>`;
    const plan = colPlan(L, Math.max(0, (root.clientWidth || window.innerWidth - 34) - 2)); // 1.2.1 每一組同一份欄寬（卡片框線 2px）
    h += `<div class="kgroups">`;
    for (const g of L.groups) {
      const open = isOpen(g);
      const pill = g.pill ? `<span class="badge ${LV[g.lv] || 'b-gray'}">${esc(g.pill)}</span>` : '';
      const tags = (g.tags || []).map(t => `<span class="badge ${TAG[t.tone] || 'b-gray'}">${esc(t.text)}</span>`).join(' ');
      h += `<section class="card kg${open ? ' open' : ''}${g.over ? ' over' : ''}${/^d:today/.test(g.key) ? ' today' : ''}" data-key="${esc(g.key)}"><button type="button" class="kgh" aria-expanded="${open}">
        <span class="arw">${open ? '▾' : '▸'}</span><span class="kt"><b>${esc(g.title)}</b> ${pill} ${tags}</span>${g.right ? `<span class="kr ${RIGHT[g.tone] || ''}">${esc(g.right)}</span>` : ''}
        <span class="ks t2">${esc(g.sum)}</span></button>`;
      if (open) {
        if ((g.info || []).length || g.copy) {
          h += '<div class="kinfo2">' + (g.info || []).map(l => `<div class="${l.tone === 'red' || l.tone === 'short' ? 'c-r' : l.tone === 'amber' ? 'c-a' : l.tone === 'green' ? 'c-g' : ''}"><span class="t2">${esc(l.label)}</span>　${esc(l.text)}</div>`).join('');
          if (g.copy) h += `<button type="button" class="btn sm line" data-copy="${esc(g.key)}">${GCQ.ICO.cpy}複製可接單（LINE）</button>`;
          h += '</div>';
        }
        if (g.rows.length) {
          h += `<div class="ktw kfixw"><table class="krows kfix" style="min-width:${plan.min}px">${plan.colgroup}<thead><tr>${ui.line ? '<th class="ck"></th>' : ''}${L.cols.map(c => `<th class="${['al', 'ac', 'ar'][c.a]}">${esc(c.t)}</th>`).join('')}</tr></thead><tbody>${g.rows.map(r => rowHTML(r, L.cols, L.kind, g)).join('')}</tbody></table></div>`;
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
    let h = `<p class="small t2">${esc(d.base || '')}　<button type="button" class="lnk" data-a="chglog">看變更紀錄（最近 30 天）</button></p>`;
    if (d.exclude) h += `<p class="small c-a">${esc(d.exclude)}</p>`;
    h += '<div class="pills">' + (d.chips || []).map(c => `<span class="pill${c.kind === 'bad' ? ' c-r' : c.kind === 'good' ? ' c-g' : c.kind === 'warn' ? ' c-a' : ''}">${esc(c.text)}</span>`).join('') + '</div>';
    if ((d.ord || []).length) h += chgListH(d.ord, '收貨人、備註有改（業務改了這幾格；只差空白、標點的不算）', c => c.c + '｜' + c.o + '　' + c.f, true);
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
    document.body.classList.toggle('has-linebar', !!ui.line); // 1.2.0 手機：最下面的卡片不會被擋住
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
      for (const it of g.items) h += `<label class="lrow"><span class="ls">${esc(it.spec)}</span><input class="inp lq" inputmode="decimal" data-i="${it.i}" value="${esc(it.demand)}"><span class="t2">${esc(it.unit)}（未交 ${esc(it.show)}）</span></label>`;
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

  // ====================== 1.2.0 手機：卡片 ======================
  // 和電腦版同一份引擎資料（分頁、搜尋、篩選、排序都一樣），只是換個樣子畫：
  //   預警、依規格：一個規格一張卡，點一下開「規格明細」（可接多少、未交訂單照扣庫的順序）
  //   依客戶／依交期：組的標題＋每一筆訂單一張卡（數量下面是重量、一行工程名、點一下展開全名和動作）
  //   搜尋、篩選：上面一個搜尋框（規格、客戶、訂單、工程、業務都找得到），其他的收在「篩選」裡
  const PSVG = {
    chev: '<svg class="chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
    filt: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M3 5h18l-7 8v6l-4 2v-8z"/></svg>',
    dots: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
    x: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>'
  };
  const LVTXT = { 0: 'c-r', 1: 'c-o', 2: 'c-a', 3: '', 4: 'c-b' };
  const READYM = { ok: 'b-green', short: 'b-red', hold: 'b-gray' };
  const spW = t => esc(t).replace(/\*/g, '*<wbr>'); // 規格太長時在「*」斷行（不會斷在數字中間）
  const showProj = () => GCQ.store.get('m.proj') !== '0';
  const showKg = () => GCQ.store.get('m.kg') !== '0';
  // 搜尋字標黃（數字、#4 這種規格的找法不標，不然到處都是）
  function hiM(text, q) {
    const t = String(text == null ? '' : text);
    const words = String(q || '').split(/\s+/).filter(w => w && !/^\d+$/.test(w) && !/^#/.test(w));
    if (!words.length || !t) return esc(t);
    const re = new RegExp('(' + words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'gi');
    return t.split(re).map((p, i) => (i % 2 ? `<mark>${esc(p)}</mark>` : esc(p))).join('');
  }
  // 和引擎的 searchKey 一樣：全形英數換半形、× 換 x、拿掉空白、小寫
  const skey = s => String(s || '').replace(/[！-～]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/×/g, 'x').replace(/\s+/g, '').toLowerCase();
  function dayTag(dd) {
    if (dd == null) return '';
    if (dd < 0) return `<span class="badge b-red ovd">逾期 ${-dd} 天</span>`; // 1.4.0 ovd：收斂、高訊號是琥珀（時間）
    if (dd === 0) return '<span class="badge b-amber">今天</span>';
    if (dd === 1) return '<span class="badge b-blue">明天</span>';
    return '';
  }
  // orderCard：一筆訂單。L＝list（kind、cols）；g＝這一組；mx＝工程、預交日；o＝{open（展開的）, line（勾選中）}
  function orderCard(r, L, g, mx, o) {
    const ix = L.ix || (L.ix = Object.fromEntries((L.cols || []).map((c, i) => [c.k, i])));
    const v = k => (ix[k] != null ? r.c[ix[k]] || '' : '');
    const m = mx[r.i] || {};
    const q = (ws.filter || {}).q || '';
    const open = o.open.has(r.i);
    const dateH = `<span class="dt${r.past ? ' c-r past' : r.nod ? ' c-m' : ''}">${esc(m.d || v('date'))}</span>${dayTag(m.dd)}`;
    let t1, t2, meta;
    if (L.kind === 'spec') {
      t1 = dateH;
      t2 = `<b>${hiM(v('cust'), q)}</b><span class="t2">・${hiM(v('order'), q)}</span>`;
      meta = [hiM(v('sales'), q), v('after') !== '' ? `扣完剩 <span class="${r.zero ? 'c-m' : ''}">${esc(v('after'))}</span>` : ''];
    } else if (L.kind === 'cust') {
      t1 = `<span class="sp">${spW(v('spec'))}</span>`;
      t2 = `${dateH}<span class="t2">・${hiM(v('order'), q)}</span>`;
      meta = [hiM(v('sales'), q)];
    } else { // 交期：組的標題就是日子（逾期那一組才寫每一筆的日子）
      t1 = `<b>${hiM(v('cust'), q)}</b>`;
      t2 = `<span class="sp">${spW(v('spec'))}</span>`;
      meta = [g && g.over ? dateH : '', hiM(v('order'), q), hiM(v('sales'), q)];
    }
    let status = v('status');
    if (L.kind === 'date' && g && g.over) status = status.replace(/‧逾期 \d+ 天$/, ''); // 已經寫在日子旁邊
    const tone = r.tone === 'short' ? 'c-r' : r.tone === 'hold' ? 'c-m sth' : 'c-g'; // 1.4.0 sth：暫不備（收斂、高訊號是紅）
    // 工程：一行（簡稱）；展開、或搜尋的字只在全名裡，就寫全名
    let pj = '';
    if (showProj() && (m.p || m.pf)) {
      const qk = skey(q);
      const onlyFull = !!(m.pf && qk && skey(m.pf).includes(qk) && !skey(m.p).includes(qk));
      const full = open || onlyFull;
      pj = `<div class="pj${full ? ' full' : ''}"><span class="pjl">工程</span>${hiM(full ? (m.pf || m.p) : m.p, q)}</div>`;
    }
    const kg = showKg() && v('weight') ? `<span class="kg">${esc(v('weight'))}</span>` : '';
    const sel = o.line && ui.sel.has(r.i);
    let h = `<div class="mo${r.ins ? ' ins' : ''}${open ? ' open' : ''}${sel ? ' picked' : ''}" data-i="${r.i}" data-spec="${esc(r.spec)}" role="button" tabindex="0"${o.line ? '' : ` aria-expanded="${open}"`}>`;
    if (o.line) h += `<label class="mck"><input type="checkbox" data-i="${r.i}"${sel ? ' checked' : ''} aria-label="勾選這筆"></label>`;
    h += `<div class="mob"><div class="r1"><span class="t1">${t1}</span><span class="q">${esc(v('qty'))}</span></div>`;
    h += `<div class="r2"><span class="t2x">${t2}</span>${kg}</div>${pj}`;
    h += `<div class="r4"><span class="meta">${meta.filter(Boolean).join('<span class="sep">・</span>')}</span>` +
      `<span class="badge ${READYM[r.rt] || 'b-gray'}${r.rt === 'hold' ? ' rh' : ''}${r.h ? ' man' : ''}">${esc(v('ready'))}</span><span class="stt ${tone}">${esc(status)}</span>${statusTags(r)}</div>`;
    if (open && !o.line) {
      h += '<div class="mact">' + (L.kind !== 'spec' ? '<button type="button" class="btn sm" data-act="spec">看這個規格的可接單</button>' : '') +
        '<button type="button" class="btn sm" data-act="no">複製訂單號</button><button type="button" class="btn sm" data-act="row">複製這一筆</button></div>';
    }
    return h + '</div></div>';
  }
  // 1.3.0 方案二：手機的訂單卡（抬頭：單號、客戶、工程、專案代號、六格圖示、標籤、載貨人；下面每一列規格）
  function cardsB(g, L, mx, o) {
    const runs = [];
    for (const r of g.rows) { if (r.hd || !runs.length) runs.push([]); runs[runs.length - 1].push(r); }
    return runs.map(run => orderCardB(run, L, g, mx, o)).join('');
  }
  function orderCardB(run, L, g, mx, o) {
    const ix = L.ix || (L.ix = Object.fromEntries((L.cols || []).map((c, i) => [c.k, i])));
    const v = (r, k) => (ix[k] != null ? r.c[ix[k]] || '' : '');
    const r0 = run[0], hd = r0.hd || { o: '' }, b = hd.b || {};
    const m = mx[r0.i] || {};
    const q = (ws.filter || {}).q || '';
    const dateH = `<span class="dt${r0.past ? ' c-r past' : r0.nod ? ' c-m' : ''}">${esc(m.d || v(r0, 'date'))}</span>${dayTag(m.dd)}`;
    let h = `<div class="mo2${run.some(r => r.ins) ? ' ins' : ''}" data-oi="${r0.i}" role="button" tabindex="0">`;
    h += `<div class="r1"><b class="ono">${hiM(hd.o, q)}</b>${hd.c ? `<b class="ocu"${custAttr(hd)}>${hiM(hd.c, q)}</b>` : ''}${L.kind === 'cust' || (g && g.over) ? dateH : ''}${hd.unc ? '<span class="badge b-amber">待確認</span>' : ''}</div>`;
    // 工程：一行（簡稱）；搜尋的字只在全名裡，就寫全名（和以前的卡片一樣）；「卡片上顯示」關掉工程就不寫
    if (showProj() && (hd.p || hd.pf || b.pc)) {
      const qk = skey(q);
      const full = !!(hd.pf && qk && skey(hd.pf).includes(qk) && !skey(hd.p || '').includes(qk));
      h += `<div class="pj${full ? ' full' : ''}"><span class="pjl">工程</span>${hiM(full ? hd.pf : (hd.p || ''), q)}${b.pc ? `<span class="kpc">${esc(b.pc)}</span>` : ''}</div>`;
    }
    h += `<div class="mi">${stripHTML(b)}${chipsHTML(b)}</div>`;
    const who = [b.who || '', ...(b.extra || []), hd.s ? '業務 ' + hd.s : ''].filter(Boolean).map(x => hiM(x, q)).join('<span class="sep">・</span>');
    if (who) h += `<div class="who">${who}</div>`;
    for (const r of run) {
      const sel = o.line && ui.sel.has(r.i);
      const tone = r.tone === 'short' ? 'c-r' : r.tone === 'hold' ? 'c-m sth' : 'c-g'; // 1.4.0 sth：暫不備（收斂、高訊號是紅）
      let st = v(r, 'status');
      if (L.kind === 'date' && g && g.over) st = st.replace(/‧逾期 \d+ 天$/, '');
      h += `<div class="ml${sel ? ' picked' : ''}${r.ins ? ' ins' : ''}" data-i="${r.i}" data-spec="${esc(r.spec)}">` +
        (o.line ? `<label class="mck"><input type="checkbox" data-i="${r.i}"${sel ? ' checked' : ''} aria-label="勾選這筆"></label>` : '') +
        `<span class="sp">${spW(v(r, 'spec'))}${pcHTML(r)}</span><span class="q">${esc(v(r, 'qty'))}</span>` +
        (showKg() && v(r, 'weight') ? `<span class="kg">${esc(v(r, 'weight'))}</span>` : '') + `<span class="stt ${tone}">${esc(st)}</span>` +
        `<span class="badge ${READYM[r.rt] || 'b-gray'}${r.rt === 'hold' ? ' rh' : ''}${r.h ? ' man' : ''}">${esc(v(r, 'ready'))}</span></div>`;
    }
    return h + '</div>';
  }
  // 規格卡：標題（規格）／右邊可接或缺多少；燈號、庫存和未交；用完、不足的日子
  function specCard(g, note) {
    const parts = String(g.sum || '').split('｜');
    const rest = parts.slice(2).join('・');
    return `<div class="mcard spc" role="button" tabindex="0" data-m="spec" data-spec="${esc(g.key)}">` +
      `<div class="r1"><span class="t1 sp">${spW(g.title)}</span><span class="big ${RIGHT[g.tone] || ''}">${esc(g.right || '')}</span></div>` +
      `<div class="r2">${g.pill ? `<span class="badge ${LV[g.lv] || 'b-gray'}">${esc(g.pill)}</span>` : ''}<span class="t2 s">${esc(parts.slice(0, 2).join('・'))}</span>${PSVG.chev}</div>` +
      (rest ? `<div class="r3 ${/不足|缺/.test(rest) ? 'c-r' : 't2'}">${esc(rest)}</div>` : '') + (note || '') + '</div>';
  }
  function alertCard(it) {
    const c = it.cells || [];
    const T = i => (((c[i] || {}).t) || [])[0] || '';
    const SUB = i => ((c[i] || {}).sub) || [];
    const short = (c[3] || {}).c === 'r';
    const need = T(3) && T(3) !== '—' ? `<span class="big ${short ? 'c-r' : (c[3] || {}).c === 'a' ? 'c-a' : ''}">需補 ${esc(T(3))}</span>` : '';
    let when = '';
    if (T(2) === '—') when = SUB(2).join('、');
    else if (short) when = (T(2) === '沒填預交日' ? '有訂單沒填預交日，現在就不足' : T(2) + '起不足') + (SUB(2).length ? '，' + SUB(2).join('、') : '');
    else when = (T(2) + ' ' + SUB(2).join('、')).trim();
    const stock = '庫存 ' + T(1) + (SUB(1).length ? '（' + SUB(1).join('・') + '）' : '');
    const dl = T(4) && T(4) !== '—' ? `最晚 ${esc(T(4))} ${esc(SUB(4).join('、'))}` : '';
    let h = `<div class="mcard al" role="button" tabindex="0" data-m="spec" data-spec="${esc(it.spec)}">`;
    h += `<div class="r1"><span class="t1 sp">${spW(it.spec)}</span>${need}</div>`;
    h += `<div class="r2"><span class="badge ${LV[it.lv] || 'b-gray'}">${esc(it.label)}</span><span class="s ${(c[4] || {}).sc === 'r' ? 'c-r' : LVTXT[it.lv] || ''}">${dl}</span>${PSVG.chev}</div>`;
    h += `<div class="r3 t2">${esc([stock, when].filter(Boolean).join('・'))}</div>`;
    // 清單上只寫首筆不足的訂單（全公司、製令在規格明細裡）
    const notes = SUB(0).filter(x => /^首筆/.test(x)).concat(SUB(3).map(x => '需補' + x));
    if (notes.length) h += `<div class="r3 t3 small">${esc(notes.join('；'))}</div>`;
    if (T(5) && T(5) !== '—') h += `<div class="r3 small ${(c[5] || {}).sc === 'r' ? 'c-r' : 'c-p'}">已提需求 ${esc(c[5].l || c[5].t.join('、'))}</div>`;
    return h + '</div>';
  }
  function mHead(w) {
    const h = w.head || {};
    let lv = 'ok';
    for (const c of h.chips || []) { if (c.lv === 'err' || c.lv === 'none') lv = 'bad'; else if (c.lv === 'warn' && lv !== 'bad') lv = 'warn'; }
    const sk = (h.skipped || []).length;
    return `<button type="button" class="mhead" data-m="head"><span class="dot ${lv}"></span><span class="t">${esc(String(h.info || '').replace(/｜/g, '・'))}${sk ? `・沒納入 ${sk} 筆` : ''}</span><span class="lnk">檔案</span></button>`;
  }
  function mTabs(w) {
    return '<nav class="mtabs" role="tablist">' + visTabs(w).map(t => {
      const on = w.tab === t.key;
      return `<button type="button" role="tab" data-tab="${t.key}" class="${on ? 'on' : ''}" aria-selected="${on}">${esc(t.label)}${t.n ? `<span class="badge ${TABTONE[t.tone] || 'b-gray'}">${esc(t.n)}</span>` : ''}</button>`;
    }).join('') + '</nav>';
  }
  function mToolBtns(w) {
    const f = w.filter || {};
    const n = (f.short ? 1 : 0) + (f.unconf ? 1 : 0) + (f.sales ? 1 : 0) + (f.manual ? 1 : 0);
    return `<button type="button" class="mbtn${n ? ' on' : ''}" data-m="filter">${PSVG.filt}篩選${n ? '・' + n : ''}</button>` +
      `<button type="button" class="mbtn ic${ui.line ? ' on' : ''}" data-m="more" aria-label="更多（勾選出貨傳 LINE）">${PSVG.dots}</button>`;
  }
  function mChips(w) {
    const f = w.filter || {};
    const chips = [];
    if (f.sales) chips.push(['sales', '業務：' + f.sales]);
    if (f.short) chips.push(['short', '只看不足']);
    if (f.unconf) chips.push(['unconf', '只看待確認']);
    if (f.manual) chips.push(['manual', '只看手動備妥']);
    if (w.tab === 'cust' && w.sort) chips.push(['sort', '排序：' + (((w.sorts || []).find(s => s.k === w.sort) || {}).t || w.sort)]);
    let h = '';
    if (chips.length) {
      h += '<div class="mchips">' + chips.map(([k, t]) => `<span class="mchip">${esc(t)}<button type="button" data-m="unset" data-x="${k}" aria-label="拿掉「${esc(t)}」">${PSVG.x}</button></span>`).join('') +
        (f.active && chips.length > 1 ? '<button type="button" class="lnk small" data-a="clear">全部清掉</button>' : '') + '</div>';
    }
    if (w.tab === 'cust') h += `<div class="seg mseg"><button type="button" data-g="" class="${w.custGroup !== 'date' ? 'on' : ''}">依客戶</button><button type="button" data-g="date" class="${w.custGroup === 'date' ? 'on' : ''}">依交期</button></div>`;
    return h;
  }
  function shortSum(t) {
    const p = String(t || '').split('｜');
    if (/^排序：/.test(p[0]) && p[1]) return p[0] + '・' + p[1];
    return p[0];
  }
  function mList(w) {
    const L = w.list;
    if (!L) return '';
    const f = w.filter || {};
    const mx = w.mx || {};
    const o = { open: ui.mopen, line: ui.line };
    let h = `<p class="small t2 ksum">${esc(shortSum(L.summary))}</p>`;
    if (L.holdSum) h += `<p class="small c-a">${esc(L.holdSum)}（倉庫電腦設的）</p>`;
    if (!L.groups.length) return h + `<div class="card pad">${esc(L.empty)}</div>`;
    if (L.kind === 'spec') {
      // 有搜尋、篩選（或正在勾選出貨）時，符合的訂單直接列在規格卡下面
      const inline = f.active || ui.line;
      for (const g of L.groups) {
        const note = f.active && g.all ? `<div class="r3 t2">符合 ${g.rows.length} 筆${g.all > g.rows.length ? `（這個規格共 ${g.all} 筆）` : ''}</div>` : '';
        h += '<section class="mgrp">' + specCard(g, note) + (inline ? g.rows.map(r => orderCard(r, L, g, mx, o)).join('') : '') + '</section>';
      }
      return h;
    }
    const many = L.groups.length > 8 && !f.active;
    for (const g of L.groups) {
      const open = ui.open.has(g.key) || (!many && !ui.closed.has(g.key)) || ui.allOpen;
      const tags = (g.tags || []).map(t => `<span class="badge ${TAG[t.tone] || 'b-gray'}">${esc(t.text)}</span>`).join('');
      h += `<section class="mgrp${open ? ' open' : ''}" data-key="${esc(g.key)}"><button type="button" class="kgh mgh${g.over ? ' over' : ''}" aria-expanded="${open}">` +
        `<span class="arw">${open ? '▾' : '▸'}</span><span class="kt"><b>${esc(g.title)}</b>${tags}</span><span class="ks t2">${esc(g.sum)}</span></button>`;
      if (open) h += cardsB(g, L, mx, o); // 1.3.0 方案二：一張訂單一張卡（抬頭＋規格）
      h += '</section>';
    }
    if (many) h += `<p class="small"><button type="button" class="lnk" data-a="openAll">${ui.allOpen ? '全部收起來' : '全部展開'}</button></p>`;
    return h;
  }
  function mAlerts(w) {
    const a = w.alerts;
    if (!a) return '<div class="card pad">沒有預警的資料。</div>';
    let h = '<div class="mchips2">' + (a.chips || []).map(c => `<span class="mpill">${esc(c.text.replace(/ \d+$/, ''))}<b class="${c.n ? LVTXT[c.lv] || '' : 't3'}">${c.n}</b></span>`).join('') + '</div>';
    h += `<div class="mhd"><b>要提需求的規格</b><span class="t2">${esc(a.info)}</span></div>`;
    if (a.none) h += `<div class="card pad">${esc(a.none)}</div>`;
    h += (a.items || []).map(alertCard).join('');
    if (a.later) h += `<p class="t2 small">另外 ${a.later} 個規格還有時間提需求（到時候會出現在這裡）。</p>`;
    if (a.beyond) h += `<p class="c-a small">${esc(a.beyond)}</p>`;
    if (a.text) h += `<button type="button" class="btn line mwide" data-a="alertCopy">${GCQ.ICO.cpy}複製預警（LINE）</button>`;
    h += `<details class="msum"><summary>怎麼算的</summary><p class="t3 small">${esc(a.desc || '')}</p></details><p class="small t2">${esc(w.overview || '')}</p>`;
    return h;
  }
  function mShort(w) {
    const s = w.short || {};
    if (s.none) return `<div class="card pad">${esc(s.none)}</div>`;
    let h = `<div class="mhd"><b>${esc(s.title)}</b></div><p class="small t2">${esc(s.info)}</p>`;
    if (s.unconfirmed) h += '<p class="c-a small">不夠扣的訂單裡有「待確認」的單，確認後缺口可能會變。</p>';
    for (const r of s.rows || []) {
      h += `<div class="mcard" role="button" tabindex="0" data-m="spec" data-spec="${esc(r.spec)}"><div class="r1"><span class="t1 sp">${spW(r.spec)}</span><span class="big c-r">缺 ${esc(r.total)}</span></div>` +
        `<div class="r2"><span class="t2 s">開始不足 ${esc(r.when)}</span>${PSVG.chev}</div>` + (r.sub || []).map(x => `<div class="r3 t2 small">${esc(x)}</div>`).join('') +
        `<div class="mol">${(r.orders || []).map(x => `<div>${esc(x)}</div>`).join('')}</div></div>`;
    }
    if (s.message) h += `<button type="button" class="btn line mwide" data-a="shortCopy">${GCQ.ICO.cpy}複製缺口訊息（LINE）</button><details class="msum"><summary>看要貼到 LINE 的內容</summary><textarea class="memo" readonly spellcheck="false">${esc(s.message)}</textarea></details>`;
    return h;
  }
  function mDiff(w) {
    const d = w.diff || {};
    if (d.err) return `<div class="card pad c-r">${esc(d.err)}</div>`;
    if (d.first) return `<div class="card pad">${esc(d.first)}</div>`;
    let h = `<p class="small t2">${esc(d.base || '')}　<button type="button" class="lnk" data-a="chglog">看變更紀錄（最近 30 天）</button></p>`;
    if (d.exclude) h += `<p class="small c-a">${esc(d.exclude)}</p>`;
    h += '<div class="mchips2 wrap">' + (d.chips || []).map(c => `<span class="mpill${c.kind === 'bad' ? ' c-r' : c.kind === 'good' ? ' c-g' : c.kind === 'warn' ? ' c-a' : ''}">${esc(c.text)}</span>`).join('') + '</div>';
    if ((d.ord || []).length) h += chgListH(d.ord, '收貨人、備註有改（點一筆看那張訂單）', c => c.c + '｜' + c.o + '　' + c.f, true);
    if (d.none) return h + `<div class="card pad">${esc(d.none)}</div>`;
    for (const s of d.sections || []) {
      const open = ui.dopen.has(s.key) ? ui.dopen.get(s.key) : s.open;
      h += `<section class="mgrp${open ? ' open' : ''}" data-dkey="${esc(s.key)}"><button type="button" class="kgh mgh dgh" aria-expanded="${open}"><span class="arw">${open ? '▾' : '▸'}</span><span class="kt"><b>${esc(s.title)}</b><span class="badge b-gray">${s.n}</span></span></button>`;
      if (open) {
        for (const r of s.rows) {
          const two = s.head[1] === '訂單';
          const title = two ? `<b>${esc(r[0])}</b><span class="t2">・${esc(r[1])}</span>` : `<b class="sp">${spW(r[0])}</b>`;
          const from = two ? 2 : 1;
          const kv = s.head.slice(from).map((hd, i) => (r[from + i] ? `<span class="kv"><span class="t2">${esc(hd)}</span> ${esc(r[from + i])}</span>` : '')).join('');
          h += `<div class="mcard dc"><div class="r1"><span class="t1">${title}</span></div><div class="kvs">${kv}</div></div>`;
        }
      }
      h += '</section>';
    }
    if (d.text) h += `<button type="button" class="btn line mwide" data-a="diffCopy">${GCQ.ICO.cpy}複製變化摘要（LINE）</button>`;
    return h;
  }
  function mBody(w) {
    switch (w.tab) {
      case 'alert': return mAlerts(w);
      case 'spec': case 'cust': return mList(w);
      case 'short': return mShort(w);
      case 'diff': return mDiff(w);
    }
    return '';
  }
  // 手機的畫面：打字時搜尋框不重畫（注音、手寫還在選字時不會被打斷），只換下面的內容
  function paintPhone() {
    const w = ws;
    const tools = w.tab === 'spec' || w.tab === 'cust';
    const q = root.querySelector('.mk .kq');
    if (q && tools && document.activeElement === q && root.querySelector('.mk').dataset.mtab === w.tab) {
      root.querySelector('.mhead').outerHTML = mHead(w);
      root.querySelector('.unseenbox').innerHTML = unseenBar(w);
      root.querySelector('.mtabs').outerHTML = mTabs(w);
      root.querySelector('.mtb').innerHTML = mToolBtns(w);
      root.querySelector('.mchipsbox').innerHTML = mChips(w);
      root.querySelector('.mbody').innerHTML = mBody(w);
      return;
    }
    let h = `<div class="mk" data-mtab="${esc(w.tab)}"><div class="mhrow">` + mHead(w) + `<button type="button" class="mbtn mpk" data-m="pickup">取貨看板</button></div>` + `<div class="unseenbox">${unseenBar(w)}</div>` + mTabs(w);
    if (tools) {
      h += `<div class="mtools"><label class="msearch">${GCQ.ICO.sr}<input class="kq" type="search" placeholder="規格、客戶、工程、訂單" value="${esc((w.filter || {}).q || '')}" autocomplete="off" spellcheck="false" enterkeyhint="search" aria-label="搜尋"></label><span class="mtb">${mToolBtns(w)}</span></div>`;
      h += `<div class="mchipsbox">${mChips(w)}</div>`;
    }
    h += `<div class="kbody mbody">${mBody(w)}</div>${GCQ.isMac() ? `<div class="kmodebox">${modeHTML()}</div>` : ''}</div>`;
    root.innerHTML = h;
  }
  function findRowM(i) {
    for (const g of ((ws && ws.list) || {}).groups || []) for (const r of g.rows) if (r.i === i) return { r, g };
    return null;
  }
  function rowText(r, L) { return (L.cols || []).map((c, k) => (r.f && r.f[k]) || r.c[k] || '').join('\t'); }
  async function cardAct(act, r, L) {
    const ix = L.ix || {};
    const no = ix.order != null ? r.c[ix.order] : '';
    if (act === 'no') { if (await copyText(no)) toast('已複製「' + no + '」。'); }
    else if (act === 'row') { if (await copyText(rowText(r, L))) toast('已複製這一筆，可以貼到 Excel 或 LINE。'); }
    else if (act === 'spec') openSpecM(r.spec);
  }
  // 規格明細要用的這一組（不換掉目前的分頁、篩選）：有篩選時另外拿「全部的訂單」
  function specGroupM(spec) {
    const cur = ws, f = cur.filter || {};
    const find = w => ((((w || {}).list) || {}).groups || []).find(x => x.key === spec) || null;
    try {
      const w1 = call('kc', { op: 'tab', tab: 'spec' });
      let g = find(w1), all = null;
      const mx = Object.assign({}, w1.mx || {});
      if (!g || (f.active && g.rows.length < g.all)) {
        call('kc', { op: 'clear' });
        const w2 = call('kc', { op: 'tab', tab: 'spec' });
        all = find(w2);
        Object.assign(mx, w2.mx || {});
        call('kc', { op: 'filter', q: f.q || '', short: !!f.short, unconf: !!f.unconf, sales: f.sales || '', manual: !!f.manual });
        if (!g) { g = all; all = null; }
      }
      return g ? { g, all, mx, L: { kind: 'spec', cols: (w1.list || {}).cols || [] } } : null;
    } catch (e) {
      toast(e.message, { err: true });
      return null;
    } finally {
      if (cur.tab !== 'spec') { try { call('kc', { op: 'tab', tab: cur.tab }); } catch (e) { /* 下一次畫面會再設 */ } }
    }
  }
  function openSpecM(spec) {
    const got = specGroupM(spec);
    if (!got) { toast('找不到這個規格（可能已經沒有訂單）。', { err: true }); return; }
    const sh = sheet({ title: '規格明細' });
    const b = sh.body;
    const st = { all: false, open: new Set() };
    const draw = () => {
      const g = st.all && got.all ? got.all : got.g;
      const parts = String(g.sum || '').split('｜');
      const tiles = [];
      let used = 0;
      const m1 = /^庫存 (.+)$/.exec(parts[0] || '');
      if (m1) { tiles.push(['庫存', m1[1]]); used = 1; }
      const m2 = /^未交 (\d+) 筆共 (.+)$/.exec(parts[used] || '');
      if (m2) { tiles.push(['未交 ' + m2[1] + ' 筆', m2[2]]); used++; } else if (parts[used] === '沒有未交訂單') { tiles.push(['未交', '沒有']); used++; }
      const rest = (g.info || []).some(l => l.label === '開始缺' || l.label === '用完日') ? [] : parts.slice(used);
      let h = `<div class="msd-t"><div class="sp">${spW(g.title)}</div></div><section class="mcard msum2">`;
      h += `<div class="r1">${g.pill ? `<span class="badge ${LV[g.lv] || 'b-gray'}">${esc(g.pill)}</span>` : ''}<span class="huge ${RIGHT[g.tone] || ''}">${esc(g.right || '')}</span></div>`;
      if (tiles.length) h += '<div class="tiles">' + tiles.map(([k, v]) => `<div class="tile"><div class="k">${esc(k)}</div><div class="v">${esc(v)}</div></div>`).join('') + '</div>';
      if (rest.length) h += `<div class="ilines"><div class="${/不足|缺/.test(rest.join('')) ? 'c-r' : ''}">${esc(rest.join('・'))}</div></div>`;
      if ((g.info || []).length) {
        h += '<div class="ilines">' + g.info.map(l => `<div class="${l.tone === 'red' || l.tone === 'short' ? 'c-r' : l.tone === 'amber' || l.tone === 'zero' ? 'c-a' : l.tone === 'green' || l.tone === 'ok' ? 'c-g' : ''}">${l.label ? `<span class="lb">${esc(l.label)}</span>` : ''}${esc(l.text)}</div>`).join('') + '</div>';
      }
      if (g.copy) h += `<button type="button" class="btn line mwide" data-x="copy">${GCQ.ICO.cpy}複製可接單（LINE）</button>`;
      h += '</section>';
      h += `<div class="mhd"><b>未交訂單 ${g.rows.length} 筆</b><span class="t2">照扣庫存的順序</span></div>`;
      if (got.all) {
        h += st.all ? `<div class="mnote">已列出這個規格全部的訂單（不管篩選）。<button type="button" class="lnk" data-x="filt">只看符合篩選的 ${got.g.rows.length} 筆</button></div>`
          : `<div class="mnote">有搜尋或篩選：只列出符合的 ${got.g.rows.length} 筆。<button type="button" class="lnk" data-x="all">看這個規格全部 ${got.all.rows.length} 筆</button></div>`;
      }
      if (!g.rows.length) h += `<div class="card pad t2">${g.all === 0 ? '這個規格沒有未交訂單。' : '沒有符合的訂單。'}</div>`;
      h += g.rows.map(r => orderCard(r, got.L, g, got.mx, { open: st.open, line: false })).join('');
      b.innerHTML = `<div class="msd">${h}</div>`;
    };
    draw();
    b.addEventListener('click', e => {
      const x = e.target.closest('[data-x]');
      if (x) {
        if (x.dataset.x === 'copy') copyLine((st.all && got.all ? got.all : got.g).copy, '可接單');
        if (x.dataset.x === 'all' || x.dataset.x === 'filt') { st.all = x.dataset.x === 'all'; draw(); }
        return;
      }
      const a = e.target.closest('[data-act]');
      const mo = e.target.closest('.mo');
      if (!mo) return;
      const g = st.all && got.all ? got.all : got.g;
      const r = g.rows.find(z => z.i === +mo.dataset.i);
      if (!r) return;
      if (a) { cardAct(a.dataset.act, r, got.L); return; }
      orderSheet(r.i, { label: '‹ 回規格明細', fn: () => openSpecM(spec) }); // 1.3.0 點卡片：訂單詳細（關掉回到規格明細）
    });
  }
  function filterNowM(patch) {
    const f = ws.filter || {};
    apply(Object.assign({ op: 'filter', q: f.q || '', short: !!f.short, unconf: !!f.unconf, sales: f.sales || '', manual: !!f.manual }, patch));
  }
  // 篩選（從下面拉上來的半頁）：改了馬上套用，下面的「看結果」寫目前有幾筆
  function openFilterM() {
    const sh = sheet({ title: '篩選', cls: 'bottom' });
    const b = sh.body;
    const draw = () => {
      const w = ws, f = w.filter || {};
      const row = (attr, on, text, note, type) => `<label class="mrow"><input type="${type || 'checkbox'}"${type === 'radio' ? ' name="msort"' : ''} ${attr}${on ? ' checked' : ''}><span class="tx">${esc(text)}</span>${note ? `<span class="t2 small">${esc(note)}</span>` : ''}</label>`;
      let h = '<div class="mfs"><div class="lab">業務</div><div class="mchoice">' + [''].concat(w.salesOpts || []).map(s => `<button type="button" class="mopt${(f.sales || '') === s ? ' on' : ''}" data-fs="${esc(s)}" aria-pressed="${(f.sales || '') === s}">${esc(s || '全部')}</button>`).join('') + '</div>';
      h += '<div class="lab">只看</div>' + row('data-ff="short"', f.short, '只看不足', '庫存不夠交的') + row('data-ff="unconf"', f.unconf, '只看待確認', '');
      if (w.holdN || f.manual) h += row('data-ff="manual"', f.manual, '只看手動備妥', (w.holdN || 0) + ' 筆，倉庫電腦設的');
      if (w.tab === 'cust') {
        h += `<div class="lab">分組</div><div class="seg mseg"><button type="button" data-fg="" class="${w.custGroup !== 'date' ? 'on' : ''}">依客戶</button><button type="button" data-fg="date" class="${w.custGroup === 'date' ? 'on' : ''}">依交期</button></div>`;
        h += '<div class="lab">排序（只在這支手機）</div>' + (w.sorts || []).map(o => row(`data-fsort="${esc(o.k)}"`, (w.sort || '') === o.k, o.t, '', 'radio')).join('');
      }
      h += '<div class="lab">卡片上顯示</div>' + row('data-ft="proj"', showProj(), '工程名稱', '一行，點卡片看全名') + row('data-ft="kg"', showKg(), '重量', '在數量下面');
      const L = w.list || {};
      const cnt = w.tab === 'spec' ? `${(L.groups || []).length} 個規格・${L.shown || 0} 筆` : `${L.shown || 0} 筆訂單`;
      h += `<div class="mfoot"><button type="button" class="btn" data-fx="clear">全部清掉</button><button type="button" class="btn pri" data-fx="done">看結果（${esc(cnt)}）</button></div></div>`;
      b.innerHTML = h;
    };
    draw();
    b.addEventListener('click', e => {
      const s = e.target.closest('[data-fs]');
      if (s) { filterNowM({ sales: s.dataset.fs }); draw(); return; }
      const g = e.target.closest('[data-fg]');
      if (g) { apply({ op: 'group', group: g.dataset.fg }); draw(); return; }
      const x = e.target.closest('[data-fx]');
      if (x && x.dataset.fx === 'done') { sh.close(); return; }
      if (x && x.dataset.fx === 'clear') {
        apply({ op: 'clear' });
        if (ws.tab === 'cust' && ws.sort) apply({ op: 'sort', sort: '', desc: false });
        draw();
      }
    });
    b.addEventListener('change', e => {
      const t = e.target;
      if (t.dataset.ff) filterNowM({ [t.dataset.ff]: t.checked });
      else if (t.dataset.fsort != null) apply({ op: 'sort', sort: t.dataset.fsort, desc: false });
      else if (t.dataset.ft) { GCQ.store.set('m.' + t.dataset.ft, t.checked ? '1' : '0'); paint(); }
      draw();
    });
  }
  function headSheetM() {
    const h = ws.head || {};
    const sk = h.skipped || [];
    const sh = sheet({ title: '庫存分析的資料' });
    sh.body.innerHTML = '<div class="card pad mlines">' + (h.chips || []).map(c => `<div><span class="dot ${c.lv === 'ok' ? 'ok' : c.lv === 'warn' ? 'warn' : 'bad'}"></span>${esc(c.text)}</div>`).join('') +
      `<div class="t2">${esc(h.info || '')}</div></div>` +
      (sk.length ? `<div class="mhd" style="margin-top:14px"><b>沒納入分析的 ${sk.length} 筆</b></div><div class="gc">` + sk.map(r => `<div class="mcard"><div class="r1"><span class="t1">${esc(r[0])}<span class="t2">・${esc(r[1])}</span></span></div><div class="r2 t2">${esc(r[2])}</div><div class="r3 c-a small">${esc(r[3])}</div></div>`).join('') + '</div>' : '');
  }
  function moreMenuM(btn) {
    const rc = btn.getBoundingClientRect();
    const items = [];
    if (ws.tab === 'spec' || ws.tab === 'cust') {
      items.push([ui.line ? '關閉勾選' : '勾選出貨 → 組 LINE 訊息', () => {
        ui.line = !ui.line;
        if (!ui.line) ui.sel.clear();
        paint();
        if (ui.line) toast('點訂單卡片打勾，再按下面的「組 LINE 訊息」。');
      }]);
    }
    const sk = ((ws.head || {}).skipped || []).length;
    items.push(['取貨看板（車牌、電話找單）', () => pickupSheet('')]);
    items.push(['變更紀錄（最近 30 天）', () => chgSheet()]);
    if (ws.tab === 'spec' || ws.tab === 'cust') items.push([colsLabel() + '（電腦版表格多顯示的欄）', () => toast('多顯示的欄位在電腦版的表格；手機點訂單卡片就看得到收貨人、備註。')]);
    items.push(['看庫存分析的檔案' + (sk ? `（沒納入 ${sk} 筆）` : ''), headSheetM]);
    GCQ.grid.menu(rc.right - 240, rc.bottom + 6, items);
  }
  // 手機上點到的東西：先處理卡片自己的，處理了回傳 true
  function phoneClick(e) {
    const m = e.target.closest('[data-m]');
    // 1.3.0 方案二的訂單卡：勾選出貨時點規格列打勾；其他時候點卡片打開訂單詳細
    const ck2 = e.target.closest('.ml input[type=checkbox][data-i]');
    if (ck2) {
      const i = +ck2.dataset.i;
      if (ck2.checked) ui.sel.add(i); else ui.sel.delete(i);
      ck2.closest('.ml').classList.toggle('picked', ck2.checked);
      lineBar();
      return true;
    }
    const ml = e.target.closest('.mo2 .ml');
    if (ml && ui.line && !e.target.closest('.mck')) {
      const i = +ml.dataset.i;
      if (ui.sel.has(i)) ui.sel.delete(i); else ui.sel.add(i);
      const box = ml.querySelector('input[type=checkbox]');
      if (box) box.checked = ui.sel.has(i);
      ml.classList.toggle('picked', ui.sel.has(i));
      lineBar();
      return true;
    }
    const mo2 = e.target.closest('.mo2');
    if (mo2 && !m && !e.target.closest('.mck')) { orderSheet(+mo2.dataset.oi); return true; }
    const ck = e.target.closest('.mo input[type=checkbox][data-i]');
    if (ck) { // 勾選出貨：點到勾勾
      const i = +ck.dataset.i;
      if (ck.checked) ui.sel.add(i); else ui.sel.delete(i);
      ck.closest('.mo').classList.toggle('picked', ck.checked);
      lineBar();
      return true;
    }
    if (e.target.closest('.mck')) return true; // label 會再點一次勾勾
    const act = e.target.closest('.mo [data-act]');
    if (act) {
      const f = findRowM(+act.closest('.mo').dataset.i);
      if (f) cardAct(act.dataset.act, f.r, ws.list);
      return true;
    }
    const mo = e.target.closest('.mo');
    if (mo && !m) {
      const f = findRowM(+mo.dataset.i);
      if (!f) return true;
      const i = f.r.i;
      if (ui.line) {
        if (ui.sel.has(i)) ui.sel.delete(i); else ui.sel.add(i);
        const box = mo.querySelector('input[type=checkbox]');
        if (box) box.checked = ui.sel.has(i);
        mo.classList.toggle('picked', ui.sel.has(i));
        lineBar();
        return true;
      }
      orderSheet(i); // 1.3.0 點卡片：訂單詳細（收貨人、出貨注意、備註、全部品項、動作）
      return true;
    }
    if (!m) return false;
    switch (m.dataset.m) {
      case 'spec': openSpecM(m.dataset.spec); return true;
      case 'filter': openFilterM(); return true;
      case 'more': moreMenuM(m); return true;
      case 'head': headSheetM(); return true;
      case 'pickup': pickupSheet(''); return true;
      case 'chglog': chgSheet(); return true;
      case 'unset':
        if (m.dataset.x === 'sort') apply({ op: 'sort', sort: '', desc: false });
        else filterNowM({ [m.dataset.x]: m.dataset.x === 'sales' ? '' : false });
        return true;
    }
    return false;
  }


  // ====================== 1.3.0 收貨人：訂單詳細、取貨看板、欄位、狀態旁的標籤 ======================
  const XCOLS = [['recv2', '載貨聯絡人（收貨人二）'], ['recv1', '訂貨聯絡人（收貨人一）'], ['dest', '出貨地'], ['note', '其他備註']]; // 和 kc_order.go kcExtraCols 同順序
  const XKEYS = new Set(XCOLS.map(x => x[0]));
  const dbg = { order: null, pickup: null, unseen: '', unseenSheet: null };
  window.__kcdbg = dbg; // 測試看的
  function loadCols() {
    const v = (GCQ.store.get('kc.cols') || '').split(',').filter(k => XKEYS.has(k));
    return XCOLS.map(x => x[0]).filter(k => v.includes(k));
  }
  function colsLabel() { const n = loadCols().length; return n ? '欄位 +' + n : '欄位'; }
  // 狀態後面的小標籤：紅框（匯款後出貨）、同車（藍）／疑似重複（橘）
  function statusTags(r) {
    let h = '';
    if (r.pay) h += ` <span class="badge xpay">${esc(r.pay)}</span>`;
    if (r.mate) h += ` <span class="badge ${r.mtone === 'amber' ? 'b-amber' : 'b-blue'} xmate">${esc(r.mate)}</span>`;
    if (r.chg) h += ` <span class="badge xchg" title="${esc(r.chgF || '')}（3 天內）">${esc(r.chg)}</span>`; // 收貨人、備註 3 天內改過
    return h;
  }
  // 標了重點的字（出貨注意、電話、車牌）、改過的字（del 刪掉、add 新加）；keep：只畫哪幾種
  function segsH(segs, text, keep) {
    if (!segs || !segs.length) return esc(text || '');
    return segs.filter(x => !keep || keep(x.k || '')).map(x => (x.k ? `<span class="sg-${esc(x.k)}${x.pay ? ' dep' : ''}">${esc(x.t)}</span>` : esc(x.t))).join('');
  }
  // 收貨人、備註改過的：每一筆一格（第一行 head、重點、改之前／改之後）；open：點一筆打開那張訂單
  function chgListH(cs, title, head, open) {
    let h = `<div class="chgt">${esc(title)}</div><div class="chgs">`;
    for (const c of cs) {
      const old = c.old && c.old.trim() ? segsH(c.seg, c.old, k => k !== 'add') : '<span class="t3">（空白）</span>';
      const neu = c.new && c.new.trim() ? segsH(c.seg, c.new, k => k !== 'del') : '<span class="t3">（空白）</span>';
      const go = open && c.i >= 0;
      h += `<div class="chg${go ? ' click' : ''}"${go ? ` data-a="chgOrder" data-v="${c.i}" role="button" tabindex="0"` : ''}><b>${esc(head(c))}</b>` +
        (c.sum ? `<div class="csum">重點　${esc(c.sum)}</div>` : '') +
        `<div class="cr"><span class="l t3">改之前</span><span class="v">${old}</span></div><div class="cr"><span class="l t3">改之後</span><span class="v">${neu}</span></div></div>`;
    }
    return h + '</div>';
  }
  // 還沒看過的（倉庫電腦這 7 天找到的改動，比這台裝置按「知道了」那時候新的），新的在前面
  const ackKey = 'kc.chgAck';
  function unseenList(w) {
    const ack = +(GCQ.store.get(ackKey) || 0);
    return ((w.unseen || {}).list || []).filter(c => c.at > ack);
  }
  function unseenText(u) { // 和 kc_ordchg.go unseenText 一樣
    if (!u.length) return '';
    let t = '收貨人、備註有改 ' + u.length + ' 處還沒看過：' + u.slice(0, 3).map(c => c.o + ' ' + c.c + ' ' + c.f).join('、');
    if (u.length > 3) t += ' 等';
    return t;
  }
  function unseenBar(w) {
    const u = unseenList(w);
    dbg.unseen = unseenText(u);
    if (!u.length) return '';
    return `<div class="unseen" role="status"><span class="ut">${esc(unseenText(u))}</span><span class="ub"><button type="button" class="btn sm" data-a="unseen">看改了什麼</button>` +
      `<button type="button" class="btn sm" data-a="unseenAck">知道了</button></span></div>`;
  }
  function ackUnseen(u) {
    const t = Math.max(0, ...u.map(c => c.at || 0));
    if (t > +(GCQ.store.get(ackKey) || 0)) GCQ.store.set(ackKey, String(t));
  }
  function unseenSheet() {
    const u = unseenList(ws);
    if (!u.length) return;
    const sh = GCQ.sheet({ title: '收貨人、備註改過　還沒看過的 ' + u.length + ' 處' });
    sh.body.innerHTML = '<div class="kord">' + chgListH(u, '業務改了這幾格（新的在前面；只差空白、標點，或只是換個寫法的不算）',
      c => c.c + '｜' + c.o + '　' + c.f + (c.when ? '　' + c.when + ' 發現' : '') + (c.i < 0 ? '（這張已經不在這次的檔裡）' : ''), true) +
      '<p class="small t3">點一筆打開那張訂單。按「知道了」以後，有新的改動才會再出現在最上面。</p>' +
      `<div class="btnrow"><button type="button" class="btn pri" data-o="ack">知道了，都看過了</button></div></div>`;
    dbg.unseenSheet = u.map(c => c.o + '_' + c.f);
    sh.body.addEventListener('keydown', e => {
      const c = e.target.closest && e.target.closest('.chg.click');
      if (c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); c.click(); }
    });
    sh.body.addEventListener('click', e => {
      const b = e.target.closest('[data-o="ack"],[data-a="chgOrder"]');
      if (!b) return;
      if (b.dataset.o === 'ack') { ackUnseen(u); GCQ.closeSheet(); paint(); return; }
      orderSheet(+b.dataset.v, { label: '‹ 回還沒看過的改動', fn: unseenSheet });
    });
  }
  function colsMenu(btn) {
    const on = new Set(loadCols());
    const rc = btn.getBoundingClientRect();
    const set = keys => { GCQ.store.set('kc.cols', keys.join(',')); apply({ op: 'cols', cols: keys }); };
    const items = XCOLS.map(([k, t]) => [(on.has(k) ? '✓ ' : '　 ') + t, () => { if (on.has(k)) on.delete(k); else on.add(k); set(XCOLS.map(x => x[0]).filter(x => on.has(x))); }]);
    items.push(null, ['全部不顯示', () => set([])]);
    GCQ.grid.menu(rc.left, rc.bottom + 4, items);
  }
  const fw = s => String(s || '').replace(/[！-～]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
  const alnumKey = s => fw(s).replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const onlyAlnumPunct = s => /^[A-Za-z0-9\- .]*$/.test(fw(s));
  // 取貨看板的搜尋（和 kc_order.go pickupMatch 一樣）：車牌、電話後幾碼（有沒有打「-」都可以）、名字、訂單、客戶
  function pickupMatch(p, qq) {
    qq = String(qq || '').trim();
    if (!qq) return true;
    if ((p.find || '').includes(skey(qq))) return true;
    const a = alnumKey(qq);
    return a.length >= 2 && onlyAlnumPunct(qq) && (p.find || '').includes(a);
  }
  const tag = (t, c, id) => `<span class="badge ${{ red: 'b-red', amber: 'b-amber', blue: 'b-blue', green: 'b-green', purple: 'b-purple' }[c] || 'b-gray'}${id === 'payfirst' || id === 'collect' || (c === 'amber' && id === 'deposit') ? ' dep' : ''}">${esc(t)}</span>`; // 1.4.0 紫＝帳務；訂金、尾款（deposit）加 dep：收斂、高訊號是帳務的淡紫
  const telH = p => (GCQ.phone() ? `<a class="tel" href="tel:${esc(String(p).replace(/[^0-9+#]/g, ''))}">${esc(p)}</a>` : esc(p)); // 手機點電話直接打
  function contactLine(c, def) { // 和 kc_order.go kcContact.line 一樣
    const p = [];
    if (c.name) p.push(c.name);
    p.push(...(c.phones || []));
    if (c.plate) p.push('車牌 ' + c.plate);
    if (c.line) p.push('LINE');
    let t = p.join(' ');
    if (c.day) t = t ? t + '，' + c.day : c.day;
    if (c.note) t = t ? t + '（' + c.note + '）' : c.note;
    return (c.role || def) + '：' + (t || '（沒寫名字）');
  }
  function contactsH(label, def, cs, key) {
    if (!cs || !cs.length) return `<div class="ocard empty t2">${esc(label)}：這張單沒有填</div>`;
    return cs.map((c, n) => {
      const sub = (c.phones || []).map(telH);
      if (c.day && c.name) sub.unshift(esc(c.day)); // 1.7.1 寫了哪天：電話前面；只寫哪天、沒寫誰就當標題
      if (c.plate) sub.push('車牌 ' + esc(c.plate));
      if (c.line) sub.push('可用 LINE 聯絡');
      return `<div class="ocard"><div class="ohd t2">${esc(label)}${c.role && c.role !== def ? `<span class="orole">${esc(c.role)}</span>` : ''}</div>` +
        `<b class="onm">${esc(c.name || c.day || c.note || '（沒寫名字）')}</b>${sub.length ? `<div class="osub">${sub.join('　')}</div>` : ''}` +
        (c.note && (c.name || c.day) ? `<div class="onote2 t2">${esc(c.note)}</div>` : '') +
        `<button type="button" class="btn sm ocp" data-o="contact" data-v="${key}:${n}">複製</button></div>`;
    }).join('');
  }
  // 訂單詳細（右邊拉出來的一頁；手機整頁）：back＝{label, fn} 從取貨看板、規格明細開的，上面有「回去」
  function orderSheet(i, back) {
    const d = safe(() => call('kcOrder', { i }));
    if (!d) return;
    const sh = GCQ.sheet({ title: '訂單詳細　' + [d.order, d.cust].filter(Boolean).join('　') });
    dbg.order = d;
    const ship = (d.mates || []).filter(m => !m.dup).length;
    let h = '<div class="kord">';
    if (back) h += `<button type="button" class="lnk oback" data-o="back">${esc(back.label)}</button>`;
    h += `<div class="oh">${esc(d.order || '')}${d.order && d.cust ? '　' : ''}<span${custAttr({ c: d.cust, code: d.code, tax: d.tax })}>${esc(d.cust || '')}</span></div>`;
    if (d.proj) h += `<div class="t2">${esc(d.proj)}</div>`;
    const meta = [];
    if (d.sales) meta.push('業務 ' + d.sales);
    meta.push('預交 ' + d.date + (d.dn ? '（' + d.dn + '）' : ''));
    if (d.raw) meta.push('完整單號 ' + d.raw);
    h += `<div class="ometa t2 small">${meta.map(esc).join('<span class="sep">｜</span>')}</div>`;
    const bb = d.b || {}; // 1.3.0 抬頭的圖示、付款、車還沒定
    h += `<div class="obadge">${stripHTML(bb)}${chipsHTML(bb)}</div>`;
    if (bb.pay === 'red') h += `<div class="opay red">${IC.pay.red}<div><b>匯款後出貨：還沒寫「已匯款」，出貨前先確認匯款</b><div class="small t2">業務在其他備註寫「已匯款」或「日期＋匯款＋金額」後，會自動解除。</div></div></div>`;
    if (bb.pay === 'green') h += `<div class="opay green">${IC.pay.green}<div><b>${esc(bb.payT)}：可以出</b><div class="small t2">${bb.payWas ? '原本寫「匯款後出貨」，備註也寫了已匯款，已自動解除。' : '其他備註寫了已匯款。'}</div></div></div>`;
    if (bb.pay === 'amber') h += `<div class="opay amber">${IC.pay.amber}<div><b>隨貨收款</b><div class="small t2">司機或客人來載的時候收款（順收款、隨貨付款、現金付款、載貨付期票），不擋出貨。</div></div></div>`;
    if (d.wh && d.wh.flag) h += `<div class="owh${d.wh.ack ? ' ok' : ''}"><div class="owhb"><b>${d.wh.ack ? '訂單的庫別：業務確認過了' : '訂單要確認（訂單的庫別）'}</b><span class="grow"></span><button type="button" class="btn sm" data-o="whAsk">問業務</button></div>${whStateHTML(d.wh)}${whLinesHTML(d.wh)}</div>`; // 1.7.0
    if (bb.truck === 'wait') h += `<div class="opay wait">${IC.truck.wait}<div><b>車還沒定</b><div class="small t2">收貨人二只寫「${esc(((d.r2 || [])[0] || {}).raw || '載貨-')}」：業務還沒拿到車牌、司機，拿到會補上（補上會出現在最上面的「還沒看過」）。可以先問業務。</div></div></div>`;
    if (d.pc) h += `<div class="small t2">專案代號 <span class="kpc">${esc(d.pc)}</span></div>`;
    const tags = [];
    if (d.orig) tags.push(tag('改過交期・原本 ' + d.orig, 'amber'));
    if (d.unconf) tags.push(tag('含未確認訂單', 'amber'));
    if (tags.length) h += `<div class="otags">${tags.join('')}</div>`;
    if ((d.chg || []).length) h += chgListH(d.chg, '最近改過（7 天內，跟之前匯出的檔比）', c => c.f + (c.when ? '　' + c.when + ' 發現' : ''), false);
    if ((d.flags || []).length) h += `<div class="olbl t3">出貨注意（其他備註、專案代號找出來的字；倉庫電腦的標籤詞庫）</div><div class="otags">${d.flags.map(f => tag(f.t, f.c, f.id)).join('')}</div>`;
    if ((d.mates || []).length) {
      h += `<div class="olbl t3">${ship ? '同車：同一天出貨、載貨的人一樣或收貨人和備註幾乎一樣（可能同一台車來載：一起備貨、別漏載）' : '疑似重複下單：同一天、同客戶、收貨人一樣，規格數量也都一樣（先確認，免得出兩次貨）'}</div>`;
      h += `<div class="omates${ship ? '' : ' dup'}">` + d.mates.map(m => `<button type="button" class="omate" data-o="mate" data-v="${m.i}"><b>${esc(m.order + '　' + m.cust)}</b>` +
        `<span class="${m.dup ? 'c-a' : 't2'}">${m.dup ? '疑似重複：規格、數量都和這張一樣，請確認是不是重複下單' : '（' + esc(m.wt || m.why) + '）'}</span>` +
        (m.who ? `<span class="small">聯絡：${esc(m.who)}</span>` : '') + `${PSVG.chev}</button>`).join('') +
        (ship && d.mline ? `<button type="button" class="btn sm line" data-o="mates">${GCQ.ICO.cpy}複製同車 ${ship + 1} 張（LINE）</button>` : '') + '</div>';
    }
    if (!d.hasRecv) h += `<div class="olbl t2">${d.noRecv ? '倉庫電腦的設定沒有上傳收貨人（設定第 ⑥ 步「雲端也放收貨人」沒勾）。' : '這份客戶訂單檔沒有收貨人資料（ERP 改版前的格式，或收貨人一、二都沒填）。'}</div>`;
    else h += contactsH('載貨／收貨（收貨人二）', '載貨', d.r2, 'r2') + contactsH('訂貨／採購（收貨人一）', '訂貨', d.r1, 'r1');
    const row = (l, t, segs) => `<div class="orow"><span class="l t3">${esc(l)}</span><span class="v">${segsH(segs, t)}</span></div>`;
    if (d.dest) h += row('出貨地', d.dest);
    h += row('其他備註', d.note || '（沒有寫）', d.noteM); // 重點標顏色：出貨注意的字、電話、車牌
    if (d.pnote) h += row('生產備註', d.pnote, d.pnoteM);
    h += `<div class="olbl t3">這張訂單的品項（${(d.lines || []).length} 筆，合計 ${esc(d.kg)}）</div><div class="card olines">`;
    for (const l of d.lines || []) {
      const st = l.ready && l.rt !== 'ok' ? l.ready + '‧' + l.st : l.st;
      h += `<div class="oline" data-o="spec" data-v="${esc(l.spec)}" role="button" tabindex="0"><span class="sp">${spW(l.spec)}${pcHTML(l)}</span><span class="q">${esc(l.qty)}</span>` +
        `<span class="t2 kg">${esc(l.kg)}</span><b class="${l.tone === 'short' ? 'c-r' : l.tone === 'hold' ? 'c-m' : 'c-g'}">${esc(st)}</b></div>`;
    }
    h += '</div><p class="small t3">點品項看那個規格的可接單。</p>';
    if (d.wh && !d.wh.flag && (d.wh.fees || []).length) h += `<p class="small t3 whi">別的倉、費用：這張單還有 ${d.wh.fees.map(f => esc(f.n) + '（' + esc(f.note || '') + '）').join('、')}</p>`; // 1.7.0
    if ((d.hist || []).length) { // 1.3.0 這張單的變更紀錄（資料包帶的最近 30 天）
      h += `<div class="olbl t3">這張單的變更紀錄（最近 30 天 ${d.hist.length} 筆，新的在上面）</div><div class="card ohist">`;
      for (const e of d.hist) {
        const what = e.sum || (e.old || e.new ? `${e.old || '（空白）'} → ${e.new || '（空白）'}` : '');
        h += `<div class="oev"><span class="w t2">${esc(e.when || '')}</span><span class="badge ${KCLS[e.r || e.k] || 'b-gray'}">${esc(e.r || e.k)}</span><span class="v">${e.s ? `<span class="t3">${esc(e.s)}　</span>` : ''}${esc(what)}` +
          (e.seg && e.seg.length ? `<div class="oseg">${segsH(e.seg, '')}</div>` : '') + '</span></div>';
      }
      h += '</div>';
    }
    h += `<div class="btnrow obtns"><button type="button" class="btn" data-o="contacts"${d.contacts ? '' : ' disabled'}>${GCQ.ICO.cpy}複製聯絡人</button>` +
      `<button type="button" class="btn line" data-o="line">${GCQ.ICO.cpy}複製這張訂單（LINE）</button><button type="button" class="btn" data-o="no">複製訂單號</button>` +
      (d.code ? `<button type="button" class="btn" data-o="code">複製客戶代號</button>` : '') + (d.tax ? `<button type="button" class="btn" data-o="tax">複製統一編號</button>` : '') + '</div></div>'; // 1.7.0 手機沒有右鍵
    sh.body.innerHTML = h;
    sh.body.addEventListener('click', async e => {
      const b = e.target.closest('[data-o]');
      if (!b || b.disabled) return;
      switch (b.dataset.o) {
        case 'back': back.fn(); return;
        case 'contacts': if (await copyText(d.contacts)) toast('已複製聯絡人，可以貼到 LINE。'); return;
        case 'line': copyLine(d.line, '這張訂單的出貨訊息'); return;
        case 'mates': copyLine(d.mline, `同車 ${ship + 1} 張訂單的出貨訊息`); return;
        case 'no': if (await copyText(d.order)) toast('已複製「' + d.order + '」。'); return;
        case 'code': if (await copyText(d.code)) toast('已複製客戶代號 ' + d.code + '。'); return; // 1.7.0
        case 'tax': if (await copyText(d.tax)) toast('已複製統一編號 ' + d.tax + '。'); return;
        case 'whAsk': if (d.wh && await copyText(d.wh.ask)) toast('已複製問業務的文字，貼到 LINE 傳給業務。'); return;
        case 'mate': orderSheet(+b.dataset.v, { label: '‹ 回 ' + d.order + ' ' + d.cust, fn: () => orderSheet(i, back) }); return;
        case 'spec': GCQ.closeSheet(); apply({ op: 'gotoSpec', spec: b.dataset.v }); return;
        case 'contact': {
          const [key, n] = b.dataset.v.split(':');
          const c = (d[key] || [])[+n];
          if (!c) return;
          const line = contactLine(c, key === 'r2' ? '載貨' : '訂貨');
          if (await copyText([d.order, d.cust].filter(Boolean).join(' ') + '\n' + line)) toast('已複製「' + line + '」。');
          return;
        }
      }
    });
  }
  // 1.3.0 變更紀錄（倉庫電腦每次載入新的匯出檔比出來的變化；資料包帶最近 30 天）：搜尋、期間、種類、匯出 Excel
  // 1.4.0 結案（從客戶訂單檔消失）倉庫電腦對過銷貨單：e.r＝出完貨、部分出貨、結案沒出貨、待對
  const KCLS = { 收貨人一: 'b-amber', 收貨人二: 'b-amber', 其他備註: 'b-amber', 出貨地: 'b-amber', 專案代號: 'b-amber', 交期: 'b-blue', 數量: 'b-blue', 新訂單: 'b-green', 結案: 'b-gray', 確認: 'b-green', 出完貨: 'b-green', 部分出貨: 'b-blue', 結案沒出貨: 'b-amber', 待對: 'b-gray',
    要確認: 'b-amber', 不用確認: 'b-green', 改庫別: 'b-blue', 業務確認過: 'b-green' }; // 1.7.0（倉庫工具 1.19.0）訂單庫別
  function chgSheet(pre) {
    const qy = Object.assign({ q: '', days: 30, kind: '' }, pre || {});
    const sh = GCQ.sheet({ title: '變更紀錄（最近 30 天）' });
    sh.body.innerHTML = `<div class="kord clog"><p class="small t2">倉庫電腦每次載入新的匯出檔，和上一次比出來的變化（發現的時間、改了什麼）。這裡帶最近 30 天，全部的紀錄在倉庫電腦。點一筆打開那張訂單。</p>
      <input class="kq2" type="search" placeholder="搜尋訂單、客戶、規格、改的字（例：王師傅、TST-0223、匯款）" value="${esc(qy.q)}" autocomplete="off" aria-label="搜尋變更紀錄">
      <div class="pills cper"></div><div class="pills ckinds"></div><div class="clist"></div>
      <div class="btnrow"><button type="button" class="btn" data-o="xls">${GCQ.ICO.xls}匯出 Excel</button></div></div>`;
    const paintC = v => {
      sh.body.querySelector('.cper').innerHTML = [[1, '今天'], [7, '7 天'], [30, '30 天']].map(([dd, t]) => `<button type="button" class="pill lnkpill${qy.days === dd ? ' on' : ''}" data-o="days" data-v="${dd}">${t}</button>`).join('');
      sh.body.querySelector('.ckinds').innerHTML = (v.kinds || []).filter(k => !k.k || k.n || qy.kind === k.k).map(k => `<button type="button" class="pill lnkpill${qy.kind === k.k ? ' on' : ''}" data-o="kind" data-v="${esc(k.k)}">${esc(k.t)} <b>${k.n}</b></button>`).join('');
      let h = '';
      if (!v.days.length) h = `<p class="small t2">${esc(v.empty)}</p>`;
      for (const dd of v.days) {
        h += `<div class="cday">${esc(dd.title)}<span class="t2">　${dd.n} 筆</span></div>`;
        for (const e of dd.items) {
          const what = e.k === '新訂單' || e.k === '結案' || e.k === '確認' || e.k === '數量' ? '' : (e.old || e.new ? `${e.old || '（空白）'} → ${e.new || '（空白）'}` : '');
          h += `<div class="cit${e.i >= 0 ? ' click' : ''}"${e.i >= 0 ? ` data-o="open" data-v="${e.i}" role="button" tabindex="0"` : ''}><span class="w t2">${esc(e.when)}</span>` +
            `<span class="o"><b>${esc(e.o + ' ' + e.c)}</b><span class="t3 small">${esc(e.pj || '')}</span></span><span class="badge ${KCLS[e.r || e.k] || 'b-gray'}">${esc(e.r || e.k)}</span>` +
            `<span class="v">${e.s ? `<span class="t3">${esc(e.s)}　</span>` : ''}${e.sum ? `<b>${esc(e.sum)}</b>` : ''}${e.seg && e.seg.length ? `<div class="oseg">${segsH(e.seg, '')}</div>` : what ? `<div>${esc(what)}</div>` : ''}</span></div>`;
        }
      }
      sh.body.querySelector('.clist').innerHTML = h;
    };
    const load = () => {
      const v = safe(() => call('kcChgLog', qy));
      if (!v) return;
      if (v.none) { sh.body.querySelector('.clist').innerHTML = `<p class="small t2">${esc(v.none)}</p>`; return; }
      dbg.chglog = { qy: Object.assign({}, qy), total: v.total, kinds: v.kinds };
      paintC(v);
    };
    const later = debounce(load, 220);
    sh.body.addEventListener('input', e => { if (e.target.classList.contains('kq2') && !e.isComposing) { qy.q = e.target.value; later(); } });
    sh.body.addEventListener('click', e => {
      const b = e.target.closest('[data-o]');
      if (!b) return;
      switch (b.dataset.o) {
        case 'days': qy.days = +b.dataset.v; load(); return;
        case 'kind': qy.kind = qy.kind === b.dataset.v ? '' : b.dataset.v; load(); return;
        case 'open': orderSheet(+b.dataset.v, { label: '‹ 回變更紀錄', fn: () => chgSheet(qy) }); return;
        case 'xls': xlsx({ what: 'chglog', cq: qy }); return;
      }
    });
    sh.body.addEventListener('keydown', e => {
      const b = e.target.closest && e.target.closest('.cit.click');
      if (b && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); b.click(); }
    });
    load();
  }
  // 取貨看板：今天、逾期、下一個上班日的訂單，一張訂單一張卡（誰來載、車牌、電話）
  function pickupSheet(q0) {
    const p = safe(() => call('kcPickup', {}));
    if (!p) return;
    if (p.none) { toast(p.none, { err: true }); return; }
    const cards = p.cards || [];
    const sh = GCQ.sheet({ title: '今日取貨看板' });
    const KT = { today: '今天 ' + p.today, over: '逾期未交（預交日已過）', next: '下一個上班日 ' + p.next };
    sh.body.innerHTML = `<div class="kpick"><label class="search pks">${GCQ.ICO.sr}<input class="inp pq" type="search" placeholder="打車牌、電話後幾碼、名字或訂單" autocomplete="off" spellcheck="false" enterkeyhint="search" aria-label="找車牌、電話、名字或訂單"></label>` +
      `<p class="small t2 pkinfo"></p>${!p.hasRecv && p.noRecv ? '<p class="small c-a">倉庫電腦的設定沒有上傳收貨人：卡片上只有訂單和出貨注意。</p>' : ''}<div class="pklist"></div></div>`;
    const inp = sh.body.querySelector('.pq');
    inp.value = q0 || '';
    const shown = () => cards.filter(c => pickupMatch(c, inp.value));
    const draw = () => {
      const qq = inp.value.trim(), list = shown();
      dbg.pickup = { q: qq, cards: cards.length, shown: list.map(c => c.kind + ':' + c.order), today: p.today, next: p.next };
      sh.body.querySelector('.pkinfo').textContent = qq ? `符合「${qq}」的有 ${list.length} 張（共 ${cards.length} 張）` : `今天 ${p.today}、逾期、下一個上班日 ${p.next}的訂單・${cards.length} 張；點卡片看訂單詳細`;
      let h = list.length ? '' : `<div class="card pad t2">${qq ? '沒有符合的訂單（車牌、電話可以只打後幾碼）。' : '今天、逾期、下一個上班日都沒有要出的訂單。'}</div>`;
      for (const kind of ['today', 'over', 'next']) {
        const ks = list.filter(c => c.kind === kind);
        if (!ks.length) continue;
        h += `<div class="mhd"><b>${esc(KT[kind])}</b><span class="t2">${ks.length} 張</span></div><div class="pkgrid">`;
        for (const c of ks) {
          let who = c.role || '';
          if (c.who) who += '　' + c.who; else if (c.from && !c.day) who += '　（沒寫名字）';
          const ph = (c.phones || []).map(telH).join('　');
          let ord = [c.order, c.cust].filter(Boolean).join('　') + '・' + c.n + ' 個規格・' + c.kg;
          let ordH = esc(ord);
          if (c.kind !== 'today') ordH += '・<span class="nw">' + esc(c.when) + '</span>'; // 「逾期 2 天」不拆開
          const tags = [tag(c.st, c.tone === 'short' ? 'red' : c.tone === 'hold' ? 'amber' : 'green')];
          if (c.unconf) tags.push(tag('待確認', 'amber'));
          if (c.wh) tags.push(tag(c.wh, 'amber')); // 1.7.0 訂單的庫別要確認
          const ms = c.mates || [];
          if (ms.length) {
            const nums = ms.slice(0, 3).map(x => x.order).join('、') + (ms.length > 3 ? ' 等 ' + ms.length + ' 張' : '');
            tags.push(ms.some(x => x.dup) ? tag('疑似重複 ' + nums, 'amber') : tag('同車 ' + nums, 'blue'));
          }
          if ((c.chg || []).length) tags.push(tag(c.chg.join('、') + '改過', 'amber')); // 收貨人、備註 3 天內改過
          for (const f of c.flags || []) tags.push(tag(f.t, f.c, f.id));
          h += `<div class="mcard pkcard${qq ? ' hit' : ''}" role="button" tabindex="0" data-i="${c.i}" data-order="${esc(c.order)}"${custAttr({ c: c.cust, code: c.code, tax: c.tax })}>` +
            (c.plate ? `<div class="pkplate">${esc(c.plate)}${c.more ? ` 等 ${c.more + 1} 台` : ''}</div>` : c.wait ? '<div class="pkplate none wait">車還沒定</div>' // 1.3.0 收貨人二只寫「載貨-」
              : `<div class="pkplate none">${c.from === 'recv2' ? '車牌沒填' : '載貨人沒填'}</div>`) +
            (who.trim() || ph || c.day ? `<div class="pkwho">${esc(who.trim())}${ph ? '　' + ph : ''}${c.day ? '　' + esc(c.day) : ''}</div>` : '') + // 1.7.1 寫了哪天來載
            `<div class="t2 small">${ordH}</div>${c.dest ? `<div class="pkwho small">送到：${esc(c.dest)}</div>` : ''}<div class="otags">${tags.join('')}</div></div>`;
        }
        h += '</div>';
      }
      sh.body.querySelector('.pklist').innerHTML = h;
    };
    draw();
    inp.addEventListener('input', e => { if (!e.isComposing) draw(); });
    inp.addEventListener('compositionend', draw);
    inp.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || GCQ.isComposing(e)) return;
      const list = shown();
      if (list.length === 1) orderSheet(list[0].i, { label: '‹ 回取貨看板', fn: () => pickupSheet(inp.value) });
      else if (GCQ.phone()) inp.blur();
    });
    sh.body.addEventListener('click', e => {
      if (e.target.closest('a.tel')) return; // 點電話：直接打，不開詳細
      const c = e.target.closest('.pkcard');
      if (c) orderSheet(+c.dataset.i, { label: '‹ 回取貨看板', fn: () => pickupSheet(inp.value) });
    });
    if (!GCQ.phone()) setTimeout(() => inp.focus(), 30);
  }

  // ---------- 畫面 ----------
  let root = null, ws = null;
  // ====================== 1.6.0（倉庫工具 1.18.0）新的：左邊清單、右邊詳細 ======================
  // Mac 風選「新的」才有（預設；舊的＝1.5.1 的卡片；原本的版面完全不動）。電腦：左右兩欄；手機：清單 → 點進去 → ‹ 返回。
  // 只能看：沒有補登、已提需求、勾選出貨、備妥切換；問業務（複製文字）、看可接單可以。資料都是引擎（和倉庫工具同一份程式）算好的。
  function kcOldOn() { try { return localStorage.getItem('gcq-kcold') === '1'; } catch (e) { return false; } }
  const newOn = () => !!(GCQ.isMac && GCQ.isMac()) && !kcOldOn();
  function setKcOld(on) {
    try { if (on) localStorage.setItem('gcq-kcold', '1'); else localStorage.removeItem('gcq-kcold'); } catch (e) { /* 這支瀏覽器不能記：只有這次 */ }
    for (const b of document.querySelectorAll('[data-kcold-k]')) b.classList.toggle('on', (b.dataset.kcoldK === 'old') === !!on);
    if (!ui || !ws) return;
    ui.mdDetail = false;
    if (!syncTab()) paint();
  }
  GCQ.kcOld = kcOldOn; GCQ.setKcOld = setKcOld; // 外觀（core.js）也用同一個開關
  GCQ.kcRelayout = () => { if (ui && ws && root) { ui.mdDetail = false; if (!syncTab()) paint(); } }; // 版面換了（原本／Mac 風）
  // 新的沒有預警分頁（第一頁是今天要處理，預警的紅數字搬到依規格）；舊的沒有今天要處理
  function visTabs(w) {
    const nw = newOn(), al = (w.tabs || []).find(x => x.key === 'alert');
    return (w.tabs || []).filter(t => (nw ? t.key !== 'alert' : t.key !== 'inbox'))
      .map(t => (nw && t.key === 'spec' && al && al.n ? Object.assign({}, t, { n: al.n, tone: al.tone }) : t));
  }
  function syncTab() {
    if (!ws) return false;
    const want = newOn() ? (ws.tab === 'alert' ? 'inbox' : '') : (ws.tab === 'inbox' ? 'alert' : '');
    if (!want) return false;
    apply({ op: 'tab', tab: want });
    return true;
  }
  const modeHTML = () => `<span class="seg kmode" role="group" aria-label="庫存分析：新的或舊的"><button type="button" data-a="kcMode" data-v="new" class="${newOn() ? 'on' : ''}" title="左邊清單、右邊詳細；第一頁是今天要處理">新的</button><button type="button" data-a="kcMode" data-v="old" class="${newOn() ? '' : 'on'}" title="和以前一樣的卡片">舊的</button></span>`;
  const mdc = extra => `kmd${extra || ''}${GCQ.phone() ? ' nar ' + (ui.mdDetail ? 'det' : 'lst') : ''}`;
  const backH = label => (GCQ.phone() ? `<button type="button" class="btn sm kback" data-a="mdBack">‹ ${esc(label)}</button>` : '');
  const lvB = lv => LV[lv] || 'b-gray';
  const pickOf = (kind, groups) => {
    let g = groups.find(x => x.key === ui.pick[kind]);
    if (!g) g = groups.find(x => kind !== 'spec' || x.all > 0) || groups[0];
    ui.pick[kind] = g ? g.key : '';
    return g;
  };

  // ---------- 依規格（併進預警）、依客戶（客戶、交期） ----------
  function masterV(w) {
    const L = w.list;
    if (!L) return '';
    const kind = L.kind, g = pickOf(kind, L.groups);
    const label = kind === 'spec' ? '規格' : kind === 'date' ? '交期' : '客戶';
    let h = GCQ.phone() ? '' : filterHTML(w);
    h += `<div class="${mdc()}"><aside class="kml" aria-label="${label}清單">${mlistV(w, L, g ? g.key : '')}</aside><div class="kmr">${backH(label + '清單')}`;
    if (!g) return h + `<div class="card pad">${esc(L.empty)}</div></div></div>`;
    return h + dHeadV(w, g, kind) + gBodyV(L, g) + dFootV(w, g, kind) + '</div></div>';
  }
  function mlistV(w, L, cur) {
    const kind = L.kind, f = w.filter || {};
    // 1.12.0 依規格的抬頭一行寫完：只有庫存的幾種寫在下面那一段的標題（和網頁版一樣）
    const sum = String(L.summary || '').split('｜')[0], stkN = kind === 'spec' ? (/、(\d[\d,]*) 種只有庫存$/.exec(sum) || [])[1] : '';
    let h = `<div class="kmlh"><span class="t2 small"${stkN ? ` title="${esc(sum)}"` : ''}>${esc(stkN ? sum.split('、')[0] : sum)}</span>${f.active ? '<button type="button" class="lnk small" data-a="clear">清除篩選</button>' : ''}`;
    if (kind === 'spec') h += `<button type="button" class="chip${ui.onlyReq ? ' on' : ''}" data-a="onlyReq" aria-pressed="${!!ui.onlyReq}" title="只列來不及、今天要提、近期要提的規格">只看要提需求</button>`;
    h += '</div>';
    if (L.holdSum) h += `<p class="small c-a kmlx">${esc(L.holdSum)}（倉庫電腦設的）</p>`;
    h += '<div class="kmli" role="listbox" aria-label="清單">';
    let stock = false, n = 0;
    for (const g of L.groups) {
      if (kind === 'spec' && ui.onlyReq && !(g.lv >= 0 && g.lv <= 2)) continue;
      if (kind === 'spec' && g.stk && !stock) { stock = true; h += `<div class="kmlg">只有庫存（沒有訂單）${stkN ? stkN + ' 種' : ''}</div>`; }
      n++;
      const on = g.key === cur;
      let pill = '';
      if (kind === 'spec') { if (g.lv >= 0 && g.pill) pill = `<span class="badge ${lvB(g.lv)}">${esc(g.pill)}</span>`; } else { const t = (g.tags || [])[0]; if (t) pill = `<span class="badge ${TAG[t.tone] || 'b-gray'}">${esc(t.text)}</span>`; }
      const right = kind === 'spec' ? (g.right && g.all > 0 ? `<b class="r ${RIGHT[g.tone] || ''}">${esc(g.right)}</b>` : '') : (g.kg ? `<span class="r t2">${esc(g.kg)}</span>` : '');
      const title = kind === 'spec' ? (g.lt ? spLT(g.lt) : spWD(g.title)) : esc(g.lt || g.title);
      const tone = g.over ? ' ov' : /^d:today/.test(g.key) ? ' td' : '';
      h += `<button type="button" class="kmi${on ? ' on' : ''}${tone}" data-a="pick" data-v="${esc(g.key)}" role="option" aria-selected="${on}"${kind === 'spec' && g.lt ? ` title="${esc(g.title)}"` : ''}>`;
      if (kind === 'spec') h += `<span class="t1"><b>${title}</b></span><span class="t2">${pill}<span class="s">${esc(g.sub2 || '')}</span>${right}</span>`;
      else if (/^d:/.test(g.key)) h += `<span class="t1"><b class="nwr">${title}</b><span class="sp"></span>${right}</span><span class="t2">${pill}<span class="s">${esc(g.sub2 || g.sum)}</span></span>`; // 1.12.0 交期：標籤放第二行，「今天 12/29（二）」才不會斷成兩行
      else h += `<span class="t1"><b>${title}</b>${pill}<span class="sp"></span>${right}</span><span class="t2"><span class="s">${esc(g.sub2 || g.sum)}</span></span>`;
      h += `${GCQ.phone() ? PSVG.chev : ''}</button>`;
    }
    if (!n) h += `<p class="t2 small kmle">${ui.onlyReq ? '現在沒有要提需求的規格。' : esc(L.empty)}</p>`;
    h += '</div>';
    if (kind === 'spec' && w.alerts && w.alerts.text) h += `<div class="kmlf"><button type="button" class="btn sm line" data-a="alertCopy">${GCQ.ICO.cpy}複製預警（LINE）</button></div>`;
    return h;
  }
  function dHeadV(w, g, kind) {
    let pills = '';
    if (kind === 'spec') { if (g.pill) pills += `<span class="badge ${g.lv >= 0 ? lvB(g.lv) : g.lv === -1 ? 'b-green' : 'b-gray'}">${esc(g.pill)}</span>`; } else for (const t of g.tags || []) pills += `<span class="badge ${TAG[t.tone] || 'b-gray'}">${esc(t.text)}</span>`;
    let h = `<div class="kdh"><div class="kdt"><h2>${kind === 'spec' ? spWD(g.title) : esc(g.title)}</h2>${pills}</div><p class="t2">${esc(g.sum)}${kind === 'cust' && g.kg ? '｜合計 ' + esc(g.kg) : ''}</p></div>`;
    if (kind !== 'spec') return h;
    if ((g.kp || []).length) h += `<div class="kkp">${g.kp.map(t => `<div class="kt${t.tone ? ' t-' + esc(t.tone) : ''}"><span class="l">${esc(t.l)}</span><b>${esc(t.v)}</b>${esc(t.u || '')}${t.sub ? `<span class="s">${esc(t.sub)}</span>` : ''}</div>`).join('')}</div>`;
    const lines = [];
    if (g.al && g.al[0] && g.al[0].sub) lines.push(...g.al[0].sub.filter(x => /^首筆/.test(x)));
    for (const x of g.info || []) if (!/^(用完|開始缺|已提需求|可接)/.test(x.label)) lines.push(x.label + ' ' + x.text);
    if (lines.length) h += `<p class="kdl">${lines.map(esc).join('・')}</p>`;
    const req = (g.al && g.al[5] && g.al[5].l) || '';
    h += `<div class="kdreq"><span>已提需求：<b${req && g.al[5].sc === 'r' ? ' class="c-r"' : ''}>${req ? esc(req) : '還沒記錄'}</b>${req ? '' : '<span class="t2">（倉庫電腦記了才會出現）</span>'}</span><span class="grow"></span>${g.copy ? `<button type="button" class="btn sm line" data-copy="${esc(g.key)}">${GCQ.ICO.cpy}複製可接單（LINE）</button>` : ''}</div>`;
    if (!g.all) h += '<div class="card pad">這個規格沒有未交訂單。</div>';
    return h;
  }
  // 1.7.1 依規格的訂單表在筆電（1280、1366 寬）放不下：先把每一格左右的空白收小，還不夠就把業務寫到客戶下面，
  // 「扣庫後、缺口、備妥、狀態」不用往右捲就看得到；再窄才左右捲，狀態那一欄黏在右邊（mac.css .kdtab）。
  function fitTable(L, g, boxW) {
    let plan = colPlan(L, boxW, 0, true);
    if (plan.min <= boxW && !plan.wrap2) return { cols: L.cols, g, plan, cls: '' }; // 1.9.0 依客戶、依交期：規格會折行時也先收空白
    plan = colPlan(L, boxW, 1, true);
    if (plan.min <= boxW || L.kind !== 'spec') return { cols: L.cols, g, plan, cls: ' tight' };
    let cols = L.cols, cur = L.groups, one = g, t = 1;
    // 依序：業務寫到客戶下面 → 狀態後面的「逾期 N 天」「待確認」換到下一行 → 重量寫到未交下面 → 只照這個規格的訂單量
    const fold = (k, as) => {
      const at = cols.findIndex(c => c.k === k);
      if (at < 0) return;
      const cut = a => (Array.isArray(a) ? a.filter((x, i) => i !== at) : a);
      const f = x => Object.assign({}, x, { rows: x.rows.map(r => Object.assign({}, r, { c: cut(r.c), f: cut(r.f), [as]: r.c[at] })) });
      one = f(one); cur = cur.map(f); cols = cut(cols);
    };
    const steps = [() => fold('sales', 'sl'), () => { t = 2; }, () => fold('weight', 'wl'), () => { cur = [one]; }];
    for (const step of steps) {
      step();
      plan = colPlan({ kind: L.kind, cols, groups: cur }, boxW, t, true);
      if (plan.min <= boxW) break;
    }
    return { cols, g: one, plan, cls: t > 1 ? ' tight two' : ' tight' };
  }
  function gBodyV(L, g) {
    if (!g.rows.length) return '';
    if (GCQ.phone()) { // 手機：和舊的一樣的卡片（點訂單看詳細）
      const mx = ws.mx || {}, o = { open: ui.mopen, line: false };
      return '<div class="kdcards">' + (L.kind === 'spec' ? g.rows.map(r => orderCard(r, L, g, mx, o)).join('') : cardsB(g, L, mx, o)) + '</div>';
    }
    const t = fitTable(L, g, Math.max(320, (root.clientWidth || window.innerWidth) - 360));
    return `<div class="ktw kfixw kdtab k-${L.kind}"><table class="krows kfix${t.cls}" style="min-width:${t.plan.min}px">${t.plan.colgroup}<thead><tr>${t.cols.map(c => `<th class="${['al', 'ac', 'ar'][c.a]}">${esc(c.t)}</th>`).join('')}</tr></thead><tbody>${t.g.rows.map(r => rowHTML(r, t.cols, L.kind, t.g)).join('')}</tbody></table></div>`;
  }
  function dFootV(w, g, kind) {
    if (kind === 'cust' && (g.uses || []).length) {
      return `<div class="kduse"><h3>用到的規格<span class="t2">所有訂單照順序扣完</span></h3><table class="stbl"><thead><tr><th>規格</th><th class="ar">庫存</th><th class="ar">${esc(g.title)}要</th><th>扣完</th></tr></thead>
        <tbody>${g.uses.map(u => `<tr data-spec="${esc(u.s)}" class="click"><td class="nw">${spWD(u.s)}</td><td class="ar">${esc(u.st)}</td><td class="ar">${esc(u.n)}</td><td class="${u.t === 'short' ? 'c-r' : u.t === 'ok' ? 'c-g' : ''}">${esc(u.r)}</td></tr>`).join('')}</tbody></table></div>`;
    }
    if (kind === 'date' && g.over && g.askN) return `<div class="kdask"><span><b>${g.askN} 張已備妥、可出，卻還沒出</b><span class="t2">（ERP 還沒有銷貨單）</span></span><span class="grow"></span><button type="button" class="btn sm" data-a="askOver">問業務</button></div>`;
    return '';
  }

  // ---------- 今天要處理 ----------
  function inboxV(w) {
    const ib = w.inbox;
    if (!ib) return '';
    let c = ib.cats.find(x => x.key === ui.pick.inbox);
    if (!c) c = ib.cats.find(x => x.n > 0) || ib.cats[0];
    ui.pick.inbox = c.key;
    let h = `<div class="${mdc(' kin')}"><aside class="kml" aria-label="今天要處理的分類"><div class="kmlh"><span class="t2 small">還有 <b>${ib.total}</b> 件｜今天 ${esc(ib.today)}</span></div><div class="kmli" role="listbox" aria-label="分類">`;
    for (const x of ib.cats) {
      const on = x.key === c.key;
      h += `<button type="button" class="kmi cat c-${esc(x.tone)}${x.n ? '' : ' zero'}${on ? ' on' : ''}" data-a="pickCat" data-v="${esc(x.key)}" role="option" aria-selected="${on}"><span class="t1"><b>${esc(x.title)}</b><span class="sp"></span><span class="cn">${x.off ? '—' : x.n}</span></span><span class="t2"><span class="s">${esc(x.sub)}</span></span>${GCQ.phone() ? PSVG.chev : ''}</button>`;
    }
    h += `</div><p class="t2 small kmle">每一類解決了就自己消失（開了銷貨單、記了已提需求、補登完）；下一個工作日要出是預告，不算進件數。這裡只能看，要處理請到倉庫電腦。</p></aside><div class="kmr">${backH('分類')}`;
    const unit = c.key === 'req' ? '個規格' : c.key === 'missed' ? '張銷貨單' : '張訂單';
    const desc = c.key === 'missed' ? String(c.desc || '').replace('按「補登…」照銷貨單補打；', '這裡只能看，補登請到倉庫電腦；') : c.desc; // 查詢網頁不能補登
    h += `<div class="kdh"><div class="kdt"><h2>${esc(c.title)}${c.off ? '' : `：${c.n} ${unit}`}</h2></div><p class="t2">${esc(desc)}</p></div>`;
    if (c.off) return h + `<div class="card pad">${esc(c.off)}</div></div></div>`;
    if (!c.items.length) return h + '<div class="card pad c-g">這一類現在沒有要處理的。</div></div></div>';
    h += '<div class="kitw">';
    c.items.forEach((it, ix) => { h += itemV(c, it, ix); });
    return h + '</div></div></div>';
  }
  // 一件事一張卡（電腦、手機同一種：寬的時候左右排）
  function itemV(c, it, ix) {
    if (c.key === 'req') {
      const x = it.cells || [], v = k => (x[k] && x[k].t ? x[k].t.join(k === 5 ? '、' : ' ') : '');
      return `<div class="kit"><div class="k1"><span class="badge ${lvB(it.lv || 0)}">${esc(it.lbl)}</span><b class="sp">${spWD(it.spec)}</b></div>
        <div class="k2 t2"><span>目前庫存 <b>${esc(v(1))}</b></span><span>開始不足 <b>${esc(v(2))}</b></span><span>需補 <b class="c-r">${esc(v(3))}</b></span><span>最晚提需求 <b>${esc(v(4))}</b></span>${v(5) && v(5) !== '—' ? `<span${(it.cells[5] || {}).sc === 'r' ? ' class="c-r"' : ''}>已提需求 ${esc((it.cells[5] || {}).l || v(5))}</span>` : ''}</div>
        <div class="k3"><button type="button" class="btn sm" data-a="gotoSpec" data-v="${esc(it.spec)}">看依規格</button></div></div>`;
    }
    if (c.key === 'missed') {
      const d = it.doc || {};
      return `<div class="kit"><div class="k1"><b>${esc(d.c)}</b><span class="t2">銷貨單 ${esc(d.no)}・${esc(it.d)}</span></div>
        <div class="k2">${(d.l || []).map(l => `<span class="ln">${spWD(l.s)} <b>${esc(l.q)}</b></span>`).join('')}</div>
        ${d.mb ? `<div class="k3"><span class="small c-a">${esc(d.why || '')}</span></div>` : ''}</div>`;
    }
    const hd = it.hd || {}, b = hd.b || {}, ck = it.chk;
    const who = [b.who ? `<b>${esc(b.who)}</b>` : '', ...(b.extra || []).map(x => esc(x))].filter(Boolean).join('　');
    const ono = it.i >= 0 ? `<button type="button" class="lnk" data-a="chgOrder" data-v="${it.i}">${esc(hd.o || '')}</button>` : `<span class="t2">${esc(hd.o || '')}</span>`;
    return `<div class="kit${it.late ? ' late' : ''}${ck && ck.ack ? ' acked' : ''}"><div class="k1"><span class="dt${it.late ? ' c-r past' : ''}">${esc(it.d)}${it.ago ? `<span class="t2">・${esc(it.ago)}</span>` : ''}</span><b${custAttr(hd)}>${esc(hd.c || '')}</b>${ono}${hd.p ? `<span class="t2">｜${esc(hd.p)}</span>` : ''}</div>
      <div class="k1b">${stripHTML(b)}${chipsHTML(b)}${who ? `<span class="who">${who}</span>` : ''}${hd.s ? `<span class="t2">業務 ${esc(hd.s)}</span>` : ''}</div>${ck ? whStateHTML(ck) : ''}
      <div class="k2">${(it.l || []).map(l => `<span class="ln">${spWD(l.s)} <b>${esc(l.q)}</b>${l.kg ? `<span class="t2">（${esc(l.kg)}）</span>` : ''} <span class="${l.t === 'short' ? 'c-r' : l.t === 'ok' ? 'c-g' : 't2'}">${esc(l.st)}</span></span>`).join('')}${ck ? whLinesHTML(ck) : ''}</div>
      <div class="k3"><button type="button" class="btn sm" data-a="ask" data-v="${ix}">問業務</button>${it.short && it.spec ? `<button type="button" class="btn sm" data-a="gotoSpec" data-v="${esc(it.spec)}">看可接單</button>` : ''}</div></div>`;
  }

  // ---------- 變化：左邊分類和筆數；「全部」一類接一類 ----------
  function diffV(w) {
    const d = w.diff || {};
    const cats = d.cats || [], total = cats.reduce((a, c) => a + c.n, 0);
    let cur = ui.pick.diff || 'all';
    if (cur !== 'all' && !cats.some(c => c.key === cur)) cur = 'all';
    ui.pick.diff = cur;
    let h = `<div class="${mdc(' kdf')}"><aside class="kml" aria-label="變化的分類"><div class="kmlh"><b class="small">和上次分析比較</b>${d.base ? `<span class="t2 small">${esc(d.base)}</span>` : ''}</div><div class="kmli" role="listbox" aria-label="分類">`;
    const item = (key, title, n, tone) => `<button type="button" class="kmi cat${tone ? ' d-' + tone : ''}${n || key === 'all' ? '' : ' zero'}${cur === key ? ' on' : ''}" data-a="pickDiff" data-v="${key}" role="option" aria-selected="${cur === key}"><span class="t1">${tone ? '<i class="dot"></i>' : ''}<b>${esc(title)}</b><span class="sp"></span><span class="cn">${n}</span></span>${GCQ.phone() ? PSVG.chev : ''}</button>`;
    h += item('all', '全部', total, '');
    for (const c of cats) h += item(c.key, c.title, c.n, c.tone || '');
    h += `</div><div class="kmlf">${d.text ? `<button type="button" class="btn sm line" data-a="diffCopy">${GCQ.ICO.cpy}複製變化摘要（LINE）</button>` : ''}<button type="button" class="lnk small" data-a="chglog">變更紀錄</button></div></aside><div class="kmr">${backH('分類')}`;
    const cat = cats.find(c => c.key === cur);
    h += `<div class="kdh"><div class="kdt"><h2>${cur === 'all' ? '全部變化' : esc(cat.title)}</h2><span class="badge b-blue">${cur === 'all' ? total : cat.n} 處</span></div></div>`;
    if (d.err) return h + `<div class="card pad c-r">${esc(d.err)}</div></div></div>`;
    if (d.first) return h + `<div class="card pad">${esc(d.first)}</div></div></div>`;
    if (d.exclude) h += `<p class="small c-a">${esc(d.exclude)}</p>`;
    if (d.none) return h + `<div class="card pad">${esc(d.none)}</div></div></div>`;
    const show = k => cur === 'all' || cur === k;
    if (show('ord') && (d.ord || []).length) h += '<div class="kdsec ord">' + chgListH(d.ord, '收貨人、備註有改（業務改了這幾格；只差空白、標點的不算）', c => c.c + '｜' + c.o + '　' + c.f, true) + '</div>';
    for (const s of d.sections || []) {
      if (!show(s.key)) continue;
      h += `<div class="kdsec${s.key === 'worse' ? ' bad' : ''}"><h3>${esc(s.title)}<span class="t2">${s.n} 筆</span></h3>`;
      if (GCQ.phone()) {
        for (const r of s.rows) {
          const two = s.head[1] === '訂單', from = two ? 2 : 1;
          const title = two ? `<b>${esc(r[0])}</b><span class="t2">・${esc(r[1])}</span>` : `<b class="sp">${spW(r[0])}</b>`;
          h += `<div class="mcard dc"><div class="r1"><span class="t1">${title}</span></div><div class="kvs">${s.head.slice(from).map((hd, i) => (r[from + i] ? `<span class="kv"><span class="t2">${esc(hd)}</span> ${esc(r[from + i])}</span>` : '')).join('')}</div></div>`;
        }
      } else h += `<table class="stbl"><thead><tr>${s.head.map((x, i) => `<th style="width:${s.pct[i]}%">${esc(x)}</th>`).join('')}</tr></thead><tbody>${s.rows.map(r => `<tr>${r.map(x => `<td${String(x).includes('*') || /\d/.test(x) && String(x).length <= 12 ? ' class="nw"' : ''}>${String(x).includes('*') ? spWD(x) : esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
      h += '</div>';
    }
    if (cur !== 'all' && !(cat && cat.n)) h += '<div class="card pad c-g">這一類沒有變化。</div>';
    return h + '</div></div>';
  }

  // ---------- 畫面（電腦、手機） ----------
  function bodyNew(w) {
    switch (w.tab) {
      case 'inbox': return inboxV(w);
      case 'spec': case 'cust': return masterV(w);
      case 'short': return GCQ.phone() ? mShort(w) : shortHTML(w);
      case 'diff': return diffV(w);
    }
    return '';
  }
  function paintNew() {
    const w = ws;
    const phone = GCQ.phone();
    let h;
    if (phone) {
      h = `<div class="mk kn" data-mtab="${esc(w.tab)}"><div class="mhrow">${mHead(w)}<button type="button" class="mbtn mpk" data-m="pickup">取貨看板</button></div><div class="unseenbox">${unseenBar(w)}</div>${mTabs(w)}`;
      const list = (w.tab === 'spec' || w.tab === 'cust') && !ui.mdDetail;
      if (list) h += `<div class="mtools"><label class="msearch">${GCQ.ICO.sr}<input class="kq" type="search" placeholder="規格、客戶、工程、訂單" value="${esc((w.filter || {}).q || '')}" autocomplete="off" spellcheck="false" enterkeyhint="search" aria-label="搜尋"></label><span class="mtb">${mToolBtns(w).replace(/<button[^>]*data-m="more"[\s\S]*?<\/button>/, '')}</span></div><div class="mchipsbox">${mChips(w)}</div>`;
      h += `<div class="kbody mbody">${bodyNew(w)}</div><div class="kmodebox">${modeHTML()}</div></div>`;
    } else {
      // 1.12.0 檔案狀態寫在最上面的頁名旁邊（和倉庫工具一樣的一句），不用再佔一排
      const sk = ((w.head || {}).skipped || []).length;
      h = (barStat(w) ? '' : head(w)) + unseenBar(w) + `<div class="kbar">${tabsHTML(w)}${sk ? `<button type="button" class="lnk small" data-a="skipped">沒納入 ${sk} 筆 ›</button>` : ''}<span class="grow"></span>${modeHTML()}<button type="button" class="btn sm" data-a="pickup">取貨看板</button><button type="button" class="btn sm" data-a="chglog">變更紀錄</button>`;
      if (w.tab === 'spec' || w.tab === 'cust') h += `<button type="button" class="btn sm kcols" data-a="cols" aria-haspopup="menu">${esc(colsLabel())}</button><button type="button" class="btn sm" data-a="export">${GCQ.ICO.xls}匯出 Excel（${esc(w.exportWhat || '')}）</button>`;
      h += `</div><div class="kbody">${bodyNew(w)}</div>`;
    }
    const keepQ = root.querySelector('.kq') === document.activeElement;
    root.innerHTML = h;
    if (keepQ) { const q = root.querySelector('.kq'); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }
    fitHint();
    const bar = document.querySelector('.linebar');
    if (bar) bar.remove();
    if (ui.scrollTo) {
      const el = root.querySelector(`.kmi[data-v="${CSS.escape(ui.scrollTo)}"]`);
      ui.scrollTo = '';
      if (el) el.scrollIntoView({ block: 'nearest' });
    }
  }
  // 點了左邊清單、分類、返回…（新的才有的動作）；回傳有沒有處理
  function clickNew(a) {
    const v = a.dataset.v;
    switch (a.dataset.a) {
      case 'kcMode': setKcOld(v === 'old'); return true;
      case 'pick': { const L = ws.list; if (L) ui.pick[L.kind] = v; ui.mdDetail = true; paint(); if (GCQ.phone()) window.scrollTo(0, 0); return true; }
      case 'pickCat': ui.pick.inbox = v; ui.mdDetail = true; paint(); if (GCQ.phone()) window.scrollTo(0, 0); return true;
      case 'pickDiff': ui.pick.diff = v; ui.mdDetail = true; paint(); if (GCQ.phone()) window.scrollTo(0, 0); return true;
      case 'mdBack': ui.mdDetail = false; paint(); return true;
      case 'onlyReq': ui.onlyReq = !ui.onlyReq; paint(); return true;
      case 'gotoSpec': ui.pick.spec = v; ui.onlyReq = false; ui.mdDetail = true; ui.scrollTo = v; apply({ op: 'gotoSpec', spec: v }); return true;
      case 'ask': {
        const c = ((ws.inbox || {}).cats || []).find(x => x.key === ui.pick.inbox), it = c && c.items[+v];
        if (it && it.ask) copyText(it.ask).then(ok => toast(ok ? '已複製問業務的文字，貼到 LINE 傳給業務。' : '沒有複製成功', ok ? {} : { err: true }));
        return true;
      }
      case 'askOver': {
        const L = ws.list || {}, g = (L.groups || []).find(x => x.key === ui.pick[L.kind]);
        const t = g && g.ask;
        if (t) copyText(t).then(ok => toast(ok ? '已複製問業務的文字，貼到 LINE 傳給業務。' : '沒有複製成功', ok ? {} : { err: true }));
        return true;
      }
    }
    return false;
  }

  function paint() {
    if (!root || !ws) return;
    const w = ws;
    { const t = (w.tabs || []).find(x => x.key === 'alert'); GCQ.setBadge(t ? +t.n || 0 : 0, t ? t.tone : 0); }
    if (newOn()) { paintNew(); return; } // 1.6.0 新的（Mac 風）
    barStat(null);
    if (GCQ.phone()) { paintPhone(); lineBar(); return; }
    let h = head(w) + unseenBar(w) + `<div class="kbar">${tabsHTML(w)}<span class="grow"></span>${GCQ.isMac() ? modeHTML() : ''}<button type="button" class="btn sm" data-a="pickup">取貨看板</button><button type="button" class="btn sm" data-a="chglog">變更紀錄</button>`;
    if (w.tab === 'spec' || w.tab === 'cust') h += `<button type="button" class="btn sm kcols" data-a="cols" aria-haspopup="menu">${esc(colsLabel())}</button>`;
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
    fitHint();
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
    if (w.openSpec) { ui.open.add(w.openSpec); ui.scrollTo = w.openSpec; if (newOn()) { ui.pick.spec = w.openSpec; ui.mdDetail = true; } }
    const f = w.filter || {};
    setParams({ t: w.tab === (newOn() ? 'inbox' : 'alert') ? '' : w.tab, q: f.q || '', sh: f.short, un: f.unconf, sa: f.sales || '', g: w.custGroup === 'date' ? 'date' : '' });
    if (syncTab()) return; // 1.6.0 新的沒有預警分頁、舊的沒有今天要處理
    paint();
    if (w.openSpec && GCQ.phone()) openSpecM(w.openSpec); // 1.2.0 手機：直接開規格明細
  }
  function filterNow() {
    // 畫面上沒有的勾選（手機的篩選收在「篩選」裡）照目前的設定
    const f = (ws && ws.filter) || {};
    const q = root.querySelector('.kq');
    const val = (sel, key, prop) => { const x = root.querySelector(sel); return x ? x[prop] : f[key]; };
    apply({ op: 'filter', q: q ? q.value : (f.q || ''), short: !!val('.ksh', 'short', 'checked'), unconf: !!val('.kun', 'unconf', 'checked'), sales: val('.ksa', 'sales', 'value') || '', manual: !!val('.kma', 'manual', 'checked') });
  }
  const filterSoon = debounce(filterNow, 260);

  GCQ.view('kc', {
    // 1.2.0 離開庫存分析時把「已勾選 N 筆」那條拿掉（以前換到別的分頁還會留在畫面上）
    leave() {
      const bar = document.querySelector('.linebar');
      if (bar) bar.remove();
      if (ui) { ui.line = false; ui.sel.clear(); }
      barStat(null);
    },
    render(el, params) {
      root = el;
      const old = document.querySelector('.linebar');
      if (old) old.remove();
      ui = { open: new Set(), closed: new Set(), allOpen: false, line: false, sel: new Set(), dopen: new Map(), scrollTo: '', mopen: new Set(), pick: {}, mdDetail: false, onlyReq: false };
      if (!S.info.kc) { el.innerHTML = `<div class="card msgpage"><h2>沒有庫存分析</h2><p>${esc(S.info.kcNote || '')}</p></div>`; return; }
      // 網址帶的分頁、篩選、交期、規格
      safe(() => call('kc', { op: 'cols', cols: loadCols() })); // 1.3.0 多顯示的欄位（記在這台）
      safe(() => call('kc', { op: 'group', group: params.g === 'date' ? 'date' : '' }));
      safe(() => call('kc', { op: 'filter', q: params.q || '', short: params.sh === '1', unconf: params.un === '1', sales: params.sa || '' }));
      if (params.spec) apply({ op: 'gotoSpec', spec: params.spec });
      else apply({ op: 'tab', tab: params.t || (newOn() ? 'inbox' : 'alert') });
      el.addEventListener('click', e => {
        if (GCQ.phone() && phoneClick(e)) return;
        const t = e.target.closest('[data-tab]');
        if (t) {
          ui.line = false; ui.sel.clear(); ui.mdDetail = false; apply({ op: 'tab', tab: t.dataset.tab });
          if (GCQ.phone()) window.scrollTo(0, 0);
          return;
        }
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
          if (clickNew(a)) return; // 1.6.0 新的：清單、分類、返回、問業務
          switch (a.dataset.a) {
            case 'clear': apply({ op: 'clear' }); return;
            case 'alertCopy': copyLine(ws.alerts && ws.alerts.text, '預警'); return;
            case 'shortCopy': copyLine(ws.short && ws.short.message, '缺口'); return;
            case 'diffCopy': copyLine(ws.diff && ws.diff.text, '變化摘要'); return;
            case 'export': xlsx({ what: 'kc' }); return;
            case 'pickup': pickupSheet(''); return;
            case 'chglog': chgSheet(); return; // 1.3.0 變更紀錄
            case 'cols': colsMenu(a); return;
            case 'chgOrder': orderSheet(+a.dataset.v); return; // 變化分頁：收貨人、備註改過的那一筆
            case 'unseen': unseenSheet(); return;
            case 'unseenAck': ackUnseen(unseenList(ws)); paint(); toast('知道了：之後有新的改動才會再出現。'); return;
            case 'openAll': ui.allOpen = !ui.allOpen; if (!ui.allOpen) { ui.open.clear(); } paint(); return;
            case 'openAll2': { // 1.5.1 Mac 風上面那顆：全部打開了就全部收起，不然全部展開
              const gs = ((ws || {}).list || {}).groups || [];
              const all = gs.length && [...document.querySelectorAll('.kgroups > section.kg')].every(x => x.classList.contains('open'));
              ui.allOpen = false; ui.open.clear(); ui.closed.clear();
              for (const g of gs) (all ? ui.closed : ui.open).add(g.key);
              paint(); return;
            }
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
        const oh = e.target.closest('tr.oh2'); // 1.3.0 點訂單抬頭：訂單詳細
        if (oh) { orderSheet(+oh.dataset.oi); return; }
        const tr = e.target.closest('tr[data-spec]');
        if (tr && !ui.line) {
          if (ws.tab === 'alert' || ws.tab === 'short' || ws.tab === 'cust') apply({ op: 'gotoSpec', spec: tr.dataset.spec });
        }
      });
      // 注音、手寫還在選字時先不搜尋（選好字才搜）
      // 1.2.1 電腦版：視窗變寬變窄時重排欄寬（規格、工程分到的寬度照視窗算）
      let lastW = el.clientWidth;
      if (window.ResizeObserver) new ResizeObserver(debounce(() => {
        const nw = el.clientWidth;
        if (Math.abs(nw - lastW) < 8 || GCQ.phone() || !ws || (ws.tab !== 'spec' && ws.tab !== 'cust')) { lastW = nw; return; }
        lastW = nw;
        if (root === el && el.isConnected && !document.querySelector('.ctxmenu')) paint();
      }, 150)).observe(el);
      el.addEventListener('input', e => { if (e.target.classList.contains('kq') && !e.isComposing) filterSoon(); });
      el.addEventListener('compositionend', e => { if (e.target.classList.contains('kq')) filterSoon(); });
      el.addEventListener('change', e => {
        if (e.target.matches('.ksh,.kun,.ksa,.kma')) filterNow();
        if (e.target.matches('.kso')) apply({ op: 'sort', sort: e.target.value, desc: false });
      });
      el.addEventListener('keydown', e => { // 收貨人、備註改過的那一筆：Enter 打開那張訂單
        const c = e.target.closest && e.target.closest('.chg.click');
        if (c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); c.click(); }
      });
      el.addEventListener('keydown', e => {
        if (!e.target.classList.contains('kq')) return;
        if (e.key === 'Escape' && e.target.value) { e.target.value = ''; filterNow(); }
        if (e.key === 'Enter' && GCQ.phone() && !GCQ.isComposing(e)) { filterNow(); e.target.blur(); } // 手機：按「搜尋」收鍵盤
      });
      el.addEventListener('contextmenu', e => {
        const cc = e.target.closest('[data-code],[data-tax]'); // 1.7.0 客戶名稱：複製客戶、客戶代號、統一編號
        if (cc && !e.target.closest('tr[data-i]')) { e.preventDefault(); custMenu(cc, e.clientX, e.clientY); return; }
        const tr = e.target.closest('tr[data-i]');
        if (!tr) return;
        e.preventDefault();
        const cells = [...tr.querySelectorAll('td:not(.ck)')].map(td => (td.getAttribute('title') || td.textContent).trim());
        const i = +tr.dataset.i;
        const f = findRowM(i), L = (ws && ws.list) || {};
        // 1.3.0 方案二（依客戶、依交期）：訂單、客戶、工程、業務在抬頭，複製這一列照樣有（貼到 Excel、LINE）
        const text = f && L.kind !== 'spec' ? rowCopyB(f.g, f.r, L) : cells.join('\t');
        const no = f ? orderOfRow(f.g, f.r, L) : '';
        const items = [['訂單詳細（收貨人、備註）', () => orderSheet(i)], null, ['複製這一列', async () => { if (await copyText(text)) toast('已複製這一列。'); }]];
        if (no) items.push(['複製完整訂單號', async () => { if (await copyText(no)) toast('已複製「' + no + '」。'); }]);
        const fr = f && f.r; // 1.7.0 客戶代號、統一編號
        if (fr && fr.code) items.push(['複製客戶代號「' + fr.code + '」', async () => { if (await copyText(fr.code)) toast('已複製客戶代號 ' + fr.code + '。'); }]);
        if (fr && fr.tax) items.push(['複製統一編號「' + fr.tax + '」', async () => { if (await copyText(fr.tax)) toast('已複製統一編號 ' + fr.tax + '。'); }]);
        items.push(['看這個規格的可接單', () => apply({ op: 'gotoSpec', spec: tr.dataset.spec })]);
        GCQ.grid.menu(e.clientX, e.clientY, items);
      });
    }
  });
  // 1.7.0（倉庫工具 1.19.0）客戶名稱的小選單：複製客戶、客戶代號、統一編號
  function custMenu(el, x, y) {
    const c = el.dataset.cc || el.textContent.trim(), code = el.dataset.code || '', tax = el.dataset.tax || '';
    const items = [];
    if (c) items.push(['複製客戶「' + GCQ.grid.copyPreview(c, 16) + '」', async () => { if (await copyText(c)) toast('已複製「' + c + '」。'); }]);
    if (code) items.push(['複製客戶代號「' + code + '」', async () => { if (await copyText(code)) toast('已複製客戶代號 ' + code + '。'); }]);
    if (tax) items.push(['複製統一編號「' + tax + '」', async () => { if (await copyText(tax)) toast('已複製統一編號 ' + tax + '。'); }]);
    if (items.length) GCQ.grid.menu(x, y, items);
  }
  // 對話框、拉出來的頁（訂單詳細、取貨看板）不在 el 裡：掛在 document
  document.addEventListener('contextmenu', e => {
    if (e.defaultPrevented) return; // 清單、表格自己處理過了
    const cc = e.target.closest && e.target.closest('.sheet [data-code], .sheet [data-tax]');
    if (!cc) return;
    e.preventDefault();
    custMenu(cc, e.clientX, e.clientY);
  });
  // 1.3.0 方案二：一列那張單的抬頭（同一張單的列接在有抬頭的那一列後面）
  function headOfRow(g, r) {
    for (let j = g.rows.indexOf(r); j >= 0; j--) if (g.rows[j].hd) return g.rows[j].hd;
    return null;
  }
  function orderOfRow(g, r, L) {
    const k = (L.cols || []).findIndex(c => c.k === 'order');
    if (k >= 0) return r.c[k] || '';
    const hd = headOfRow(g, r);
    return hd ? hd.o : '';
  }
  // 複製這一列（方案二）：訂單、客戶、工程（全名）、業務，再接表格上的每一格、專案代號
  function rowCopyB(g, r, L) {
    const hd = headOfRow(g, r) || {};
    const cells = (L.cols || []).map((c, k) => (r.f && r.f[k]) || r.c[k] || '');
    const pc = r.pc || ((hd.b || {}).pc || '');
    return [hd.o || '', hd.c || (L.kind === 'cust' ? g.title : ''), hd.pf || hd.p || '', hd.s || '', ...cells, pc].join('\t');
  }
})();
