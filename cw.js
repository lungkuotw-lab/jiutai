'use strict';
// 查詢網頁的「儲位」：照儲位管理的配置畫平面圖（直的＝前門在下、橫的＝前門在左），找規格（和儲位管理同一套找法）、
// 點一格看放什麼、複製儲位清單、匯出圖檔（PNG）。
(() => {
  const { esc, call, setParams, toast, copyLine, download, debounce, S } = GCQ;
  const C = { bg: '#E8ECF1', paper: '#FFFFFF', wall: '#3A4048', grid: '#E9EDF2', grid5: '#D3D9E1', ink: '#1B1F24', steel: '#5B6470',
    match: '#FFB300', matchBg: '#FFF4CC', empty: '#A3ACB9', doorInk: '#00F8F8', sel: '#2F6BFF' };
  const WALL = 15, FONT = '"Microsoft JhengHei UI","Microsoft JhengHei","Noto Sans TC","PingFang TC",sans-serif';
  const col = (s, d) => (/^#?[0-9a-fA-F]{6}$/.test(String(s || '').trim()) ? '#' + String(s).trim().replace('#', '') : d);
  const linesOf = s => String(s || '').split('\n').map(x => x.trim()).filter(Boolean);
  const order = k => ({ area: 0, slot: 1, label: 2 }[k] ?? 3);

  // 換算：直的 (x, y)；橫的 u＝−y、v＝x（和儲位管理一樣）
  function xf(lay, land, W, H, pad) {
    const bw = (land ? lay.L : lay.W) + 2 * WALL, bh = (land ? lay.W : lay.L) + 2 * WALL;
    const k = Math.min((W - 2 * pad) / bw, (H - 2 * pad) / bh);
    const ox = (W - bw * k) / 2, oy = (H - bh * k) / 2;
    return {
      k, land,
      pt(x, y) { return land ? [ox + (lay.L + WALL - y) * k, oy + (x + WALL) * k] : [ox + (x + WALL) * k, oy + (y + WALL) * k]; },
      rect(x, y, w, h) {
        const [ax, ay] = this.pt(x, y), [bx, by] = this.pt(x + w, y + h);
        return { l: Math.min(ax, bx), t: Math.min(ay, by), r: Math.max(ax, bx), b: Math.max(ay, by) };
      }
    };
  }
  function rr(g, r, rad) {
    const w = r.r - r.l, h = r.b - r.t;
    rad = Math.max(0, Math.min(rad, w / 2, h / 2));
    g.beginPath();
    g.moveTo(r.l + rad, r.t); g.arcTo(r.r, r.t, r.r, r.b, rad); g.arcTo(r.r, r.b, r.l, r.b, rad);
    g.arcTo(r.l, r.b, r.l, r.t, rad); g.arcTo(r.l, r.t, r.r, r.t, rad); g.closePath();
  }
  // fit：一行一項，放不下就縮小字（最小 7px），再放不下就截掉
  function fit(g, items, w, h, pref, weight) {
    let px = Math.max(7, Math.min(pref, h / Math.max(1, items.length) / 1.2));
    for (; px >= 7; px *= 0.9) {
      g.font = `${weight} ${px}px ${FONT}`;
      if (items.every(s => g.measureText(s).width <= w) && items.length * px * 1.2 <= h + 0.5) break;
    }
    px = Math.max(7, px);
    g.font = `${weight} ${px}px ${FONT}`;
    const max = Math.max(1, Math.floor(h / (px * 1.2)));
    let out = items.slice(0, max);
    if (items.length > max && out.length) out[out.length - 1] = out[out.length - 1] + '…';
    out = out.map(s => {
      if (g.measureText(s).width <= w) return s;
      let t = s;
      while (t.length > 1 && g.measureText(t + '…').width > w) t = t.slice(0, -1);
      return t + '…';
    });
    return { px, lines: out };
  }
  function drawLines(g, f, r, ink) {
    const lh = f.px * 1.2;
    let y = (r.t + r.b) / 2 - (f.lines.length * lh) / 2 + lh / 2;
    g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const s of f.lines) { g.fillText(s, (r.l + r.r) / 2, y); y += lh; }
  }
  function paint(g, lay, T, W, H, hits, selId) {
    g.fillStyle = C.bg; g.fillRect(0, 0, W, H);
    const outer = T.rect(-WALL, -WALL, lay.W + 2 * WALL, lay.L + 2 * WALL), inner = T.rect(0, 0, lay.W, lay.L);
    g.fillStyle = C.wall; g.fillRect(outer.l, outer.t, outer.r - outer.l, outer.b - outer.t);
    g.fillStyle = C.paper; g.fillRect(inner.l, inner.t, inner.r - inner.l, inner.b - inner.t);
    // 格線：每 1 公尺淡、每 5 公尺深
    g.lineWidth = Math.max(1, T.k);
    for (let x = 100; x < lay.W; x += 100) {
      const [ax, ay] = T.pt(x, 0), [bx, by] = T.pt(x, lay.L);
      g.strokeStyle = x % 500 === 0 ? C.grid5 : C.grid; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
    }
    for (let y = 100; y < lay.L; y += 100) {
      const [ax, ay] = T.pt(0, y), [bx, by] = T.pt(lay.W, y);
      g.strokeStyle = (lay.L - y) % 500 === 0 ? C.grid5 : C.grid; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
    }
    const lw = Math.max(1, 2.5 * T.k);
    const objs = (lay.objs || []).slice().sort((a, b) => order(a.kind) - order(b.kind));
    const rects = [];
    for (const o of objs) {
      const r = T.rect(o.x, o.y, o.w, o.h);
      const pref = (o.size || 0) * T.k;
      if (o.kind === 'slot') {
        const hit = hits.has(o.id);
        g.fillStyle = hit ? C.matchBg : C.paper; g.fillRect(r.l, r.t, r.r - r.l, r.b - r.t);
        g.lineWidth = hit ? Math.max(3, 9 * T.k) : lw; g.strokeStyle = hit ? C.match : (o.id === selId ? C.sel : C.ink);
        g.strokeRect(r.l, r.t, r.r - r.l, r.b - r.t);
        const pad = Math.max(2, 7 * T.k);
        const inn = { l: r.l + pad, t: r.t + pad, r: r.r - pad, b: r.b - pad };
        if (inn.r <= inn.l || inn.b <= inn.t) { rects.push({ o, r }); continue; }
        const code = String(o.code || '').trim();
        if (code) {
          let px = Math.max(7, (pref || 28 * T.k));
          g.font = `700 ${px}px ${FONT}`;
          while (px > 7 && g.measureText(code).width + px > inn.r - inn.l) { px *= 0.88; g.font = `700 ${px}px ${FONT}`; }
          const tw = g.measureText(code).width + px * 0.66, th = px * 1.25;
          const cx = (inn.l + inn.r) / 2;
          const tr = { l: cx - tw / 2, t: inn.b - th, r: cx + tw / 2, b: inn.b };
          g.fillStyle = col(o.tag, C.steel); rr(g, tr, Math.max(2, px / 4)); g.fill();
          g.fillStyle = C.paper; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(code, cx, (tr.t + tr.b) / 2 + px * 0.04);
          inn.b = tr.t - Math.max(1, px / 5);
        }
        let items = linesOf(o.text), ink = col(o.ink, C.ink);
        if (!items.length) { items = ['空']; ink = C.empty; }
        if (inn.b - inn.t > 6) drawLines(g, fit(g, items, inn.r - inn.l, inn.b - inn.t, pref || 28 * T.k, 400), inn, ink);
        rects.push({ o, r });
      } else if (o.kind === 'area') {
        g.lineWidth = lw; g.strokeStyle = C.ink; g.fillStyle = C.paper;
        if (o.shape === 'ellipse') {
          g.beginPath(); g.ellipse((r.l + r.r) / 2, (r.t + r.b) / 2, (r.r - r.l) / 2, (r.b - r.t) / 2, 0, 0, Math.PI * 2); g.fill(); g.stroke();
        } else if (o.shape === 'round') { rr(g, r, Math.min(r.r - r.l, r.b - r.t) * 0.14); g.fill(); g.stroke(); }
        else { g.fillRect(r.l, r.t, r.r - r.l, r.b - r.t); g.strokeRect(r.l, r.t, r.r - r.l, r.b - r.t); }
        name(g, o, r, Math.max(2, 12 * T.k), pref || 40 * T.k);
      } else if (o.kind === 'label') {
        const rad = Math.max(2, Math.min(r.r - r.l, r.b - r.t) * 0.18);
        if (String(o.tag || '').trim()) { g.fillStyle = col(o.tag, C.steel); rr(g, r, rad); g.fill(); name(g, o, r, 5 * T.k, pref || 30 * T.k, C.paper); }
        else { g.fillStyle = C.paper; rr(g, r, rad); g.fill(); g.lineWidth = Math.max(1, 2 * T.k); g.strokeStyle = '#7A8494'; g.stroke(); name(g, o, r, 4 * T.k, pref || 22 * T.k); }
      } else if (o.kind === 'door') {
        g.lineWidth = Math.max(1, 2 * T.k); g.strokeStyle = C.ink; g.fillStyle = C.paper;
        if (o.door === 'roll') { rr(g, r, Math.min(r.r - r.l, r.b - r.t) / 2); g.fill(); g.stroke(); }
        else { g.fillRect(r.l, r.t, r.r - r.l, r.b - r.t); g.strokeRect(r.l, r.t, r.r - r.l, r.b - r.t); }
        const s = linesOf(o.text).join(' ');
        if (s) {
          const px = Math.max(8, (pref || 40 * T.k));
          g.font = `700 ${px}px ${FONT}`;
          const w = g.measureText(s).width, cx = (r.l + r.r) / 2, cy = (r.t + r.b) / 2;
          g.fillStyle = '#000'; g.fillRect(cx - w / 2 - 3, cy - px * 0.65, w + 6, px * 1.3);
          g.fillStyle = C.doorInk; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, cx, cy);
        }
      }
    }
    return rects;
  }
  function name(g, o, r, pad, pref, inkDef) {
    const inn = { l: r.l + pad, t: r.t + pad, r: r.r - pad, b: r.b - pad };
    const items = linesOf(o.text);
    if (!items.length || inn.r <= inn.l || inn.b <= inn.t) return;
    const f = fit(g, items, inn.r - inn.l, inn.b - inn.t, pref, 700);
    if (String(o.bg || '').trim()) {
      const w = Math.max(...f.lines.map(s => g.measureText(s).width)), lh = f.px * 1.2, cy = (inn.t + inn.b) / 2, cx = (inn.l + inn.r) / 2;
      g.fillStyle = col(o.bg, '#000'); g.fillRect(cx - w / 2 - 3, cy - f.lines.length * lh / 2 - 3, w + 6, f.lines.length * lh + 6);
    }
    drawLines(g, f, inn, col(o.ink, inkDef || C.ink));
  }

  GCQ.view('cw', {
    render(el, params) {
      const v = call('cw', {});
      if (v.none) { el.innerHTML = `<div class="card msgpage"><h2>沒有儲位的資料</h2><p>${esc(v.none)}</p></div>`; return; }
      const lay = { W: v.layout.w, L: v.layout.l, objs: v.layout.objs || [] };
      let land = params.o ? params.o === 'h' : window.innerWidth > 900 && lay.L > lay.W * 1.15;
      let hits = new Set(), selId = 0, rects = [], zoom = 1;
      el.innerHTML = `<div class="tools"><label class="search">${GCQ.ICO.sr}<input class="inp cq" type="search" placeholder="找規格，例如 6 15；也可以打儲位編號或品名" autocomplete="off" spellcheck="false" enterkeyhint="search"></label>
        <button type="button" class="btn" data-a="rot"></button><span class="zoom"><button type="button" class="btn" data-a="zout" aria-label="縮小">－</button><button type="button" class="btn" data-a="zin" aria-label="放大">＋</button></span><span class="grow"></span>
        <button type="button" class="btn" data-a="list">${GCQ.ICO.cpy}複製儲位清單</button><button type="button" class="btn" data-a="png">${GCQ.ICO.xls}匯出圖檔</button></div>
        <div class="small t2 cmsg"></div><div class="cwbox card"><canvas></canvas><div class="cwpop" hidden></div></div>
        <p class="small t3">儲位管理 ${esc(v.saved || '')} 存的配置｜共 ${v.slots} 格。點一格看放什麼。</p>`;
      const box = el.querySelector('.cwbox'), cv = box.querySelector('canvas'), pop = box.querySelector('.cwpop'), msg = el.querySelector('.cmsg');
      const q = el.querySelector('.cq');
      q.value = params.q || '';
      const rot = el.querySelector('[data-a=rot]');
      function draw() {
        rot.textContent = land ? '改成直的（前門在下）' : '改成橫的（前門在左）';
        const W = Math.round(box.clientWidth * zoom);
        const ratio = land ? (lay.W + 2 * WALL) / (lay.L + 2 * WALL) : (lay.L + 2 * WALL) / (lay.W + 2 * WALL);
        const H = Math.max(260, Math.min(W * ratio + 40, (land ? 900 : 2400) * zoom));
        const dpr = window.devicePixelRatio || 1;
        cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
        cv.style.width = W + 'px'; cv.style.height = H + 'px';
        const g = cv.getContext('2d');
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        const T = xf(lay, land, W, H, 34);
        rects = paint(g, lay, T, W, H, hits, selId);
      }
      function search() {
        const s = q.value.trim();
        setParams({ q: s, o: params.o || '' });
        hits = new Set(s ? call('cwMatch', { q: s }) : []);
        pop.hidden = true; selId = 0;
        if (!s) msg.textContent = '';
        else if (!hits.size) msg.textContent = `沒有找到「${s}」。規格只打數字時要照順序（例如 6 15 找 6*15）。`;
        else {
          const codes = (lay.objs || []).filter(o => hits.has(o.id)).map(o => o.code || '（沒有編號）');
          msg.innerHTML = `找到 <b>${hits.size}</b> 格：${esc(codes.join('、'))}`;
        }
        draw();
      }
      cv.addEventListener('click', e => {
        const b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
        const hit = rects.slice().reverse().find(({ r }) => x >= r.l && x <= r.r && y >= r.t && y <= r.b);
        if (!hit) { pop.hidden = true; selId = 0; draw(); return; }
        selId = hit.o.id;
        draw();
        const items = linesOf(hit.o.text);
        pop.innerHTML = `<b>${esc(hit.o.code || '（沒有編號）')}</b>${items.length ? items.map(s => `<div>${esc(s)}</div>`).join('') : '<div class="t2">空</div>'}`;
        pop.hidden = false;
        pop.style.left = Math.min(x + 10 - box.scrollLeft, box.clientWidth - pop.offsetWidth - 8) + box.scrollLeft + 'px';
        pop.style.top = Math.min(y + 10, cv.clientHeight - pop.offsetHeight - 8) + 'px';
      });
      el.addEventListener('click', e => {
        const a = e.target.closest('[data-a]');
        if (!a) return;
        if (a.dataset.a === 'rot') { land = !land; params.o = land ? 'h' : 'v'; setParams({ q: q.value.trim(), o: params.o }); pop.hidden = true; draw(); }
        if (a.dataset.a === 'zin' || a.dataset.a === 'zout') { zoom = Math.max(1, Math.min(4, zoom * (a.dataset.a === 'zin' ? 1.5 : 1 / 1.5))); pop.hidden = true; draw(); }
        if (a.dataset.a === 'list') copyLine(v.list, '儲位清單');
        if (a.dataset.a === 'png') {
          // 匯出：長邊 2400 px，上面寫標題、下面寫時間（和畫面同一套畫法）
          const ratio = land ? (lay.W + 2 * WALL) / (lay.L + 2 * WALL) : (lay.L + 2 * WALL) / (lay.W + 2 * WALL);
          const W = ratio < 1 ? 2400 : Math.round(2400 / ratio), H = ratio < 1 ? Math.round(2400 * ratio) : 2400;
          const top = 70, bot = 50;
          const c2 = document.createElement('canvas'); c2.width = W; c2.height = H + top + bot;
          const g = c2.getContext('2d');
          g.fillStyle = '#fff'; g.fillRect(0, 0, c2.width, c2.height);
          g.save(); g.translate(0, top);
          paint(g, lay, xf(lay, land, W, H, 20), W, H, hits, 0);
          g.restore();
          g.fillStyle = C.ink; g.font = `700 34px ${FONT}`; g.textAlign = 'left'; g.textBaseline = 'middle';
          g.fillText('高成倉儲位圖' + (land ? '（前門在左）' : '（前門在下）'), 24, top / 2);
          g.font = `400 20px ${FONT}`; g.fillStyle = C.steel;
          g.fillText(`儲位管理 ${v.saved || ''} 的配置｜高成倉查詢網頁匯出`, 24, top + H + bot / 2);
          c2.toBlob(b => { if (b) { const d = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10); download(`高成倉儲位圖_${d}.png`, b, 'image/png'); toast('已下載儲位圖。'); } }, 'image/png');
        }
      });
      q.addEventListener('input', debounce(search, 220));
      if (window.ResizeObserver) new ResizeObserver(debounce(draw, 60)).observe(box);
      search();
    }
  });
})();
