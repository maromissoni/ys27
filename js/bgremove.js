/* YS27 — uklanjanje pozadine sa slike
 *  • Automatski (AI): @imgly/background-removal (AGPL-3.0), radi u pregledniku, bez računa.
 *    Model (~40 MB brzi / ~80 MB kvalitetni) preuzima se pri prvoj upotrebi s CDN-a IMG.LY i sprema u predmemoriju.
 *  • Boja (čarobni štapić): klikni boju na slici → ukloni je (tolerancija, samo povezano područje, mekani rub).
 * Rezultat je prozirni PNG koji se sprema u Prijenose; original se pamti pa se može vratiti.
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
  const toast = msg => { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 3000); };
  const C = () => Editor.canvas, API = () => Editor.api;
  if (!Editor.PROPS.includes('origSrc')) Editor.PROPS.push('origSrc');

  const PUBLIC_PATH = () => window.YS_BG_PUBLIC_PATH || 'https://staticimgly.com/@imgly/background-removal-data/1.4.5/dist/';
  let lib = null;
  const loadLib = () => lib || (lib = import(new URL('js/vendor/bg-removal.min.mjs', document.baseURI).href));

  /* izvorna slika objekta kao platno (najviše 2400 px po strani) */
  function sourceCanvas(img, max = 2400) {
    const e = img.getElement(), w = e.naturalWidth || e.width, h = e.naturalHeight || e.height;
    const s = Math.min(1, max / Math.max(w, h));
    const cv = document.createElement('canvas'); cv.width = Math.round(w * s); cv.height = Math.round(h * s);
    cv.getContext('2d').drawImage(e, 0, 0, cv.width, cv.height);
    try { cv.getContext('2d').getImageData(0, 0, 1, 1); } catch (err) { throw new Error('slika je s druge stranice i ne može se obraditi'); }
    return cv;
  }
  const canvasBlob = cv => new Promise(r => cv.toBlob(r, 'image/png'));

  /* zamijeni sliku zadržavajući položaj, veličinu na platnu, izrez i filtre */
  async function replaceSrc(img, blob) {
    const file = new File([blob], 'bez-pozadine.png', { type: 'image/png' });
    const url = await Store.uploadImage(file);
    const before = { w: img.getScaledWidth(), h: img.getScaledHeight(), cx: img.getCenterPoint() };
    const oldW = img.width, oldH = img.height;
    if (!img.origSrc) img.origSrc = img.getSrc();
    await new Promise(res => img.setSrc(url, res, { crossOrigin: 'anonymous' }));
    // ako se razlučivost promijenila, zadrži veličinu na platnu
    if (img.width !== oldW || img.height !== oldH) {
      const k = oldW / img.width;
      img.set({ scaleX: img.scaleX * k, scaleY: img.scaleY * (oldH / img.height) });
      if (img.clipPath) img.clipPath.set({ scaleX: img.clipPath.scaleX / k, scaleY: img.clipPath.scaleY / (oldH / img.height), left: img.clipPath.left / k, top: img.clipPath.top / (oldH / img.height) });
    }
    img.setPositionByOrigin(before.cx, 'center', 'center');
    if (img.filters && img.filters.length) img.applyFilters();
    img.setCoords(); img.dirty = true;
    C().requestRenderAll();
    API().record(); API().markDirty(); API().buildCtx();
    try { window.dispatchEvent(new Event('ys-uploads')); } catch (e) { /* */ }
  }
  async function restoreOriginal(img) {
    if (!img.origSrc) return;
    const src = img.origSrc, cx = img.getCenterPoint(), oldW = img.width, oldH = img.height;
    await new Promise(res => img.setSrc(src, res, { crossOrigin: 'anonymous' }));
    if (img.width !== oldW || img.height !== oldH) img.set({ scaleX: img.scaleX * oldW / img.width, scaleY: img.scaleY * oldH / img.height });
    img.origSrc = null;
    img.setPositionByOrigin(cx, 'center', 'center'); img.setCoords();
    if (img.filters && img.filters.length) img.applyFilters();
    C().requestRenderAll(); API().record(); API().markDirty(); API().buildCtx();
    toast('Vraćena izvorna slika.');
  }

  /* ---------------- AI ---------------- */
  async function removeAI(img, quality, onProgress) {
    const { removeBackground } = await loadLib();
    const src = sourceCanvas(img, quality === 'medium' ? 2400 : 1600);
    const blob = await canvasBlob(src);
    return removeBackground(blob, {
      publicPath: PUBLIC_PATH(), model: quality, debug: false,
      output: { format: 'image/png', quality: 1 },
      progress: (key, cur, total) => onProgress && onProgress(key, cur, total)
    });
  }

  /* ---------------- boja (čarobni štapić) ---------------- */
  function colorMask(src, seeds, tol, contiguous, feather) {
    const w = src.width, h = src.height, ctx = src.getContext('2d');
    const d = ctx.getImageData(0, 0, w, h), px = d.data;
    const T = tol * tol * 3;
    const near = (i, c) => { const r = px[i] - c[0], g = px[i + 1] - c[1], b = px[i + 2] - c[2]; return r * r + g * g + b * b <= T; };
    const kill = new Uint8Array(w * h);
    seeds.forEach(s => {
      const c = s.color;
      if (!contiguous) { for (let p = 0; p < w * h; p++) if (near(p * 4, c)) kill[p] = 1; return; }
      const stack = [s.y * w + s.x];
      while (stack.length) {
        const p = stack.pop(); if (kill[p]) continue;
        if (!near(p * 4, c)) continue;
        kill[p] = 1;
        const x = p % w, y = (p / w) | 0;
        if (x > 0) stack.push(p - 1); if (x < w - 1) stack.push(p + 1);
        if (y > 0) stack.push(p - w); if (y < h - 1) stack.push(p + w);
      }
    });
    // mekani rub: alfa po udaljenosti od uklonjenog (box blur maske)
    let alpha = new Float32Array(w * h); for (let p = 0; p < w * h; p++) alpha[p] = kill[p] ? 0 : 1;
    if (feather > 0) {
      const r = feather, tmp = new Float32Array(w * h);
      for (let y = 0; y < h; y++) { let acc = 0; for (let x = -r; x < w; x++) { if (x + r < w) acc += alpha[y * w + x + r]; if (x - r - 1 >= 0) acc -= alpha[y * w + x - r - 1]; if (x >= 0) tmp[y * w + x] = acc / (2 * r + 1); } }
      for (let x = 0; x < w; x++) { let acc = 0; for (let y = -r; y < h; y++) { if (y + r < h) acc += tmp[(y + r) * w + x]; if (y - r - 1 >= 0) acc -= tmp[(y - r - 1) * w + x]; if (y >= 0) alpha[y * w + x] = Math.min(alpha[y * w + x] === 0 ? 0 : 1, acc / (2 * r + 1)); } }
    }
    const out = document.createElement('canvas'); out.width = w; out.height = h;
    const od = ctx.createImageData(w, h);
    for (let p = 0; p < w * h; p++) { const i = p * 4; od.data[i] = px[i]; od.data[i + 1] = px[i + 1]; od.data[i + 2] = px[i + 2]; od.data[i + 3] = Math.round(px[i + 3] * alpha[p]); }
    out.getContext('2d').putImageData(od, 0, 0);
    return out;
  }

  /* ---------------- dijalog ---------------- */
  const W = { img: null, src: null, seeds: [], picking: false, prevEl: null };
  function open(img) {
    if (!img || img.type !== 'image') return;
    let src;
    try { src = sourceCanvas(img); } catch (e) { return toast(e.message); }
    W.img = img; W.src = src; W.seeds = []; W.prevEl = img.getElement();

    const tabAI = el('button', { type: 'button', class: 'seg-btn active' }, '✨ Automatski (AI)');
    const tabCol = el('button', { type: 'button', class: 'seg-btn' }, '🎯 Ukloni boju');
    const paneAI = el('div', { class: 'bgr-pane' });
    const paneCol = el('div', { class: 'bgr-pane', hidden: true });
    const quality = el('select', {}, el('option', { value: 'small' }, 'Brzo (manji model, ~40 MB)'), el('option', { value: 'medium' }, 'Kvalitetno (veći model, ~80 MB)'));
    const bar = el('div', { class: 'bgr-progress', hidden: true }, el('div', { class: 'bgr-fill' }));
    const status = el('p', { class: 'tiny muted bgr-status' }, 'Prvi put se preuzima model (nekoliko sekundi), poslije radi brzo. Sve se obrađuje u tvom pregledniku.');
    const goAI = el('button', { type: 'button', class: 'btn btn-primary' }, 'Ukloni pozadinu');
    paneAI.append(el('label', {}, 'Kvaliteta', quality), bar, status, el('div', { class: 'dialog-actions' }, goAI));

    const tol = el('input', { type: 'range', min: 0, max: 120, value: 32 });
    const fea = el('input', { type: 'range', min: 0, max: 6, value: 1 });
    const contig = el('input', { type: 'checkbox', checked: true });
    const pickBtn = el('button', { type: 'button', class: 'btn btn-ghost' }, '🎯 Klikni boju na slici');
    const chips = el('div', { class: 'bgr-chips' });
    const undoSeed = el('button', { type: 'button', class: 'btn btn-ghost btn-sm', disabled: true }, 'Poništi zadnji klik');
    const goCol = el('button', { type: 'button', class: 'btn btn-primary', disabled: true }, 'Primijeni');
    paneCol.append(
      el('p', { class: 'tiny muted' }, 'Za ravne pozadine (bijela, studijska, jednobojna). Klikni pozadinu na slici; možeš kliknuti više puta.'),
      pickBtn, chips,
      el('label', {}, 'Tolerancija', tol), el('label', {}, 'Mekani rub', fea),
      el('label', { class: 'row' }, contig, 'Samo povezano područje (kao čarobni štapić)'),
      el('div', { class: 'dialog-actions' }, undoSeed, goCol));

    const restore = img.origSrc ? el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: async () => { close(); await restoreOriginal(img); } }, '↺ Vrati izvornu sliku') : null;
    const panel = el('div', { class: 'bgr-panel' },
      el('div', { class: 'bgr-head' }, el('strong', {}, 'Ukloni pozadinu'), el('button', { type: 'button', class: 'icon-x', title: 'Zatvori', onclick: () => close() }, '✕')),
      el('div', { class: 'seg' }, tabAI, tabCol), paneAI, paneCol, restore);
    document.body.append(panel);
    W.panel = panel;

    tabAI.onclick = () => { tabAI.classList.add('active'); tabCol.classList.remove('active'); paneAI.hidden = false; paneCol.hidden = true; stopPick(); resetPreview(); };
    tabCol.onclick = () => { tabCol.classList.add('active'); tabAI.classList.remove('active'); paneAI.hidden = true; paneCol.hidden = false; startPick(); };

    goAI.onclick = async () => {
      goAI.disabled = true; quality.disabled = true; bar.hidden = false;
      const fill = bar.firstChild; status.textContent = 'Pripremam…';
      const seen = {};
      try {
        const out = await removeAI(img, quality.value, (key, cur, total) => {
          seen[key] = [cur, total];
          const t = Object.values(seen).reduce((a, [c, tt]) => [a[0] + c, a[1] + tt], [0, 0]);
          const pct = t[1] ? Math.round(100 * t[0] / t[1]) : 0;
          fill.style.width = pct + '%';
          status.textContent = /fetch|download/i.test(key) ? `Preuzimam model… ${pct}%` : 'Izdvajam motiv…';
        });
        status.textContent = 'Spremam…'; fill.style.width = '100%';
        W.prevEl = null;                       // rezultat ostaje (zatvaranje ne vraća pregled)
        await replaceSrc(img, out);
        close(); toast('Pozadina uklonjena ✓');
      } catch (e) {
        console.error(e);
        status.textContent = 'Nije uspjelo: ' + (e.message || e) + '. Pokušaj "Ukloni boju" ili provjeri internetsku vezu.';
        goAI.disabled = false; quality.disabled = false;
      }
    };

    const refresh = () => {
      chips.innerHTML = '';
      W.seeds.forEach(s => chips.append(el('span', { class: 'bgr-chip', style: `background:rgb(${s.color.join(',')})` })));
      undoSeed.disabled = !W.seeds.length; goCol.disabled = !W.seeds.length;
      preview();
    };
    W.refresh = refresh;
    [tol, fea, contig].forEach(i => i.addEventListener('input', () => preview()));
    undoSeed.onclick = () => { W.seeds.pop(); refresh(); };
    pickBtn.onclick = () => startPick();
    let pending = 0;
    function preview() {
      if (!W.seeds.length) return resetPreview();
      clearTimeout(pending);
      pending = setTimeout(() => {
        const out = colorMask(W.src, W.seeds, +tol.value, contig.checked, +fea.value);
        W.out = out;
        showElement(out);
      }, 60);
    }
    goCol.onclick = async () => {
      if (!W.out) return;
      goCol.disabled = true;
      const blob = await canvasBlob(W.out);
      stopPick(); resetPreview();
      W.prevEl = null;
      try { await replaceSrc(img, blob); close(); toast('Boja uklonjena ✓'); }
      catch (e) { toast('Spremanje nije uspjelo: ' + (e.message || e)); goCol.disabled = false; }
    };
  }
  /* privremeni prikaz rezultata na istoj slici (iste dimenzije platna) */
  function showElement(cv) {
    const img = W.img; if (!img) return;
    const sw = img.getScaledWidth(), sh = img.getScaledHeight(), cx = img.getCenterPoint(), w0 = img.width, h0 = img.height;
    img.setElement(cv);
    img.set({ scaleX: img.scaleX * w0 / img.width, scaleY: img.scaleY * h0 / img.height });
    if (img.clipPath && (w0 !== img.width || h0 !== img.height)) { const kx = img.width / w0, ky = img.height / h0; img.clipPath.set({ scaleX: img.clipPath.scaleX * kx, scaleY: img.clipPath.scaleY * ky, left: img.clipPath.left * kx, top: img.clipPath.top * ky }); }
    img.setPositionByOrigin(cx, 'center', 'center');
    if (img.filters && img.filters.length) img.applyFilters();
    img.dirty = true; C().requestRenderAll();
  }
  function resetPreview() { if (W.img && W.prevEl && W.img.getElement() !== W.prevEl) { showElement(W.prevEl); } W.out = null; }
  function startPick() {
    if (W.picking) return;
    W.picking = true;
    const c = C(); c.defaultCursor = 'crosshair'; c.hoverCursor = 'crosshair';
    W.lock = { sel: W.img.selectable, ev: W.img.lockMovementX };
    W.img.set({ lockMovementX: true, lockMovementY: true });
    toast('Klikni pozadinu na slici koju želiš ukloniti');
  }
  function stopPick() {
    if (!W.picking) return;
    W.picking = false;
    const c = C(); c.defaultCursor = 'default'; c.hoverCursor = 'move';
    if (W.img) W.img.set({ lockMovementX: !!W.img.locked, lockMovementY: !!W.img.locked });
  }
  function pickAt(e) {
    const img = W.img, c = C();
    const p = c.getPointer(e);
    const local = fabric.util.transformPoint(p, fabric.util.invertTransform(img.calcTransformMatrix()));
    const x = Math.floor((local.x / img.width + 0.5) * W.src.width), y = Math.floor((local.y / img.height + 0.5) * W.src.height);
    if (x < 0 || y < 0 || x >= W.src.width || y >= W.src.height) return false;
    const d = W.src.getContext('2d').getImageData(x, y, 1, 1).data;
    W.seeds.push({ x, y, color: [d[0], d[1], d[2]] });
    W.refresh();
    return true;
  }
  function close() {
    stopPick(); resetPreview();
    if (W.panel) W.panel.remove();
    W.panel = null; W.img = null; W.src = null; W.seeds = []; W.out = null;
  }

  function ctxTools(a) {
    if (!a || a.type !== 'image') return [];
    const out = [el('button', { class: 'btn btn-ghost btn-sm', title: 'Ukloni pozadinu sa slike', onclick: () => open(a) }, '✂ Ukloni pozadinu')];
    if (a.origSrc) out.push(el('button', { class: 'btn btn-ghost btn-sm', title: 'Vrati sliku prije uklanjanja pozadine', onclick: () => restoreOriginal(a) }, '↺ Original'));
    return out;
  }
  function bind() {
    const c = C();
    c.on('mouse:down:before', opt => {
      if (!W.picking || !W.img) return;
      if (pickAt(opt.e)) { c._target = W.img; }
    });
    c.on('selection:cleared', () => { if (W.panel && !W.picking) close(); });
    document.addEventListener('keydown', e => { if (W.panel && e.key === 'Escape') { e.stopImmediatePropagation(); close(); } }, true);
  }

  window.BgRemove = { bind, open, ctxTools, removeAI, colorMask, close };
})();
