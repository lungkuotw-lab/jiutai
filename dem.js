'use strict';
// 1.10.0（倉庫工具 1.22.0）需求單：今年、去年做過的每一張，新的在上面；點開看內容，下載和公司電腦上一樣的整本 Excel。
// 只能看：做新的、改以前的在公司的倉庫工具。內容和檔案都是引擎（qengine_demand.go）做的。
// 1.11.0（倉庫工具 1.23.0）每一個規格寫到了沒、早幾天晚幾天；可以只看還沒到的。
// 1.11.1（倉庫工具 1.23.1）「看 A4」：印出來的樣子（引擎排好、dmpage.js 畫，和倉庫工具的 A4 預覽同一份；這裡不能改）。
(() => {
  const { esc, call, xlsx, setParams, debounce, toast } = GCQ;
  const wbr = s => esc(s).replace(/\*/g, '*<wbr>');
  const state = x => (x.z ? `<b class="z t-${esc(x.zt)}">${esc(x.z)}</b>${x.zs ? ` <span class="zs">${esc(x.zs)}</span>` : ''}` : '');
  function lineCard(x) { // 手機：一個規格一塊
    return `<div class="dqc"><b class="s">${wbr(x.s)}</b>${x.z ? `<div>${state(x)}</div>` : ''}<div class="r"><span class="q">轉撥 <b>${esc(x.q)}</b>${x.ps ? `<span class="t2">（${esc(x.ps)}）</span>` : ''}</span><span class="t2">當時庫存 ${esc(x.st)}</span></div>
      ${x.n ? `<div class="n">${esc(x.n)}</div>` : ''}<div class="t3 small">${esc(x.i || '沒有品號')}</div></div>`;
  }
  function body(s, find) {
    const more = find && s.l.length < s.n ? `<p class="t2 small dqm">這張共 ${s.n} 個規格，這裡只列${find === 'q' ? '找到' : '還沒到'}的 ${s.l.length} 個。</p>` : '';
    const z = s.l.some(x => x.z);
    if (GCQ.phone()) return `<div class="dql">${s.l.map(lineCard).join('')}</div>${more}`;
    return `<div class="dqw"><table class="dqt"><thead><tr><th>品號</th><th>規格</th><th class="ar">轉撥數量</th>${z ? '<th>到了沒</th>' : ''}<th class="ar">包裝定量</th><th class="ar">高成倉庫存<span class="t3 sm">做的時候</span></th><th>備註</th></tr></thead>
      <tbody>${s.l.map(x => `<tr><td class="i">${esc(x.i)}</td><td class="s">${esc(x.s)}</td><td class="ar"><b>${esc(x.q)}</b></td>${z ? `<td class="zz">${state(x)}</td>` : ''}<td class="ar">${esc(x.p || '')}</td><td class="ar">${esc(x.st)}</td><td class="n">${esc(x.n || '')}</td></tr>`).join('')}</tbody></table></div>${more}`;
  }
  GCQ.view('dem', {
    render(el, params) {
      const st = { q: params.q || '', wait: false, open: new Set(params.d ? [params.d] : []), touched: !!params.d, a4: new Set() };
      el.innerHTML = `<div class="tools"><label class="search">${GCQ.ICO.sr}<input class="inp q" type="search" placeholder="找規格，例如 6 15" aria-label="找規格" autocomplete="off" spellcheck="false" enterkeyhint="search"></label><button type="button" class="chip dqwait" aria-pressed="false" hidden></button></div>
        <p class="t2 small dqn">給斗六成品倉叫貨的「轉撥高成倉需求單」，新的在上面。這裡只能看和下載，列的是倉庫工具做的；以前自己在 Excel 打的分頁，要看公司電腦的那一本。</p><div class="dem"></div>`;
      const q = el.querySelector('.q'), box = el.querySelector('.dem'), chip = el.querySelector('.dqwait');
      q.value = st.q;
      let r = null;
      const draw = () => {
        if (r.none) { box.innerHTML = `<div class="card msgpage" style="margin:0"><p>${esc(r.none)}</p></div>`; return; }
        if (!r.n) { box.innerHTML = '<div class="card msgpage" style="margin:0"><p>還沒有做過需求單。</p></div>'; return; }
        const all = r.years.flatMap(y => y.sheets), only = !!st.q || st.wait;
        chip.hidden = !r.st || (!r.wait && !st.wait);
        chip.textContent = `只看還沒到的 ${r.wait} 個`;
        chip.classList.toggle('on', st.wait); chip.setAttribute('aria-pressed', st.wait);
        if (!all.length && !st.q) { box.innerHTML = '<div class="card msgpage" style="margin:0"><p>叫的都到了。</p></div>'; return; }
        if (!all.length) { box.innerHTML = `<div class="card msgpage" style="margin:0"><p>沒有哪一張有「${esc(st.q)}」。規格可以只打數字，例如「6 15」。</p></div>`; return; }
        if (!st.touched && !only) st.open = new Set([all[0].uid]); // 最新的那一張先打開
        box.innerHTML = r.years.filter(y => y.sheets.length).map(y => `<section class="dqy"><div class="dqyh"><h2 class="h2">${y.y} 年<span class="hsub">${only ? `找到 ${y.sheets.length} 張` : `${y.n} 張`}</span></h2><button type="button" class="btn sm" data-xls="${y.y}">${GCQ.ICO.xls}下載「${esc(y.file)}」</button></div>
          ${y.sheets.map(s => { const on = only || st.open.has(s.uid); return `<article class="card dqs${on ? ' on' : ''}" data-uid="${esc(s.uid)}"><button type="button" class="dqh" data-uid="${esc(s.uid)}" aria-expanded="${on}"><span class="tri" aria-hidden="true"></span><b>${esc(s.d)}</b><span class="badge b-gray">${esc(s.tab)}</span><span class="x">${s.n} 個規格</span><span class="x">${esc(s.t)}</span><span class="x">預計 ${esc(s.a)}到倉</span>${s.now ? `<b class="now t-${esc(s.nt)}">${esc(s.now)}</b>` : ''}</button>${on ? `<div class="dqb">${(s.c || []).map(t => `<p class="dqg">${esc(t)}</p>`).join('')}${s.l.length ? body(s, st.q ? 'q' : st.wait ? 'w' : '') : ''}<div class="dqp"><button type="button" class="btn sm" data-a4="${esc(s.uid)}" aria-expanded="${st.a4.has(s.uid)}">${st.a4.has(s.uid) ? '收起 A4' : '看 A4 印出來的樣子'}</button>${s.at ? `<span class="t3 small">${esc(s.at)} 存的</span>` : ''}</div>${st.a4.has(s.uid) ? `<div class="dqa4" data-uid="${esc(s.uid)}"></div>` : ''}</div>` : ''}</article>`; }).join('')}</section>`).join('');
        paint();
      };
      const paint = () => box.querySelectorAll('.dqa4').forEach(d => { // 跟著寬度縮放；手機左右滑
        const w = d.clientWidth;
        if (!w || d.dataset.w === String(w)) return;
        d.dataset.w = w;
        try { const v = call('demSheet', { q: d.dataset.uid }); d.innerHTML = window.dmPageHTML(v, Math.max(.62, Math.min(1.15, w / v.w))); } catch (e) { d.textContent = e.message; }
      });
      new ResizeObserver(paint).observe(box);
      const load = () => { try { r = call('demand', { q: st.q, wait: st.wait }); } catch (e) { r = { none: e.message }; } draw(); };
      const run = debounce(() => { st.q = q.value.trim(); setParams({ q: st.q }); load(); }, 220);
      q.addEventListener('input', run);
      chip.addEventListener('click', () => { st.wait = !st.wait; load(); });
      q.addEventListener('keydown', e => { if (e.key === 'Escape' && q.value) { e.stopPropagation(); q.value = ''; run(); } });
      box.addEventListener('click', e => {
        const d = e.target.closest('[data-xls]');
        if (d) { xlsx({ what: 'demand', year: +d.dataset.xls }); return; }
        const a = e.target.closest('[data-a4]');
        if (a) {
          const u = a.dataset.a4;
          if (st.a4.has(u)) st.a4.delete(u); else st.a4.add(u);
          draw();
          const b = box.querySelector(`[data-a4="${CSS.escape(u)}"]`);
          if (b) b.focus({ preventScroll: true });
          return;
        }
        const h = e.target.closest('.dqh');
        if (!h || st.q || st.wait) return;
        const u = h.dataset.uid;
        st.touched = true;
        if (st.open.has(u)) st.open.delete(u); else st.open.add(u);
        draw();
        const b = box.querySelector(`.dqh[data-uid="${CSS.escape(u)}"]`);
        if (b) b.focus({ preventScroll: true });
      });
      load();
      if (params.d) { const a = box.querySelector(`article[data-uid="${CSS.escape(params.d)}"]`); if (a) a.scrollIntoView({ block: 'start' }); else if (r && !r.none) toast('那一張需求單已經不在了。'); }
    }
  });
})();
