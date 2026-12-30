/* 高成倉倉庫工具：今天要處理右邊的卡片。網頁版、Mac 版、查詢網頁同一份（查詢網頁由 build_viewer.sh 複製過去）；
   Windows 版 kc_inboxcard_windows.go 畫的是同一種卡片，改這裡要一起改。樣子在 ibcard.css。
   1.24.1（12/30 使用者）：一排兩張、放不下就一張；標籤和出貨提醒都寫字；按鈕在右上角；數量、重量、可不可以出不拆成兩行。 */
(function () {
  'use strict';
  const HG = '<svg class="hg" viewBox="0 0 12 14" aria-hidden="true"><path d="M1.5 1h9M1.5 13h9M2.6 1.2c0 3.6 3.4 4.4 3.4 5.8s-3.4 2.2-3.4 5.8M9.4 1.2c0 3.6-3.4 4.4-3.4 5.8s3.4 2.2 3.4 5.8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M3.9 12c.9-1.4 3.3-1.4 4.2 0z" fill="currentColor"/></svg>'; // 業務還沒確認的訂單
  const FACT = ['', '目前庫存', '開始不足', '需補', '最晚提需求', '已提需求'];
  // 很長的一句話：在標點後面折行，「200 片」「12/18（五）」「全公司可用量 173」、單號不從中間斷開；沒有標點的一長串照一般的字折
  // （Windows 版 kc_master.go splitPhrase、phraseToken，kc_inboxcard_windows.go inPhrases）
  const TOK = /\d{1,2}\/\d{1,2}(?:（[一二三四五六日]）)?[，、｜；：。）」]*|[\d,.]+ ?(?:片|支|張|筆|天|個|公斤|噸|包)[，、｜；：。）」]*/g;
  window.KHPhrase = (t, e) => (String(t || '').match(/[^，、｜；：。]*[，、｜；：。]?/g) || []).map(x => {
    const h = e(x).replace(TOK, '<span class="kht">$&</span>');
    return x && [...x].length <= 18 ? `<span class="khp">${h}</span>` : h;
  }).join('');
  // c＝這一類（kc_inbox.go kcInCat）；h＝兩邊不一樣的小東西：
  //   esc、sp（規格，* 後面可以換行）、strip（六格圖示）、chips（標籤）、ca（右鍵複製客戶代號）、
  //   pill(等級, 字)、btn(動作, 值, 字, 是不是主要的)、enter（這裡能補登）、ack（這裡能按「業務確認過了」）、done(第幾張)＝剛複製過問業務
  window.KHInboxCards = function (c, h) {
    const e = h.esc;
    const ph = t => window.KHPhrase(t, e);
    const line = l => `<div class="ln"><span class="s">${h.sp(l.s)}</span><span class="q"><b>${e(l.q)}</b>${l.kg ? `<span class="ibw">（${e(l.kg)}）</span>` : ''}${l.st ? `<span class="st t-${e(l.t)}">${e(l.st)}</span>` : ''}</span></div>`;
    const card = (cls, head, act, body) => `<div class="kit${cls}"><div class="k1">${head}</div>${act ? `<div class="act">${act}</div>` : ''}${body}</div>`;
    const req = it => { // 要提需求：一個規格
      const x = it.cells || [];
      let late = '';
      const f = x.map((v, j) => {
        const t = (v.t || []).join(j === 5 ? '、' : ' '); // 已提需求好幾批
        if (!j || (j === 5 && (!t || t === '—'))) return '';
        if (j === 5 && v.sc === 'r') { late = `<div class="ibl">${('已提需求 ' + (v.l || t)).split('；').map((x, n, a) => `<span class="cl">${ph(x + (n < a.length - 1 ? '；' : ''))}</span>`).join('')}</div>`; return ''; } // 過了到倉日還沒看到、來不及的：另外一行紅字
        return `<span class="f">${FACT[j]} <b${v.c ? ` class="c-${e(v.c)}"` : ''}>${e(t)}</b>${(v.sub || []).map(s => ` <span${v.sc === 'r' ? ' class="c-r"' : ''}>${e(s)}</span>`).join('')}</span>`;
      }).join('');
      const more = ((x[0] || {}).sub || []).join('\n').replace('｜全公司可用量', '\n全公司可用量').split('\n').filter(s => s).map(s => `<span>${ph(s)}</span>`).join(''); // 首筆不足、全公司庫存和可用量
      return card(' krq', `${h.pill(it.lv || 0, it.lbl)}<b class="sp">${h.sp(it.spec)}</b>`, h.btn('gotoSpec', it.spec, '看依規格'),
        `<div class="fs">${f}</div>${late}${more ? `<div class="ibm">${more}</div>` : ''}`);
    };
    const missed = it => { // 出了沒打：一張銷貨單
      const d = it.doc || {};
      return card('', `<b>${e(d.c)}</b><span>銷貨單 ${e(d.no)}・${e(it.d)}</span>`, h.enter && !d.mb ? h.btn('erpEnter', d.no, '補登…', true) : '',
        `${(d.o || []).length ? `<div class="ibp">${ph('訂單 ' + d.o.join('、'))}</div>` : ''}<div class="k2">${(d.l || []).map(line).join('')}</div>${d.mb ? `<div class="why">${ph(d.why || '可能是借寄庫先出那批貨後來開的單，不要補登：到出入庫的「銷貨單對帳」處理')}</div>` : ''}`);
    };
    // 訂單要確認：一句話；下面是別的倉的明細（最多 5 筆）、費用（訂單詳細那一頁的在 kc.js whStateHTML、whLinesHTML）
    const state = k => (k.ack ? `<div class="whs ok">✓ ${ph(k.ackT + '：' + k.t)}</div>` : `<div class="whs">⚠ ${ph(k.t)}${k.ackx ? `（業務確認過以後內容又改了${h.ack ? '，請再問一次' : ''}）` : ''}</div>`);
    const others = k => {
      const o = k.other || [];
      return (o.length ? `<div class="whh">${(k.why || []).includes('rev') ? '明細（都不在高成倉）' : '同一張單別的倉的明細（高成倉不用備）'}${
        o.slice(0, 5).map(l => `<div class="ln"><b class="whw">${e(l.w)}</b><span class="s">${h.sp(l.s || '')}</span><b class="nw">${e(String(l.q))} ${e(l.u || '')}</b>${l.d ? `<span class="st">預交 ${e(l.d)}</span>` : ''}</div>`).join('')}${
        o.length > 5 ? `<div>……還有 ${o.length - 5} 筆</div>` : ''}</div>` : '') + ((k.fees || []).length ? `<div class="whf">${ph('費用：' + k.fees.map(f => f.n + '（' + (f.note || '') + '）').join('、'))}</div>` : '');
    };
    const order = (it, i) => { // 一張訂單
      const hd = it.hd || {}, b = hd.b || {}, ck = it.chk;
      const nw = t => e(t).replace(/([0-9A-Za-z]+(?:-[0-9A-Za-z]+)+)/g, '<span class="nw">$1</span>'); // 電話、車牌不要從中間斷開
      const no = it.i >= 0 ? `<button type="button" class="ono${hd.unc ? ' unc' : ''}" data-a="chgOrder" data-v="${it.i}" title="看訂單詳細（收貨人一、二、其他備註、出貨地）">${hd.unc ? HG : ''}${e(hd.o || '')}</button>` : `<span>${e(hd.o || '')}</span>`;
      const any = b.pay || b.truck || b.person || b.note || b.chg || b.mate; // 六格都沒有：不留一段空白
      const mid = [any ? h.strip(b) : '', h.chips(b), b.who ? `<b class="who">${nw(b.who)}</b>` : '', ...(b.extra || []).map(x => `<span class="ex">${nw(x)}</span>`), hd.s ? `<span class="sa">業務 ${e(hd.s)}</span>` : ''].join('');
      const act = h.btn('ask', i, h.done && h.done(i) ? '已複製！' : '問業務') + (it.short && it.spec ? h.btn('gotoSpec', it.spec, '看可接單') : '') + (ck && h.ack ? h.btn('whAck', i, ck.ack ? '取消確認' : '業務確認過了') : '');
      return card((it.late ? ' late' : '') + (ck && ck.ack ? ' acked' : ''),
        `<span class="dt">${e(it.d)}${it.ago ? `<span class="ago">・${e(it.ago)}</span>` : ''}</span><b class="ocu"${h.ca(hd)}>${e(hd.c || '')}</b>${no}`, act,
        `${hd.p ? `<div class="ibp"${hd.pf ? ` title="工程全名：${e(hd.pf)}"` : ''}>${e(hd.p)}</div>` : ''}${mid ? `<div class="k1b">${mid}</div>` : ''}${ck ? state(ck) : ''}<div class="k2">${(it.l || []).map(line).join('')}</div>${ck ? others(ck) : ''}`);
    };
    return `<div class="kitw k-${e(c.key)}">${c.items.map(c.key === 'req' ? req : c.key === 'missed' ? missed : order).join('')}</div>`;
  };
})();
