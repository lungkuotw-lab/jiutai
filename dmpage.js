'use strict';
// 1.23.1 需求單的 A4 預覽：把程式排好的一張（kc_demandpage.go：每一格的位置、字、框線）畫成網頁。
// 倉庫工具網頁版、Mac 版、查詢網頁用同一份（build_viewer.sh 會放一份進查詢網頁）。
// 紙上的顏色直接寫在格子上：Excel 印出來就是那樣，不跟主題。
window.dmPageHTML = (v, z) => {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const k = z * v.k, n = x => (x * k).toFixed(2), px = x => Math.round(x * k);
  let h = '';
  const lines = ['', ''];
  for (const c of v.cells) {
    const just = c.a === 'c' ? 'center' : c.a === 'r' ? 'flex-end' : 'flex-start';
    h += `<div class="dmpC${c.k ? ' ed' : ''}"${c.k ? ` data-pk="${c.k}" data-ps="${esc(c.s)}"` : ''} style="left:${n(c.x)}px;top:${n(c.y)}px;width:${n(c.w)}px;height:${n(c.h)}px;padding:0 ${n(3)}px;font-size:${n(c.f)}px;font-weight:${c.b ? 700 : 400};color:#${c.c};justify-content:${just};align-items:${c.up ? 'flex-start' : 'center'};text-align:${c.a === 'c' ? 'center' : c.a === 'r' ? 'right' : 'left'}${c.bad ? ';background:#fde3e1' : ''}"><span${c.u ? ' style="text-decoration:underline;text-underline-offset:.16em"' : ''}>${(c.t || []).map(esc).join('<br>')}</span></div>`;
    c.l.forEach((w, i) => { // 左上右下；粗的蓋在細的上面
      if (!w) return;
      const t = Math.max(1, Math.round(k * w * .85)), o = Math.floor(t / 2), L = px(c.x) - o, T = px(c.y) - o, R = px(c.x + c.w) - o, B = px(c.y + c.h) - o;
      const box = i === 0 ? [L, T, t, B - T + t] : i === 2 ? [R, T, t, B - T + t] : i === 1 ? [L, T, R - L + t, t] : [L, B, R - L + t, t];
      lines[w > 1 ? 1 : 0] += `<i style="left:${box[0]}px;top:${box[1]}px;width:${box[2]}px;height:${box[3]}px;background:#000"></i>`;
    });
  }
  const m = (v.m * z).toFixed(2);
  return `<div class="dmpP" style="width:${(v.w * z).toFixed(1)}px;height:${(v.h * z).toFixed(1)}px;background:#fff"><div class="dmpI" style="left:${m}px;top:${m}px">${h}${lines[0]}${lines[1]}</div></div>`;
};
