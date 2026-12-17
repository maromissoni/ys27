/* YS27 — uređivač (Fabric.js) */
(function () {
  const $ = s => document.querySelector(s);
  const el = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') e.className = v;
      else if (k === 'html') e.innerHTML = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? '' : v);
    }
    kids.flat().forEach(k => k != null && e.append(k));
    return e;
  };
  const toast = msg => { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2400); };

  /* Dok se tekst uređuje, Fabric ga privremeno čini neodabirljivim i nepomičnim.
   * Kod spremanja uvijek zapiši pravo stanje (spremljeno prije uređivanja). */
  const _itextToObject = fabric.IText.prototype.toObject;
  fabric.IText.prototype.toObject = function (props) {
    const o = _itextToObject.call(this, props);
    if (this.isEditing && this._savedProps) {
      ['selectable', 'hasControls', 'lockMovementX', 'lockMovementY', 'evented'].forEach(k => {
        if (k in o && this._savedProps[k] !== undefined) o[k] = this._savedProps[k];
      });
      if ('evented' in o) o.evented = true;
    }
    return o;
  };

  const PROPS = ['name', 'frame', 'isSvg', 'locked', 'selectable', 'evented', 'hasControls', 'lockMovementX', 'lockMovementY',
    'lockScalingX', 'lockScalingY', 'lockRotation', 'crossOrigin', 'excludeFromExport'];
  const BG_NAME = '__bg';

  /* izgled kontrola odabira */
  Object.assign(fabric.Object.prototype, {
    transparentCorners: false, cornerColor: '#ffffff', cornerStrokeColor: '#7053C7', borderColor: '#7053C7',
    cornerStyle: 'circle', cornerSize: 11, borderScaleFactor: 1.5, padding: 0
  });
  fabric.Textbox.prototype.splitByGrapheme = false;
  try { fabric.filterBackend = new fabric.Canvas2dFilterBackend(); } catch (e) { /* ok */ }

  /* ============================================================
   * Izrada objekata iz specifikacija (predlošci, elementi)
   * ============================================================ */
  function makeShape(id, { x = 0, y = 0, w = 200, h = 200, fill = '#7053C7', angle = 0, frame = false } = {}) {
    const s = YS.shapeById(id) || YS.shapeById('rect');
    const p = new fabric.Path(s.d, { fill, fillRule: 'evenodd', stroke: null, strokeWidth: 0, objectCaching: true });
    p.set({ left: x, top: y, scaleX: w / p.width, scaleY: h / p.height, angle,
      name: frame ? 'Okvir za sliku' : s.name });
    if (frame) p.set({ frame: true });
    return p;
  }

  function makeMosaic(cell, cols, rows, seed, x = 0, y = 0) {
    const cells = YS.mosaicCells(cols * rows, seed);
    const parts = [];
    cells.forEach((c, i) => {
      const cx = (i % cols) * cell, cy = Math.floor(i / cols) * cell;
      parts.push(new fabric.Rect({ left: cx, top: cy, width: cell + 0.5, height: cell + 0.5, fill: c.bg, strokeWidth: 0 }));
      const s = YS.shapeById(c.shape);
      const p = new fabric.Path(s.d, { fill: c.fg, fillRule: 'evenodd', strokeWidth: 0 });
      p.set({ originX: 'center', originY: 'center', left: cx + cell / 2, top: cy + cell / 2,
        scaleX: cell / p.width, scaleY: cell / p.height, angle: c.rot });
      parts.push(p);
    });
    const g = new fabric.Group(parts, { left: x, top: y, name: 'Mozaik', subTargetCheck: false });
    return g;
  }

  function loadImage(url, opts = {}) {
    return new Promise((res, rej) => {
      fabric.Image.fromURL(url, img => {
        if (!img || !img.width) return rej(new Error('Slika se nije učitala'));
        img.set(opts); res(img);
      }, { crossOrigin: 'anonymous' });
    });
  }

  async function makeLogo(x, y, h, white) {
    const img = await loadImage(white ? 'assets/logo-white.svg' : 'assets/logo.svg');
    const s = h / img.height;
    img.set({ left: x, top: y, scaleX: s, scaleY: s, name: 'YS27 logo' });
    return img;
  }

  function makeText(spec) {
    return new fabric.Textbox(spec.text, {
      left: spec.x || 0, top: spec.y || 0, width: spec.w || 400, fontSize: spec.size || 40,
      fontFamily: spec.font || 'Lato', fontWeight: spec.weight || 400, fill: spec.color || '#1D1238',
      textAlign: spec.align || 'left', lineHeight: spec.lh || 1.2, charSpacing: spec.ls || 0,
      name: 'Tekst'
    });
  }

  async function buildSpecs(specs) {
    const fonts = new Set(specs.filter(s => s.t === 'text').map(s => s.font || 'Lato'));
    await Promise.all([...fonts].map(f => YS.loadFont(f)));
    const out = [];
    for (const s of specs) {
      try {
        if (s.t === 'text') out.push(makeText(s));
        else if (s.t === 'rect') out.push(new fabric.Rect({ left: s.x, top: s.y, width: s.w, height: s.h, fill: s.fill,
          rx: s.rx || 0, ry: s.rx || 0, strokeWidth: 0, name: 'Pravokutnik' }));
        else if (s.t === 'shape') out.push(makeShape(s.id, s));
        else if (s.t === 'mosaic') out.push(makeMosaic(s.cell, s.cols, s.rows, s.seed, s.x, s.y));
        else if (s.t === 'logo') out.push(await makeLogo(s.x, s.y, s.h, s.white));
      } catch (e) { console.warn('Objekt preskočen', s, e); }
    }
    return out;
  }

  /* Pretvori stranicu predloška u Fabric JSON zadane veličine */
  async function templatePageToJSON(page, tw, th, W, H) {
    // predložak spremljen iz uređivača (već je Fabric JSON)
    if (page && page.version && Array.isArray(page.objects)) return scaleJSON(page, tw, th, W, H, true);
    const sc = new fabric.StaticCanvas(null, { width: W, height: H, enableRetinaScaling: false });
    sc.backgroundColor = page.bg || '#ffffff';
    const objs = await buildSpecs(page.objects);
    const s = Math.min(W / tw, H / th), dx = (W - tw * s) / 2, dy = (H - th * s) / 2;
    objs.forEach(o => {
      if (s !== 1 || dx || dy) o.set({ left: o.left * s + dx, top: o.top * s + dy, scaleX: o.scaleX * s, scaleY: o.scaleY * s });
      sc.add(o);
    });
    const json = sc.toJSON(PROPS);
    sc.dispose();
    return json;
  }

  /* Učitaj sve fontove koje JSON koristi */
  function fontsIn(json, set = new Set()) {
    (json.objects || []).forEach(o => {
      if (o.fontFamily) set.add(o.fontFamily);
      if (o.objects) fontsIn(o, set);
    });
    return set;
  }
  async function ensureFonts(json) {
    const fams = [...fontsIn(json)];
    await Promise.all(fams.map(f => YS.loadFont(f)));
    fams.forEach(f => fabric.util.clearFabricFontCache(f));
  }

  /* Iscrtaj stranicu (JSON) u sliku */
  async function renderPage(json, W, H, { scale = 1, format = 'png', quality = 0.92, transparent = false } = {}) {
    await ensureFonts(json);
    const c = document.createElement('canvas');
    const sc = new fabric.StaticCanvas(c, { width: W, height: H, enableRetinaScaling: false });
    await new Promise(r => sc.loadFromJSON(json, r));
    if (transparent) {
      sc.backgroundColor = null; sc.backgroundImage = null;
      sc.getObjects().filter(o => o.name === BG_NAME).forEach(o => sc.remove(o));
    } else if (format === 'jpeg' && !sc.backgroundColor) sc.backgroundColor = '#ffffff';
    sc.renderAll();
    const url = sc.toDataURL({ format, quality, multiplier: scale });
    sc.dispose();
    return url;
  }

  async function pageToSVG(json, W, H) {
    await ensureFonts(json);
    const sc = new fabric.StaticCanvas(null, { width: W, height: H });
    await new Promise(r => sc.loadFromJSON(json, r));
    const svg = sc.toSVG();
    sc.dispose();
    return svg;
  }

  /* ============================================================
   * Uređivač
   * ============================================================ */
  const E = {
    canvas: null, design: null, pageIndex: 0, zoom: 1, thumbs: [],
    undo: [], redo: [], restoring: false, clipboard: null, saveTimer: null, onExit: null,
    guides: { x: null, y: null }
  };

  function init() {
    E.canvas = new fabric.Canvas('c', { preserveObjectStacking: true, stopContextMenu: true,
      fireRightClick: false, selectionColor: 'rgba(167,139,249,.12)', selectionBorderColor: '#7053C7', selectionLineWidth: 1 });
    const c = E.canvas;

    const changed = () => { if (!E.restoring) { record(); markDirty(); refreshLayers(); } };
    c.on('object:added', changed);
    c.on('object:removed', changed);
    c.on('object:modified', () => { changed(); buildCtx(); });
    c.on('text:editing:exited', changed);
    c.on('text:changed', () => markDirty());
    c.on('selection:created', () => { buildCtx(); refreshLayers(); });
    c.on('selection:updated', () => { buildCtx(); refreshLayers(); });
    c.on('selection:cleared', () => { buildCtx(); refreshLayers(); });
    c.on('object:moving', snap);
    c.on('object:rotating', e => { if (e.e.shiftKey) e.target.angle = Math.round(e.target.angle / 15) * 15; });
    c.on('mouse:up', () => { if (E.guides.x !== null || E.guides.y !== null) { E.guides = { x: null, y: null }; c.requestRenderAll(); } });
    c.on('after:render', drawGuides);
    c.on('text:selection:changed', opt => {
      const t = opt.target;
      if (t && t.selectionStart !== t.selectionEnd) E.lastTextSel = { t, start: Math.min(t.selectionStart, t.selectionEnd), end: Math.max(t.selectionStart, t.selectionEnd) };
      else E.lastTextSel = null;
      clearTimeout(E._selCtx); E._selCtx = setTimeout(() => { if (document.activeElement && document.activeElement.classList.contains('size-input')) return; buildCtx(); }, 120);
    });
    c.on('text:editing:exited', () => { E.lastTextSel = null; });
    c.on('after:render', o => { if (window.Carousel && E.design) Carousel.drawGrid(o, c, E.design); });
    c.on('mouse:dblclick', e => { if (e.target && e.target.frame) toast('Odaberi sliku u "Prijenosi" da ispuniš okvir.'); });

    $('#stage').addEventListener('wheel', e => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      setZoom(E.zoom * (e.deltaY < 0 ? 1.1 : 0.9));
    }, { passive: false });

    bindUI();
    buildPanels();
    if (window.Vector) Vector.bind();
    if (window.Layout) Layout.bind();
    if (window.ImageFill) ImageFill.bind();
    if (window.BgRemove) BgRemove.bind();
  }

  /* ---------- otvaranje dizajna ---------- */
  async function open(design) {
    if (!E.canvas) init();
    E.design = design;
    design.carousel = design.carousel || (design.pages && design.pages[0] && design.pages[0].carousel) || null;
    design.grid = design.grid || (design.pages && design.pages[0] && design.pages[0].grid) || null;
    if (window.Layout) Layout.onOpen();
    E.pageIndex = 0; E.thumbs = [];
    $('#design-title').value = design.title || 'Bez naslova';
    $('#save-status').textContent = '';
    E.canvas.setDimensions({ width: design.width, height: design.height });
    await loadPage(0);
    fitZoom();
    renderAllThumbs();
    loadUploads();
    Brands.renderEditorPanel(); Brands.renderBgSwatches(); Projects.renderEditorAssets();
  }

  /* Popravi objekte koji su ostali "zaglavljeni" (npr. tekst spremljen usred uređivanja:
   * ne može se odabrati, a nije zaključan). Zaključani objekti i pozadina ostaju kakvi jesu. */
  function healObjects() {
    E.canvas.getObjects().forEach(o => {
      if (o.name === BG_NAME) { o.set({ selectable: false, evented: false }); return; }
      if (o.locked) return;
      if (o.selectable === false || o.evented === false) o.set({ selectable: true, evented: true });
      if (o.type === 'textbox' || o.type === 'i-text') {
        if (o.lockMovementX || o.lockMovementY || o.hasControls === false) o.set({ lockMovementX: false, lockMovementY: false, hasControls: true });
      }
    });
  }

  async function loadPage(i) {
    E.pageIndex = i;
    if (window.Vector) Vector.dropIso();
    const json = E.design.pages[i] || { objects: [], background: '#ffffff' };
    E.restoring = true;
    await ensureFonts(json);
    await new Promise(r => E.canvas.loadFromJSON(json, r));
    healObjects();
    E.canvas.discardActiveObject();
    E.canvas.renderAll();
    E.restoring = false;
    E.undo = [JSON.stringify(currentJSON())]; E.redo = [];
    updateUndoButtons(); buildCtx(); refreshLayers(); renderPagesStrip();
  }

  function currentJSON() {
    const j = E.canvas.toJSON(PROPS);
    if (E.design && E.design.carousel) j.carousel = E.design.carousel;
    if (E.design && E.design.grid) j.grid = E.design.grid;
    return j;
  }
  function commitPage() { if (E.design) E.design.pages[E.pageIndex] = currentJSON(); }

  /* ---------- povijest ---------- */
  function record() {
    const s = JSON.stringify(currentJSON());
    if (E.undo[E.undo.length - 1] === s) return;
    E.undo.push(s); if (E.undo.length > 80) E.undo.shift();
    E.redo = []; updateUndoButtons();
  }
  async function restore(s) {
    E.restoring = true;
    if (window.Vector) Vector.dropIso();
    const json = JSON.parse(s);
    await ensureFonts(json);
    await new Promise(r => E.canvas.loadFromJSON(json, r));
    healObjects();
    E.canvas.renderAll();
    E.restoring = false;
    markDirty(); buildCtx(); refreshLayers(); updateUndoButtons();
  }
  function undo() { if (E.undo.length < 2) return; E.redo.push(E.undo.pop()); restore(E.undo[E.undo.length - 1]); }
  function redo() { if (!E.redo.length) return; const s = E.redo.pop(); E.undo.push(s); restore(s); }
  function updateUndoButtons() { $('#btn-undo').disabled = E.undo.length < 2; $('#btn-redo').disabled = !E.redo.length; }

  /* ---------- spremanje ---------- */
  function markDirty() {
    if (E.design && E.design.isTemplate) { clearTimeout(E.saveTimer); E.design.tplDirty = true; $('#save-status').textContent = 'Predložak: nespremljene promjene — Ctrl/⌘+S ili Spremi'; return; }
    $('#save-status').textContent = 'Nespremljene promjene';
    clearTimeout(E.saveTimer);
    E.saveTimer = setTimeout(save, 1200);
  }
  async function save() {
    clearTimeout(E.saveTimer);
    if (!E.design) return;
    commitPage();
    E.design.title = $('#design-title').value.trim() || 'Bez naslova';
    $('#save-status').textContent = 'Spremanje…';
    try {
      const thumbScale = Math.min(1, 480 / Math.max(E.design.width, E.design.height));
      const cur = await renderPage(E.design.pages[E.pageIndex], E.design.width, E.design.height, { scale: thumbScale, format: 'jpeg', quality: 0.8 });
      E.thumbs[E.pageIndex] = cur;
      E.design.thumbnail = E.pageIndex === 0 ? cur : (E.thumbs[0] || E.design.thumbnail);
      renderPagesStrip();
      if (E.design.isTemplate) {
        const t = E.design.isTemplate;
        if (!E.design.tplDirty) { $('#save-status').textContent = 'Predložak bez promjena'; return; }
        const row = await YS_TEMPLATES.save({ dbId: t.dbId, builtinId: t.builtinId, name: E.design.title, size: t.size,
          w: E.design.width, h: E.design.height, pages: JSON.parse(JSON.stringify(E.design.pages)),
          thumbnail: await renderPage(E.design.pages[0], E.design.width, E.design.height, { scale: 320 / Math.max(E.design.width, E.design.height), format: 'jpeg', quality: 0.8 }) });
        t.dbId = row.id; E.design.tplDirty = false;
        $('#save-status').textContent = 'Predložak spremljen za sve ✓';
        return;
      }
      const rec = await Store.saveDesign(E.design);
      E.design.id = rec.id;
      $('#save-status').textContent = 'Spremljeno ✓';
    } catch (e) {
      console.error(e);
      $('#save-status').textContent = 'Greška pri spremanju';
      toast('Spremanje nije uspjelo: ' + (e.message || e));
    }
  }

  /* ---------- zoom ---------- */
  function setZoom(z) {
    z = Math.max(0.05, Math.min(4, z));
    E.zoom = z;
    E.canvas.setZoom(z);
    E.canvas.setDimensions({ width: Math.round(E.design.width * z), height: Math.round(E.design.height * z) });
    $('#zoom-range').value = Math.round(z * 100);
    $('#zoom-label').textContent = Math.round(z * 100) + '%';
  }
  function fitZoom() {
    const st = $('#stage');
    const mob = document.body.classList.contains('is-mobile');
    const z = mob ? Math.min((st.clientWidth - 24) / E.design.width, (st.clientHeight - 84) / E.design.height)
                  : Math.min((st.clientWidth - 80) / E.design.width, (st.clientHeight - 132) / E.design.height);
    setZoom(z > 0 ? z : 0.5);
  }

  /* ---------- poravnanje (snap) ---------- */
  function snap(e) {
    const o = e.target, c = E.canvas, W = E.design.width, H = E.design.height;
    const th = 6 / E.zoom;
    const br = o.getBoundingRect(true, true);
    const xs = [0, W / 2, W], ys = [0, H / 2, H];
    c.getObjects().forEach(x => {
      if (x === o || x.name === BG_NAME || !x.visible || (o.type === 'activeSelection' && o.contains(x))) return;
      const b = x.getBoundingRect(true, true);
      xs.push(b.left, b.left + b.width / 2, b.left + b.width);
      ys.push(b.top, b.top + b.height / 2, b.top + b.height);
    });
    const mine = { x: [br.left, br.left + br.width / 2, br.left + br.width], y: [br.top, br.top + br.height / 2, br.top + br.height] };
    let best = { x: null, y: null, dx: th, dy: th };
    mine.x.forEach(m => xs.forEach(t => { const d = t - m; if (Math.abs(d) < Math.abs(best.dx)) best = { ...best, x: t, dx: d }; }));
    mine.y.forEach(m => ys.forEach(t => { const d = t - m; if (Math.abs(d) < Math.abs(best.dy)) best = { ...best, y: t, dy: d }; }));
    if (best.x !== null) o.left += best.dx;
    if (best.y !== null) o.top += best.dy;
    if (best.x !== null || best.y !== null) o.setCoords();
    E.guides = { x: best.x, y: best.y };
  }
  function drawGuides(opt) {
    if (E.guides.x === null && E.guides.y === null) return;
    const ctx = opt.ctx || E.canvas.getContext();
    const v = E.canvas.viewportTransform;
    ctx.save();
    ctx.transform(v[0], v[1], v[2], v[3], v[4], v[5]);
    ctx.strokeStyle = '#F0965A'; ctx.lineWidth = 1.5 / E.zoom; ctx.setLineDash([6 / E.zoom, 4 / E.zoom]);
    ctx.beginPath();
    if (E.guides.x !== null) { ctx.moveTo(E.guides.x, 0); ctx.lineTo(E.guides.x, E.design.height); }
    if (E.guides.y !== null) { ctx.moveTo(0, E.guides.y); ctx.lineTo(E.design.width, E.guides.y); }
    ctx.stroke(); ctx.restore();
  }

  /* ---------- dodavanje objekata ---------- */
  function W() { return E.design.width; } function H() { return E.design.height; }
  function addCentered(obj, { select = true, fit = 0 } = {}) {
    if (fit) {
      const s = Math.min(fit * W() / obj.getScaledWidth(), fit * H() / obj.getScaledHeight(), 1e9);
      obj.scale((obj.scaleX || 1) * s);
    }
    const p = new fabric.Point(W() / 2, H() / 2);
    obj.setPositionByOrigin(p, 'center', 'center');
    E.canvas.add(obj);
    if (select) E.canvas.setActiveObject(obj);
    E.canvas.requestRenderAll();
  }

  async function addText(kind) {
    const base = Math.min(W(), H());
    const bf = Brands.font(kind);
    // boje brenda poredane po kontrastu s pozadinom stranice
    const lum = c => { try { const [r, g, b] = new fabric.Color(c).getSource().slice(0, 3).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; } catch (e) { return 1; } };
    const bgc = typeof E.canvas.backgroundColor === 'string' && E.canvas.backgroundColor ? E.canvas.backgroundColor : '#ffffff';
    const contrast = c => { const a = lum(c), b = lum(bgc); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
    const ok = Brands.colors().filter(c => contrast(c) >= 3);
    const best = [...ok].sort((a, b) => contrast(b) - contrast(a));
    const fallback = lum(bgc) > 0.4 ? '#1D1238' : '#FFFFFF';
    const spec = {
      heading: { text: 'Dodaj naslov', size: base * 0.085, color: best[0] || fallback, lh: 1.05 },
      subheading: { text: 'Dodaj podnaslov', size: base * 0.05, color: ok[0] || best[0] || fallback, lh: 1.15 },
      body: { text: 'Dodaj malo tijela teksta', size: base * 0.03, color: best[0] || fallback, lh: 1.35 }
    }[kind];
    spec.font = bf.family; spec.weight = bf.weight;
    await YS.loadFont(spec.font);
    const t = makeText({ ...spec, w: W() * 0.7 });
    t.set({ textAlign: 'center' });
    addCentered(t);
  }

  async function addCombo(combo) {
    const objs = await buildSpecs(combo.items);
    const g = new fabric.Group(objs);
    g.scale((W() * 0.6) / g.width);
    g.setPositionByOrigin(new fabric.Point(W() / 2, H() / 2), 'center', 'center');
    E.restoring = true; E.canvas.add(g); E.restoring = false;
    const items = ungroupObj(g, false);
    record(); markDirty(); refreshLayers();
    const as = new fabric.ActiveSelection(items, { canvas: E.canvas });
    E.canvas.setActiveObject(as); E.canvas.requestRenderAll();
  }

  function addShape(id) {
    const sz = Math.min(W(), H()) * 0.3;
    const sdef = YS.shapeById(id);
    const w = sdef.vb === '0 0 50 100' ? sz / 2 : sz;
    const h = sdef.vb === '0 50 100 50' ? sz / 2 : sz;
    addCentered(makeShape(id, { w, h, fill: '#7053C7' }));
  }

  function addLine(kind) {
    const len = W() * 0.4, sw = Math.max(2, Math.min(W(), H()) * 0.006);
    let p;
    if (kind === 'arrow') {
      p = new fabric.Path(`M0 ${sw * 3} L${len} ${sw * 3} M${len - sw * 4} 0 L${len} ${sw * 3} L${len - sw * 4} ${sw * 6}`,
        { fill: null, stroke: '#331B65', strokeWidth: sw, strokeLineCap: 'round', strokeLineJoin: 'round', strokeUniform: true, name: 'Strelica' });
    } else {
      p = new fabric.Path(`M0 0 L${len} 0`, { fill: null, stroke: '#331B65', strokeWidth: sw, strokeUniform: true,
        strokeLineCap: kind === 'dotted' ? 'round' : 'butt', name: 'Linija',
        strokeDashArray: kind === 'dashed' ? [sw * 4, sw * 3] : kind === 'dotted' ? [0.1, sw * 2.5] : null });
    }
    addCentered(p);
  }

  function addMosaic(cols, rows, seed) {
    const cell = Math.min(W() * 0.5 / cols, H() * 0.5 / rows);
    addCentered(makeMosaic(cell, cols, rows, seed));
  }

  /* ---------- SVG kao uredivi vektori ---------- */
  const isSvgUrl = url => /^data:image\/svg\+xml/i.test(url) || /\.svg(\?|#|$)/i.test(url);

  async function loadSvgObject(url) {
    const r = await fetch(url);
    if (!r.ok) throw new Error('SVG se nije učitao');
    const text = await r.text();
    return new Promise((res, rej) => fabric.loadSVGFromString(text, (objects, options) => {
      const list = (objects || []).filter(Boolean);
      if (!list.length) return rej(new Error('SVG je prazan'));
      const obj = list.length === 1 && !options.viewBoxWidth ? list[0] : fabric.util.groupSVGElements(list, options);
      obj.set({ isSvg: true, name: 'Grafika (SVG)' });
      res(obj);
    }));
  }

  async function addSvg(url, point, replace) {
    const obj = await loadSvgObject(url);
    // uvijek smislena veličina: ~40 % kraće stranice (ili veličina slike koju zamjenjuje)
    const target = replace ? Math.max(replace.getScaledWidth(), replace.getScaledHeight()) : Math.min(W(), H()) * 0.4;
    const s = target / Math.max(obj.getScaledWidth(), obj.getScaledHeight());
    obj.set({ scaleX: obj.scaleX * s, scaleY: obj.scaleY * s });
    if (replace) {
      obj.set({ angle: replace.angle, flipX: replace.flipX, flipY: replace.flipY, opacity: replace.opacity });
      obj.setPositionByOrigin(replace.getCenterPoint(), 'center', 'center');
      const idx = E.canvas.getObjects().indexOf(replace);
      E.restoring = true; E.canvas.remove(replace); E.restoring = false;
      E.canvas.insertAt(obj, idx);
      E.canvas.setActiveObject(obj); E.canvas.requestRenderAll();
      return obj;
    }
    if (point) { obj.setPositionByOrigin(point, 'center', 'center'); E.canvas.add(obj); E.canvas.setActiveObject(obj); E.canvas.requestRenderAll(); }
    else addCentered(obj);
    return obj;
  }

  async function addImage(url, point) {
    try {
      const active = E.canvas.getActiveObject();
      if (isSvgUrl(url) && !(active && active.frame)) {
        try { return await addSvg(url, point); } catch (e) { console.warn('SVG kao vektor nije uspio, dodajem kao sliku', e); }
      }
      const img = await loadImage(url);
      if (active && active.frame) return fillFrame(active, img);
      const s = Math.min(0.6 * W() / img.width, 0.6 * H() / img.height, 1);
      img.set({ scaleX: s, scaleY: s, name: 'Slika' });
      if (point) { img.setPositionByOrigin(point, 'center', 'center'); E.canvas.add(img); E.canvas.setActiveObject(img); }
      else addCentered(img);
    } catch (e) { toast('Slika se nije mogla dodati.'); }
  }

  function fillFrame(frame, img) {
    return new Promise(res => {
      frame.clone(clip => {
        const fw = frame.getScaledWidth(), fh = frame.getScaledHeight();
        const s = Math.max(fw / img.width, fh / img.height);
        const center = frame.getCenterPoint();
        clip.set({ originX: 'center', originY: 'center', left: 0, top: 0, angle: 0,
          scaleX: frame.scaleX / s, scaleY: frame.scaleY / s, fill: '#000', stroke: null, frame: false });
        img.set({ originX: 'center', originY: 'center', left: center.x, top: center.y, scaleX: s, scaleY: s,
          angle: frame.angle, clipPath: clip, name: 'Slika u okviru' });
        const idx = E.canvas.getObjects().indexOf(frame);
        E.restoring = true; E.canvas.remove(frame); E.restoring = false;
        E.canvas.insertAt(img, idx);
        E.canvas.setActiveObject(img); E.canvas.requestRenderAll();
        res();
      }, PROPS);
    });
  }


  /* ---------- pozadina ---------- */
  function removeBgRect() { E.canvas.getObjects().filter(o => o.name === BG_NAME).forEach(o => E.canvas.remove(o)); }
  function setBgColor(color) {
    E.restoring = true; removeBgRect(); E.restoring = false;
    E.canvas.backgroundColor = color; E.canvas.requestRenderAll(); record(); markDirty();
  }
  function setBgGradient(c1, c2, angle = 135) {
    E.restoring = true; removeBgRect();
    const r = new fabric.Rect({ left: 0, top: 0, width: W(), height: H(), name: BG_NAME, selectable: false, evented: false, strokeWidth: 0 });
    const a = angle * Math.PI / 180;
    r.set('fill', new fabric.Gradient({ type: 'linear', gradientUnits: 'percentage',
      coords: { x1: 0.5 - Math.cos(a) / 2, y1: 0.5 - Math.sin(a) / 2, x2: 0.5 + Math.cos(a) / 2, y2: 0.5 + Math.sin(a) / 2 },
      colorStops: [{ offset: 0, color: c1 }, { offset: 1, color: c2 }] }));
    E.canvas.insertAt(r, 0);
    E.restoring = false;
    E.canvas.requestRenderAll(); record(); markDirty(); refreshLayers();
  }
  async function setBgImage(url) {
    const img = await loadImage(url);
    const s = Math.max(W() / img.width, H() / img.height);
    img.set({ scaleX: s, scaleY: s, originX: 'center', originY: 'center', left: W() / 2, top: H() / 2 });
    E.canvas.setBackgroundImage(img, () => { E.canvas.requestRenderAll(); record(); markDirty(); });
  }
  function clearBgImage() { E.canvas.setBackgroundImage(null, () => { E.canvas.requestRenderAll(); record(); markDirty(); }); }

  /* ---------- operacije nad odabirom ---------- */
  const active = () => E.canvas.getActiveObject();
  const actives = () => E.canvas.getActiveObjects();

  function del() {
    const objs = actives().filter(o => !o.locked);
    if (!objs.length) return;
    E.canvas.discardActiveObject();
    E.restoring = true; objs.forEach(o => E.canvas.remove(o)); E.restoring = false;
    record(); markDirty(); refreshLayers(); E.canvas.requestRenderAll();
  }

  function copy() {
    const a = active(); if (!a) return;
    a.clone(cl => { E.clipboard = cl; }, PROPS);
  }
  function paste(offset = true) {
    if (!E.clipboard) return;
    if (!offset) toast('Zalijepljeno na isto mjesto');
    E.clipboard.clone(cl => {
      E.canvas.discardActiveObject();
      cl.set({ left: cl.left + (offset ? 20 : 0), top: cl.top + (offset ? 20 : 0), evented: true });
      E.restoring = true;
      if (cl.type === 'activeSelection') {
        cl.canvas = E.canvas;
        cl.forEachObject(o => E.canvas.add(o));
        cl.setCoords();
      } else E.canvas.add(cl);
      E.restoring = false;
      if (offset) { E.clipboard.left += 20; E.clipboard.top += 20; }
      E.canvas.setActiveObject(cl); E.canvas.requestRenderAll();
      record(); markDirty(); refreshLayers();
    }, PROPS);
  }
  function duplicate() { const keep = E.clipboard; copy(); setTimeout(() => { paste(); E.clipboard = keep; }, 0); }

  function group() {
    const a = active();
    if (!a || a.type !== 'activeSelection') return;
    const g = a.toGroup(); g.set({ name: 'Grupa' });
    E.canvas.requestRenderAll(); record(); markDirty(); refreshLayers(); buildCtx();
  }
  function ungroupObj(g, sel = true) {
    const items = g._objects.slice();
    g._restoreObjectsState();
    E.restoring = true;
    E.canvas.remove(g);
    items.forEach(i => { E.canvas.add(i); i.setCoords(); });
    E.restoring = false;
    if (sel) {
      E.canvas.setActiveObject(new fabric.ActiveSelection(items, { canvas: E.canvas }));
      record(); markDirty(); refreshLayers();
    }
    E.canvas.requestRenderAll();
    return items;
  }
  function ungroup() { const a = active(); if (a && a.type === 'group') ungroupObj(a); }

  function setLock(o, v) {
    o.set({ locked: v, lockMovementX: v, lockMovementY: v, lockScalingX: v, lockScalingY: v, lockRotation: v, hasControls: !v,
      editable: o.isType && o.isType('textbox') ? !v : undefined });
  }
  function toggleLock() {
    const objs = actives(); if (!objs.length) return;
    const v = !objs[0].locked;
    objs.forEach(o => setLock(o, v));
    E.canvas.requestRenderAll(); record(); markDirty(); buildCtx(); refreshLayers();
  }

  function order(dir) {
    const a = active(); if (!a) return;
    const c = E.canvas;
    if (dir === 'front') c.bringToFront(a);
    else if (dir === 'back') {
      c.sendToBack(a);
      const bg = c.getObjects().find(o => o.name === BG_NAME);
      if (bg) c.sendToBack(bg);
    }
    else if (dir === 'forward') c.bringForward(a);
    else if (dir === 'backward') {
      c.sendBackwards(a);
      const bg = c.getObjects().find(o => o.name === BG_NAME);
      if (bg) c.sendToBack(bg);
    }
    c.requestRenderAll(); record(); markDirty(); refreshLayers();
  }

  function alignToPage(where) {
    const objs = actives(); if (!objs.length) return;
    const a = active();
    const isMulti = a.type === 'activeSelection';
    const targets = isMulti && where.startsWith('sel-') ? objs : [a];
    const box = isMulti && where.startsWith('sel-') ? a.getBoundingRect(true, true) : { left: 0, top: 0, width: W(), height: H() };
    const w = where.replace('sel-', '');
    targets.forEach(o => {
      const b = o.getBoundingRect(true, true);
      let dx = 0, dy = 0;
      if (w === 'left') dx = box.left - b.left;
      if (w === 'center') dx = box.left + box.width / 2 - (b.left + b.width / 2);
      if (w === 'right') dx = box.left + box.width - (b.left + b.width);
      if (w === 'top') dy = box.top - b.top;
      if (w === 'middle') dy = box.top + box.height / 2 - (b.top + b.height / 2);
      if (w === 'bottom') dy = box.top + box.height - (b.top + b.height);
      if (isMulti && where.startsWith('sel-')) {
        // unutar ActiveSelection koordinate su relativne — pretvori razlikom
        o.left += dx; o.top += dy;
      } else { o.left += dx; o.top += dy; }
      o.setCoords();
    });
    if (isMulti && where.startsWith('sel-')) {
      const items = objs.slice(); E.canvas.discardActiveObject();
      E.canvas.setActiveObject(new fabric.ActiveSelection(items, { canvas: E.canvas }));
    }
    E.canvas.requestRenderAll(); record(); markDirty();
  }

  function distribute(axis) {
    const a = active(); if (!a || a.type !== 'activeSelection') return;
    const objs = actives().slice();
    if (objs.length < 3) return toast('Za raspodjelu odaberi barem 3 objekta.');
    E.canvas.discardActiveObject();
    const bs = objs.map(o => ({ o, b: o.getBoundingRect(true, true) }));
    const key = axis === 'h' ? 'left' : 'top', size = axis === 'h' ? 'width' : 'height';
    bs.sort((p, q) => p.b[key] - q.b[key]);
    const first = bs[0].b, last = bs[bs.length - 1].b;
    const total = bs.reduce((s, x) => s + x.b[size], 0);
    const gap = (last[key] + last[size] - first[key] - total) / (bs.length - 1);
    let cur = first[key];
    bs.forEach(x => { x.o[key] += cur - x.b[key]; x.o.setCoords(); cur += x.b[size] + gap; });
    E.canvas.setActiveObject(new fabric.ActiveSelection(objs, { canvas: E.canvas }));
    E.canvas.requestRenderAll(); record(); markDirty();
  }

  function flip(axis) {
    const a = active(); if (!a) return;
    a.set(axis === 'x' ? 'flipX' : 'flipY', !a[axis === 'x' ? 'flipX' : 'flipY']);
    E.canvas.requestRenderAll(); record(); markDirty();
  }

  function nudge(dx, dy) {
    const a = active(); if (!a || a.locked) return;
    a.left += dx; a.top += dy; a.setCoords();
    E.canvas.requestRenderAll(); clearTimeout(nudge._t); nudge._t = setTimeout(() => { record(); markDirty(); }, 300);
  }

  function setProp(prop, value, { history = true } = {}) {
    const objs = actives(); if (!objs.length) return;
    const a = active();
    objs.forEach(o => {
      if (prop === 'fill' && o.ffPoints) o.ffPoints = null;
      if (o.isEditing && o.getSelectionStyles && o.selectionStart !== o.selectionEnd &&
          ['fill', 'fontWeight', 'fontStyle', 'underline', 'fontFamily', 'fontSize'].includes(prop)) {
        o.setSelectionStyles({ [prop]: value });
      } else if (o.type === 'group' && ['fill'].includes(prop) && o.name !== 'Mozaik') {
        o.getObjects().forEach(ch => ch.set(prop, value));
      } else {
        o.set(prop, value);
        if (o.type === 'textbox' && ['fill', 'fontWeight', 'fontStyle', 'underline', 'fontFamily', 'fontSize'].includes(prop) && o.styles) {
          // makni stilove pojedinih slova kad se mijenja cijeli tekst
          Object.values(o.styles).forEach(line => Object.values(line).forEach(st => delete st[prop]));
        }
      }
      if (o.type === 'textbox') o.initDimensions && o.initDimensions();
      o.setCoords();
    });
    if (a && a.type === 'activeSelection') a.addWithUpdate && a.addWithUpdate();
    E.canvas.requestRenderAll();
    if (history) { record(); markDirty(); } else markDirty();
  }

  function applyFilters(img, f) {
    const F = fabric.Image.filters, list = [];
    if (f.brightness) list.push(new F.Brightness({ brightness: f.brightness }));
    if (f.contrast) list.push(new F.Contrast({ contrast: f.contrast }));
    if (f.saturation) list.push(new F.Saturation({ saturation: f.saturation }));
    if (f.blur) list.push(new F.Blur({ blur: f.blur }));
    if (f.grayscale) list.push(new F.Grayscale());
    if (f.sepia) list.push(new F.Sepia());
    img.filters = list; img.applyFilters(); E.canvas.requestRenderAll();
  }
  function readFilters(img) {
    const f = { brightness: 0, contrast: 0, saturation: 0, blur: 0, grayscale: false, sepia: false };
    (img.filters || []).forEach(x => {
      if (!x) return;
      if (x.type === 'Brightness') f.brightness = x.brightness;
      if (x.type === 'Contrast') f.contrast = x.contrast;
      if (x.type === 'Saturation') f.saturation = x.saturation;
      if (x.type === 'Blur') f.blur = x.blur;
      if (x.type === 'Grayscale') f.grayscale = true;
      if (x.type === 'Sepia') f.sepia = true;
    });
    return f;
  }

  /* ============================================================
   * Kontekstna traka (mijenja se ovisno o odabiru)
   * ============================================================ */
  function colorValue(v) {
    if (!v || typeof v !== 'string') return '#000000';
    if (v.startsWith('#') && v.length === 7) return v;
    try { return '#' + new fabric.Color(v).toHex(); } catch (e) { return '#000000'; }
  }

  function closePops(except) { document.querySelectorAll('.pop-menu.open').forEach(m => { if (m !== except) m.classList.remove('open'); }); }
  function pop(button, content) {
    const wrap = el('div', { class: 'pop' });
    const menu = el('div', { class: 'pop-menu' }, content);
    button.addEventListener('click', e => { e.stopPropagation(); const open = !menu.classList.contains('open'); closePops(); menu.classList.toggle('open', open); });
    menu.addEventListener('click', e => e.stopPropagation());
    wrap.append(button, menu);
    return wrap;
  }

  function colorChip(current, onChange, { allowNone = false, title = 'Boja' } = {}) {
    const chip = el('button', { class: 'color-chip', title });
    const paint = v => { chip.style.background = v && v !== 'transparent' ? v : 'repeating-conic-gradient(#ddd 0 25%,#fff 0 50%) 50%/10px 10px'; };
    paint(current);
    const sw = el('div', { class: 'swatches' });
    [...new Set([...Brands.colors(), ...YS.EXTRA_COLORS])].forEach(hex =>
      sw.append(el('button', { class: 'swatch', style: `background:${hex}`, title: hex, onclick: () => { paint(hex); onChange(hex); } })));
    const native = el('input', { type: 'color', value: colorValue(current) });
    native.addEventListener('input', () => { paint(native.value); onChange(native.value, false); });
    native.addEventListener('change', () => onChange(native.value, true));
    const content = el('div', {}, el('strong', {}, 'Boje brenda "' + (Brands.active() ? Brands.active().name : '') + '" i paleta'), sw,
      el('label', { class: 'row' }, 'Vlastita boja ', native),
      allowNone ? el('button', { class: 'btn btn-ghost btn-sm', onclick: () => { paint(null); onChange(null); } }, 'Bez boje') : null);
    content.style.cssText = 'display:flex;flex-direction:column;gap:10px';
    return pop(chip, content);
  }

  function iconBtn(label, title, onclick, on = false) {
    return el('button', { class: 'icon-btn' + (on ? ' on' : ''), title, onclick, html: label });
  }
  const sep = () => el('div', { class: 'sep' });
  const I = {
    bold: '<b>B</b>', italic: '<i>I</i>', underline: '<u>U</u>', caps: '<span style="font-size:11px;font-weight:800">Aa</span>',
    left: '<svg viewBox="0 0 24 24"><path d="M4 6h16M4 10h10M4 14h16M4 18h10"/></svg>',
    center: '<svg viewBox="0 0 24 24"><path d="M4 6h16M7 10h10M4 14h16M7 18h10"/></svg>',
    right: '<svg viewBox="0 0 24 24"><path d="M4 6h16M10 10h10M4 14h16M10 18h10"/></svg>',
    justify: '<svg viewBox="0 0 24 24"><path d="M4 6h16M4 10h16M4 14h16M4 18h16"/></svg>',
    lock: '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/></svg>',
    unlock: '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 017.5-2"/></svg>',
    dup: '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="13" height="13" rx="2"/><path d="M4 16V5a1 1 0 011-1h11"/></svg>',
    trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
    flipX: '<svg viewBox="0 0 24 24"><path d="M12 3v18M8 7L3 12l5 5zM16 7l5 5-5 5z"/></svg>',
    flipY: '<svg viewBox="0 0 24 24"><path d="M3 12h18M7 8l5-5 5 5zM7 16l5 5 5-5z"/></svg>',
    layers: '<svg viewBox="0 0 24 24"><path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/></svg>',
    opacity: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 3v18" /><path d="M12 3a9 9 0 010 18" fill="currentColor"/></svg>',
    shadow: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="13" height="13" rx="2"/><path d="M8 21h11a2 2 0 002-2V8"/></svg>',
    group: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="8" height="8"/><rect x="13" y="13" width="8" height="8"/><path d="M3 15v6h6M21 9V3h-6"/></svg>',
    effects: '<svg viewBox="0 0 24 24"><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/></svg>'
  };

  function slider(label, value, min, max, step, onInput) {
    const r = el('input', { type: 'range', min, max, step, value });
    const out = el('span', {}, String(value));
    r.addEventListener('input', () => { out.textContent = r.value; onInput(parseFloat(r.value), false); });
    r.addEventListener('change', () => onInput(parseFloat(r.value), true));
    return el('label', { class: 'row', style: 'justify-content:space-between' }, label, r, out);
  }

  function commonTools(a) {
    const locked = actives().every(o => o.locked);
    const posMenu = el('div', { style: 'display:flex;flex-direction:column;gap:8px' },
      el('strong', {}, 'Raspored'),
      el('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:6px' },
        el('button', { class: 'btn btn-ghost btn-sm', onclick: () => order('front') }, 'Na vrh'),
        el('button', { class: 'btn btn-ghost btn-sm', onclick: () => order('back') }, 'Na dno'),
        el('button', { class: 'btn btn-ghost btn-sm', onclick: () => order('forward') }, 'Naprijed'),
        el('button', { class: 'btn btn-ghost btn-sm', onclick: () => order('backward') }, 'Natrag')),
      el('strong', {}, 'Poravnaj sa stranicom'),
      el('div', { style: 'display:grid;grid-template-columns:repeat(3,1fr);gap:6px' },
        ...[['left', 'Lijevo'], ['center', 'Sredina'], ['right', 'Desno'], ['top', 'Vrh'], ['middle', 'Središte'], ['bottom', 'Dno']]
          .map(([k, t]) => el('button', { class: 'btn btn-ghost btn-sm', onclick: () => alignToPage(k) }, t))));
    const opacity = slider('Prozirnost', Math.round((a.opacity ?? 1) * 100), 0, 100, 1, (v, fin) => setProp('opacity', v / 100, { history: fin }));
    const sh = a.shadow;
    const shadowMenu = el('div', { style: 'display:flex;flex-direction:column;gap:8px' },
      el('strong', {}, 'Sjena'),
      el('label', { class: 'row' }, el('input', { type: 'checkbox', checked: !!sh, onchange: e => {
        const b = Math.max(W(), H()) * 0.015;
        setProp('shadow', e.target.checked ? new fabric.Shadow({ color: 'rgba(29,18,56,0.35)', blur: b * 1.5, offsetX: b * 0.6, offsetY: b * 0.6 }) : null);
      } }), 'Uključi sjenu'));
    return [
      sep(),
      pop(iconBtn(I.opacity, 'Prozirnost'), el('div', { style: 'min-width:240px' }, opacity)),
      pop(iconBtn(I.shadow, 'Sjena'), shadowMenu),
      iconBtn(I.flipX, 'Zrcali vodoravno', () => flip('x')),
      iconBtn(I.flipY, 'Zrcali okomito', () => flip('y')),
      pop(el('button', { class: 'btn btn-ghost btn-sm' }, 'Pozicija'), posMenu),
      sep(),
      iconBtn(locked ? I.lock : I.unlock, locked ? 'Otključaj' : 'Zaključaj', toggleLock, locked),
      iconBtn(I.dup, 'Dupliciraj (Ctrl+D)', duplicate),
      iconBtn(I.trash, 'Obriši (Del)', del)
    ];
  }

  /* označeni dio teksta (pamti se i kad klikneš u polje veličine) */
  function textSel(t) {
    if (t.isEditing && t.selectionStart !== t.selectionEnd) return { start: Math.min(t.selectionStart, t.selectionEnd), end: Math.max(t.selectionStart, t.selectionEnd) };
    if (E.lastTextSel && E.lastTextSel.t === t && t.isEditing) return { start: E.lastTextSel.start, end: E.lastTextSel.end };
    return null;
  }
  function sizeOf(t, sel) {
    if (!sel) return Math.round(t.fontSize * (t.scaleY || 1));
    const sizes = new Set(t.getSelectionStyles(sel.start, sel.end, true).map(st => Math.round((st.fontSize || t.fontSize) * (t.scaleY || 1))));
    return sizes.size === 1 ? [...sizes][0] : '';
  }
  function textTools(t) {
    const fontSel = el('select', { class: 'font-select', title: 'Font' },
      ...[...new Set([...Brands.customFontFamilies(), ...YS.FONTS])].map(f => el('option', { value: f, style: `font-family:'${f}'`, selected: f === t.fontFamily }, f)));
    if (!YS.FONTS.includes(t.fontFamily) && !Brands.customFontFamilies().includes(t.fontFamily)) fontSel.prepend(el('option', { value: t.fontFamily, selected: true }, t.fontFamily));
    fontSel.addEventListener('change', async () => { await YS.loadFont(fontSel.value); fabric.util.clearFabricFontCache(fontSel.value); setProp('fontFamily', fontSel.value); });
    // veličina: za označena slova (dok uređuješ tekst) ili za cijeli tekst
    const sel = textSel(t);
    const size = el('input', { type: 'number', min: 1, max: 2000, step: 1, list: 'font-sizes', title: sel ? 'Veličina označenih slova' : 'Veličina teksta',
      class: 'size-input' + (sel ? ' sel' : ''), value: sizeOf(t, sel) });
    if (sel && size.value === '') size.placeholder = 'više';
    const applySize = v => {
      if (!v || v <= 0) return;
      const s = textSel(t);
      if (s) {
        t.setSelectionStyles({ fontSize: v / (t.scaleY || 1) }, s.start, s.end);
        t.initDimensions(); t.setCoords(); t.dirty = true;
        if (t.isEditing) { t.selectionStart = s.start; t.selectionEnd = s.end; }
        E.canvas.requestRenderAll(); record(); markDirty();
      } else {
        actives().forEach(o => { if (o.type === 'textbox') { o.set({ fontSize: v / (o.scaleY || 1) }); if (o.styles) Object.values(o.styles).forEach(l => Object.values(l).forEach(st => delete st.fontSize)); } });
        setProp('dirty', true);
      }
    };
    size.addEventListener('change', () => applySize(parseFloat(size.value)));
    size.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); applySize(parseFloat(size.value)); size.blur(); } e.stopPropagation(); });
    const step = d => { const cur = parseFloat(size.value) || Math.round(t.fontSize * (t.scaleY || 1)); const v = Math.max(1, cur + d); size.value = v; applySize(v); };
    const sizeBox = el('div', { class: 'size-box', title: sel ? 'Veličina označenih slova' : 'Veličina' },
      el('button', { type: 'button', class: 'size-step', onmousedown: e => e.preventDefault(), onclick: () => step(-1) }, '−'), size,
      el('button', { type: 'button', class: 'size-step', onmousedown: e => e.preventDefault(), onclick: () => step(1) }, '+'));
    const weightSel = el('select', { title: 'Debljina' },
      ...[[300, 'Tanko'], [400, 'Normalno'], [600, 'Polu'], [700, 'Podebljano'], [800, 'Ekstra'], [900, 'Crno']]
        .map(([v, n]) => el('option', { value: v, selected: String(t.fontWeight) === String(v) || (t.fontWeight === 'bold' && v === 700) }, n)));
    weightSel.addEventListener('change', () => setProp('fontWeight', parseInt(weightSel.value, 10)));
    const isBold = t.fontWeight === 'bold' || parseInt(t.fontWeight, 10) >= 700;
    const aligns = ['left', 'center', 'right', 'justify'];
    const spacing = el('div', { style: 'display:flex;flex-direction:column;gap:10px;min-width:260px' },
      slider('Razmak slova', t.charSpacing || 0, -200, 800, 10, (v, fin) => setProp('charSpacing', v, { history: fin })),
      slider('Prored', t.lineHeight || 1.2, 0.6, 3, 0.05, (v, fin) => setProp('lineHeight', v, { history: fin })));
    const stroke = el('div', { style: 'display:flex;flex-direction:column;gap:10px;min-width:240px' },
      el('strong', {}, 'Obrub teksta'),
      el('div', { class: 'row', style: 'display:flex;gap:8px;align-items:center' }, colorChip(t.stroke, (v, fin) => setProp('stroke', v, { history: fin !== false }), { allowNone: true })),
      slider('Debljina', t.strokeWidth || 0, 0, 20, 0.5, (v, fin) => setProp('strokeWidth', v, { history: fin })),
      el('strong', {}, 'Pozadina teksta'),
      colorChip(t.textBackgroundColor, (v, fin) => setProp('textBackgroundColor', v || '', { history: fin !== false }), { allowNone: true }));
    return [
      fontSel, sizeBox, weightSel,
      colorChip(t.fill, (v, fin) => setProp('fill', v, { history: fin !== false }), { title: 'Boja teksta' }),
      iconBtn(I.bold, 'Podebljano (Ctrl+B)', () => setProp('fontWeight', isBold ? 400 : 800), isBold),
      iconBtn(I.italic, 'Kurziv (Ctrl+I)', () => setProp('fontStyle', t.fontStyle === 'italic' ? 'normal' : 'italic'), t.fontStyle === 'italic'),
      iconBtn(I.underline, 'Podcrtano (Ctrl+U)', () => setProp('underline', !t.underline), t.underline),
      iconBtn(I.caps, 'VELIKA / mala slova', () => {
        actives().filter(o => o.type === 'textbox').forEach(o => {
          o.set('text', o.text === o.text.toUpperCase() ? o.text.charAt(0) + o.text.slice(1).toLowerCase() : o.text.toUpperCase());
        });
        setProp('dirty', true);
      }),
      iconBtn(I[t.textAlign] || I.left, 'Poravnanje teksta', () => setProp('textAlign', aligns[(aligns.indexOf(t.textAlign) + 1) % 4])),
      pop(el('button', { class: 'btn btn-ghost btn-sm' }, 'Razmak'), spacing),
      pop(iconBtn(I.effects, 'Efekti teksta'), stroke)
    ];
  }

  function shapeTools(o) {
    const isLine = !o.fill && o.stroke;
    const tools = [];
    if (o.frame) tools.push(el('span', { class: 'ctx-hint' }, '🖼 Okvir — klikni sliku u Prijenosima da ga ispuniš.'), sep());
    if (!isLine) tools.push(colorChip(o.fill, (v, fin) => setProp('fill', v || 'transparent', { history: fin !== false }), { allowNone: true, title: 'Ispuna' }));
    const strokeMenu = el('div', { style: 'display:flex;flex-direction:column;gap:10px;min-width:240px' },
      el('strong', {}, isLine ? 'Linija' : 'Obrub'),
      slider('Debljina', Math.round(o.strokeWidth || 0), 0, Math.round(Math.min(W(), H()) * 0.05), 1, (v, fin) => {
        actives().forEach(x => x.set({ strokeUniform: true }));
        setProp('strokeWidth', v, { history: fin });
      }),
      el('label', {}, 'Stil', (() => {
        const s = el('select', {},
          el('option', { value: 'solid' }, 'Puna'), el('option', { value: 'dashed' }, 'Isprekidana'), el('option', { value: 'dotted' }, 'Točkasta'));
        s.value = !o.strokeDashArray ? 'solid' : o.strokeDashArray[0] < 1 ? 'dotted' : 'dashed';
        s.onchange = () => {
          const w = o.strokeWidth || 2;
          setProp('strokeLineCap', s.value === 'dotted' ? 'round' : 'butt', { history: false });
          setProp('strokeDashArray', s.value === 'solid' ? null : s.value === 'dashed' ? [w * 4, w * 3] : [0.1, w * 2.5]);
        };
        return s;
      })()));
    tools.push(colorChip(o.stroke, (v, fin) => {
      if (v && !o.strokeWidth) setProp('strokeWidth', Math.max(2, Math.min(W(), H()) * 0.005), { history: false });
      setProp('stroke', v, { history: fin !== false });
    }, { allowNone: !isLine, title: isLine ? 'Boja linije' : 'Boja obruba' }));
    tools.push(pop(el('button', { class: 'btn btn-ghost btn-sm' }, isLine ? 'Linija' : 'Obrub'), strokeMenu));
    if (o.type === 'rect') {
      const maxR = Math.round(Math.min(o.width, o.height) / 2);
      tools.push(pop(el('button', { class: 'btn btn-ghost btn-sm' }, 'Kutovi'), el('div', { style: 'min-width:240px' },
        slider('Zaobljenost', Math.round(o.rx || 0), 0, maxR, 1, (v, fin) => { setProp('rx', v, { history: false }); setProp('ry', v, { history: fin }); }))));
    }
    return tools;
  }

  function imageTools(img) {
    const f = readFilters(img);
    const update = (k, v, fin) => { f[k] = v; actives().filter(o => o.type === 'image').forEach(o => applyFilters(o, f)); if (fin) { record(); markDirty(); } };
    const menu = el('div', { style: 'display:flex;flex-direction:column;gap:10px;min-width:280px' },
      el('strong', {}, 'Prilagodbe'),
      slider('Svjetlina', f.brightness, -1, 1, 0.02, (v, fin) => update('brightness', v, fin)),
      slider('Kontrast', f.contrast, -1, 1, 0.02, (v, fin) => update('contrast', v, fin)),
      slider('Zasićenost', f.saturation, -1, 1, 0.02, (v, fin) => update('saturation', v, fin)),
      slider('Zamućenje', f.blur, 0, 1, 0.02, (v, fin) => update('blur', v, fin)),
      el('label', { class: 'row' }, el('input', { type: 'checkbox', checked: f.grayscale, onchange: e => update('grayscale', e.target.checked, true) }), 'Crno-bijelo'),
      el('label', { class: 'row' }, el('input', { type: 'checkbox', checked: f.sepia, onchange: e => update('sepia', e.target.checked, true) }), 'Sepija'),
      el('button', { class: 'btn btn-ghost btn-sm', onclick: () => { Object.assign(f, { brightness: 0, contrast: 0, saturation: 0, blur: 0, grayscale: false, sepia: false }); update('x', 0, true); buildCtx(); } }, 'Poništi filtre'));
    const tools = [pop(el('button', { class: 'btn btn-ghost btn-sm' }, 'Uredi sliku'), menu)];
    if (img.clipPath) tools.push(el('button', { class: 'btn btn-ghost btn-sm', onclick: () => {
      img.set('clipPath', null); E.canvas.requestRenderAll(); record(); markDirty(); buildCtx();
    } }, 'Izvadi iz okvira'));
    tools.push(el('button', { class: 'btn btn-ghost btn-sm', onclick: () => setBgImage(img.getSrc()).then(() => { E.canvas.remove(img); }) }, 'Postavi kao pozadinu'));
    const src = img.getSrc ? img.getSrc() : '';
    if (isSvgUrl(src) && !img.clipPath) tools.unshift(el('button', { class: 'btn btn-primary btn-sm', title: 'Omogućuje promjenu boja i oštru promjenu veličine',
      onclick: async () => {
        try { await addSvg(src, null, img); record(); markDirty(); refreshLayers(); buildCtx(); toast('Grafika je sada uređiva — promijeni joj boje.'); }
        catch (e) { toast('Pretvaranje nije uspjelo: ' + e.message); }
      } }, 'Pretvori u uredivu grafiku'));
    return tools;
  }

  /* Boje grafike: sve boje u SVG-u, svaka se mijenja zasebno (kao u Canvi) */
  function svgLeaves(o) { return o.type === 'group' ? o.getObjects().flatMap(svgLeaves) : [o]; }
  function svgColorMap(o) {
    const map = new Map();
    svgLeaves(o).forEach(leaf => ['fill', 'stroke'].forEach(prop => {
      const v = leaf[prop];
      if (!v || typeof v !== 'string' || v === 'none' || v === 'transparent') return;
      let hex; try { hex = '#' + new fabric.Color(v).toHex().toUpperCase(); } catch (e) { return; }
      if (!map.has(hex)) map.set(hex, []);
      map.get(hex).push([leaf, prop]);
    }));
    return map;
  }
  function recolorSvg(o, from, to, final) {
    const targets = svgColorMap(o).get(from) || [];
    targets.forEach(([leaf, prop]) => { leaf.set(prop, to); leaf.dirty = true; });
    o.dirty = true;
    E.canvas.requestRenderAll();
    if (final !== false) { record(); markDirty(); }
  }
  function svgTools(o) {
    const map = svgColorMap(o);
    const tools = [el('span', { class: 'ctx-hint' }, 'Boje grafike:')];
    let i = 0;
    map.forEach((_, hex) => {
      if (i++ >= 12) return;
      let cur = hex;
      tools.push(colorChip(hex, (v, fin) => {
        if (!v) return;
        const nv = '#' + new fabric.Color(v).toHex().toUpperCase();
        recolorSvg(o, cur, nv, fin); cur = nv;
        if (fin !== false) buildCtx();
      }, { title: 'Zamijeni boju ' + hex }));
    });
    if (map.size > 1) tools.push(colorChip(null, (v, fin) => {
      if (!v) return;
      svgLeaves(o).forEach(l => ['fill', 'stroke'].forEach(p => { if (l[p] && typeof l[p] === 'string' && l[p] !== 'none') { l.set(p, v); l.dirty = true; } }));
      o.dirty = true; E.canvas.requestRenderAll();
      if (fin !== false) { record(); markDirty(); buildCtx(); }
    }, { title: 'Sve u jednu boju' }));
    if (!map.size) tools.push(el('span', { class: 'ctx-hint' }, 'nema boja za promjenu'));
    if (o.type === 'group') tools.push(sep(), el('button', { class: 'btn btn-ghost btn-sm', onclick: ungroup, title: 'Razdvoji na dijelove za zasebno uređivanje' }, 'Razgrupiraj'));
    return tools;
  }

  /* Točna veličina u pikselima */
  function sizeTools(a) {
    if (a.type === 'activeSelection') return null;
    const w = el('input', { type: 'number', min: 1, value: Math.round(a.getScaledWidth()) });
    const h = el('input', { type: 'number', min: 1, value: Math.round(a.getScaledHeight()) });
    const lock = el('input', { type: 'checkbox', checked: true });
    const apply = which => {
      const nw = parseFloat(w.value), nh = parseFloat(h.value);
      if (!(nw > 0) || !(nh > 0)) return;
      const center = a.getCenterPoint();
      if (lock.checked) {
        const k = which === 'w' ? nw / a.getScaledWidth() : nh / a.getScaledHeight();
        a.set({ scaleX: a.scaleX * k, scaleY: a.scaleY * k });
      } else {
        a.set({ scaleX: nw / a.width, scaleY: nh / a.height });
      }
      a.setPositionByOrigin(center, 'center', 'center'); a.setCoords();
      w.value = Math.round(a.getScaledWidth()); h.value = Math.round(a.getScaledHeight());
      E.canvas.requestRenderAll(); record(); markDirty();
    };
    w.addEventListener('change', () => apply('w'));
    h.addEventListener('change', () => apply('h'));
    const box = el('div', { style: 'display:flex;flex-direction:column;gap:10px;min-width:220px' },
      el('strong', {}, 'Veličina (px)'),
      el('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:8px' }, el('label', {}, 'Širina', w), el('label', {}, 'Visina', h)),
      el('label', { class: 'row' }, lock, 'Zadrži omjer'));
    return pop(el('button', { class: 'btn btn-ghost btn-sm', title: 'Točna veličina' }, 'Veličina'), box);
  }

  function multiTools() {
    const a = active();
    const alignMenu = el('div', { style: 'display:flex;flex-direction:column;gap:8px' },
      el('strong', {}, 'Poravnaj odabrane'),
      el('div', { style: 'display:grid;grid-template-columns:repeat(3,1fr);gap:6px' },
        ...[['sel-left', 'Lijevo'], ['sel-center', 'Sredina'], ['sel-right', 'Desno'], ['sel-top', 'Vrh'], ['sel-middle', 'Središte'], ['sel-bottom', 'Dno']]
          .map(([k, t]) => el('button', { class: 'btn btn-ghost btn-sm', onclick: () => alignToPage(k) }, t))),
      el('strong', {}, 'Raspodijeli'),
      el('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:6px' },
        el('button', { class: 'btn btn-ghost btn-sm', onclick: () => distribute('h') }, 'Vodoravno'),
        el('button', { class: 'btn btn-ghost btn-sm', onclick: () => distribute('v') }, 'Okomito')));
    const tools = [];
    if (a.type === 'activeSelection') tools.push(el('button', { class: 'btn btn-ghost btn-sm', onclick: group, title: 'Ctrl+G' }, 'Grupiraj'),
      pop(el('button', { class: 'btn btn-ghost btn-sm' }, 'Poravnaj'), alignMenu), ...(window.Layout ? Layout.multiTools(a) : []));
    if (a.type === 'group') {
      tools.push(el('button', { class: 'btn btn-ghost btn-sm', onclick: ungroup, title: 'Ctrl+Shift+G' }, 'Razgrupiraj'));
      if (a.name !== 'Mozaik') tools.push(colorChip(null, (v, fin) => setProp('fill', v, { history: fin !== false }), { title: 'Boja svega' }));
      if (a.name === 'Mozaik') tools.push(el('button', { class: 'btn btn-ghost btn-sm', onclick: () => remixMosaic(a) }, '🎲 Promiješaj mozaik'));
    }
    return tools;
  }

  function remixMosaic(g) {
    const parts = g.getObjects();
    const n = parts.length / 2;
    const cells = YS.mosaicCells(n, Math.floor(Math.random() * 1e6));
    for (let i = 0; i < n; i++) {
      const bg = parts[i * 2], shp = parts[i * 2 + 1], c = cells[i];
      bg.set('fill', c.bg);
      const s = YS.shapeById(c.shape);
      const np = new fabric.Path(s.d);
      shp.set({ path: np.path, width: np.width, height: np.height, pathOffset: np.pathOffset, fill: c.fg, angle: c.rot, dirty: true });
    }
    g.dirty = true; E.canvas.requestRenderAll(); record(); markDirty();
  }

  function buildCtx() {
    const bar = $('#ctx-bar');
    bar.innerHTML = '';
    const mt = window.Vector && Vector.modeTools();
    if (mt) { bar.append(...mt.filter(Boolean)); return; }
    const a = E.canvas && active();
    if (!a) {
      bar.append(el('span', { class: 'ctx-hint' }, 'Pozadina stranice'),
        colorChip(typeof E.canvas?.backgroundColor === 'string' ? E.canvas.backgroundColor : '#ffffff',
          (v, fin) => { if (fin === false) { E.canvas.backgroundColor = v; E.canvas.requestRenderAll(); } else setBgColor(v || '#ffffff'); }),
        ...(window.Carousel && Carousel.info(E.design) ? [sep(), ...Carousel.ctxTools(E.design, { setCols })] : []),
        sep(), ...(window.Vector ? Vector.drawTools() : []),
        sep(), el('span', { class: 'ctx-hint' }, 'Desni klik = brze radnje · P = olovka · dvoklik na oblik = uredi točke'));
      return;
    }
    let tools = [];
    if (a.isSvg && a.type === 'group') tools = svgTools(a);
    else if (a.type === 'activeSelection' || a.type === 'group') {
      tools = multiTools();
      if (a.type === 'activeSelection' && a.getObjects().every(o => o.type === 'textbox')) tools.push(sep(), ...textTools(a.getObjects()[0]));
    }
    else if (a.type === 'textbox' || a.type === 'i-text') tools = textTools(a);
    else if (a.type === 'image') tools = imageTools(a);
    else tools = shapeTools(a);
    const size = a.type === 'textbox' ? null : sizeTools(a);
    const vt = [...(window.BgRemove ? BgRemove.ctxTools(a) : []), ...(window.ImageFill ? ImageFill.ctxTools(a) : []), ...(window.Layout ? Layout.ctxTools(a) : []), ...(window.Vector ? Vector.ctxTools(a) : [])];
    bar.append(...tools, ...(vt.length ? [sep(), ...vt] : []), ...(size ? [sep(), size] : []), ...commonTools(a));
  }

  /* ============================================================
   * Slojevi
   * ============================================================ */
  function typeLabel(o) {
    if (o.type === 'textbox') return (o.text || '').slice(0, 28) || 'Tekst';
    return o.name || ({ image: 'Slika', rect: 'Pravokutnik', path: 'Oblik', group: 'Grupa', circle: 'Krug' }[o.type] || o.type);
  }
  function refreshLayers() {
    const list = $('#layer-list');
    if (!list || !E.canvas || $('[data-section="layers"]').classList.contains('hidden')) return;
    list.innerHTML = '';
    const objs = E.canvas.getObjects();
    const sel = new Set(actives());
    for (let i = objs.length - 1; i >= 0; i--) {
      const o = objs[i];
      if (o.name === BG_NAME) continue;
      const prev = el('span', { class: 'lprev' });
      if (o.type === 'textbox') prev.textContent = 'T';
      else if (o.type === 'image') prev.textContent = '🖼';
      else if (o.type === 'group') prev.textContent = '▦';
      else if (typeof o.fill === 'string' && o.fill) prev.style.background = o.fill;
      else if (typeof o.stroke === 'string' && o.stroke) prev.style.background = o.stroke;
      else prev.textContent = '◆';
      const li = el('li', { class: sel.has(o) ? 'sel' : '', draggable: 'true', 'data-i': i },
        prev, el('span', { class: 'lname' }, typeLabel(o)),
        el('button', { title: o.visible === false ? 'Prikaži' : 'Sakrij', onclick: e => { e.stopPropagation(); o.set('visible', o.visible === false); if (!o.visible) E.canvas.discardActiveObject(); E.canvas.requestRenderAll(); record(); markDirty(); refreshLayers(); } }, o.visible === false ? '🙈' : '👁'),
        el('button', { title: o.locked ? 'Otključaj' : 'Zaključaj', onclick: e => { e.stopPropagation(); setLock(o, !o.locked); E.canvas.requestRenderAll(); record(); markDirty(); refreshLayers(); buildCtx(); } }, o.locked ? '🔒' : '🔓'));
      li.addEventListener('click', ev => {
        if (o.visible === false) return;
        if (ev.shiftKey && active()) {
          const items = [...new Set([...actives(), o])];
          E.canvas.discardActiveObject();
          E.canvas.setActiveObject(new fabric.ActiveSelection(items, { canvas: E.canvas }));
        } else E.canvas.setActiveObject(o);
        E.canvas.requestRenderAll();
      });
      li.addEventListener('dragstart', ev => { ev.dataTransfer.setData('text/ys-layer', String(i)); });
      li.addEventListener('dragover', ev => { ev.preventDefault(); li.classList.add('dragover'); });
      li.addEventListener('dragleave', () => li.classList.remove('dragover'));
      li.addEventListener('drop', ev => {
        ev.preventDefault(); li.classList.remove('dragover');
        const from = parseInt(ev.dataTransfer.getData('text/ys-layer'), 10);
        if (isNaN(from)) return;
        const obj = objs[from];
        let to = i; if (from > i) to = i + 1;
        E.canvas.discardActiveObject();
        E.canvas.moveTo(obj, to);
        const bg = E.canvas.getObjects().find(x => x.name === BG_NAME); if (bg) E.canvas.sendToBack(bg);
        E.canvas.requestRenderAll(); record(); markDirty(); refreshLayers();
      });
      list.append(li);
    }
    if (!list.children.length) list.append(el('li', { class: 'muted' }, 'Stranica je prazna.'));
  }

  /* ============================================================
   * Stranice
   * ============================================================ */
  function renderPagesStrip() {
    const box = $('#pages'); box.innerHTML = '';
    const ratio = E.design.width / E.design.height;
    E.design.pages.forEach((p, i) => {
      const t = el('div', { class: 'page-thumb' + (i === E.pageIndex ? ' active' : ''), style: `width:${Math.round(64 * ratio)}px`, title: `Stranica ${i + 1}` });
      if (E.thumbs[i]) t.append(el('img', { src: E.thumbs[i], alt: '' }));
      t.append(el('span', { class: 'pnum' }, String(i + 1)));
      t.append(el('div', { class: 'pact' },
        i > 0 ? el('button', { title: 'Pomakni lijevo', onclick: e => { e.stopPropagation(); movePage(i, -1); } }, '◀') : null,
        i < E.design.pages.length - 1 ? el('button', { title: 'Pomakni desno', onclick: e => { e.stopPropagation(); movePage(i, 1); } }, '▶') : null,
        el('button', { title: 'Dupliciraj', onclick: e => { e.stopPropagation(); dupPage(i); } }, '⧉'),
        E.design.pages.length > 1 ? el('button', { title: 'Obriši', onclick: e => { e.stopPropagation(); delPage(i); } }, '✕') : null));
      t.addEventListener('click', () => gotoPage(i));
      box.append(t);
    });
    box.append(el('button', { class: 'page-add', title: 'Dodaj stranicu', onclick: () => addPage() }, '+'));
  }
  async function renderAllThumbs() {
    const s = Math.min(1, 240 / Math.max(E.design.width, E.design.height));
    for (let i = 0; i < E.design.pages.length; i++) {
      try { E.thumbs[i] = await renderPage(i === E.pageIndex ? currentJSON() : E.design.pages[i], E.design.width, E.design.height, { scale: s, format: 'jpeg', quality: 0.7 }); }
      catch (e) { /* preskoči */ }
    }
    renderPagesStrip();
  }
  async function gotoPage(i) {
    if (i === E.pageIndex) return;
    commitPage();
    const s = Math.min(1, 240 / Math.max(E.design.width, E.design.height));
    const prev = E.pageIndex;
    await loadPage(i);
    renderPage(E.design.pages[prev], E.design.width, E.design.height, { scale: s, format: 'jpeg', quality: 0.7 })
      .then(u => { E.thumbs[prev] = u; renderPagesStrip(); }).catch(() => {});
  }
  async function addPage(json) {
    commitPage();
    const bg = typeof E.canvas.backgroundColor === 'string' ? E.canvas.backgroundColor : '#ffffff';
    E.design.pages.splice(E.pageIndex + 1, 0, json || { version: fabric.version, objects: [], background: bg });
    E.thumbs.splice(E.pageIndex + 1, 0, null);
    await loadPage(E.pageIndex + 1);
    markDirty(); renderAllThumbs();
  }
  async function dupPage(i) {
    commitPage();
    E.design.pages.splice(i + 1, 0, JSON.parse(JSON.stringify(E.design.pages[i])));
    E.thumbs.splice(i + 1, 0, E.thumbs[i]);
    await loadPage(i + 1); markDirty();
  }
  async function delPage(i) {
    if (E.design.pages.length < 2) return;
    if (!confirm(`Obrisati stranicu ${i + 1}?`)) return;
    commitPage();
    E.design.pages.splice(i, 1); E.thumbs.splice(i, 1);
    await loadPage(Math.min(i, E.design.pages.length - 1)); markDirty();
  }
  async function movePage(i, d) {
    commitPage();
    const j = i + d; const p = E.design.pages;
    [p[i], p[j]] = [p[j], p[i]]; [E.thumbs[i], E.thumbs[j]] = [E.thumbs[j], E.thumbs[i]];
    await loadPage(E.pageIndex === i ? j : E.pageIndex === j ? i : E.pageIndex); markDirty();
  }

  /* ============================================================
   * Predlošci u uređivaču
   * ============================================================ */
  async function applyTemplate(tpl) {
    if (tpl.special === 'carousel') return Carousel.open();
    const ok = E.canvas.getObjects().length === 0 || confirm('Zamijeniti sadržaj trenutne stranice predloškom?');
    if (!ok) return;
    $('#save-status').textContent = 'Učitavanje predloška…';
    const jsons = [];
    for (const p of tpl.pages) jsons.push(await templatePageToJSON(p, tpl.w, tpl.h, W(), H()));
    commitPage();
    E.design.pages.splice(E.pageIndex, 1, ...jsons);
    E.thumbs.splice(E.pageIndex, 1, ...jsons.map(() => null));
    await loadPage(E.pageIndex);
    markDirty(); renderAllThumbs();
  }

  /* ============================================================
   * Promjena veličine dizajna
   * ============================================================ */
  function scaleJSON(json, ow, oh, nw, nh, fit) {
    const j = JSON.parse(JSON.stringify(json));
    const s = fit ? Math.min(nw / ow, nh / oh) : 1;
    const dx = fit ? (nw - ow * s) / 2 : 0, dy = fit ? (nh - oh * s) / 2 : 0;
    (j.objects || []).forEach(o => {
      if (o.name === BG_NAME) { o.left = 0; o.top = 0; o.width = nw; o.height = nh; o.scaleX = 1; o.scaleY = 1; return; }
      o.left = o.left * s + dx; o.top = o.top * s + dy; o.scaleX = (o.scaleX || 1) * s; o.scaleY = (o.scaleY || 1) * s;
    });
    if (j.backgroundImage) {
      const bi = j.backgroundImage, k = Math.max(nw / bi.width, nh / bi.height);
      bi.scaleX = k; bi.scaleY = k; bi.originX = 'center'; bi.originY = 'center'; bi.left = nw / 2; bi.top = nh / 2;
    }
    return j;
  }
  function openResize() {
    const dlg = $('#resize-dialog');
    const list = $('#resize-list'); list.innerHTML = '';
    $('#resize-w').value = W(); $('#resize-h').value = H();
    YS.SIZES.forEach(s => {
      const b = el('button', { type: 'button', onclick: () => {
        list.querySelectorAll('button').forEach(x => x.classList.remove('sel')); b.classList.add('sel');
        $('#resize-w').value = s.w; $('#resize-h').value = s.h;
      } }, s.name, el('span', {}, `${s.w} × ${s.h} px`));
      list.append(b);
    });
    dlg.returnValue = '';
    dlg.showModal();
  }
  async function doResize() {
    const nw = parseInt($('#resize-w').value, 10), nh = parseInt($('#resize-h').value, 10);
    if (!nw || !nh || nw < 50 || nh < 50 || nw > 8000 || nh > 8000) return toast('Neispravna veličina.');
    commitPage();
    const fit = $('#resize-scale').checked, asCopy = $('#resize-copy').checked;
    const ow = W(), oh = H();
    const pages = E.design.pages.map(p => scaleJSON(p, ow, oh, nw, nh, fit));
    if (asCopy) {
      await save();
      const copy = { id: Store.newId(), title: E.design.title + ` (${nw}×${nh})`, width: nw, height: nh, pages };
      await open(copy); markDirty(); toast('Napravljena je kopija nove veličine.');
    } else {
      E.design.width = nw; E.design.height = nh; E.design.pages = pages;
      E.canvas.setDimensions({ width: nw, height: nh });
      await loadPage(E.pageIndex); fitZoom(); renderAllThumbs(); markDirty();
    }
  }

  /* ============================================================
   * Preuzimanje i prezentacija
   * ============================================================ */
  function download(url, name) {
    const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  }
  const slug = () => ($('#design-title').value || 'ys27').trim().replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-|-$/g, '') || 'ys27';

  async function doDownload() {
    commitPage();
    const fmt = $('#dl-format').value, which = $('#dl-pages').value, scale = parseFloat($('#dl-scale').value);
    const transparent = $('#dl-transparent').checked && fmt === 'png';
    const idx = which === 'all' ? E.design.pages.map((_, i) => i) : [E.pageIndex];
    const Wd = W(), Hd = H();
    $('#download-menu').classList.remove('open');
    toast('Pripremam datoteku…');
    try {
      if (fmt === 'json') {
        const blob = new Blob([JSON.stringify({ ys27: 1, ...E.design, thumbnail: undefined })], { type: 'application/json' });
        return download(URL.createObjectURL(blob), slug() + '.ys27.json');
      }
      if (fmt === 'print') return await printPDF(idx);
      if (fmt.startsWith('slides-')) return await Carousel.exportSlides(E.design, idx, 1, fmt.slice(7), slug());   // točno odabrana veličina slajda
      if (fmt === 'pdf') {
        const { jsPDF } = window.jspdf;
        const pdf = new jsPDF({ orientation: Wd > Hd ? 'landscape' : 'portrait', unit: 'px', format: [Wd, Hd], hotfixes: ['px_scaling'], compress: true });
        for (let k = 0; k < idx.length; k++) {
          const url = await renderPage(E.design.pages[idx[k]], Wd, Hd, { scale: Math.min(scale, 4000 / Math.max(Wd, Hd) * 1.5), format: 'jpeg', quality: 0.95 });
          if (k > 0) pdf.addPage([Wd, Hd], Wd > Hd ? 'landscape' : 'portrait');
          pdf.addImage(url, 'JPEG', 0, 0, Wd, Hd, undefined, 'FAST');
        }
        return pdf.save(slug() + '.pdf');
      }
      for (const i of idx) {
        const suffix = idx.length > 1 ? `-${i + 1}` : '';
        if (fmt === 'svg') {
          const svg = await pageToSVG(E.design.pages[i], Wd, Hd);
          download(URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })), `${slug()}${suffix}.svg`);
        } else {
          const url = await renderPage(E.design.pages[i], Wd, Hd, { scale, format: fmt === 'jpg' ? 'jpeg' : 'png', transparent });
          download(url, `${slug()}${suffix}.${fmt}`);
        }
        await new Promise(r => setTimeout(r, 300));
      }
    } catch (e) {
      console.error(e);
      toast('Preuzimanje nije uspjelo. Slike s drugih stranica možda blokiraju izvoz.');
    }
  }

  /* ============================================================
   * PDF za tisak: mm, bleed, rezne oznake, 300 DPI, traka spot boja
   * ============================================================ */
  const MM = 25.4;
  function printDefaults() {
    const wmm = +(W() / 300 * MM).toFixed(1);
    $('#pr-w').value = wmm; $('#pr-h').value = +(H() / W() * wmm).toFixed(1);
  }
  function colorsUsed(json, set = new Set()) {
    const add = v => { if (typeof v === 'string' && v && v !== 'transparent' && !/^url/.test(v)) { try { set.add('#' + new fabric.Color(v).toHex()); } catch (e) { /* */ } } };
    if (json.background) add(json.background);
    (json.objects || []).forEach(o => {
      add(o.fill); add(o.stroke);
      if (o.styles) Object.values(o.styles).forEach(l => Object.values(l).forEach(st => { add(st.fill); add(st.stroke); }));
      if (o.objects) colorsUsed(o, set);
    });
    return set;
  }
  async function renderWithBleed(json, Wd, Hd, b, mult) {
    const j = JSON.parse(JSON.stringify(json));
    (j.objects || []).forEach(o => {
      if (o.name === BG_NAME) { o.left = 0; o.top = 0; o.width = Wd + 2 * b; o.height = Hd + 2 * b; o.scaleX = 1; o.scaleY = 1; o.angle = 0; return; }
      o.left += b; o.top += b;
    });
    if (j.backgroundImage) {
      const bi = j.backgroundImage, k = Math.max((Wd + 2 * b) / bi.width, (Hd + 2 * b) / bi.height);
      Object.assign(bi, { scaleX: k, scaleY: k, originX: 'center', originY: 'center', left: Wd / 2 + b, top: Hd / 2 + b });
    }
    return renderPage(j, Wd + 2 * b, Hd + 2 * b, { scale: mult, format: 'jpeg', quality: 0.95 });
  }
  async function printPDF(idx) {
    const { jsPDF } = window.jspdf;
    const Wd = W(), Hd = H();
    const wmm = Math.max(10, +$('#pr-w').value || Wd / 300 * MM), hmm = Math.max(10, +$('#pr-h').value || Hd / Wd * wmm);
    const bleed = +$('#pr-bleed').value, dpi = +$('#pr-dpi').value, marks = $('#pr-marks').checked, bar = $('#pr-bar').checked;
    const sl = marks || bar ? 12 : 0;                         // prostor za oznake izvan bleeda
    const pw = wmm + 2 * bleed + 2 * sl, ph = hmm + 2 * bleed + 2 * sl;
    const pxPerMm = Wd / wmm, bpx = bleed * pxPerMm;              // bleed u pikselima dizajna
    // ciljna rezolucija (ograničeno zbog memorije preglednika)
    const outW = (wmm + 2 * bleed) / MM * dpi, outH = (hmm + 2 * bleed) / MM * dpi;
    let mult = outW / (Wd + 2 * bpx);
    const cap = Math.min(1, 14000 / Math.max(outW, outH), Math.sqrt(140e6 / (outW * outH)));
    mult *= cap;
    const realDpi = Math.round(dpi * cap);
    const pdf = new jsPDF({ orientation: pw > ph ? 'landscape' : 'portrait', unit: 'mm', format: [pw, ph], compress: true });
    const k = 72 / MM, box = (x, y, w, h) => ({ bottomLeftX: x * k, bottomLeftY: (ph - y - h) * k, topRightX: (x + w) * k, topRightY: (ph - y) * k });
    const used = new Set();
    for (let n = 0; n < idx.length; n++) {
      const json = E.design.pages[idx[n]];
      colorsUsed(json, used);
      const url = await renderWithBleed(json, Wd, Hd, bpx, mult);
      if (n > 0) pdf.addPage([pw, ph], pw > ph ? 'landscape' : 'portrait');
      pdf.addImage(url, 'JPEG', sl, sl, wmm + 2 * bleed, hmm + 2 * bleed, undefined, 'FAST');
      const ctx = pdf.internal.getPageInfo(n + 1).pageContext;
      ctx.trimBox = box(sl + bleed, sl + bleed, wmm, hmm);
      ctx.bleedBox = box(sl, sl, wmm + 2 * bleed, hmm + 2 * bleed);
      if (marks) {
        pdf.setDrawColor(0); pdf.setLineWidth(0.25);
        const x0 = sl + bleed, y0 = sl + bleed, x1 = x0 + wmm, y1 = y0 + hmm, off = bleed + 2, len = 6;
        [[x0, y0, -1, -1], [x1, y0, 1, -1], [x0, y1, -1, 1], [x1, y1, 1, 1]].forEach(([x, y, sx, sy]) => {
          pdf.line(x + sx * off, y, x + sx * (off + len), y);
          pdf.line(x, y + sy * off, x, y + sy * (off + len));
        });
        pdf.setFontSize(6); pdf.setTextColor(60);
        pdf.text(`${$('#design-title').value || 'YS27'} · str. ${idx[n] + 1} · ${wmm} × ${hmm} mm · bleed ${bleed} mm · ${realDpi} DPI`, sl + bleed, ph - 3);
      }
      if (bar) drawColorBar(pdf, [...used], pw, sl);
    }
    const spots = [...used].map(h => ({ hex: h.toUpperCase(), sp: Brands.spotFor(h) })).filter(x => x.sp && x.sp.name);
    pdf.setProperties({ title: $('#design-title').value || 'YS27', creator: 'YS27', subject: `Za tisak: ${wmm}×${hmm} mm, bleed ${bleed} mm, ${realDpi} DPI`,
      keywords: spots.map(x => `${x.sp.name} = ${x.hex}`).join('; ') });
    pdf.save(slug() + '-tisak.pdf');
    toast(realDpi < dpi ? `PDF spreman (${realDpi} DPI — dizajn je prevelik za ${dpi} DPI u pregledniku).` : 'PDF za tisak spreman ✓');
  }
  function drawColorBar(pdf, hexes, pw, sl) {
    const list = hexes.slice(0, 10), size = 5;
    let x = sl + 2;
    pdf.setFontSize(4.5);
    list.forEach(h => {
      const c = new fabric.Color(h).getSource(), sp = Brands.spotFor(h), cm = Brands.rgbToCmyk(h);
      const v = sp ? ['c', 'm', 'y', 'k'].map((kk, i) => sp[kk] != null ? sp[kk] : cm[i]) : cm;
      pdf.setFillColor(c[0], c[1], c[2]); pdf.setDrawColor(150); pdf.setLineWidth(0.1);
      pdf.rect(x, 2, size, size, 'FD');
      pdf.setTextColor(40);
      pdf.text((sp && sp.name) ? sp.name : h.toUpperCase(), x + size + 1, 4);
      pdf.text(`C${v[0]} M${v[1]} Y${v[2]} K${v[3]}`, x + size + 1, 6.4);
      x += size + 24;
    });
  }

  const P = { slides: [], i: 0 };
  async function present() {
    commitPage();
    toast('Pripremam prezentaciju…');
    const scale = Math.min(2, Math.max(window.innerWidth / W(), window.innerHeight / H()) * (window.devicePixelRatio || 1));
    P.slides = [];
    for (const p of E.design.pages) P.slides.push(await renderPage(p, W(), H(), { scale, format: 'jpeg', quality: 0.92 }));
    P.i = E.pageIndex;
    $('#present').classList.remove('hidden');
    showSlide();
    try { await $('#present').requestFullscreen(); } catch (e) { /* ok */ }
  }
  function showSlide() {
    P.i = Math.max(0, Math.min(P.slides.length - 1, P.i));
    $('#present-img').src = P.slides[P.i];
    $('#present-count').textContent = `${P.i + 1} / ${P.slides.length}`;
  }
  function closePresent() {
    $('#present').classList.add('hidden');
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }

  /* ============================================================
   * Paneli (lijevo)
   * ============================================================ */
  let tplThumbCache = {};
  async function templateThumb(tpl) {
    if (tpl.thumb) return tpl.thumb;
    if (tplThumbCache[tpl.id]) return tplThumbCache[tpl.id];
    const json = await templatePageToJSON(tpl.pages[0], tpl.w, tpl.h, tpl.w, tpl.h);
    const url = await renderPage(json, tpl.w, tpl.h, { scale: 320 / Math.max(tpl.w, tpl.h), format: 'jpeg', quality: 0.8 });
    tplThumbCache[tpl.id] = url;
    return url;
  }
  const isAdmin = () => !!(Store.mode === 'cloud' && Store.profile && Store.profile.is_admin);
  function templateCard(tpl, onClick) {
    const img = el('img', { alt: tpl.name });
    templateThumb(tpl).then(u => { img.src = u; }).catch(() => {});
    const card = el('button', { class: 'tpl-card', onclick: onClick },
      el('div', { class: 'thumb' }, img),
      el('div', { class: 'meta' }, el('strong', {}, tpl.name), el('span', {}, tpl.size)));
    if (!isAdmin()) return card;
    return el('div', { class: 'tpl-wrap' }, card, el('div', { class: 'tpl-admin' },
      tpl.special ? null : el('button', { type: 'button', title: 'Uredi predložak (admin)', onclick: e => { e.stopPropagation(); editTemplate(tpl); } }, '✎'),
      el('button', { type: 'button', title: tpl.builtinId ? 'Sakrij predložak (admin)' : 'Obriši predložak (admin)', onclick: async e => {
        e.stopPropagation();
        if (!confirm(tpl.builtinId ? `Sakriti predložak "${tpl.name}" za sve korisnike? (Vraćaš ga u Admin → Predlošci.)` : `Obrisati predložak "${tpl.name}" za sve korisnike?`)) return;
        try { await YS_TEMPLATES.hide(tpl); toast('Predložak uklonjen.'); } catch (err) { toast('Nije uspjelo: ' + (err.message || err)); }
      } }, '🗑')));
  }

  /* Admin: uredi predložak kao dizajn; "Spremi" sprema predložak za sve */
  async function editTemplate(tpl) {
    if (E.design && !E.design.isTemplate) await save();
    toast('Otvaram predložak…');
    const pages = [];
    for (const p of tpl.pages) pages.push(await templatePageToJSON(p, tpl.w, tpl.h, tpl.w, tpl.h));
    if (window.Projects) await Projects.setContext(null);
    if (location.hash.startsWith('#/d/')) history.replaceState(null, '', '#');
    window.YSApp.show('editor');
    await open({ id: 'tpl-' + tpl.id, title: tpl.name, width: tpl.w, height: tpl.h, pages,
      isTemplate: { dbId: tpl.dbId || null, builtinId: tpl.builtinId || null, size: tpl.size } });
    $('#save-status').textContent = 'Uređuješ predložak — spremanje vrijedi za sve korisnike';
  }
  function saveAsTemplate() {
    commitPage();
    const sz = YS.SIZES.find(s => s.w === E.design.width && s.h === E.design.height);
    const name = el('input', { type: 'text', value: $('#design-title').value.trim() || 'Novi predložak' });
    const size = el('input', { type: 'text', value: sz ? sz.name : `${E.design.width} × ${E.design.height}` });
    const go = el('button', { class: 'btn btn-primary', type: 'button' }, 'Spremi predložak');
    const d = el('dialog', {}, el('div', { class: 'dialog-body' }, el('h3', {}, 'Spremi kao predložak'),
      el('p', { class: 'tiny muted' }, `Svi korisnici će ga vidjeti u Predlošcima. Spremaju se sve stranice (${E.design.pages.length}).`),
      el('label', {}, 'Naziv', name), el('label', {}, 'Oznaka formata', size),
      el('div', { class: 'dialog-actions' }, el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => d.close() }, 'Odustani'), go)));
    document.body.append(d); d.addEventListener('close', () => setTimeout(() => d.remove(), 50)); d.showModal();
    go.addEventListener('click', async () => {
      go.disabled = true;
      try {
        const thumb = await renderPage(E.design.pages[0], E.design.width, E.design.height, { scale: 320 / Math.max(E.design.width, E.design.height), format: 'jpeg', quality: 0.8 });
        await YS_TEMPLATES.save({ name: name.value.trim() || 'Predložak', size: size.value.trim(), w: E.design.width, h: E.design.height,
          pages: JSON.parse(JSON.stringify(E.design.pages)), thumbnail: thumb });
        d.close(); toast('Predložak spremljen — vide ga svi korisnici.');
      } catch (err) { go.disabled = false; toast('Predložak nije spremljen: ' + (err.message || err)); }
    });
  }
  function renderTemplatePanel() {
    const tg = $('#ed-templates'); if (!tg) return;
    tg.innerHTML = '';
    const bar = $('#tpl-admin-bar');
    if (bar) { bar.innerHTML = ''; bar.hidden = !isAdmin(); if (isAdmin()) bar.append(el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: saveAsTemplate }, '＋ Spremi ovaj dizajn kao predložak')); }
    YS_TEMPLATES.TEMPLATES.forEach(t => tg.append(templateCard(t, () => applyTemplate(t))));
  }
  window.addEventListener('ys-templates', () => { if (E.canvas) renderTemplatePanel(); });

  function buildPanels() {
    // predlošci
    renderTemplatePanel();

    // oblici
    const sg = $('#shape-grid');
    YS.SHAPES.forEach(s => sg.append(el('button', { class: 'shape-btn', title: s.name, onclick: () => addShape(s.id),
      html: YS.shapeSVG(s.id, '#7053C7') })));

    // mozaik uzorci
    const pg = $('#pattern-grid');
    [[2, 2, 3], [2, 2, 8], [3, 3, 5], [4, 1, 9], [1, 4, 4], [3, 2, 12], [4, 4, 21], [6, 1, 17]].forEach(([c, r, seed]) => {
      const cells = YS.mosaicCells(c * r, seed);
      const html = `<div style="display:grid;grid-template-columns:repeat(${c},1fr);width:100%;aspect-ratio:${c}/${r}">` +
        cells.map(x => `<div>${YS.shapeSVG(x.shape, x.fg, x.rot, x.bg)}</div>`).join('') + '</div>';
      pg.append(el('button', { class: 'shape-btn', title: `Mozaik ${c}×${r}`, onclick: () => addMosaic(c, r, seed), html }));
    });

    // linije
    const lg = $('#line-grid');
    [['solid', 'Linija', '<svg viewBox="0 0 40 40"><path d="M4 20H36" stroke="#331B65" stroke-width="3"/></svg>'],
     ['dashed', 'Isprekidana', '<svg viewBox="0 0 40 40"><path d="M4 20H36" stroke="#331B65" stroke-width="3" stroke-dasharray="6 4"/></svg>'],
     ['dotted', 'Točkasta', '<svg viewBox="0 0 40 40"><path d="M4 20H36" stroke="#331B65" stroke-width="3" stroke-linecap="round" stroke-dasharray="0.1 6"/></svg>'],
     ['arrow', 'Strelica', '<svg viewBox="0 0 40 40"><path d="M4 20H34M27 13l7 7-7 7" stroke="#331B65" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>']]
      .forEach(([k, t, svg]) => lg.append(el('button', { class: 'shape-btn', title: t, onclick: () => addLine(k), html: svg })));

    // tekst
    document.querySelectorAll('[data-text]').forEach(b => b.addEventListener('click', () => addText(b.dataset.text)));
    const cg = $('#combo-grid');
    YS_TEMPLATES.TEXT_COMBOS.forEach(c => {
      const b = el('button', { class: 'combo-btn', style: `background:${c.bg};color:${c.fg}`, onclick: () => addCombo(c) });
      b.innerHTML = c.items.map(i => `<div style="font-family:'${i.font}';font-weight:${i.weight};font-size:${Math.max(10, i.size / 4.5)}px;color:${i.color}">${i.text.replace(/</g, '&lt;')}</div>`).join('');
      cg.append(b);
    });

    // pozadina
    const bs = $('#bg-swatches');
    [...YS.COLORS.map(c => c.hex), ...YS.EXTRA_COLORS].forEach(h => bs.append(el('button', { class: 'swatch', style: `background:${h}`, title: h, onclick: () => setBgColor(h) })));
    $('#bg-color').addEventListener('change', e => setBgColor(e.target.value));
    const gs = $('#bg-gradients');
    [['#7053C7', '#331B65'], ['#A78BF9', '#7053C7'], ['#F7C95A', '#F0965A'], ['#F0965A', '#7053C7'], ['#F1EFFD', '#A78BF9'], ['#331B65', '#1D1238']]
      .forEach(([a, b]) => gs.append(el('button', { class: 'swatch', style: `background:linear-gradient(135deg,${a},${b})`, onclick: () => setBgGradient(a, b) })));
    $('#bg-image').addEventListener('change', async e => {
      const f = e.target.files[0]; if (!f) return;
      try { const url = await Store.uploadImage(f); await setBgImage(url); loadUploads(); } catch (err) { toast('Prijenos nije uspio: ' + err.message); }
      e.target.value = '';
    });
    $('#bg-clear-image').addEventListener('click', clearBgImage);


    // prijenosi
    const inp = $('#upload-input');
    inp.addEventListener('change', async () => { await uploadFiles([...inp.files]); inp.value = ''; });
    const drop = $('#upload-drop');
    ['dragover', 'dragenter'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('drag'); }));
    ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, () => drop.classList.remove('drag')));
    drop.addEventListener('drop', e => { e.preventDefault(); uploadFiles([...e.dataTransfer.files]); });
  }

  async function uploadFiles(files, point) {
    const imgs = files.filter(f => f.type.startsWith('image/'));
    if (!imgs.length) return;
    toast(`Prenosim ${imgs.length} ${imgs.length === 1 ? 'sliku' : 'slike'}…`);
    for (const f of imgs) {
      try { const url = await Store.uploadImage(f); await addImage(url, point); }
      catch (e) { console.error(e); toast('Prijenos nije uspio: ' + (e.message || e)); }
    }
    loadUploads();
  }
  async function loadUploads() {
    const g = $('#upload-grid'); g.innerHTML = '';
    let urls = [];
    try { urls = await Store.listUploads(); } catch (e) { /* ok */ }
    urls.forEach(u => {
      const img = el('img', { src: u, alt: '', loading: 'lazy', draggable: 'true', title: 'Klikni za dodavanje' });
      img.crossOrigin = 'anonymous';
      img.addEventListener('click', () => addImage(u));
      img.addEventListener('dragstart', e => e.dataTransfer.setData('text/ys-img', u));
      g.append(img);
    });
  }

  /* ============================================================
   * Povezivanje sučelja
   * ============================================================ */
  function showPanel(name) {
    document.querySelectorAll('.rail-btn').forEach(b => b.classList.toggle('active', b.dataset.panel === name));
    document.querySelectorAll('.panel-section').forEach(s => s.classList.toggle('hidden', s.dataset.section !== name));
    if (name === 'layers') refreshLayers();
    if (name === 'brand') Brands.renderEditorPanel();
    if (name === 'uploads') Projects.renderEditorAssets();
    if (name === 'background') Brands.renderBgSwatches();
  }

  function bindUI() {
    document.querySelectorAll('.rail-btn').forEach(b => b.addEventListener('click', () => showPanel(b.dataset.panel)));
    $('#btn-undo').addEventListener('click', undo);
    $('#btn-redo').addEventListener('click', redo);
    $('#zoom-in').addEventListener('click', () => setZoom(E.zoom * 1.2));
    $('#zoom-out').addEventListener('click', () => setZoom(E.zoom / 1.2));
    $('#zoom-fit').addEventListener('click', fitZoom);
    $('#zoom-range').addEventListener('input', e => setZoom(e.target.value / 100));
    $('#design-title').addEventListener('change', markDirty);
    $('#btn-home').addEventListener('click', async () => { await save(); E.design = null; E.onExit && E.onExit(); });
    $('#btn-download').addEventListener('click', e => { e.stopPropagation(); printDefaults();
      const car = !!(window.Carousel && Carousel.info(E.design));
      document.querySelectorAll('#dl-format .car-only').forEach(o => { o.hidden = !car; o.disabled = !car; });
      const f = $('#dl-format');
      if (car && !f.dataset.carSet) { f.value = 'slides-jpg'; f.dataset.carSet = '1'; }
      if (!car && f.value.startsWith('slides-')) f.value = 'png';
      if (!car) delete f.dataset.carSet;
      syncPrint(); $('#download-menu').classList.toggle('open'); });
    const syncPrint = () => { const v = $('#dl-format').value, pr = v === 'print'; $('#dl-print').hidden = !pr; $('#dl-scale').closest('label').hidden = pr || v.startsWith('slides-'); };
    $('#dl-format').addEventListener('change', syncPrint);
    $('#pr-w').addEventListener('input', () => { $('#pr-h').value = +((+$('#pr-w').value) * H() / W()).toFixed(1); });
    $('#pr-h').addEventListener('input', () => { $('#pr-w').value = +((+$('#pr-h').value) * W() / H()).toFixed(1); });
    $('#download-menu').addEventListener('click', e => e.stopPropagation());
    $('#btn-do-download').addEventListener('click', doDownload);
    $('#btn-present').addEventListener('click', present);
    $('#btn-share-present').addEventListener('click', () => window.Viewer && Viewer.shareDialog(E.design, save));
    $('#btn-resize').addEventListener('click', openResize);
    $('#resize-dialog').addEventListener('close', () => { if ($('#resize-dialog').returnValue === 'ok') doResize(); });
    $('#present-prev').addEventListener('click', () => { P.i--; showSlide(); });
    $('#present-next').addEventListener('click', () => { P.i++; showSlide(); });
    $('#present-close').addEventListener('click', closePresent);
    $('#present-img').addEventListener('click', () => { P.i++; showSlide(); });
    document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && !$('#present').classList.contains('hidden')) closePresent(); });
    document.addEventListener('click', () => { closePops(); $('#download-menu').classList.remove('open'); });
    window.addEventListener('resize', () => { if (E.design && !$('#view-editor').classList.contains('hidden')) fitZoom(); });
    window.addEventListener('beforeunload', e => { if (E.design && /Nespremljene|Spremanje/.test($('#save-status').textContent)) { save(); e.preventDefault(); e.returnValue = ''; } });

    // povlačenje slika na platno
    const stage = $('#stage');
    stage.addEventListener('dragover', e => e.preventDefault());
    stage.addEventListener('drop', async e => {
      e.preventDefault();
      // na oblik/element → slika ga ispuni (Cmd/Ctrl = normalno umetanje)
      const dropUrl = e.dataTransfer.getData('text/ys-img'), dropFiles = [...e.dataTransfer.files];   // pročitaj prije await
      if (window.ImageFill && await ImageFill.handleDrop(e, dropUrl, dropFiles)) { loadUploads(); return; }
      const r = E.canvas.upperCanvasEl.getBoundingClientRect();
      const pt = new fabric.Point((e.clientX - r.left) / E.zoom, (e.clientY - r.top) / E.zoom);
      const inside = pt.x >= 0 && pt.y >= 0 && pt.x <= W() && pt.y <= H();
      if (dropUrl) return addImage(dropUrl, inside ? pt : null);
      if (dropFiles.length) uploadFiles(dropFiles, inside ? pt : null);
    });

    // lijepljenje slika iz međuspremnika
    document.addEventListener('paste', e => {
      if ($('#view-editor').classList.contains('hidden')) return;
      if (/INPUT|TEXTAREA/.test(document.activeElement.tagName) || (active() && active().isEditing)) return;
      const files = [...(e.clipboardData?.files || [])].filter(f => f.type.startsWith('image/'));
      if (files.length) { e.preventDefault(); uploadFiles(files); }
      else if (E.clipboard) { e.preventDefault(); paste(!E.pasteInPlace); }
      E.pasteInPlace = false;
    });

    // prečaci
    document.addEventListener('keydown', e => {
      if (!$('#present').classList.contains('hidden')) {
        if (['ArrowRight', 'ArrowDown', ' ', 'PageDown', 'Enter'].includes(e.key)) { P.i++; showSlide(); e.preventDefault(); }
        if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key)) { P.i--; showSlide(); e.preventDefault(); }
        if (e.key === 'Escape') closePresent();
        return;
      }
      if ($('#view-editor').classList.contains('hidden') || !E.design) return;
      if ($('#resize-dialog').open) return;
      const a = active();
      const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || (a && a.isEditing);
      const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
      if (mod && k === 's') { e.preventDefault(); save(); return; }
      // Cmd/Ctrl + Shift + V = zalijepi na isto mjesto (kao u Illustratoru)
      if (mod && e.shiftKey && k === 'v' && !typing) { E.pasteInPlace = true; if (E.clipboard) { e.preventDefault(); E.pasteInPlace = false; paste(false); } return; }
      if (typing) {
        if (a && a.isEditing && mod && ['b', 'i', 'u'].includes(k)) {
          e.preventDefault();
          if (k === 'b') setProp('fontWeight', (parseInt(a.fontWeight, 10) || 400) >= 700 ? 400 : 800);
          if (k === 'i') setProp('fontStyle', a.fontStyle === 'italic' ? 'normal' : 'italic');
          if (k === 'u') setProp('underline', !a.underline);
        }
        return;
      }
      if (mod && k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      else if ((mod && k === 'y') || (mod && e.shiftKey && k === 'z')) { e.preventDefault(); redo(); }
      else if (mod && k === 'c') { copy(); }
      else if (mod && k === 'x') { copy(); del(); }
      else if (mod && k === 'd') { e.preventDefault(); duplicate(); }
      else if (mod && k === 'g') { e.preventDefault(); e.shiftKey ? ungroup() : group(); }
      else if (mod && k === 'a') { e.preventDefault(); selectAll(); }
      else if (mod && a && ['b', 'i', 'u'].includes(k) && a.type === 'textbox') {
        e.preventDefault();
        if (k === 'b') setProp('fontWeight', (parseInt(a.fontWeight, 10) || 400) >= 700 ? 400 : 800);
        if (k === 'i') setProp('fontStyle', a.fontStyle === 'italic' ? 'normal' : 'italic');
        if (k === 'u') setProp('underline', !a.underline);
      }
      else if (mod && (k === '=' || k === '+')) { e.preventDefault(); setZoom(E.zoom * 1.2); }
      else if (mod && k === '-') { e.preventDefault(); setZoom(E.zoom / 1.2); }
      else if (mod && k === '0') { e.preventDefault(); fitZoom(); }
      else if (k === 'delete' || k === 'backspace') { if (a) { e.preventDefault(); del(); } }
      else if (k === 'escape') { E.canvas.discardActiveObject(); E.canvas.requestRenderAll(); }
      else if (k.startsWith('arrow') && a) {
        e.preventDefault();
        const st = e.shiftKey ? 10 : 1;
        nudge(k === 'arrowleft' ? -st : k === 'arrowright' ? st : 0, k === 'arrowup' ? -st : k === 'arrowdown' ? st : 0);
      }
      else if (k === 't' && !mod) addText('body');
    });
  }

  function selectAll() {
    const objs = E.canvas.getObjects().filter(o => o.name !== BG_NAME && o.visible !== false && !o.locked);
    if (objs.length) { E.canvas.discardActiveObject(); E.canvas.setActiveObject(new fabric.ActiveSelection(objs, { canvas: E.canvas })); E.canvas.requestRenderAll(); }
  }

  /* Karusel: promijeni broj stupaca (slajdova) */
  function setCols(n) {
    const g = window.Carousel && Carousel.info(E.design); if (!g || n < 1) return;
    commitPage();
    const nw = Math.round(n * g.sw);
    E.design.width = nw;
    E.design.carousel = { ...E.design.carousel, cols: n };
    E.canvas.getObjects().filter(o => o.name === BG_NAME).forEach(o => o.set({ width: nw / (o.scaleX || 1) }));
    // nova slajd-pozadina: produži boju zadnjeg slajda ako nema pozadinskog pravokutnika
    fitZoom(); E.canvas.requestRenderAll();
    commitPage(); record(); markDirty(); renderAllThumbs(); buildCtx();
    toast(n > g.cols ? 'Dodan slajd ' + n + '.' : 'Uklonjen zadnji slajd.');
  }

  /* Umetni spremljene (serijalizirane) objekte, npr. element brenda */
  async function insertSerialized(objects) {
    const data = JSON.parse(JSON.stringify(objects || []));
    await ensureFonts({ objects: data });
    const objs = await new Promise(r => fabric.util.enlivenObjects(data, r));
    if (!objs.length) return;
    const maxW = W() * 0.6, maxH = H() * 0.6;
    if (objs.length === 1) {
      const o = objs[0];
      const s = Math.min(1, maxW / o.getScaledWidth(), maxH / o.getScaledHeight());
      o.set({ scaleX: o.scaleX * s, scaleY: o.scaleY * s });
      return addCentered(o);
    }
    const g = new fabric.Group(objs);
    g.scale(Math.min(1, maxW / g.width, maxH / g.height));
    g.setPositionByOrigin(new fabric.Point(W() / 2, H() / 2), 'center', 'center');
    E.restoring = true; E.canvas.add(g); E.restoring = false;
    const items = ungroupObj(g, false);
    record(); markDirty(); refreshLayers();
    E.canvas.setActiveObject(new fabric.ActiveSelection(items, { canvas: E.canvas }));
    E.canvas.requestRenderAll();
  }

  /* Odabrani objekti → JSON + sličica (za spremanje u brend) */
  function captureSelection() {
    const a = active(); if (!a) return null;
    const objs = actives().slice();
    const thumb = a.toDataURL({ format: 'png', multiplier: Math.min(2, 240 / Math.max(a.getScaledWidth(), a.getScaledHeight())) });
    const multi = a.type === 'activeSelection';
    if (multi) E.canvas.discardActiveObject();
    const json = objs.map(o => o.toObject(PROPS));
    if (multi) E.canvas.setActiveObject(new fabric.ActiveSelection(objs, { canvas: E.canvas }));
    E.canvas.requestRenderAll();
    return { objects: json, thumb };
  }

  window.Editor = Object.assign(E, { open, save, templatePageToJSON, renderPage, templateCard, PROPS,
    addImage, addText, setProp, setBgColor, insertSerialized, captureSelection, scaleJSON,
    active: () => E.canvas && E.canvas.getActiveObject(), refreshCtx: () => buildCtx(),
    api: { W, H, buildCtx, record, markDirty, refreshLayers, colorChip, slider, pop, copy, paste, duplicate, group, ungroup, order,
      alignToPage, flip, toggleLock, del, setBgImage, captureSelection, selectAll, addText, isSvgUrl, loadSvgObject, loadImage, ensureFonts, pasteInPlace: () => paste(false), setZoom, fitZoom, zoom: () => E.zoom, showPanel } });
})();
