'use strict';
// 1.20.0（網頁版 2.14.0、查詢網頁 1.8.0）主題：記住選了哪一個、白天晚上自動切換、設定視窗的內容。
// src/web/theme_auto.js 和 viewer/theme_auto.js 是同一份（theme_auto_test.go 檢查一個字都一樣）；算法和原生版 theme_auto.go 同一套，要改兩邊一起改。
// 記在這個瀏覽器：<prefix>-theme＝自己選的主題，<prefix>-auto＝自動切換的設定 {on, day, night, by, from, to}。
(function (root) {
  const NAMES = { classic: '經典', refined: '收斂', signal: '高訊號', paper: '護眼', night: '深夜' };
  const KEYS = Object.keys(NAMES), DAYS = ['classic', 'refined', 'signal', 'paper'], NIGHTS = ['paper', 'night'];
  const LAT = 22.6273, LON = 120.3014; // 高雄
  const TW = 8 * 3600000;

  const mins = s => { const m = /^\s*(\d{1,2}):(\d{1,2})\s*$/.exec(String(s || '')); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : -1; };
  const text = n => { n = ((n % 1440) + 1440) % 1440; return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0'); };
  // 沒寫、寫錯的補成預設（白天護眼、天黑換深夜）
  function fixed(a) {
    a = a && typeof a === 'object' ? a : {};
    return { on: a.on === true, day: DAYS.includes(a.day) ? a.day : 'paper', night: NIGHTS.includes(a.night) ? a.night : 'night',
      by: a.by === 'time' || a.by === 'sys' ? a.by : 'sun', from: mins(a.from) < 0 ? '18:00' : a.from, to: mins(a.to) < 0 ? '06:00' : a.to };
  }
  // 高雄那一天（台灣日期 y-m-d，m 從 1 開始）的日出、日落（毫秒）：NOAA 的簡化公式，和氣象署公布的差一、兩分鐘以內
  function sun(y, m, d) {
    const day0 = Date.UTC(y, m - 1, d), g = 2 * Math.PI / 365 * Math.round((day0 - Date.UTC(y, 0, 1)) / 86400000), rad = Math.PI / 180;
    const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
    const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
    const ha = Math.acos(Math.cos(90.833 * rad) / (Math.cos(LAT * rad) * Math.cos(dec)) - Math.tan(LAT * rad) * Math.tan(dec)) / rad;
    const at = n => day0 + (n < 0 ? -Math.round(-n) : Math.round(n)) * 60000; // 和 Go 的 math.Round 一樣（.5 往離 0 遠的）
    return [at(720 - 4 * (LON + ha) - eq), at(720 - 4 * (LON - ha) - eq)];
  }
  const twDay = (t, add) => { const d = new Date(t + TW + (add || 0) * 86400000); return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()]; };
  const twClock = t => { const d = new Date(t + TW); return text(d.getUTCHours() * 60 + d.getUTCMinutes()); };
  function isNight(a, now, sys) {
    if (a.by === 'sys') return !!sys;
    if (a.by === 'time') {
      const f = mins(a.from), t = mins(a.to), d = new Date(now), n = d.getHours() * 60 + d.getMinutes();
      return f === t ? false : f < t ? n >= f && n < t : n >= f || n < t;
    }
    const [rise, set] = sun(...twDay(now));
    return now < rise || now >= set;
  }
  // 下一次換的時間（毫秒）；不會換的回 0
  function next(a, now) {
    if (a.by === 'sys' || a.day === a.night) return 0;
    if (a.by === 'time') {
      const f = mins(a.from), t = mins(a.to), d = new Date(now);
      if (f === t) return 0;
      for (let i = 0; i < 2; i++) for (const x of [Math.min(f, t), Math.max(f, t)]) {
        const c = new Date(d.getFullYear(), d.getMonth(), d.getDate() + i, Math.floor(x / 60), x % 60).getTime();
        if (c > now) return c;
      }
      return 0;
    }
    for (let i = 0; i < 2; i++) for (const c of sun(...twDay(now, i))) if (c > now) return c;
    return 0;
  }
  const pick = (a, now, sys) => (isNight(a, now, sys) ? a.night : a.day);
  // 外觀選單「自動切換」旁邊的字（who＝這台電腦／這支手機）
  function brief(a, now, sys, who) {
    const day = NAMES[a.day], night = NAMES[a.night];
    if (!a.on) return a.by === 'time' ? `白天${day}、${a.from} 換${night}` : a.by === 'sys' ? `${(who || '這台電腦').slice(2)}設成深色就換${night}` : `白天${day}、天黑換${night}`;
    const n = isNight(a, now, sys), cur = n ? night : day, other = n ? day : night, at = next(a, now);
    if (at) { const d = new Date(at); return `現在用${cur}，${a.by === 'sun' ? twClock(at) : text(d.getHours() * 60 + d.getMinutes())} 換${other}`; }
    return `現在用${cur}` + (a.by === 'sys' && a.day !== a.night ? `，跟著${who || '這台電腦'}的設定` : '');
  }
  const sunLine = now => `今天 ${twClock(sun(...twDay(now))[1])} 天黑，明天 ${twClock(sun(...twDay(now, 1))[0])} 天亮`;

  // ---------- 這個瀏覽器記的 ----------
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function put(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* 這個瀏覽器不能記：只有這次 */ } }
  let P = 'gcw', mem = {}, opt = {}, shown = null, lastInput = 0, soon = 0;
  const now = () => (opt.now ? opt.now() : Date.now());
  const media = () => (root.matchMedia ? root.matchMedia('(prefers-color-scheme: dark)') : null);
  const sysDark = () => (opt.sysDark ? !!opt.sysDark() : !!(media() && media().matches));
  function manual() { const t = mem.theme || get(P + '-theme'); return KEYS.includes(t) ? t : 'classic'; }
  function auto() { let a = mem.auto; if (!a) { try { a = JSON.parse(get(P + '-auto') || 'null'); } catch (e) { a = null; } } return fixed(a); }
  function current() { const a = auto(); return a.on ? pick(a, now(), sysDark()) : manual(); }
  function paint(k) { const h = document.documentElement; if (k === 'classic') delete h.dataset.theme; else h.dataset.theme = k; }

  // 網頁一開始（還沒畫之前）就先換好，不會先閃一下白的
  function boot(prefix, o) { P = prefix; opt = o || {};
    if (!/Mac|iPhone|iPad|iPod|Android/.test(navigator.userAgent)) document.documentElement.dataset.os = 'win'; // 捲軸跟著主題（Mac、手機的捲軸會自己收起來，不用換）
    shown = current(); paint(shown); return shown; }
  function show(k) { if (k === shown) { if (opt.changed) opt.changed(k, false); return; } shown = k; paint(k); if (opt.changed) opt.changed(k, true); }
  // 自己選一個主題：自動切換就關掉；回傳原本是不是開著
  function setManual(k) {
    const a = auto(), was = a.on;
    mem.theme = k; put(P + '-theme', k);
    if (was) { a.on = false; mem.auto = a; put(P + '-auto', JSON.stringify(a)); }
    show(k);
    return was;
  }
  function setAuto(a) { a = fixed(a); mem.auto = a; put(P + '-auto', JSON.stringify(a)); show(current()); }
  // 時間到了：正在打字、按滑鼠（3 秒內），或開著視窗的時候先等一下，忙完再換
  const busy = () => Date.now() - lastInput < 3000 || !!(opt.busy && opt.busy());
  function tick(force) {
    clearTimeout(soon); soon = 0;
    const k = current();
    if (k === shown) return false;
    if (force !== true && !document.hidden && busy()) { soon = setTimeout(tick, 1000); return false; }
    show(k);
    return true;
  }
  function start(o) {
    opt = Object.assign(opt, o || {});
    for (const ev of ['keydown', 'pointerdown', 'input', 'wheel', 'touchmove']) root.addEventListener(ev, () => { lastInput = Date.now(); }, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => tick());
    root.addEventListener('focus', () => tick());
    root.addEventListener('storage', e => { if (e.key === P + '-theme' || e.key === P + '-auto') { mem = {}; tick(true); } }); // 同一個瀏覽器的另一個分頁改了
    const m = media();
    if (m && m.addEventListener) m.addEventListener('change', () => tick());
    setInterval(tick, 15000);
    if (current() !== shown) show(current()); else if (opt.changed) opt.changed(shown, false);
  }

  // ---------- 設定視窗的內容 ----------
  function panel(host, o) {
    const who = (o && o.who) || '這台電腦', a = auto();
    const seg = (g, list, name) => `<div class="ka-r"><span class="ka-l">${name}</span><div class="ka-s" role="group" aria-label="${name}">${list.map(k => `<button type="button" data-g="${g}" data-v="${k}">${NAMES[k]}</button>`).join('')}</div></div>`;
    const times = Array.from({ length: 48 }, (_, i) => text(i * 30));
    const sel = (g, v) => `<select data-t="${g}" aria-label="${g === 'from' ? '晚上從幾點' : '到幾點'}">${(times.includes(v) ? times : times.concat(v).sort()).map(t => `<option${t === v ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
    const row = (v, t, d) => `<label class="ka-o"><input type="radio" name="ka-by" value="${v}"><span><b>${t}</b><small>${d}</small></span></label>`;
    host.innerHTML = `<div class="ka">${seg('day', DAYS, '白天用')}${seg('night', NIGHTS, '晚上用')}
      <div class="ka-h">什麼時候換成晚上的</div>
      ${row('sun', '天黑到天亮', '照高雄的日出日落，每天自己調。' + sunLine(now()))}
      ${row('time', '自己訂時間', '從 ' + sel('from', a.from) + ' 到 ' + sel('to', a.to))}
      ${row('sys', '跟著' + who, `${who.slice(2)}設成深色就換。現在是${sysDark() ? '深色' : '淺色'}`)}
      <p class="ka-n" role="status"></p><p class="ka-f">時間到了如果正在打字或開著視窗，會等忙完再換。</p></div>`;
    const mark = () => {
      for (const b of host.querySelectorAll('.ka-s button')) { const on = a[b.dataset.g] === b.dataset.v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); }
      for (const r of host.querySelectorAll('[name=ka-by]')) { r.checked = r.value === a.by; r.closest('.ka-o').classList.toggle('on', r.checked); }
      const same = a.day === a.night ? '白天、晚上選了同一個主題，不會切換' : a.by === 'time' && mins(a.from) === mins(a.to) ? '兩個時間一樣，不會換成晚上的' : '';
      host.querySelector('.ka-n').textContent = same || '照這樣設定：' + brief(Object.assign({}, a, { on: true }), now(), sysDark(), who);
    };
    host.addEventListener('click', e => { const b = e.target.closest('.ka-s button'); if (b) { a[b.dataset.g] = b.dataset.v; mark(); } });
    host.addEventListener('change', e => {
      const t = e.target;
      if (t.name === 'ka-by') a.by = t.value;
      if (t.dataset.t) { a[t.dataset.t] = t.value; a.by = 'time'; }
      mark();
    });
    mark();
    return { value: () => Object.assign({}, a, { on: true }) };
  }

  const api = { NAMES, KEYS, DAYS, NIGHTS, fixed, sun, isNight, next, pick, brief, sunLine, boot, start, tick, manual, auto, current, setManual, setAuto, panel, sysDark, now, shown: () => shown };
  root.KHAuto = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
