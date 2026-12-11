/* YS27 — Karusel: jedno široko platno podijeljeno na slajdove (stupci × redovi).
 * Dizajn se može protezati preko granica slajdova; preuzimanje ga reže na zasebne slajdove.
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
  const toast = msg => { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2800); };

  const MAX_SIDE = 16000;   // granica platna u pregledniku
  const PRESETS = [
    { label: '4:5 · 1080 × 1350', w: 1080, h: 1350 },
    { label: '1:1 · 1080 × 1080', w: 1080, h: 1080 },
    { label: '9:16 · 1080 × 1920', w: 1080, h: 1920 },
    { label: '16:9 · 1920 × 1080', w: 1920, h: 1080 }
  ];
  const C = { V: '#7053C7', D: '#331B65', L: '#A78BF9', Y: '#F7C95A', O: '#F0965A', M: '#F1EFFD', W: '#FFFFFF' };

  /* sličica predloška: tri slajda s mozaikom preko granica */
  const THUMB = 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200">
    <rect width="320" height="200" fill="${C.M}"/>
    <g transform="translate(16 30)">
      <rect width="96" height="120" fill="${C.V}"/><rect x="96" width="96" height="120" fill="${C.D}"/><rect x="192" width="96" height="120" fill="${C.V}"/>
      <circle cx="96" cy="96" r="24" fill="${C.Y}"/><rect x="168" y="72" width="48" height="48" fill="${C.O}"/><path d="M48 120a24 24 0 0 1 48 0z" fill="${C.L}"/>
      <rect x="12" y="20" width="56" height="10" rx="3" fill="#fff"/><rect x="12" y="36" width="40" height="10" rx="3" fill="#fff"/>
      <g stroke="#fff" stroke-dasharray="4 3" stroke-width="1.5"><line x1="96" y1="-8" x2="96" y2="128"/><line x1="192" y1="-8" x2="192" y2="128"/></g>
    </g>
    <text x="160" y="182" font-family="Arial" font-size="15" font-weight="700" fill="${C.D}" text-anchor="middle">← 1 · 2 · 3 →</text></svg>`);

  const TEMPLATE = { id: 'karusel', special: 'carousel', name: 'Karusel (Instagram)', size: 'Odaberi slajdove i veličinu', w: 1080, h: 1350, pages: [], thumb: THUMB };

  /* ---------------- početni sadržaj ---------------- */
  function starterSpec(cols, rows, w, h) {
    const n = cols * rows, u = Math.min(w, h) / 1080;   // jedinica prema veličini slajda
    const objs = [];
    const T = (text, x, y, tw, size, color, font = 'Unbounded', weight = 800, o = {}) =>
      ({ t: 'text', text, x, y, w: tw, size, color, font, weight, lh: font === 'Lato' ? 1.35 : 1.08, ...o });
    const cell = Math.round(180 * u);
    for (let r = 0; r < rows; r++) {
      const y0 = r * h;
      // mozaik traka uz dno koja prelazi preko svih slajdova u redu (bez prekida)
      const mcols = Math.ceil(cols * w / cell), mrows = 1;
      objs.push({ t: 'mosaic', x: 0, y: y0 + h - cell, cell, cols: mcols, rows: mrows, seed: 11 + r });
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c, x0 = c * w, pad = Math.round(80 * u), tw = w - 2 * pad;
        objs.push(T(String(i + 1).padStart(2, '0') + ' / ' + String(n).padStart(2, '0'), x0 + pad, y0 + pad, tw, Math.round(34 * u), C.Y, 'Raleway', 800));
        if (i === 0) {
          objs.push(T('NASLOV KARUSELA', x0 + pad, y0 + Math.round(h * 0.28), tw, Math.round(104 * u), C.W));
          objs.push(T('Kratki uvod koji poziva na listanje dalje.', x0 + pad, y0 + Math.round(h * 0.56), tw, Math.round(40 * u), C.W, 'Lato', 400));
          objs.push(T('Povuci →', x0 + pad, y0 + h - cell - Math.round(110 * u), tw, Math.round(40 * u), C.Y, 'Raleway', 800));
        } else if (i === n - 1 && n > 1) {
          objs.push(T('HVALA!', x0 + pad, y0 + Math.round(h * 0.3), tw, Math.round(110 * u), C.Y));
          objs.push({ t: 'rect', x: x0 + pad, y: y0 + Math.round(h * 0.52), w: Math.round(460 * u), h: Math.round(104 * u), fill: C.Y, rx: Math.round(52 * u) });
          objs.push(T('Prijavi se', x0 + pad, y0 + Math.round(h * 0.52) + Math.round(30 * u), Math.round(460 * u), Math.round(38 * u), C.D, 'Raleway', 800, { align: 'center' }));
        } else {
          objs.push(T('Korak ' + i, x0 + pad, y0 + Math.round(h * 0.28), tw, Math.round(86 * u), C.W));
          objs.push(T('Ovdje ide sadržaj ovog slajda. Zamijeni tekst svojim.', x0 + pad, y0 + Math.round(h * 0.45), tw, Math.round(40 * u), C.W, 'Lato', 400));
        }
      }
    }
    // naizmjenične pozadine slajdova (ljubičasta / tamna)
    const bgs = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++)
      bgs.push({ t: 'rect', x: c * w, y: r * h, w, h, fill: (r + c) % 2 ? C.D : C.V, rx: 0 });
    return { bg: C.V, objects: [...bgs, ...objs] };
  }

  /* ---------------- dijalog ---------------- */
  function open() {
    const num = (v, min, max) => el('input', { type: 'number', min, max, step: 1, value: v });
    const cols = num(3, 1, 20), rows = num(1, 1, 10), w = num(1080, 100, 8000), h = num(1350, 100, 8000);
    const starter = el('input', { type: 'checkbox', checked: true });
    const preview = el('div', { class: 'car-preview' }), info = el('p', { class: 'tiny muted car-info' });
    const presets = el('div', { class: 'car-presets' }, ...PRESETS.map(p => el('button', { type: 'button', class: 'chip-btn', onclick: () => { w.value = p.w; h.value = p.h; upd(); } }, p.label)));
    const go = el('button', { class: 'btn btn-primary', type: 'button' }, 'Napravi karusel');
    function vals() { return { c: Math.max(1, Math.min(20, +cols.value | 0)), r: Math.max(1, Math.min(10, +rows.value | 0)), w: Math.max(100, +w.value | 0), h: Math.max(100, +h.value | 0) }; }
    function upd() {
      const v = vals(), TW = v.c * v.w, TH = v.r * v.h, ok = TW <= MAX_SIDE && TH <= MAX_SIDE;
      preview.innerHTML = '';
      preview.style.gridTemplateColumns = `repeat(${v.c}, 1fr)`;
      preview.style.aspectRatio = `${TW} / ${TH}`;
      for (let i = 0; i < v.c * v.r; i++) preview.append(el('div', { class: 'car-cell' }, String(i + 1)));
      [...presets.children].forEach((b, i) => b.classList.toggle('active', PRESETS[i].w === v.w && PRESETS[i].h === v.h));
      info.textContent = `${v.c * v.r} ${v.c * v.r === 1 ? 'slajd' : (v.c * v.r < 5 ? 'slajda' : 'slajdova')} · svaki ${v.w} × ${v.h} px · cijelo platno ${TW} × ${TH} px` + (ok ? '' : ` — prevelika ukupna širina/visina (najviše ${MAX_SIDE} px). Smanji broj slajdova ili veličinu.`);
      info.classList.toggle('warn', !ok); go.disabled = !ok;
    }
    [cols, rows, w, h].forEach(i => i.addEventListener('input', upd));
    const d = el('dialog', { class: 'car-dialog' }, el('div', { class: 'dialog-body' },
      el('h3', {}, 'Novi karusel'),
      el('p', { class: 'tiny muted' }, 'Dizajniraš na jednom širokom platnu pa elementi mogu prelaziti s jednog slajda na drugi. Kod preuzimanja odaberi "Karusel – zasebni slajdovi".'),
      el('div', { class: 'row2' }, el('label', {}, 'Stupci (slajdovi u nizu)', cols), el('label', {}, 'Redovi', rows)),
      el('div', { class: 'field-label' }, 'Veličina svakog slajda (px)'), presets,
      el('div', { class: 'row2' }, el('label', {}, 'Širina', w), el('label', {}, 'Visina', h)),
      preview, info,
      el('label', { class: 'row' }, starter, 'Dodaj početni sadržaj (naslov, korake, mozaik preko slajdova)'),
      el('div', { class: 'dialog-actions' }, el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => d.close() }, 'Odustani'), go)));
    document.body.append(d); d.addEventListener('close', () => setTimeout(() => d.remove(), 50)); d.showModal();
    upd();
    go.addEventListener('click', async () => {
      const v = vals(); go.disabled = true; go.textContent = 'Pripremam…';
      try { await create(v.c, v.r, v.w, v.h, starter.checked); d.close(); }
      catch (e) { console.error(e); toast('Karusel nije napravljen: ' + (e.message || e)); go.disabled = false; go.textContent = 'Napravi karusel'; }
    });
  }

  async function create(cols, rows, w, h, withStarter) {
    const TW = cols * w, TH = rows * h;
    const spec = withStarter ? starterSpec(cols, rows, w, h) : { bg: '#ffffff', objects: [] };
    const page = await Editor.templatePageToJSON(spec, TW, TH, TW, TH);
    const car = { cols, rows, w, h };
    page.carousel = car;
    // pozadine slajdova (prvih cols×rows objekata) zaključaj → povlačenje po njima crta okvir za odabir
    if (withStarter) page.objects.slice(0, cols * rows).forEach((o, i) => Object.assign(o, {
      name: 'Pozadina slajda ' + (i + 1), locked: true, lockMovementX: true, lockMovementY: true,
      lockScalingX: true, lockScalingY: true, lockRotation: true, hasControls: false }));
    if (Editor.design && !$('#view-editor').classList.contains('hidden')) { try { await Editor.save(); } catch (e) { /* */ } }
    await YSApp.openDesign({ id: Store.newId(), title: `Karusel ${cols * rows} slajdova`, width: TW, height: TH, pages: [page], carousel: car }, true, true);
    toast(`Karusel ${cols} × ${rows} spreman — crtkane linije su granice slajdova.`);
  }

  /* ---------------- u uređivaču ---------------- */
  const info = d => {
    const c = d && (d.carousel || (d.pages && d.pages[0] && d.pages[0].carousel));
    if (!c) return null;
    return { cols: c.cols, rows: c.rows, sw: d.width / c.cols, sh: d.height / c.rows };
  };
  function drawGrid(opt, canvas, design) {
    const g = info(design); if (!g || (g.cols === 1 && g.rows === 1)) return;
    const ctx = opt.ctx || canvas.contextContainer; if (ctx !== canvas.contextContainer) return;
    const v = canvas.viewportTransform, z = canvas.getZoom();
    ctx.save();
    ctx.transform(v[0], v[1], v[2], v[3], v[4], v[5]);
    ctx.lineWidth = 2 / z; ctx.setLineDash([10 / z, 7 / z]);
    ctx.strokeStyle = 'rgba(255,255,255,.9)';
    const line = (x1, y1, x2, y2) => { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); };
    for (let c = 1; c < g.cols; c++) line(c * g.sw, 0, c * g.sw, design.height);
    for (let r = 1; r < g.rows; r++) line(0, r * g.sh, design.width, r * g.sh);
    ctx.strokeStyle = 'rgba(29,18,56,.55)'; ctx.lineDashOffset = 10 / z;
    for (let c = 1; c < g.cols; c++) line(c * g.sw, 0, c * g.sw, design.height);
    for (let r = 1; r < g.rows; r++) line(0, r * g.sh, design.width, r * g.sh);
    // brojevi slajdova
    ctx.setLineDash([]);
    const fs = 13 / z, pad = 6 / z;
    ctx.font = `700 ${fs}px Raleway, Arial, sans-serif`;
    for (let r = 0; r < g.rows; r++) for (let c = 0; c < g.cols; c++) {
      const label = String(r * g.cols + c + 1), tw = ctx.measureText(label).width;
      const x = (c + 1) * g.sw - tw - 2 * pad - 8 / z, y = r * g.sh + 8 / z;   // gornji desni kut slajda
      ctx.fillStyle = 'rgba(29,18,56,.75)';
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, tw + 2 * pad, fs + 2 * pad, 6 / z) : ctx.rect(x, y, tw + 2 * pad, fs + 2 * pad); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillText(label, x + pad, y + pad + fs * 0.85);
    }
    ctx.restore();
  }

  /* preuzimanje: izreži svaku stranicu na slajdove → ZIP */
  async function exportSlides(design, pageIdx, scale, fmt, slugName) {
    const g = info(design);
    const zip = new JSZip(), mime = fmt === 'png' ? 'image/png' : 'image/jpeg', ext = fmt === 'png' ? 'png' : 'jpg';
    const n = g.cols * g.rows, digits = String(n * pageIdx.length).length < 2 ? 2 : String(n * pageIdx.length).length;
    let k = 0;
    for (const p of pageIdx) {
      const url = await Editor.renderPage(design.pages[p], design.width, design.height, { scale, format: 'png' });
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
      const sw = Math.round(g.sw * scale), sh = Math.round(g.sh * scale);
      for (let r = 0; r < g.rows; r++) for (let c = 0; c < g.cols; c++) {
        const cv = document.createElement('canvas'); cv.width = sw; cv.height = sh;
        const ctx = cv.getContext('2d');
        if (mime === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, sw, sh); }
        ctx.drawImage(img, Math.round(c * g.sw * scale), Math.round(r * g.sh * scale), sw, sh, 0, 0, sw, sh);
        const blob = await new Promise(res => cv.toBlob(res, mime, 0.95));
        k++;
        zip.file(`${slugName}-${String(k).padStart(digits, '0')}.${ext}`, blob);
      }
    }
    const out = await zip.generateAsync({ type: 'blob' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(out); a.download = `${slugName}-karusel.zip`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast(`Preuzeto ${k} slajdova (${ext.toUpperCase()}) ✓`);
  }

  /* dodaj ili ukloni slajd (stupac) */
  function ctxTools(design, api) {
    const g = info(design); if (!g) return [];
    const btn = (label, title, fn, dis) => el('button', { class: 'btn btn-ghost btn-sm', title, disabled: dis, onclick: fn }, label);
    return [el('span', { class: 'ctx-hint' }, `🎠 Karusel ${g.cols} × ${g.rows} (${Math.round(g.sw)} × ${Math.round(g.sh)} px)`),
      btn('+ Slajd', 'Dodaj stupac slajdova desno', () => api.setCols(g.cols + 1), (g.cols + 1) * g.sw > MAX_SIDE),
      btn('− Slajd', 'Ukloni zadnji stupac (sadržaj na njemu ostaje izvan platna)', () => api.setCols(g.cols - 1), g.cols <= 1)];
  }

  window.Carousel = { TEMPLATE, open, create, info, drawGrid, exportSlides, ctxTools };
})();
