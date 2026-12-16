/* YS27 — slika u obliku: povuci sliku na oblik/element i ona ga ispuni (izreže se po obliku).
 *  • radi na oblicima, putanjama, mozaičnim pločicama i dijelovima elemenata brenda (unutar grupa)
 *  • na sliku: zamijeni sliku (zadržava izrez)
 *  • Cmd/Ctrl dok puštaš = umetni normalno, bez ispune
 *  • dvoklik na sliku u obliku = pomakni/povećaj sliku unutar oblika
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
  const toast = msg => { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2600); };
  const C = () => Editor.canvas, API = () => Editor.api;
  const U = fabric.util;
  if (!Editor.PROPS.includes('inShape')) Editor.PROPS.push('inShape');

  const FILLABLE = ['rect', 'circle', 'ellipse', 'triangle', 'polygon', 'path'];
  const S = { hover: null, crop: null };

  /* ---------------- što je ispod točke (i unutar grupa) ---------------- */
  function localHit(o, p) {
    // p u koordinatnom sustavu roditelja → provjeri unutar granica objekta
    const q = U.transformPoint(p, U.invertTransform(o.calcOwnMatrix()));
    const w = o.width / 2 + (o.strokeWidth || 0) / 2, h = o.height / 2 + (o.strokeWidth || 0) / 2;
    if (Math.abs(q.x) > w || Math.abs(q.y) > h) return false;
    if (o.type === 'circle' || o.type === 'ellipse') { const rx = o.width / 2, ry = o.height / 2; return (q.x * q.x) / (rx * rx) + (q.y * q.y) / (ry * ry) <= 1.02; }
    return true;
  }
  function findIn(group, p) {
    // p u koordinatama središta grupe
    const kids = group.getObjects();
    for (let i = kids.length - 1; i >= 0; i--) {
      const k = kids[i];
      if (k.visible === false) continue;
      if (k.type === 'group') {
        if (!localHit(k, p)) continue;
        const inner = U.transformPoint(p, U.invertTransform(k.calcOwnMatrix()));
        const r = findIn(k, inner); if (r) return r;
        continue;
      }
      if (localHit(k, p) && (FILLABLE.includes(k.type) || k.type === 'image')) return { obj: k, parent: group };
    }
    return null;
  }
  function targetAt(pt) {
    const c = C(), objs = c.getObjects();
    for (let i = objs.length - 1; i >= 0; i--) {
      const o = objs[i];
      if (o.visible === false || o.name === '__bg' || (o.evented === false && !o.locked)) continue;
      if (window.Vector && Vector.isolated && o.evented === false) continue;
      if (!o.containsPoint(pt, null, true, true)) continue;   // koordinate platna, ne zaslona
      if (o.type === 'group') {
        const local = U.transformPoint(pt, U.invertTransform(o.calcTransformMatrix()));
        const r = findIn(o, local);
        if (r) return r;
        return null;                       // grupa bez ispunjivog dijela (npr. tekst) — ne ispunjava
      }
      if (FILLABLE.includes(o.type) || o.frame || o.type === 'image') return { obj: o, parent: null };
      return null;                          // tekst ili linija na vrhu → normalno umetanje
    }
    return null;
  }

  /* ---------------- ispuna ---------------- */
  function cloneShape(shape) {
    return new Promise(res => shape.clone(res, Editor.PROPS));
  }
  async function fillShape(hit, img) {
    const c = C(), api = API(), shape = hit.obj, parent = hit.parent;
    let clip;
    if (shape.type === 'image' && shape.clipPath) {
      clip = await new Promise(r => shape.clipPath.clone(r));
      // nova slika pokrije isti okvir kao prethodna
      const fw = shape.clipPath.getScaledWidth() * shape.scaleX, fh = shape.clipPath.getScaledHeight() * shape.scaleY;
      const s = Math.max(fw / img.width, fh / img.height);
      const k = shape.scaleX / s;
      clip.set({ left: shape.clipPath.left * k, top: shape.clipPath.top * k, scaleX: shape.clipPath.scaleX * k, scaleY: shape.clipPath.scaleY * k });
      const ctr = clipCenterAbs(shape, parent);
      img.set({ originX: 'center', originY: 'center', scaleX: s, scaleY: s, angle: shape.angle, flipX: shape.flipX, flipY: shape.flipY, clipPath: clip });
      place(img, ctr, parent, shape);
    } else if (shape.type === 'image') {
      // obična slika → zamijeni, pokrij isti pravokutnik
      const fw = shape.getScaledWidth(), fh = shape.getScaledHeight();
      const s = Math.max(fw / img.width, fh / img.height);
      const r = new fabric.Rect({ width: fw / s, height: fh / s, originX: 'center', originY: 'center', left: 0, top: 0 });
      img.set({ originX: 'center', originY: 'center', scaleX: s, scaleY: s, angle: shape.angle, flipX: shape.flipX, flipY: shape.flipY, clipPath: r });
      place(img, shape.getCenterPoint(), parent, shape);
    } else {
      clip = await cloneShape(shape);
      // fotografija ostaje uspravna; zakreće se samo izrez (npr. četvrtine kruga u mozaiku)
      const m = shape.calcOwnMatrix(), w2 = shape.width / 2, h2 = shape.height / 2;
      const pts = [[-w2, -h2], [w2, -h2], [w2, h2], [-w2, h2]].map(([x, y]) => U.transformPoint({ x, y }, m));
      const fw = Math.max(...pts.map(p => p.x)) - Math.min(...pts.map(p => p.x)), fh = Math.max(...pts.map(p => p.y)) - Math.min(...pts.map(p => p.y));
      const s = Math.max(fw / img.width, fh / img.height);
      clip.set({ originX: 'center', originY: 'center', left: 0, top: 0, angle: shape.angle, flipX: shape.flipX, flipY: shape.flipY, skewX: shape.skewX, skewY: shape.skewY,
        scaleX: shape.scaleX / s, scaleY: shape.scaleY / s, fill: '#000', stroke: null, strokeWidth: 0, frame: false, clipPath: null, opacity: 1, shadow: null, ffPoints: null });
      img.set({ originX: 'center', originY: 'center', scaleX: s, scaleY: s, angle: 0, clipPath: clip, opacity: shape.opacity, shadow: shape.shadow });
      place(img, shape.getCenterPoint(), parent, shape);
    }
    img.set({ name: 'Slika u obliku', inShape: true, crossOrigin: 'anonymous' });
    ['locked', 'lockMovementX', 'lockMovementY', 'lockScalingX', 'lockScalingY', 'lockRotation', 'hasControls', 'brandRef'].forEach(k => { if (shape[k] !== undefined && !parent) img[k] = shape[k]; });
    c.requestRenderAll();
    api.record(); api.markDirty(); api.refreshLayers(); api.buildCtx();
  }
  function clipCenterAbs(shape) { return shape.getCenterPoint(); }
  /* zamijeni oblik slikom na istom mjestu (na platnu ili unutar grupe) */
  function place(img, center, parent, old) {
    const c = C();
    img.setPositionByOrigin(center, 'center', 'center');
    if (parent) {
      const i = parent._objects.indexOf(old);
      parent._objects.splice(i, 1, img);
      img.group = parent;
      img.setCoords();
      let g = parent; while (g) { g.dirty = true; g = g.group; }
      const top = topGroup(parent); top.dirty = true; c.setActiveObject(top);
    } else {
      const idx = c.getObjects().indexOf(old);
      Editor.restoring = true; c.remove(old); c.insertAt(img, idx); Editor.restoring = false;
      c.setActiveObject(img);
    }
  }
  const topGroup = g => { while (g.group) g = g.group; return g; };

  /* ---------------- povlačenje: isticanje i ispuštanje ---------------- */
  function canvasPoint(e) {
    const c = C(), r = c.upperCanvasEl.getBoundingClientRect();
    return U.transformPoint({ x: e.clientX - r.left, y: e.clientY - r.top }, U.invertTransform(c.viewportTransform));
  }
  function dragOver(e) {
    if (!C()) return;
    const types = [...(e.dataTransfer?.types || [])];
    const isImg = types.includes('text/ys-img') || types.includes('Files');
    const hit = isImg && !(e.metaKey || e.ctrlKey) ? targetAt(new fabric.Point(...Object.values(canvasPoint(e)))) : null;
    if ((hit && hit.obj) !== (S.hover && S.hover.obj)) { S.hover = hit; C().requestRenderAll(); }
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
  }
  function dragEnd() { if (S.hover) { S.hover = null; C().requestRenderAll(); } }
  /* vraća true ako je ispuštanje obrađeno ovdje */
  async function handleDrop(e, url, files) {
    const hit = !(e.metaKey || e.ctrlKey) ? targetAt(new fabric.Point(...Object.values(canvasPoint(e)))) : null;
    dragEnd();
    if (!hit) return false;
    try {
      if (!url && files && files.length) {
        const f = files.find(x => x.type.startsWith('image/')); if (!f) return false;
        toast('Prenosim sliku…');
        url = await Store.uploadImage(f);
      }
      const img = await API().loadImage(url);
      await fillShape(hit, img);
      toast(hit.obj.type === 'image' ? 'Slika zamijenjena ✓' : 'Slika umetnuta u oblik ✓ — dvoklik za pomicanje unutar oblika');
    } catch (err) { console.error(err); toast('Slika se nije mogla umetnuti: ' + (err.message || err)); }
    return true;
  }
  function drawHover(ctx, c) {
    const h = S.hover; if (!h) return;
    const o = h.obj, z = c.getZoom();
    const m = o.group ? U.multiplyTransformMatrices(o.group.calcTransformMatrix(), o.calcOwnMatrix()) : o.calcTransformMatrix();
    const w = o.width / 2, hh = o.height / 2;
    const pts = [[-w, -hh], [w, -hh], [w, hh], [-w, hh]].map(([x, y]) => U.transformPoint({ x, y }, m));
    ctx.save();
    ctx.fillStyle = 'rgba(112,83,199,.18)'; ctx.strokeStyle = '#7053C7'; ctx.lineWidth = 3 / z; ctx.setLineDash([8 / z, 5 / z]);
    ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.setLineDash([]);
    const cx = pts.reduce((s, p) => s + p.x, 0) / 4, cy = pts.reduce((s, p) => s + p.y, 0) / 4;
    const label = o.type === 'image' ? 'Zamijeni sliku' : 'Ispuni slikom', fs = 13 / z;
    ctx.font = `800 ${fs}px Raleway, Arial, sans-serif`;
    const tw = ctx.measureText(label).width, p = 6 / z;
    ctx.fillStyle = '#331B65'; ctx.beginPath(); ctx.rect(cx - tw / 2 - p, cy - fs / 2 - p, tw + 2 * p, fs + 2 * p); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(label, cx - tw / 2, cy + fs * 0.35);
    ctx.restore();
  }

  /* ---------------- pomicanje slike unutar oblika ---------------- */
  function startCrop(img) {
    if (!img || !img.clipPath || img.group) return;
    const c = C();
    S.crop = { img, last: { x: img.left, y: img.top } };
    img.set({ hasControls: false, borderColor: '#F0965A', borderDashArray: [6, 4] });
    c.setActiveObject(img); c.requestRenderAll();
    API().buildCtx();
    toast('Povuci sliku unutar oblika · Enter ili Esc = gotovo');
  }
  function endCrop() {
    const s = S.crop; if (!s) return;
    S.crop = null;
    s.img.set({ hasControls: !s.img.locked, borderColor: undefined, borderDashArray: null });
    C().requestRenderAll(); API().record(); API().markDirty(); API().buildCtx();
  }
  function onMoving(opt) {
    const s = S.crop; if (!s || opt.target !== s.img) return;
    const img = s.img, clip = img.clipPath;
    const dx = img.left - s.last.x, dy = img.top - s.last.y;
    s.last = { x: img.left, y: img.top };
    // pomak slike u njezine lokalne jedinice → izrez pomakni suprotno da ostane na mjestu
    const a = -U.degreesToRadians(img.angle), cos = Math.cos(a), sin = Math.sin(a);
    const lx = (dx * cos - dy * sin) / img.scaleX * (img.flipX ? -1 : 1), ly = (dx * sin + dy * cos) / img.scaleY * (img.flipY ? -1 : 1);
    clip.set({ left: clip.left - lx, top: clip.top - ly });
    img.dirty = true;
  }
  function zoomInShape(img, k) {
    const clip = img.clipPath; if (!clip) return;
    // povećaj sliku oko središta izreza; izrez ostaje iste veličine na platnu
    const before = U.transformPoint({ x: clip.left, y: clip.top }, img.calcTransformMatrix());
    img.set({ scaleX: img.scaleX * k, scaleY: img.scaleY * k });
    clip.set({ scaleX: clip.scaleX / k, scaleY: clip.scaleY / k, left: clip.left / k, top: clip.top / k });
    const after = U.transformPoint({ x: clip.left, y: clip.top }, img.calcTransformMatrix());
    img.set({ left: img.left + before.x - after.x, top: img.top + before.y - after.y });
    if (S.crop && S.crop.img === img) S.crop.last = { x: img.left, y: img.top };
    img.setCoords(); img.dirty = true; C().requestRenderAll();
  }
  function ctxTools(a) {
    if (!a || a.type !== 'image' || !a.clipPath || a.group) return [];
    const api = API();
    const zoomBox = el('div', { style: 'display:flex;flex-direction:column;gap:8px;min-width:240px' },
      el('strong', {}, 'Slika u obliku'),
      el('div', { style: 'display:flex;gap:6px' },
        el('button', { class: 'btn btn-ghost btn-sm', onclick: () => { zoomInShape(a, 1 / 1.1); api.record(); api.markDirty(); } }, '− Umanji'),
        el('button', { class: 'btn btn-ghost btn-sm', onclick: () => { zoomInShape(a, 1.1); api.record(); api.markDirty(); } }, '+ Povećaj')),
      el('p', { class: 'tiny muted', style: 'margin:0' }, 'Dvoklik na sliku ili "Pomakni" za premještanje slike unutar oblika.'));
    return [
      S.crop ? el('button', { class: 'btn btn-primary btn-sm', onclick: endCrop }, 'Gotovo (Enter)')
        : el('button', { class: 'btn btn-ghost btn-sm', title: 'Pomakni sliku unutar oblika (dvoklik)', onclick: () => startCrop(a) }, '✥ Pomakni sliku'),
      api.pop(el('button', { class: 'btn btn-ghost btn-sm' }, '🔍 Zoom slike'), zoomBox),
      el('button', { class: 'btn btn-ghost btn-sm', title: 'Ukloni sliku, ostavi oblik', onclick: () => unfill(a) }, 'Ukloni sliku')];
  }
  async function unfill(img) {
    const c = C(), api = API(), clip = img.clipPath; if (!clip) return;
    const shape = await new Promise(r => clip.clone(r, Editor.PROPS));
    const m = U.multiplyTransformMatrices(img.calcTransformMatrix(), clip.calcTransformMatrix());
    const d = U.qrDecompose(m);
    shape.set({ originX: 'center', originY: 'center', left: d.translateX, top: d.translateY, scaleX: d.scaleX, scaleY: d.scaleY, angle: d.angle, skewX: 0, skewY: 0,
      fill: (Brands.colors && Brands.colors()[0]) || '#7053C7', name: 'Oblik', inShape: false });
    const idx = c.getObjects().indexOf(img);
    Editor.restoring = true; c.remove(img); c.insertAt(shape, idx); Editor.restoring = false;
    c.setActiveObject(shape); c.requestRenderAll(); api.record(); api.markDirty(); api.refreshLayers(); api.buildCtx();
  }

  function bind() {
    const c = C();
    c.on('after:render', opt => {
      const ctx = opt.ctx || c.contextContainer; if (ctx !== c.contextContainer || !S.hover) return;
      const v = c.viewportTransform; ctx.save(); ctx.transform(v[0], v[1], v[2], v[3], v[4], v[5]); drawHover(ctx, c); ctx.restore();
    });
    c.on('object:moving', onMoving);
    c.on('mouse:dblclick', opt => { const t = opt.target; if (t && t.type === 'image' && t.clipPath && !t.locked && !(window.Vector && Vector.mode)) startCrop(t); });
    c.on('selection:cleared', () => { if (S.crop) endCrop(); });
    c.on('selection:updated', () => { if (S.crop && c.getActiveObject() !== S.crop.img) endCrop(); });
    document.addEventListener('keydown', e => {
      if (!S.crop) return;
      if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); endCrop(); }
    }, true);
    const stage = $('#stage');
    stage.addEventListener('dragover', dragOver);
    stage.addEventListener('dragleave', e => { if (!stage.contains(e.relatedTarget)) dragEnd(); });
    document.addEventListener('dragend', dragEnd);
  }

  window.ImageFill = { bind, handleDrop, ctxTools, targetAt, fillShape, get cropping() { return !!S.crop; } };
})();
