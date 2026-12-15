/* YS27 — raspored i rad s objektima (u stilu Illustratora/Figme):
 *  • mreža rasporeda (stupci, redovi, margine, razmak, kvadratna mreža) + prianjanje
 *  • Option/Alt + povuci = dupliciraj (kopija ostaje na mjestu)
 *  • Option/Alt tijekom skaliranja = skaliranje iz središta (i usred povlačenja)
 *  • pametni razmaci: jednaki razmaci između objekata dok pomičeš + točan razmak za odabrane
 *  • zamjena elementa brenda (logo/element) drugim, na istom mjestu i iste veličine
 */
(function () {
  const $ = s => document.querySelector(s);
  const el = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') e.className = v;
      else if (k === 'value') e.value = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? '' : v);
    }
    kids.flat().forEach(k => k != null && e.append(k));
    return e;
  };
  const toast = msg => { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2600); };
  const C = () => Editor.canvas, API = () => Editor.api;
  if (!Editor.PROPS.includes('brandRef')) Editor.PROPS.push('brandRef');

  const BG = '__bg';
  const S = { gridHits: [], gaps: [] };

  /* ======================================================================
   * Mreža rasporeda
   * ==================================================================== */
  const GRID_DEFAULT = { show: true, snap: true, cols: 6, rows: 0, margin: 64, gutter: 24, square: 0, color: 'orange' };
  const GRID_COLORS = { orange: [240, 150, 90], violet: [112, 83, 199], blue: [40, 140, 230], grey: [120, 120, 140] };
  const grid = () => (Editor.design && Editor.design.grid) || null;
  function areas() {
    const d = Editor.design, car = window.Carousel && Carousel.info(d);
    if (!car) return [{ x: 0, y: 0, w: d.width, h: d.height }];
    const out = [];
    for (let r = 0; r < car.rows; r++) for (let c = 0; c < car.cols; c++) out.push({ x: c * car.sw, y: r * car.sh, w: car.sw, h: car.sh });
    return out;
  }
  function tracks(start, len, n, margin, gutter) {
    if (!n) return [];
    const size = (len - 2 * margin - (n - 1) * gutter) / n;
    if (size <= 0) return [];
    return Array.from({ length: n }, (_, i) => [start + margin + i * (size + gutter), start + margin + i * (size + gutter) + size]);
  }
  function gridLines() {
    const g = grid(); if (!g) return { xs: [], ys: [] };
    const xs = [], ys = [];
    areas().forEach(a => {
      xs.push(a.x + g.margin, a.x + a.w - g.margin, a.x + a.w / 2); ys.push(a.y + g.margin, a.y + a.h - g.margin, a.y + a.h / 2);
      tracks(a.x, a.w, g.cols, g.margin, g.gutter).forEach(([p, q]) => xs.push(p, q));
      tracks(a.y, a.h, g.rows, g.margin, g.gutter).forEach(([p, q]) => ys.push(p, q));
    });
    return { xs, ys };
  }
  function drawGrid(ctx, c) {
    const g = grid(); if (!g || !g.show) return;
    const z = c.getZoom(), rgb = GRID_COLORS[g.color] || GRID_COLORS.orange, col = a => `rgba(${rgb.join(',')},${a})`;
    areas().forEach(a => {
      // kvadratna mreža
      if (g.square > 1 && g.square * z >= 4) {
        ctx.strokeStyle = col(0.28); ctx.lineWidth = 1 / z; ctx.beginPath();
        for (let x = a.x + g.square; x < a.x + a.w; x += g.square) { ctx.moveTo(x, a.y); ctx.lineTo(x, a.y + a.h); }
        for (let y = a.y + g.square; y < a.y + a.h; y += g.square) { ctx.moveTo(a.x, y); ctx.lineTo(a.x + a.w, y); }
        ctx.stroke();
      }
      ctx.fillStyle = col(0.13);
      tracks(a.x, a.w, g.cols, g.margin, g.gutter).forEach(([p, q]) => ctx.fillRect(p, a.y + (g.rows ? 0 : 0), q - p, a.h));
      ctx.fillStyle = col(0.11);
      tracks(a.y, a.h, g.rows, g.margin, g.gutter).forEach(([p, q]) => ctx.fillRect(a.x, p, a.w, q - p));
      if (g.margin > 0) {
        ctx.strokeStyle = col(0.75); ctx.lineWidth = 1 / z; ctx.setLineDash([6 / z, 4 / z]);
        ctx.strokeRect(a.x + g.margin, a.y + g.margin, a.w - 2 * g.margin, a.h - 2 * g.margin);
        ctx.setLineDash([]);
      }
    });
  }

  /* ======================================================================
   * Pomicanje: prianjanje na mrežu + pametni razmaci
   * ==================================================================== */
  const bbox = o => { const b = o.getBoundingRect(true, true); return { l: b.left, t: b.top, r: b.left + b.width, b: b.top + b.height, w: b.width, h: b.height }; };
  function others(moving) {
    const c = C(), d = Editor.design, pageArea = d.width * d.height;
    const skip = new Set(moving.type === 'activeSelection' ? moving.getObjects() : [moving]);
    return c.getObjects().filter(o => !skip.has(o) && o.name !== BG && o.visible !== false && !(window.Vector && Vector.isolated && !o.evented))
      .map(o => ({ o, ...bbox(o) }))
      .filter(b => b.w * b.h < pageArea * 0.85);           // velike pozadine ne računaju se
  }
  function onMoving(opt) {
    const o = opt.target; if (!o || (window.Vector && Vector.mode)) return;
    const c = C(), th = 6 / c.getZoom();
    S.gridHits = []; S.gaps = [];
    const g = grid();
    // 1) mreža
    if (g && g.snap && !opt.e.metaKey && !opt.e.ctrlKey) {
      const { xs, ys } = gridLines(); let m = bbox(o);
      const best = (vals, lines) => { let r = null; vals.forEach((v, i) => lines.forEach(L => { const d = L - v; if (Math.abs(d) < th && (!r || Math.abs(d) < Math.abs(r.d))) r = { d, L }; })); return r; };
      const sq = g.square > 1 ? g.square : 0;
      const sqLines = (from, to) => { const out = []; if (!sq) return out; for (let v = Math.floor(from / sq) * sq; v <= to + sq; v += sq) out.push(v); return out; };
      const bx = best([m.l, m.r, (m.l + m.r) / 2], xs.concat(sqLines(m.l - sq, m.r + sq)));
      const by = best([m.t, m.b, (m.t + m.b) / 2], ys.concat(sqLines(m.t - sq, m.b + sq)));
      if (bx) { o.left += bx.d; S.gridHits.push({ x: bx.L }); }
      if (by) { o.top += by.d; S.gridHits.push({ y: by.L }); }
      if (bx || by) o.setCoords();
    }
    // 2) jednaki razmaci
    if (!opt.e.metaKey && !opt.e.ctrlKey) spacingSnap(o, th);
  }
  function spacingSnap(o, th) {
    const list = others(o); if (!list.length) return;
    const m = bbox(o);
    const axis = (h) => {
      const A = h ? ['l', 'r', 't', 'b', 'w'] : ['t', 'b', 'l', 'r', 'h'];
      const [lo, hi, plo, phi, size] = A;
      const overlap = x => x[plo] < m[phi] && x[phi] > m[plo];
      const row = list.filter(overlap);
      const before = row.filter(x => x[hi] <= m[lo] + th).sort((p, q) => q[hi] - p[hi]);
      const after = row.filter(x => x[lo] >= m[hi] - th).sort((p, q) => p[lo] - q[lo]);
      const L = before[0], R = after[0];
      const cands = [];
      if (L && R) {
        const target = (L[hi] + R[lo] - m[size]) / 2;
        cands.push({ d: target - m[lo], gaps: (nl) => [[L[hi], nl, L, R], [nl + m[size], R[lo], L, R]] });
      }
      if (L) {
        const LL = list.filter(x => x !== L && x[plo] < L[phi] && x[phi] > L[plo] && x[hi] <= L[lo] + 0.5).sort((p, q) => q[hi] - p[hi])[0];
        if (LL) { const gap = L[lo] - LL[hi]; if (gap > 0) cands.push({ d: L[hi] + gap - m[lo], gaps: nl => [[LL[hi], L[lo], LL, L], [L[hi], nl, L, null]] }); }
      }
      if (R) {
        const RR = list.filter(x => x !== R && x[plo] < R[phi] && x[phi] > R[plo] && x[lo] >= R[hi] - 0.5).sort((p, q) => p[lo] - q[lo])[0];
        if (RR) { const gap = RR[lo] - R[hi]; if (gap > 0) cands.push({ d: R[lo] - gap - m[size] - m[lo], gaps: nl => [[nl + m[size], R[lo], null, R], [R[hi], RR[lo], R, RR]] }); }
      }
      const best = cands.filter(c => Math.abs(c.d) < th).sort((p, q) => Math.abs(p.d) - Math.abs(q.d))[0];
      if (!best) return;
      if (h) o.left += best.d; else o.top += best.d;
      o.setCoords();
      const nl = m[lo] + best.d, mm = bbox(o);
      best.gaps(nl).forEach(([a, b, p, q]) => {
        // položaj crte okomito: sredina preklapanja
        const refs = [mm, p, q].filter(Boolean);
        const s0 = Math.max(...refs.map(x => x[plo])), s1 = Math.min(...refs.map(x => x[phi]));
        S.gaps.push({ h, a, b, at: s1 > s0 ? (s0 + s1) / 2 : (mm[plo] + mm[phi]) / 2 });
      });
    };
    axis(true); axis(false);
  }
  function drawHints(ctx, c) {
    const z = c.getZoom(), d = Editor.design;
    if (S.gridHits.length) {
      ctx.strokeStyle = '#F0965A'; ctx.lineWidth = 1.5 / z;
      S.gridHits.forEach(h => { ctx.beginPath(); if (h.x != null) { ctx.moveTo(h.x, 0); ctx.lineTo(h.x, d.height); } else { ctx.moveTo(0, h.y); ctx.lineTo(d.width, h.y); } ctx.stroke(); });
    }
    if (S.gaps.length) {
      ctx.strokeStyle = '#E5487C'; ctx.fillStyle = '#E5487C'; ctx.lineWidth = 1.5 / z;
      const fs = 11 / z; ctx.font = `700 ${fs}px Raleway, Arial, sans-serif`;
      S.gaps.forEach(g => {
        const t = 4 / z;
        ctx.beginPath();
        if (g.h) { ctx.moveTo(g.a, g.at); ctx.lineTo(g.b, g.at); ctx.moveTo(g.a, g.at - t); ctx.lineTo(g.a, g.at + t); ctx.moveTo(g.b, g.at - t); ctx.lineTo(g.b, g.at + t); }
        else { ctx.moveTo(g.at, g.a); ctx.lineTo(g.at, g.b); ctx.moveTo(g.at - t, g.a); ctx.lineTo(g.at + t, g.a); ctx.moveTo(g.at - t, g.b); ctx.lineTo(g.at + t, g.b); }
        ctx.stroke();
        const label = String(Math.round(Math.abs(g.b - g.a))), tw = ctx.measureText(label).width, p = 3 / z;
        const cx = g.h ? (g.a + g.b) / 2 : g.at, cy = g.h ? g.at : (g.a + g.b) / 2;
        ctx.fillRect(cx - tw / 2 - p, cy - fs / 2 - p - (g.h ? fs : 0), tw + 2 * p, fs + 2 * p);
        ctx.fillStyle = '#fff'; ctx.fillText(label, cx - tw / 2, cy + fs * 0.35 - (g.h ? fs : 0)); ctx.fillStyle = '#E5487C';
      });
    }
  }

  /* točan razmak za više odabranih objekata */
  function setGap(axis, gap) {
    const c = C(), a = c.getActiveObject(); if (!a || a.type !== 'activeSelection') return;
    const objs = a.getObjects().slice();
    c.discardActiveObject();
    const key = axis === 'h' ? 'left' : 'top';
    const items = objs.map(o => ({ o, b: o.getBoundingRect(true, true) })).sort((p, q) => p.b[key] - q.b[key]);
    let cur = items[0].b[key] + items[0].b[axis === 'h' ? 'width' : 'height'];
    items.slice(1).forEach(x => { x.o[key] += cur + gap - x.b[key]; x.o.setCoords(); cur += gap + x.b[axis === 'h' ? 'width' : 'height']; });
    c.setActiveObject(new fabric.ActiveSelection(objs, { canvas: c }));
    c.requestRenderAll(); API().record(); API().markDirty();
  }
  function currentGap(a, axis) {
    const items = a.getObjects().map(o => o.getBoundingRect(true, true)).sort((p, q) => axis === 'h' ? p.left - q.left : p.top - q.top);
    const gaps = [];
    for (let i = 1; i < items.length; i++) gaps.push(axis === 'h' ? items[i].left - (items[i - 1].left + items[i - 1].width) : items[i].top - (items[i - 1].top + items[i - 1].height));
    return gaps.length ? Math.round(gaps.reduce((s, g) => s + g, 0) / gaps.length) : 0;
  }
  function multiTools(a) {
    if (!a || a.type !== 'activeSelection') return [];
    const api = API();
    const inH = el('input', { type: 'number', value: Math.max(0, currentGap(a, 'h')), step: 1 });
    const inV = el('input', { type: 'number', value: Math.max(0, currentGap(a, 'v')), step: 1 });
    const box = el('div', { class: 'gap-pop' },
      el('strong', {}, 'Jednaki razmaci'),
      el('p', { class: 'tiny muted', style: 'margin:0' }, 'Postavi točan razmak između odabranih objekata (px).'),
      el('div', { class: 'gap-row' }, el('span', {}, '↔ Vodoravno'), inH, el('button', { class: 'btn btn-primary btn-sm', onclick: () => setGap('h', +inH.value || 0) }, 'Primijeni')),
      el('div', { class: 'gap-row' }, el('span', {}, '↕ Okomito'), inV, el('button', { class: 'btn btn-primary btn-sm', onclick: () => setGap('v', +inV.value || 0) }, 'Primijeni')),
      el('p', { class: 'tiny muted', style: 'margin:0' }, 'Savjet: dok pomičeš objekt, ružičaste oznake pokazuju kad su razmaci jednaki.'));
    return [api.pop(el('button', { class: 'btn btn-ghost btn-sm', title: 'Jednaki razmaci između odabranih' }, '⇹ Razmak'), box)];
  }

  /* ======================================================================
   * Option/Alt + povuci = dupliciraj
   * Option/Alt tijekom skaliranja = iz središta (i kad se pritisne usred povlačenja)
   * ==================================================================== */
  function bindTransforms(c) {
    let dup = null;
    c.on('mouse:down', opt => {
      dup = null;
      const t = c._currentTransform;
      if (!opt.e.altKey || !t || t.action !== 'drag' || (window.Vector && Vector.mode) || !opt.target || opt.target.locked) return;
      const objs = opt.target.type === 'activeSelection' ? opt.target.getObjects() : [opt.target];
      const all = c.getObjects();
      dup = { snaps: objs.map(o => c._toObject(o, 'toObject', Editor.PROPS)), idx: objs.map(o => all.indexOf(o)), done: false };
    });
    c.on('object:moving', opt => {
      if (!dup || dup.done || !opt.e.altKey) return;
      dup.done = true;
      const { snaps, idx } = dup;
      fabric.util.enlivenObjects(JSON.parse(JSON.stringify(snaps)), copies => {
        copies.forEach((cp, i) => { if (cp.brandRef) cp.brandRef = { ...cp.brandRef, inst: Store.newId() }; c.insertAt(cp, Math.max(0, idx[i])); });
        c.requestRenderAll(); API().refreshLayers();
      });
    });
    c.on('mouse:up', () => { if (dup && dup.done) toast('Duplicirano (Option/Alt + povuci).'); dup = null; S.gridHits = []; S.gaps = []; });

    // skaliranje iz središta dok je Option/Alt pritisnut
    const orig = c._transformObject.bind(c);
    c._transformObject = function (e) {
      const t = this._currentTransform;
      if (t && t.target && /scale/i.test(t.action || '') && t.corner) {
        if (!t.__home) t.__home = this._getOriginFromCorner(t.target, t.corner);
        if (e.altKey) { t.originX = 'center'; t.originY = 'center'; }
        else { t.originX = t.__home.x; t.originY = t.__home.y; }
      }
      return orig(e);
    };
  }

  /* ======================================================================
   * Zamjena elementa brenda
   * ==================================================================== */
  function brandItems(b) {
    if (!b || !b.data) return [];
    return [...(b.data.logos || []).map(l => ({ kind: 'logo', id: l.id || l.url, name: l.name || 'Logo', thumb: l.url, url: l.url })),
      ...(b.data.elements || []).map(x => ({ kind: 'element', id: x.id, name: x.name || 'Element', thumb: x.thumb || x.url, item: x }))];
  }
  const allBrands = () => [...(Brands.list || []), ...(Brands.shared || [])].filter((b, i, a) => a.findIndex(x => x.id === b.id) === i);
  function selectionRef() {
    const c = C(), objs = c.getActiveObjects();
    if (!objs.length) return null;
    const ref = objs[0].brandRef;
    if (ref && objs.every(o => o.brandRef && o.brandRef.inst === ref.inst)) return ref;
    return null;
  }
  async function buildItem(it) {
    const api = API();
    if (it.kind === 'logo') {
      if (api.isSvgUrl(it.url)) { try { return await api.loadSvgObject(it.url); } catch (e) { /* kao slika */ } }
      return await api.loadImage(it.url);
    }
    const x = it.item;
    if (x.type !== 'fabric') {
      if (api.isSvgUrl(x.url)) { try { return await api.loadSvgObject(x.url); } catch (e) { /* */ } }
      return await api.loadImage(x.url);
    }
    const data = JSON.parse(JSON.stringify(x.objects || []));
    await api.ensureFonts({ objects: data });
    const objs = await new Promise(r => fabric.util.enlivenObjects(data, r));
    return objs.length === 1 ? objs[0] : new fabric.Group(objs, { name: x.name || 'Element' });
  }
  async function swapTo(brand, it) {
    const c = C(), api = API();
    let olds = c.getActiveObjects().slice();
    if (!olds.length) return;
    const ref = selectionRef();
    if (ref) olds = c.getObjects().filter(o => o.brandRef && o.brandRef.inst === ref.inst);
    let obj;
    try { obj = await buildItem(it); } catch (e) { return toast('Element se nije mogao učitati.'); }
    // okvir starog (unija) — novi stane unutra, centriran
    const bs = olds.map(o => o.getBoundingRect(true, true));
    const L = Math.min(...bs.map(b => b.left)), T = Math.min(...bs.map(b => b.top));
    const R = Math.max(...bs.map(b => b.left + b.width)), B = Math.max(...bs.map(b => b.top + b.height));
    const single = olds.length === 1 ? olds[0] : null;
    const angle = single ? single.angle : 0;
    let bw = R - L, bh = B - T;
    if (single && angle) { bw = single.getScaledWidth(); bh = single.getScaledHeight(); }
    const s = Math.min(bw / obj.getScaledWidth(), bh / obj.getScaledHeight());
    obj.set({ scaleX: obj.scaleX * s, scaleY: obj.scaleY * s, angle, opacity: single ? single.opacity : 1 });
    obj.setPositionByOrigin(new fabric.Point((L + R) / 2, (T + B) / 2), 'center', 'center');
    if (it.kind === 'logo' || it.item?.type !== 'fabric') obj.name = it.name;
    obj.brandRef = { brand: brand.id, kind: it.kind, id: it.id, inst: Store.newId() };
    const idx = Math.min(...olds.map(o => c.getObjects().indexOf(o)));
    Editor.restoring = true;
    c.discardActiveObject();
    olds.forEach(o => c.remove(o));
    c.insertAt(obj, Math.max(0, idx));
    Editor.restoring = false;
    c.setActiveObject(obj); c.requestRenderAll();
    api.record(); api.markDirty(); api.refreshLayers(); api.buildCtx();
  }
  function step(dir) {
    const ref = selectionRef(); if (!ref) return;
    const b = allBrands().find(x => x.id === ref.brand); if (!b) return toast('Brend ovog elementa više nije dostupan.');
    const items = brandItems(b); if (items.length < 2) return toast('U brendu nema drugih elemenata.');
    const i = items.findIndex(x => x.kind === ref.kind && x.id === ref.id);
    swapTo(b, items[(i + dir + items.length) % items.length]);
  }
  function swapPicker() {
    const ref = selectionRef(), brands = allBrands();
    let cur = brands.find(b => ref && b.id === ref.brand) || Brands.active() || brands[0];
    const box = el('div', { class: 'swap-pop' });
    const render = () => {
      box.innerHTML = '';
      box.append(el('strong', {}, 'Zamijeni s elementom brenda'));
      if (brands.length > 1) {
        const sel = el('select', {}, ...brands.map(b => el('option', { value: b.id, selected: cur && b.id === cur.id }, b.name)));
        sel.addEventListener('change', () => { cur = brands.find(b => b.id === sel.value); render(); });
        box.append(sel);
      }
      const items = brandItems(cur);
      if (!items.length) { box.append(el('p', { class: 'tiny muted' }, 'Ovaj brend nema logotipa ni elemenata. Dodaj ih na stranici brenda.')); return; }
      const sect = (title, list) => list.length ? [el('div', { class: 'swap-title' }, title), el('div', { class: 'swap-grid' }, ...list.map(it =>
        el('button', { type: 'button', class: 'swap-tile' + (ref && ref.kind === it.kind && ref.id === it.id ? ' current' : ''), title: it.name,
          onclick: () => swapTo(cur, it) }, it.thumb ? el('img', { src: it.thumb, alt: it.name, loading: 'lazy' }) : el('span', {}, it.name))))] : [];
      box.append(...sect('Logotipi', items.filter(x => x.kind === 'logo')), ...sect('Elementi', items.filter(x => x.kind === 'element')));
      box.append(el('p', { class: 'tiny muted', style: 'margin:4px 0 0' }, 'Novi zauzima isto mjesto i veličinu. Ctrl/⌘+Z vraća prethodni.'));
    };
    render();
    return box;
  }
  function ctxTools(a) {
    if (!a || (window.Vector && Vector.mode)) return [];
    const api = API(), ref = selectionRef();
    const swappable = ref || (a.type !== 'activeSelection' && (a.type === 'image' || a.isSvg || a.type === 'group'));
    if (!swappable) return [];
    const out = [api.pop(el('button', { class: 'btn btn-ghost btn-sm', title: 'Zamijeni drugim logom ili elementom iz brenda' }, '⇄ Zamijeni'), swapPicker())];
    if (ref) out.unshift(el('button', { class: 'btn btn-ghost btn-sm', title: 'Prethodni element brenda', onclick: () => step(-1) }, '‹'),
      el('button', { class: 'btn btn-ghost btn-sm', title: 'Sljedeći element brenda', onclick: () => step(1) }, '›'));
    return out;
  }
  /* označi upravo umetnut element brenda (iz panela) */
  function markInserted(brand, kind, id) {
    const c = C(), objs = c.getActiveObjects(); if (!objs.length) return;
    const ref = { brand: brand.id, kind, id, inst: Store.newId() };
    objs.forEach(o => { o.brandRef = ref; });
    API().buildCtx();
  }

  /* ======================================================================
   * Postavke mreže (gumb u donjoj traci)
   * ==================================================================== */
  function gridPanel() {
    const d = Editor.design;
    const g = Object.assign({}, GRID_DEFAULT, d.grid || {});
    const num = (k, min, max) => { const i = el('input', { type: 'number', min, max, step: 1, value: g[k] }); i.addEventListener('input', () => { g[k] = Math.max(min, Math.min(max, +i.value || 0)); apply(); }); return i; };
    const chk = k => { const i = el('input', { type: 'checkbox', checked: !!g[k] }); i.addEventListener('change', () => { g[k] = i.checked; apply(); }); return i; };
    function apply(silent) {
      d.grid = { ...g }; C().requestRenderAll(); API().markDirty();
      if (!silent) $('#btn-grid').classList.toggle('on', !!g.show);
    }
    const presets = [
      ['12 stupaca', { cols: 12, rows: 0, square: 0 }], ['6 stupaca', { cols: 6, rows: 0, square: 0 }], ['4 × 4', { cols: 4, rows: 4, square: 0 }],
      ['Trećine 3 × 3', { cols: 3, rows: 3, margin: 0, gutter: 0, square: 0 }], ['Kvadratići', { cols: 0, rows: 0, square: Math.round(Math.min(d.width, d.height) / 20) }]];
    const box = el('div', { class: 'grid-pop' },
      el('strong', {}, 'Mreža rasporeda'),
      el('div', { class: 'grid-presets' }, ...presets.map(([n, p]) => el('button', { type: 'button', class: 'chip-btn', onclick: () => { Object.assign(g, p, { show: true }); apply(); box.replaceWith(gridPanelRefresh()); } }, n))),
      el('label', { class: 'row' }, chk('show'), 'Prikaži mrežu (Ctrl/⌘ + \')'),
      el('label', { class: 'row' }, chk('snap'), 'Prianjanje na mrežu (drži Ctrl/⌘ za isključiti)'),
      el('div', { class: 'grid-fields' },
        el('label', {}, 'Stupci', num('cols', 0, 48)), el('label', {}, 'Redovi', num('rows', 0, 48)),
        el('label', {}, 'Margina px', num('margin', 0, 2000)), el('label', {}, 'Razmak px', num('gutter', 0, 1000)),
        el('label', {}, 'Kvadrati px (0 = isklj.)', num('square', 0, 2000)),
        el('label', {}, 'Boja', (() => { const s = el('select', {}, ...Object.keys(GRID_COLORS).map(k => el('option', { value: k, selected: g.color === k }, { orange: 'Narančasta', violet: 'Ljubičasta', blue: 'Plava', grey: 'Siva' }[k]))); s.addEventListener('change', () => { g.color = s.value; apply(); }); return s; })())),
      (window.Carousel && Carousel.info(d)) ? el('p', { class: 'tiny muted', style: 'margin:0' }, 'Karusel: mreža se primjenjuje na svaki slajd zasebno.') : null);
    let gridPanelRefresh = () => gridPanel();
    if (!d.grid) apply(true);
    return box;
  }
  function toggleGrid() {
    const d = Editor.design; if (!d) return;
    d.grid = Object.assign({}, GRID_DEFAULT, d.grid || {}, { show: !(d.grid && d.grid.show) });
    $('#btn-grid').classList.toggle('on', d.grid.show);
    C().requestRenderAll(); API().markDirty();
    toast(d.grid.show ? 'Mreža uključena' : 'Mreža isključena');
  }

  /* ======================================================================
   * Povezivanje
   * ==================================================================== */
  function bind() {
    const c = C();
    c.on('object:moving', onMoving);
    c.on('after:render', opt => {
      const ctx = opt.ctx || c.contextContainer; if (ctx !== c.contextContainer || !Editor.design) return;
      const v = c.viewportTransform;
      ctx.save(); ctx.transform(v[0], v[1], v[2], v[3], v[4], v[5]);
      drawGrid(ctx, c); drawHints(ctx, c);
      ctx.restore();
    });
    bindTransforms(c);
    // gumb Mreža u donjoj traci
    const zoom = document.querySelector('.ed-bottom .zoom');
    if (zoom && !$('#btn-grid')) {
      const btn = el('button', { class: 'btn btn-ghost btn-sm grid-btn', id: 'btn-grid', title: 'Mreža rasporeda (Ctrl/⌘ + \')' }, '▦ Mreža');
      zoom.parentNode.insertBefore(btn, zoom);
      let open = null;
      btn.addEventListener('click', e => {
        e.stopPropagation();
        if (open) { open.remove(); open = null; return; }
        open = el('div', { class: 'grid-pop-wrap' }, gridPanel());
        document.body.append(open);
        const r = btn.getBoundingClientRect();
        open.style.left = Math.max(8, r.right - 340) + 'px'; open.style.bottom = (innerHeight - r.top + 8) + 'px';
        const close = ev => { if (open && !open.contains(ev.target) && ev.target !== btn) { open.remove(); open = null; document.removeEventListener('mousedown', close); } };
        setTimeout(() => document.addEventListener('mousedown', close), 0);
      });
    }
    document.addEventListener('keydown', e => {
      if ($('#view-editor').classList.contains('hidden')) return;
      if ((e.metaKey || e.ctrlKey) && (e.key === "'" || e.code === 'Quote')) { e.preventDefault(); toggleGrid(); }
    });
  }
  function onOpen() {
    const b = $('#btn-grid'); if (b) b.classList.toggle('on', !!(Editor.design && Editor.design.grid && Editor.design.grid.show));
  }

  window.Layout = { bind, onOpen, multiTools, ctxTools, markInserted, swapTo, setGap, toggleGrid };
})();
