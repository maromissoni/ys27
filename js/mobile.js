/* YS27 — mobilna verzija (telefon i manji tablet)
 *  • donja traka s karticama; paneli se otvaraju kao listovi odozdo
 *  • traka alata u jednom redu (povuci vodoravno)
 *  • dva prsta = zumiranje i pomicanje platna
 *  • dugi pritisak = brze radnje (kao desni klik)
 *  • veće ručke za prste
 *  • gumb "⋯" skuplja manje važne radnje iz gornje trake
 */
(function () {
  const $ = s => document.querySelector(s);
  const el = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') e.className = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? '' : v);
    }
    kids.flat().forEach(k => k != null && e.append(k));
    return e;
  };
  const MQ = window.matchMedia('(max-width: 760px), (pointer: coarse) and (max-width: 1024px)');
  const isMobile = () => MQ.matches;
  const C = () => window.Editor && Editor.canvas;

  function apply() {
    const on = isMobile();
    document.body.classList.toggle('is-mobile', on);
    // ručke prilagođene prstima
    const P = fabric.Object.prototype;
    if (on) Object.assign(P, { cornerSize: 18, touchCornerSize: 40, cornerStyle: 'circle', transparentCorners: false, padding: 4 });
    else Object.assign(P, { cornerSize: 13, touchCornerSize: 24, padding: 0 });
    if (!on) closeSheet();
    if (C()) { C().getObjects().forEach(o => o.setCoords && o.setCoords()); C().requestRenderAll(); }
    if (window.Editor && Editor.design && !$('#view-editor').classList.contains('hidden')) setTimeout(() => Editor.api.fitZoom(), 60);
  }

  /* ---------------- listovi (paneli) ---------------- */
  function openSheet() { document.body.classList.add('sheet-open'); }
  function closeSheet() { document.body.classList.remove('sheet-open'); }
  function bindSheet() {
    const panel = $('#panel');
    panel.prepend(el('div', { class: 'sheet-head' },
      el('span', { class: 'sheet-grip' }),
      el('button', { class: 'sheet-close', 'aria-label': 'Zatvori', onclick: closeSheet }, '✕')));
    // kartica u donjoj traci: otvori list; ponovni dodir na aktivnu karticu ga zatvara
    document.querySelectorAll('.rail-btn').forEach(b => b.addEventListener('click', e => {
      if (!isMobile()) return;
      const wasActive = b.dataset.wasActive === '1';
      document.querySelectorAll('.rail-btn').forEach(x => x.dataset.wasActive = '');
      if (wasActive && document.body.classList.contains('sheet-open')) { closeSheet(); return; }
      b.dataset.wasActive = '1';
      openSheet();
    }));
    // nakon dodavanja (oblik, tekst, predložak, slika, element) zatvori list da se vidi platno
    panel.addEventListener('click', e => {
      if (!isMobile()) return;
      const t = e.target.closest('.tpl-card, .shape-btn, [data-text], .asset-tile, .combo-card, .upload-thumb, #upload-grid img, #upload-grid .thumb, .mosaic-btn, .el-btn');
      if (t && !e.target.closest('.tpl-admin, .asset-del, .del')) setTimeout(closeSheet, 180);
    });
    // povlačenje ručke prema dolje zatvara list
    let y0 = null;
    panel.addEventListener('touchstart', e => { if (e.target.closest('.sheet-head')) y0 = e.touches[0].clientY; }, { passive: true });
    panel.addEventListener('touchmove', e => { if (y0 != null && e.touches[0].clientY - y0 > 60) { closeSheet(); y0 = null; } }, { passive: true });
    panel.addEventListener('touchend', () => { y0 = null; }, { passive: true });
  }

  /* ---------------- "⋯" izbornik u gornjoj traci ---------------- */
  function bindMore() {
    const top = $('.ed-top'); if (!top || $('#btn-more')) return;
    const items = [
      ['▶ Prezentiraj', '#btn-present'], ['🔗 Podijeli prezentaciju', '#btn-share-present'],
      ['⤢ Promijeni veličinu', '#btn-resize'], ['▦ Mreža', '#btn-grid'], ['⊡ Prilagodi prikaz', null, () => Editor.api.fitZoom()]];
    const menu = el('div', { class: 'more-menu' }, ...items.map(([label, sel, fn]) => el('button', { type: 'button', onclick: () => { menu.classList.remove('open'); if (fn) fn(); else { const b = $(sel); b && b.click(); } } }, label)));
    const btn = el('button', { class: 'icon-btn more-btn', id: 'btn-more', title: 'Više', onclick: e => { e.stopPropagation(); menu.classList.toggle('open'); } }, '⋯');
    document.addEventListener('click', e => { if (!menu.contains(e.target) && e.target !== btn) menu.classList.remove('open'); });
    const dl = top.querySelector('.dropdown');
    top.insertBefore(btn, dl);
    document.body.append(menu);
  }

  /* ---------------- dva prsta: zumiranje i pomicanje ---------------- */
  function bindPinch() {
    const stage = $('#stage');
    let g = null;
    const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const mid = t => ({ x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2 });
    stage.addEventListener('touchstart', e => {
      if (e.touches.length !== 2 || !C()) return;
      const c = C();
      // prekini Fabricovo pomicanje objekta koje je možda počelo prvim prstom
      if (c._currentTransform) { c._currentTransform = null; }
      c._groupSelector = null;
      g = { d: dist(e.touches), z: Editor.api.zoom(), m: mid(e.touches), sx: stage.scrollLeft, sy: stage.scrollTop };
      e.preventDefault();
    }, { passive: false, capture: true });
    stage.addEventListener('touchmove', e => {
      if (!g || e.touches.length !== 2) return;
      e.preventDefault(); e.stopPropagation();
      const k = dist(e.touches) / g.d, z = Math.max(0.05, Math.min(4, g.z * k));
      const r = stage.getBoundingClientRect(), m = mid(e.touches);
      // točka ispod prstiju ostaje na mjestu
      const fx = (g.sx + g.m.x - r.left), fy = (g.sy + g.m.y - r.top);
      Editor.api.setZoom(z);
      const f = z / g.z;
      stage.scrollLeft = fx * f - (m.x - r.left);
      stage.scrollTop = fy * f - (m.y - r.top);
    }, { passive: false, capture: true });
    stage.addEventListener('touchend', e => { if (e.touches.length < 2 && g) { g = null; C() && C().requestRenderAll(); } }, { capture: true });
  }

  /* ---------------- dugi pritisak = brze radnje ---------------- */
  function bindLongPress() {
    const c = C(); if (!c) return;
    const up = c.upperCanvasEl;
    let timer = null, start = null;
    up.addEventListener('touchstart', e => {
      if (e.touches.length !== 1) { clearTimeout(timer); return; }
      const t = e.touches[0]; start = { x: t.clientX, y: t.clientY };
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (window.Vector && Vector.mode) return;
        if (c._currentTransform) c._currentTransform = null;
        if (navigator.vibrate) navigator.vibrate(15);
        up.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: start.x, clientY: start.y }));
      }, 520);
    }, { passive: true });
    const cancel = e => { if (!start) return; const t = e.touches && e.touches[0]; if (!t || Math.hypot(t.clientX - start.x, t.clientY - start.y) > 10) clearTimeout(timer); };
    up.addEventListener('touchmove', cancel, { passive: true });
    up.addEventListener('touchend', () => clearTimeout(timer), { passive: true });
    up.addEventListener('touchcancel', () => clearTimeout(timer), { passive: true });
  }

  let editorBound = false;
  function bindEditor() {
    if (editorBound || !C()) return;
    editorBound = true;
    bindLongPress();
    apply();
  }

  function init() {
    bindSheet(); bindMore(); bindPinch();
    apply();
    (MQ.addEventListener ? MQ.addEventListener('change', apply) : MQ.addListener(apply));
    // uređivač se stvara pri prvom otvaranju dizajna
    const t = setInterval(() => { if (C()) { bindEditor(); clearInterval(t); } }, 400);
    // tipkovnica na mobitelu: ne mijenjaj zoom kad se pojavi/nestane
    if (window.visualViewport) visualViewport.addEventListener('resize', () => document.documentElement.style.setProperty('--vvh', visualViewport.height + 'px'));
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.Mobile = { isMobile, openSheet, closeSheet, apply };
})();
