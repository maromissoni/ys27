/* YS27 — vektorski alati (u stilu Illustratora):
 *  • Olovka (pen): klik = kut, povuci = krivulja, klik na prvu točku = zatvori
 *  • Slobodno crtanje (pencil)
 *  • Uređivanje točaka: sidrišta i ručke krivulja na svakoj putanji
 *  • Slobodni gradijent: više obojenih točaka koje se glatko stapaju
 *  • Image Trace: slika → uredivi vektori
 *  • Tipografija: kerning po slovu i pretvaranje teksta u krivulje
 *  • Brze radnje na desni klik
 */
(function () {
  const $ = s => document.querySelector(s);
  const el = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') e.className = v;
      else if (k === 'html') e.innerHTML = v;
      else if (k === 'value') e.value = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? '' : v);
    }
    kids.flat().forEach(k => k != null && e.append(k));
    return e;
  };
  const toast = msg => { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2800); };
  const U = fabric.util;
  const V = { mode: null, target: null, pen: null, ffSel: 0 };
  const C = () => Editor.canvas;
  const API = () => Editor.api;

  /* dodatna svojstva koja se spremaju u dizajn */
  ['isVector', 'ffPoints'].forEach(p => { if (!Editor.PROPS.includes(p)) Editor.PROPS.push(p); });

  /* ======================================================================
   * Pomoćno: točke putanje ↔ platno
   * ==================================================================== */
  function localToCanvas(o, x, y) {
    return U.transformPoint({ x: x - o.pathOffset.x, y: y - o.pathOffset.y }, o.calcTransformMatrix());
  }
  function canvasToLocal(o, x, y) {
    const p = U.transformPoint({ x, y }, U.invertTransform(o.calcTransformMatrix()));
    return { x: p.x + o.pathOffset.x, y: p.y + o.pathOffset.y };
  }
  function toScreen(o, x, y) {
    const p = localToCanvas(o, x, y);
    return U.transformPoint(p, C().viewportTransform);
  }
  /* nakon promjene točaka: preračunaj okvir, a referentnu točku zadrži na mjestu */
  function refit(o, ref) {
    const before = localToCanvas(o, ref.x, ref.y);
    fabric.Polyline.prototype._setPositionDimensions.call(o, {});
    const after = localToCanvas(o, ref.x, ref.y);
    o.set({ left: o.left + before.x - after.x, top: o.top + before.y - after.y });
    o.setCoords(); o.dirty = true;
  }
  function pathToD(path) { return path.map(c => c[0] + ' ' + c.slice(1).map(n => +(+n).toFixed(2)).join(' ')).join(' '); }

  /* Pretvori bilo koji jednostavan oblik u putanju (za uređivanje točaka) */
  function toPathObject(o) {
    if (o.type === 'path') return o;
    let d = null;
    const w = o.width, h = o.height;
    if (o.type === 'rect') {
      const rx = Math.min(o.rx || 0, w / 2), ry = Math.min(o.ry || o.rx || 0, h / 2), k = 0.5523;
      d = rx > 0 || ry > 0
        ? `M${rx} 0 L${w - rx} 0 C${w - rx + rx * k} 0 ${w} ${ry - ry * k} ${w} ${ry} L${w} ${h - ry} C${w} ${h - ry + ry * k} ${w - rx + rx * k} ${h} ${w - rx} ${h} L${rx} ${h} C${rx - rx * k} ${h} 0 ${h - ry + ry * k} 0 ${h - ry} L0 ${ry} C0 ${ry - ry * k} ${rx - rx * k} 0 ${rx} 0 Z`
        : `M0 0 L${w} 0 L${w} ${h} L0 ${h} Z`;
    }
    else if (o.type === 'circle' || o.type === 'ellipse') {
      const rx = o.type === 'circle' ? o.radius : o.rx, ry = o.type === 'circle' ? o.radius : o.ry, k = 0.5523;
      d = `M${rx} 0 C${rx + rx * k} 0 ${2 * rx} ${ry - ry * k} ${2 * rx} ${ry} C${2 * rx} ${ry + ry * k} ${rx + rx * k} ${2 * ry} ${rx} ${2 * ry} C${rx - rx * k} ${2 * ry} 0 ${ry + ry * k} 0 ${ry} C0 ${ry - ry * k} ${rx - rx * k} 0 ${rx} 0 Z`;
    } else if (o.type === 'polygon' || o.type === 'polyline') {
      d = o.points.map((p, i) => `${i ? 'L' : 'M'}${p.x - o.pathOffset.x + w / 2} ${p.y - o.pathOffset.y + h / 2}`).join(' ') + (o.type === 'polygon' ? ' Z' : '');
    } else if (o.type === 'line') {
      const p = o.calcLinePoints(); d = `M${p.x1 + w / 2} ${p.y1 + h / 2} L${p.x2 + w / 2} ${p.y2 + h / 2}`;
    } else if (o.type === 'triangle') d = `M${w / 2} 0 L${w} ${h} L0 ${h} Z`;
    if (!d) return null;
    const p = new fabric.Path(d, { fill: o.fill, stroke: o.stroke, strokeWidth: o.strokeWidth, strokeUniform: o.strokeUniform,
      strokeDashArray: o.strokeDashArray, strokeLineCap: o.strokeLineCap, strokeLineJoin: o.strokeLineJoin, opacity: o.opacity,
      shadow: o.shadow, name: o.name || 'Putanja', isVector: true, ffPoints: o.ffPoints });
    p.set({ scaleX: o.scaleX, scaleY: o.scaleY, angle: o.angle, flipX: o.flipX, flipY: o.flipY, skewX: o.skewX, skewY: o.skewY });
    p.setPositionByOrigin(o.getCenterPoint(), 'center', 'center');
    replaceObject(o, p);
    return p;
  }
  function replaceObject(oldObj, newObj) {
    V.busy = true;
    try { return replaceObject_(oldObj, newObj); } finally { V.busy = false; }
  }
  function replaceObject_(oldObj, newObj) {
    const c = C(), idx = c.getObjects().indexOf(oldObj);
    Editor.restoring = true; c.remove(oldObj); Editor.restoring = false;
    c.insertAt(newObj, idx >= 0 ? idx : c.getObjects().length);
    c.setActiveObject(newObj); c.requestRenderAll();
  }

  /* ======================================================================
   * Način rada (olovka / crtanje / točke / gradijent)
   * ==================================================================== */
  function setMode(mode, target) {
    exitMode(true);
    V.mode = mode; V.target = target || null;
    const c = C();
    if (mode === 'pen') {
      c.discardActiveObject();
      V.saved = { selection: c.selection, skip: c.skipTargetFind, cursor: c.defaultCursor };
      c.selection = false; c.skipTargetFind = true; c.defaultCursor = 'crosshair'; c.hoverCursor = 'crosshair';
      V.pen = { pts: [], drag: null, mouse: null };
      toast('Olovka: klik = kut · povuci = krivulja · klik na prvu točku = zatvori · Enter = gotovo · Esc = odustani');
    } else if (mode === 'pencil') {
      c.discardActiveObject();
      c.isDrawingMode = true;
      const b = new fabric.PencilBrush(c);
      b.color = V.pencilColor || '#331B65'; b.width = V.pencilWidth || Math.max(3, Math.min(API().W(), API().H()) * 0.008); b.decimate = 2;
      c.freeDrawingBrush = b;
      toast('Slobodno crtanje: crtaj mišem. Esc ili "Gotovo" za kraj.');
    } else if (mode === 'points') {
      enterPointEdit(target);
    } else if (mode === 'ffg') {
      enterGradientEdit(target);
    }
    API().buildCtx(); c.requestRenderAll();
  }
  function exitMode(silent) {
    const c = C(); if (!c) return;
    const m = V.mode;
    if (m === 'pen') {
      finishPen(false);
      c.selection = V.saved.selection; c.skipTargetFind = V.saved.skip; c.defaultCursor = 'default'; c.hoverCursor = 'move';
      c.clearContext(c.contextTop);
    }
    if (m === 'pencil') c.isDrawingMode = false;
    if ((m === 'points' || m === 'ffg') && V.target) {
      const o = V.target;
      o.controls = fabric.Object.prototype.controls;
      o.hasBorders = true; o.objectCaching = true; o.lockMovementX = o.lockMovementY = !!o.locked;
      o.setCoords();
      if (m === 'ffg') renderFF(o, true);
      API().record(); API().markDirty();
    }
    V.mode = null; V.target = null;
    if (!silent) { API().buildCtx(); c.requestRenderAll(); }
  }

  /* ======================================================================
   * Olovka (pen tool)
   * ==================================================================== */
  function penDown(opt) {
    const p = C().getPointer(opt.e), P = V.pen;
    if (P.pts.length >= 2) {
      const f = P.pts[0], tol = 10 / C().getZoom();
      if (Math.hypot(p.x - f.x, p.y - f.y) < tol) { finishPen(true); return; }
    }
    P.pts.push({ x: p.x, y: p.y, hin: null, hout: null });
    P.drag = P.pts[P.pts.length - 1];
    drawPen();
  }
  function penMove(opt) {
    const p = C().getPointer(opt.e), P = V.pen;
    if (!P) return;
    P.mouse = p;
    if (P.drag) {
      const a = P.drag;
      if (Math.hypot(p.x - a.x, p.y - a.y) > 2 / C().getZoom()) {
        a.hout = { x: p.x, y: p.y };
        a.hin = { x: 2 * a.x - p.x, y: 2 * a.y - p.y };
      }
    }
    drawPen();
  }
  function penUp() { if (!V.pen) return; V.pen.drag = null; drawPen(); }
  function penD(pts, closed) {
    if (!pts.length) return '';
    let d = `M${pts[0].x} ${pts[0].y}`;
    const seg = (a, b) => (a.hout || b.hin)
      ? ` C${(a.hout || a).x} ${(a.hout || a).y} ${(b.hin || b).x} ${(b.hin || b).y} ${b.x} ${b.y}`
      : ` L${b.x} ${b.y}`;
    for (let i = 1; i < pts.length; i++) d += seg(pts[i - 1], pts[i]);
    if (closed && pts.length > 2) d += seg(pts[pts.length - 1], pts[0]) + ' Z';
    return d;
  }
  function drawPen() {
    const c = C(), ctx = c.contextTop, P = V.pen; if (!P) return;
    c.clearContext(ctx);
    const v = c.viewportTransform, z = c.getZoom(), r = c.getRetinaScaling ? c.getRetinaScaling() : (window.devicePixelRatio || 1);
    ctx.save(); ctx.setTransform(v[0] * r, v[1] * r, v[2] * r, v[3] * r, v[4] * r, v[5] * r);   // Retina zasloni: 2× piksela
    const pts = P.pts.slice();
    if (pts.length) {
      ctx.lineWidth = 1.5 / z; ctx.strokeStyle = '#7053C7';
      ctx.beginPath(); new Path2D(penD(pts, false)) && ctx.stroke(new Path2D(penD(pts, false)));
      if (P.mouse && !P.drag) {
        const last = pts[pts.length - 1];
        ctx.setLineDash([5 / z, 4 / z]); ctx.stroke(new Path2D(penD([last, { x: P.mouse.x, y: P.mouse.y }], false))); ctx.setLineDash([]);
      }
      pts.forEach((a, i) => {
        if (a.hin || a.hout) {
          ctx.strokeStyle = '#A78BF9'; ctx.beginPath();
          if (a.hin) { ctx.moveTo(a.x, a.y); ctx.lineTo(a.hin.x, a.hin.y); }
          if (a.hout) { ctx.moveTo(a.x, a.y); ctx.lineTo(a.hout.x, a.hout.y); }
          ctx.stroke();
          [a.hin, a.hout].filter(Boolean).forEach(h => { ctx.fillStyle = '#A78BF9'; ctx.beginPath(); ctx.arc(h.x, h.y, 3.5 / z, 0, Math.PI * 2); ctx.fill(); });
        }
        const s = (i === 0 && pts.length > 1 ? 9 : 7) / z;
        ctx.fillStyle = '#fff'; ctx.strokeStyle = '#7053C7'; ctx.lineWidth = 1.5 / z;
        ctx.fillRect(a.x - s / 2, a.y - s / 2, s, s); ctx.strokeRect(a.x - s / 2, a.y - s / 2, s, s);
      });
    }
    ctx.restore();
  }
  function finishPen(closed) {
    const P = V.pen; if (!P) return;
    V.pen = null;
    C().clearContext(C().contextTop);
    if (!P.pts || P.pts.length < 2) return;
    const sw = Math.max(2, Math.min(API().W(), API().H()) * 0.004);
    const brand = (Brands.colors()[0]) || '#7053C7';
    const path = new fabric.Path(penD(P.pts, closed), {
      fill: closed ? brand : null, stroke: closed ? null : '#1D1238', strokeWidth: closed ? 0 : sw,
      strokeLineCap: 'round', strokeLineJoin: 'round', strokeUniform: true, objectCaching: true,
      name: closed ? 'Vektorski oblik' : 'Vektorska linija', isVector: true
    });
    C().add(path); C().setActiveObject(path);
    API().record(); API().markDirty(); API().refreshLayers();
  }

  /* ======================================================================
   * Uređivanje točaka (direct selection)
   * ==================================================================== */
  function anchorRender(ctx, left, top) {
    const s = 9; ctx.save(); ctx.fillStyle = '#fff'; ctx.strokeStyle = '#7053C7'; ctx.lineWidth = 1.5;
    ctx.fillRect(left - s / 2, top - s / 2, s, s); ctx.strokeRect(left - s / 2, top - s / 2, s, s); ctx.restore();
  }
  function handleRender(anchorFn) {
    return function (ctx, left, top, style, o) {
      const a = anchorFn(o);
      if (a) {
        const sp = toScreen(o, a.x, a.y);
        ctx.save(); ctx.strokeStyle = '#A78BF9'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(sp.x, sp.y); ctx.lineTo(left, top); ctx.stroke(); ctx.restore();
      }
      ctx.save(); ctx.fillStyle = '#A78BF9'; ctx.beginPath(); ctx.arc(left, top, 4.5, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    };
  }
  /* položaj sidrišta naredbe i (zadnje dvije vrijednosti) */
  const endXY = c => c[0] === 'Z' ? null : { x: c[c.length - 2], y: c[c.length - 1] };
  function closedPair(path) {
    // zatvorena putanja čija zadnja točka leži na početnoj → povezi ih
    if (path[path.length - 1][0] !== 'Z' || path.length < 3) return -1;
    const m = endXY(path[0]), li = path.length - 2, l = endXY(path[li]);
    return l && Math.abs(l.x - m.x) < 0.01 && Math.abs(l.y - m.y) < 0.01 ? li : -1;
  }
  function refPointFor(o, skipIdx) {
    for (let i = 0; i < o.path.length; i++) if (i !== skipIdx) { const p = endXY(o.path[i]); if (p) return { ...p }; }
    return { x: 0, y: 0 };
  }
  function moveAnchor(o, i, nx, ny) {
    const path = o.path, c = path[i], old = endXY(c), dx = nx - old.x, dy = ny - old.y;
    c[c.length - 2] = nx; c[c.length - 1] = ny;
    if (c[0] === 'C') { c[3] += dx; c[4] += dy; }
    const next = path[i + 1];
    if (next && next[0] === 'C') { next[1] += dx; next[2] += dy; }
    const pair = closedPair(path);
    if (i === 0 && pair > 0) { const l = path[pair]; l[l.length - 2] = nx; l[l.length - 1] = ny; if (l[0] === 'C') { l[3] += dx; l[4] += dy; } }
    if (i === pair && path[1] && path[1][0] === 'C') { /* početna se pomiče zajedno */ path[0][1] = nx; path[0][2] = ny; path[1][1] += dx; path[1][2] += dy; }
  }
  function buildPointControls(o) {
    const controls = {};
    const path = o.path, pair = closedPair(path);
    path.forEach((cmd, i) => {
      if (cmd[0] === 'Z') return;
      if (i === pair) return; // ista točka kao početna
      // sidrište
      controls['a' + i] = new fabric.Control({
        actionName: 'urediTočku', cursorStyle: 'pointer',
        positionHandler: (dim, m, obj) => { const p = endXY(obj.path[i]); return toScreen(obj, p.x, p.y); },
        actionHandler: (e, t, x, y) => {
          const obj = t.target, ref = refPointFor(obj, i), p = canvasToLocal(obj, x, y);
          moveAnchor(obj, i, p.x, p.y); refit(obj, i === 0 ? refPointFor(obj, 0) : ref); afterPathEdit(obj); return true;
        },
        mouseUpHandler: (e, t) => {
          // Alt/Option + klik na sidrište = obriši točku · Shift + klik = kut ↔ krivulja
          const obj = t.target;
          if (e.altKey) { deleteAnchor(obj, i); return true; }
          if (e.shiftKey) { toggleSmooth(obj, i); return true; }
          return false;
        },
        render: anchorRender, sizeX: 12, sizeY: 12
      });
      // ručke krivulje
      if (cmd[0] === 'C' || cmd[0] === 'Q') {
        const handles = cmd[0] === 'C'
          ? [[1, 2, obj => endXY(obj.path[i - 1])], [3, 4, obj => endXY(obj.path[i])]]
          : [[1, 2, obj => endXY(obj.path[i])]];
        handles.forEach(([ix, iy, anchorOf], k) => {
          controls['h' + i + '_' + k] = new fabric.Control({
            actionName: 'urediKrivulju', cursorStyle: 'pointer',
            positionHandler: (dim, m, obj) => toScreen(obj, obj.path[i][ix], obj.path[i][iy]),
            actionHandler: (e, t, x, y) => {
              const obj = t.target, ref = refPointFor(obj, -1), p = canvasToLocal(obj, x, y);
              const c = obj.path[i]; c[ix] = p.x; c[iy] = p.y;
              // simetrična ručka susjednog segmenta (glatka točka) ako nije pritisnut Alt
              if (!e.altKey && cmd[0] === 'C') {
                if (k === 1 && obj.path[i + 1] && obj.path[i + 1][0] === 'C') {
                  const a = endXY(c), n = obj.path[i + 1];
                  const len = Math.hypot(n[1] - a.x, n[2] - a.y), dl = Math.hypot(p.x - a.x, p.y - a.y) || 1;
                  n[1] = a.x - (p.x - a.x) / dl * len; n[2] = a.y - (p.y - a.y) / dl * len;
                }
                if (k === 0 && obj.path[i - 1] && obj.path[i - 1][0] === 'C') {
                  const a = endXY(obj.path[i - 1]), pv = obj.path[i - 1];
                  const len = Math.hypot(pv[3] - a.x, pv[4] - a.y), dl = Math.hypot(p.x - a.x, p.y - a.y) || 1;
                  pv[3] = a.x - (p.x - a.x) / dl * len; pv[4] = a.y - (p.y - a.y) / dl * len;
                }
              }
              refit(obj, ref); afterPathEdit(obj); return true;
            },
            render: handleRender(anchorOf), sizeX: 10, sizeY: 10
          });
        });
      }
    });
    return controls;
  }
  function afterPathEdit(o) { if (o.ffPoints) renderFF(o, false); }
  function enterPointEdit(o) {
    const p = toPathObject(o);
    if (!p) { toast('Ovaj objekt nema točke za uređivanje.'); V.mode = null; return; }
    V.target = p;
    C().setActiveObject(p);
    p.objectCaching = false; p.hasBorders = false;
    p.controls = buildPointControls(p);
    p.setCoords();
    C().on('mouse:dblclick', insertOnDblClick);
    toast('Točke: povuci kvadratiće i ručke · Alt+klik = obriši · Shift+klik = kut/krivulja · dvoklik na rub = nova točka');
  }
  function rebuildControls(o) { o.controls = buildPointControls(o); o.setCoords(); C().requestRenderAll(); }
  function deleteAnchor(o, i) {
    const drawable = o.path.filter(c => c[0] !== 'Z').length;
    if (drawable <= 2) return toast('Putanja mora imati barem dvije točke.');
    const ref = refPointFor(o, i);
    const path = o.path;
    if (i === 0) {
      // nova početna je sljedeća točka
      const n = endXY(path[1]); path.splice(0, 2, ['M', n.x, n.y]);
    } else path.splice(i, 1);
    refit(o, ref); afterPathEdit(o); rebuildControls(o); API().record(); API().markDirty();
  }
  function toggleSmooth(o, i) {
    const path = o.path, c = path[i], a = endXY(c), next = path[i + 1];
    const hasCurve = (c[0] === 'C' && (Math.hypot(c[3] - a.x, c[4] - a.y) > 0.5)) || (next && next[0] === 'C' && Math.hypot(next[1] - a.x, next[2] - a.y) > 0.5);
    const ref = refPointFor(o, -1);
    if (hasCurve) {
      if (c[0] === 'C') { c[3] = a.x; c[4] = a.y; }
      if (next && next[0] === 'C') { next[1] = a.x; next[2] = a.y; }
    } else {
      const prev = i > 0 ? endXY(path[i - 1]) : null, nx = next ? endXY(next) : null;
      const dir = prev && nx ? { x: nx.x - prev.x, y: nx.y - prev.y } : { x: 1, y: 0 };
      const dl = Math.hypot(dir.x, dir.y) || 1, len = dl / 4;
      if (i > 0) { if (c[0] === 'L') path[i] = ['C', prev.x, prev.y, a.x - dir.x / dl * len, a.y - dir.y / dl * len, a.x, a.y]; else { c[3] = a.x - dir.x / dl * len; c[4] = a.y - dir.y / dl * len; } }
      if (next && next[0] !== 'Z') { const nn = endXY(next); if (next[0] === 'L') path[i + 1] = ['C', a.x + dir.x / dl * len, a.y + dir.y / dl * len, nn.x, nn.y, nn.x, nn.y]; else { next[1] = a.x + dir.x / dl * len; next[2] = a.y + dir.y / dl * len; } }
    }
    refit(o, ref); afterPathEdit(o); rebuildControls(o); API().record(); API().markDirty();
  }
  function insertOnDblClick(opt) {
    if (V.mode !== 'points' || !V.target) return;
    const o = V.target, pc = C().getPointer(opt.e), p = canvasToLocal(o, pc.x, pc.y);
    // nađi najbliži segment (po sredini) i razdvoji ga
    let best = -1, bd = Infinity;
    for (let i = 1; i < o.path.length; i++) {
      const c = o.path[i], a = endXY(o.path[i - 1]);
      if (!a) continue;
      const b = c[0] === 'Z' ? endXY(o.path[0]) : endXY(c);
      if (!b) continue;
      const mid = c[0] === 'C' ? bez(a, { x: c[1], y: c[2] }, { x: c[3], y: c[4] }, b, 0.5) : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const dd = Math.hypot(mid.x - p.x, mid.y - p.y);
      if (dd < bd) { bd = dd; best = i; }
    }
    if (best < 0) return;
    const ref = refPointFor(o, -1), c = o.path[best], a = endXY(o.path[best - 1]);
    if (c[0] === 'C') {
      const [l, r] = splitBez(a, { x: c[1], y: c[2] }, { x: c[3], y: c[4] }, endXY(c));
      o.path.splice(best, 1, ['C', l[1].x, l[1].y, l[2].x, l[2].y, l[3].x, l[3].y], ['C', r[1].x, r[1].y, r[2].x, r[2].y, r[3].x, r[3].y]);
    } else if (c[0] === 'Z') {
      const b = endXY(o.path[0]); o.path.splice(best, 0, ['L', (a.x + b.x) / 2, (a.y + b.y) / 2]);
    } else {
      const b = endXY(c); o.path.splice(best, 0, ['L', (a.x + b.x) / 2, (a.y + b.y) / 2]);
    }
    refit(o, ref); afterPathEdit(o); rebuildControls(o); API().record(); API().markDirty();
  }
  function bez(a, b, c, d, t) {
    const m = 1 - t;
    return { x: m * m * m * a.x + 3 * m * m * t * b.x + 3 * m * t * t * c.x + t * t * t * d.x, y: m * m * m * a.y + 3 * m * m * t * b.y + 3 * m * t * t * c.y + t * t * t * d.y };
  }
  function splitBez(a, b, c, d) {
    const mid = (p, q) => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
    const ab = mid(a, b), bc = mid(b, c), cd = mid(c, d), abc = mid(ab, bc), bcd = mid(bc, cd), m = mid(abc, bcd);
    return [[a, ab, abc, m], [m, bcd, cd, d]];
  }

  /* ======================================================================
   * Slobodni gradijent (freeform)
   * ==================================================================== */
  const hexRgb = h => { const c = new fabric.Color(h).getSource(); return [c[0], c[1], c[2]]; };
  function ffCanvas(points, w, h, res) {
    const s = res / Math.max(w, h), cw = Math.max(2, Math.round(w * s)), ch = Math.max(2, Math.round(h * s));
    const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
    const ctx = cv.getContext('2d'), img = ctx.createImageData(cw, ch), data = img.data;
    const P = points.map(p => ({ x: p.x * cw, y: p.y * ch, c: hexRgb(p.color).map(v => Math.pow(v / 255, 2.2)) }));
    const diag2 = cw * cw + ch * ch;
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      let ws = 0, r = 0, g = 0, b = 0;
      for (const p of P) {
        const d2 = ((x - p.x) * (x - p.x) + (y - p.y) * (y - p.y)) / diag2;
        const wgt = 1 / Math.pow(d2 + 0.0004, 1.4);
        ws += wgt; r += p.c[0] * wgt; g += p.c[1] * wgt; b += p.c[2] * wgt;
      }
      const k = (y * cw + x) * 4;
      data[k] = Math.pow(r / ws, 1 / 2.2) * 255; data[k + 1] = Math.pow(g / ws, 1 / 2.2) * 255; data[k + 2] = Math.pow(b / ws, 1 / 2.2) * 255; data[k + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return cv;
  }
  function renderFF(o, final) {
    if (!o.ffPoints || !o.ffPoints.length) return;
    const w = o.width, h = o.height;
    const cv = ffCanvas(o.ffPoints, w, h, final ? 360 : 90);
    o.set('fill', new fabric.Pattern({ source: cv, repeat: 'no-repeat', patternTransform: [w / cv.width, 0, 0, h / cv.height, 0, 0] }));
    o.dirty = true; C().requestRenderAll();
  }
  function enterGradientEdit(o) {
    if (o.type === 'group' || o.type === 'image' || o.type === 'activeSelection') { toast('Slobodni gradijent radi na oblicima i tekstu.'); V.mode = null; return; }
    V.target = o;
    if (!o.ffPoints || !o.ffPoints.length) {
      const bc = Brands.colors();
      const pick = i => bc[i % bc.length] || ['#7053C7', '#F7C95A', '#F0965A', '#A78BF9'][i];
      o.ffPoints = [{ x: 0.15, y: 0.15, color: pick(0) }, { x: 0.85, y: 0.2, color: pick(3) }, { x: 0.2, y: 0.85, color: pick(4) }, { x: 0.8, y: 0.8, color: pick(2) }];
    }
    V.ffSel = 0;
    o.objectCaching = false; o.hasBorders = false;
    buildFFControls(o); renderFF(o, true);
    toast('Gradijent: povuci kružiće · klikni kružić pa mu promijeni boju u traci gore');
  }
  function buildFFControls(o) {
    const controls = {};
    o.ffPoints.forEach((pt, i) => {
      controls['g' + i] = new fabric.Control({
        actionName: 'gradijent', cursorStyle: 'move',
        positionHandler: (dim, m, obj) => {
          const p = U.transformPoint({ x: (obj.ffPoints[i].x - 0.5) * obj.width, y: (obj.ffPoints[i].y - 0.5) * obj.height }, obj.calcTransformMatrix());
          return U.transformPoint(p, C().viewportTransform);
        },
        actionHandler: (e, t, x, y) => {
          const obj = t.target, p = U.transformPoint({ x, y }, U.invertTransform(obj.calcTransformMatrix()));
          obj.ffPoints[i].x = Math.min(1, Math.max(0, p.x / obj.width + 0.5));
          obj.ffPoints[i].y = Math.min(1, Math.max(0, p.y / obj.height + 0.5));
          V.ffSel = i; renderFF(obj, false); return true;
        },
        mouseUpHandler: (e, t) => { V.ffSel = i; renderFF(t.target, true); API().buildCtx(); return true; },
        render: (ctx, left, top, s, obj) => {
          ctx.save(); ctx.beginPath(); ctx.arc(left, top, 9, 0, Math.PI * 2);
          ctx.fillStyle = obj.ffPoints[i] ? obj.ffPoints[i].color : '#fff'; ctx.fill();
          ctx.lineWidth = V.ffSel === i ? 3.5 : 2; ctx.strokeStyle = '#fff'; ctx.stroke();
          ctx.beginPath(); ctx.arc(left, top, 11, 0, Math.PI * 2); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(29,18,56,.55)'; ctx.stroke();
          ctx.restore();
        },
        sizeX: 22, sizeY: 22
      });
    });
    o.controls = controls; o.setCoords(); C().requestRenderAll();
  }
  function removeFF(o) {
    o.ffPoints = null;
    o.set('fill', Brands.colors()[0] || '#7053C7'); o.dirty = true;
  }

  /* ======================================================================
   * Image Trace (slika → vektori)
   * ==================================================================== */
  const TRACE = {
    logo: { label: 'Logo / ilustracija', opts: { numberofcolors: 6, pathomit: 10, ltres: 0.5, qtres: 0.5, blurradius: 1, blurdelta: 20, mincolorratio: 0.01, colorquantcycles: 4 } },
    detail: { label: 'Detaljno (više boja)', opts: { numberofcolors: 16, pathomit: 4, ltres: 0.5, qtres: 0.5, colorquantcycles: 4 } },
    poster: { label: 'Plakat (posterizirano)', opts: { numberofcolors: 4, pathomit: 16, ltres: 1, qtres: 1, blurradius: 2, blurdelta: 40, colorquantcycles: 3 } },
    bw: { label: 'Crno-bijelo (skica)', opts: { colorsampling: 0, numberofcolors: 2, pal: [{ r: 0, g: 0, b: 0, a: 255 }, { r: 255, g: 255, b: 255, a: 255 }], pathomit: 8, ltres: 0.5, qtres: 0.5, blurradius: 1, blurdelta: 30 } }
  };
  function openTrace(img) {
    const sel = el('select', {}, ...Object.entries(TRACE).map(([k, v]) => el('option', { value: k }, v.label)));
    const rmBg = el('input', { type: 'checkbox', checked: true });
    const keep = el('input', { type: 'checkbox' });
    const go = el('button', { class: 'btn btn-primary', type: 'button' }, 'Vektoriziraj');
    const d = el('dialog', {}, el('div', { class: 'dialog-body' }, el('h3', {}, 'Image Trace — slika u vektore'),
      el('p', { class: 'tiny muted' }, 'Pretvara sliku ili skicu u uredive vektorske oblike (boje se mijenjaju u "Boje grafike"). Najbolje radi na logotipima, ikonama i crtežima s malo boja.'),
      el('label', {}, 'Stil', sel), el('label', { class: 'row' }, rmBg, 'Ukloni bijelu pozadinu'), el('label', { class: 'row' }, keep, 'Zadrži i originalnu sliku'),
      el('div', { class: 'dialog-actions' }, el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => d.close() }, 'Odustani'), go)));
    document.body.append(d); d.addEventListener('close', () => setTimeout(() => d.remove(), 50)); d.showModal();
    go.addEventListener('click', async () => {
      go.disabled = true; go.textContent = 'Vektoriziram…';
      await new Promise(r => setTimeout(r, 30));
      try { await traceImage(img, TRACE[sel.value].opts, rmBg.checked, keep.checked); d.close(); }
      catch (e) { console.error(e); toast('Vektorizacija nije uspjela: ' + (e.message || e)); go.disabled = false; go.textContent = 'Vektoriziraj'; }
    });
  }
  async function traceImage(img, opts, removeWhite, keepOriginal) {
    const el0 = img.getElement(), iw = el0.naturalWidth || el0.width, ih = el0.naturalHeight || el0.height;
    const s = Math.min(1, 700 / Math.max(iw, ih));
    const cv = document.createElement('canvas'); cv.width = Math.round(iw * s); cv.height = Math.round(ih * s);
    const ctx = cv.getContext('2d'); ctx.drawImage(el0, 0, 0, cv.width, cv.height);
    let data;
    try { data = ctx.getImageData(0, 0, cv.width, cv.height); } catch (e) { throw new Error('slika je s druge stranice i ne može se čitati'); }
    const svg = ImageTracer.imagedataToSVG(data, Object.assign({ viewbox: true, strokewidth: 0, linefilter: true, roundcoords: 2 }, opts));
    const obj = await new Promise((res, rej) => fabric.loadSVGFromString(svg, (objects, options) => {
      let list = (objects || []).filter(Boolean);
      list = list.filter(o => {
        const op = o.opacity == null ? 1 : o.opacity;
        if (op < 0.05) return false;
        if (removeWhite && typeof o.fill === 'string') { const c = new fabric.Color(o.fill).getSource(); if (c[0] > 238 && c[1] > 238 && c[2] > 238) return false; }
        return true;
      });
      if (!list.length) return rej(new Error('nema oblika za vektorizaciju'));
      res(fabric.util.groupSVGElements(list, options));
    }));
    obj.set({ isSvg: true, name: 'Vektorizirana slika' });
    // postavi preko slike, iste veličine i rotacije
    const k = img.getScaledWidth() / (cv.width);
    obj.set({ scaleX: k, scaleY: k * (img.getScaledHeight() / img.getScaledWidth()) / (cv.height / cv.width), angle: img.angle });
    obj.setPositionByOrigin(img.getCenterPoint(), 'center', 'center');
    if (keepOriginal) { C().add(obj); C().setActiveObject(obj); }
    else replaceObject(img, obj);
    API().record(); API().markDirty(); API().refreshLayers(); API().buildCtx();
    toast('Gotovo! Promijeni boje u "Boje grafike" ili razgrupiraj za pojedine dijelove.');
  }

  /* ======================================================================
   * Tipografija: kerning po slovu + tekst u krivulje
   * ==================================================================== */
  // dodatno stilsko svojstvo "kern" (u tisućinkama em-a, kao razmak slova)
  if (!fabric.Text.prototype._styleProperties.includes('kern')) fabric.Text.prototype._styleProperties.push('kern');
  const origBox = fabric.Text.prototype._getGraphemeBox;
  fabric.Text.prototype._getGraphemeBox = function (grapheme, lineIndex, charIndex, prevGrapheme, skipLeft) {
    const box = origBox.call(this, grapheme, lineIndex, charIndex, prevGrapheme, skipLeft);
    const st = this._getStyleDeclaration(lineIndex, charIndex);
    if (st && st.kern) {
      const add = st.kern * (st.fontSize || this.fontSize) / 1000;
      box.width += add; box.kernedWidth += add;
    }
    return box;
  };
  const origChanged = fabric.Text.prototype._hasStyleChanged;
  fabric.Text.prototype._hasStyleChanged = function (prev, then) {
    return origChanged.call(this, prev, then) || !!(prev && prev.kern) || !!(then && then.kern);
  };

  function kernSelection(t, value, final) {
    let s = t.selectionStart, e = t.selectionEnd;
    if (!t.isEditing) { s = 0; e = t.text.length; }
    else if (s === e) { s = Math.max(0, s - 1); e = s + 1; }
    t.setSelectionStyles({ kern: value || 0 }, s, e);
    t.initDimensions(); t.setCoords(); t.dirty = true; C().requestRenderAll();
    if (final) { API().record(); API().markDirty(); }
  }
  function kernValue(t) {
    let s = t.selectionStart, e = t.selectionEnd;
    if (!t.isEditing) return 0;
    if (s === e) s = Math.max(0, s - 1);
    const st = t.getSelectionStyles(s, s + 1)[0] || {};
    return st.kern || 0;
  }

  const FONT_CACHE = {};
  const LOCAL_OUTLINE = { unbounded: [400, 600, 700, 800, 900], raleway: [400, 600, 700, 800, 900], lato: [400, 700, 900] };
  async function fetchFont(url) {
    if (!FONT_CACHE[url]) FONT_CACHE[url] = fetch(url).then(r => { if (!r.ok) throw new Error('nema fonta'); return r.arrayBuffer(); }).then(b => opentype.parse(b));
    return FONT_CACHE[url];
  }
  async function getFonts(family, weight) {
    const w = parseInt(weight, 10) || (weight === 'bold' ? 700 : 400);
    if (YS.isCustomFont(family)) {
      const url = YS.customFontUrl(family);
      if (/woff2/i.test(url) || /^data:font\/woff2/i.test(url)) throw new Error(`font "${family}" je WOFF2 — za krivulje prenesi TTF, OTF ili WOFF`);
      return [await fetchFont(url)];
    }
    const id = family.toLowerCase().replace(/\s+/g, '-');
    const nearest = arr => arr.reduce((a, b) => Math.abs(b - w) < Math.abs(a - w) ? b : a);
    const subsets = ['latin', 'latin-ext'];
    const urls = LOCAL_OUTLINE[id]
      ? subsets.map(s => `fonts/outline/${id}-${s}-${nearest(LOCAL_OUTLINE[id])}-normal.woff`)
      : subsets.map(s => `https://cdn.jsdelivr.net/fontsource/fonts/${id}@latest/${s}-${w}-normal.woff`);
    const fonts = [];
    for (const u of urls) {
      try { fonts.push(await fetchFont(u)); }
      catch (e) {
        if (!LOCAL_OUTLINE[id]) { try { fonts.push(await fetchFont(u.replace(`-${w}-`, '-400-'))); } catch (e2) { /* bez ovog podskupa */ } }
      }
    }
    if (!fonts.length) throw new Error(`ne mogu učitati obrise fonta "${family}"`);
    return fonts;
  }
  function glyphFont(fonts, ch) {
    for (const f of fonts) { const g = f.charToGlyph(ch); if (g && g.index !== 0) return f; }
    return fonts[0];
  }
  async function textToOutlines(t) {
    if (t.isEditing) t.exitEditing();
    t.initDimensions();
    t.calcTextWidth();
    const byFill = new Map();
    let lineHeights = 0;
    const left0 = t._getLeftOffset(), top0 = t._getTopOffset();
    for (let i = 0; i < t._textLines.length; i++) {
      const hl = t.getHeightOfLine(i), maxH = hl / t.lineHeight;
      const lineLeft = left0 + t._getLineLeftOffset(i);
      const baseY = top0 + lineHeights + maxH - hl * t._fontSizeFraction / t.lineHeight;
      const line = t._textLines[i];
      for (let j = 0; j < line.length; j++) {
        const ch = line[j];
        if (!ch.trim()) continue;
        const box = t.__charBounds[i][j], st = t.getCompleteStyleDeclaration(i, j);
        const fonts = await getFonts(st.fontFamily, st.fontWeight);
        const f = glyphFont(fonts, ch);
        const p = f.getPath(ch, lineLeft + box.left + (box.kernedWidth - box.width) * 0, baseY + (st.deltaY || 0), st.fontSize);
        const d = p.toPathData(2);
        if (!d) continue;
        const key = typeof st.fill === 'string' ? st.fill : '#000000';
        byFill.set(key, (byFill.get(key) || '') + ' ' + d);
      }
      lineHeights += hl;
    }
    if (!byFill.size) throw new Error('nema slova za pretvaranje');
    const paths = [...byFill.entries()].map(([fill, d]) => new fabric.Path(d, {
      fill, stroke: t.stroke || null, strokeWidth: t.stroke ? t.strokeWidth : 0, isVector: true, name: 'Slova (krivulje)' }));
    let obj = paths.length === 1 ? paths[0] : new fabric.Group(paths, { name: 'Tekst (krivulje)' });
    obj.set({ isSvg: paths.length > 1, isVector: true });
    const c = obj.getCenterPoint();
    const abs = U.transformPoint(c, t.calcTransformMatrix());
    obj.set({ scaleX: (obj.scaleX || 1) * t.scaleX, scaleY: (obj.scaleY || 1) * t.scaleY, angle: t.angle, flipX: t.flipX, flipY: t.flipY,
      opacity: t.opacity, shadow: t.shadow });
    obj.setPositionByOrigin(abs, 'center', 'center');
    replaceObject(t, obj);
    API().record(); API().markDirty(); API().refreshLayers(); API().buildCtx();
    toast('Tekst je pretvoren u krivulje — sada ga uređuješ kao oblik (dvoklik/Uredi točke).');
  }


  /* ======================================================================
   * Ulazak u grafiku (izolacija, kao u Illustratoru)
   * Grupa se privremeno rastavi na dijelove; ostatak platna je zatamnjen
   * i zaključan. Spremanje/povijest i dalje vide jednu grupu.
   * ==================================================================== */
  const ISO = { on: false, members: new Set(), props: null, name: '' };
  const GROUP_KEEP = ['name', 'isSvg', 'isVector', 'opacity', 'shadow', 'globalCompositeOperation', 'visible'];
  const isGroupLike = o => o && o.type === 'group' && !o.frame && !o.locked;
  function insertQuiet(fn) { const r = Editor.restoring; Editor.restoring = true; try { return fn(); } finally { Editor.restoring = r; } }
  function explode(group) {
    const c = C(), idx = c.getObjects().indexOf(group), items = group._objects.slice();
    group._restoreObjectsState();
    // prozirnost grupe prenesi na dijelove da izgled ostane isti
    const op = group.opacity == null ? 1 : group.opacity;
    insertQuiet(() => {
      c.remove(group);
      items.forEach((o, i) => { if (op !== 1) o.opacity = (o.opacity == null ? 1 : o.opacity) * op; c.insertAt(o, idx + i); o.setCoords(); });
    });
    return items;
  }
  function enterIso(group) {
    if (!isGroupLike(group)) return false;
    const c = C();
    if (ISO.on && ISO.members.has(group)) {           // grupa unutar grafike → rastavi i nju (dodaje dijelove)
      ISO.members.delete(group);
      explode(group).forEach(o => ISO.members.add(o));
    } else {
      if (ISO.on) exitIso();
      ISO.props = {}; GROUP_KEEP.forEach(k => { ISO.props[k] = group[k]; });
      ISO.name = group.name || 'Grafika';
      ISO.members = new Set(explode(group));
      ISO.props.opacity = 1;                         // već prenesena na dijelove
      ISO.on = true;
    }
    c.discardActiveObject();
    showBanner(); API().buildCtx(); c.requestRenderAll();
    return true;
  }
  function liveMembers() {
    const all = C().getObjects();
    return all.filter(o => ISO.members.has(o));
  }
  function exitIso() {
    if (!ISO.on) return;
    if (V.mode === 'points' || V.mode === 'ffg') exitMode(true);
    const c = C(), mem = liveMembers();
    ISO.on = false; ISO.members = new Set();
    c.discardActiveObject();
    if (mem.length) {
      const idx = c.getObjects().indexOf(mem[0]);
      insertQuiet(() => {
        mem.forEach(o => c.remove(o));
        const g = new fabric.Group(mem);
        g.set(Object.fromEntries(Object.entries(ISO.props || {}).filter(([, v]) => v !== undefined)));
        if (!g.name) g.name = ISO.name;
        c.insertAt(g, Math.max(0, idx));
        g.setCoords();
        c.setActiveObject(g);
      });
    }
    hideBanner();
    API().record(); API().markDirty(); API().refreshLayers(); API().buildCtx(); c.requestRenderAll();
  }
  /* izlaz bez ponovnog grupiranja — kad se platno ionako učitava ispočetka (undo, druga stranica) */
  function dropIso() { if (!ISO.on && !V.direct) return; ISO.on = false; ISO.members = new Set(); V.mode = null; V.target = null; hideBanner(); }

  /* privremena grupa samo za spremanje: dijelovi ostaju na platnu */
  function withTempGroup(fn) {
    const c = C(), mem = liveMembers();
    if (!mem.length) return fn(null);
    const act = c._activeObject;
    let sel = null;
    if (act && act.type === 'activeSelection') { sel = act.getObjects(); c._discardActiveObject(); }
    const editing = V.mode === 'points' && V.target;
    const g = new fabric.Group(mem);
    g.set(Object.fromEntries(Object.entries(ISO.props || {}).filter(([, v]) => v !== undefined)));
    if (!g.name) g.name = ISO.name;
    let out;
    try { out = fn(g); }
    finally {
      g._restoreObjectsState();
      mem.forEach(o => { delete o.group; o.setCoords(); });
      if (sel) c._setActiveObject(new fabric.ActiveSelection(sel, { canvas: c }));
      if (editing) V.target.setCoords();
    }
    return out;
  }
  function isoToObjects(c, methodName, props) {
    const out = [];
    let groupDone = false, groupJSON = null;
    c._objects.forEach(o => {
      if (o.excludeFromExport) return;
      if (ISO.members.has(o)) {
        if (!groupDone) {
          groupDone = true;
          groupJSON = withTempGroup(g => g ? c._toObject(g, methodName, props) : null);
          if (groupJSON) out.push(groupJSON);
        }
        return;
      }
      out.push(c._toObject(o, methodName, props));
    });
    return out;
  }

  /* traka iznad platna dok si unutar grafike */
  let banner = null;
  function showBanner() {
    if (!banner) {
      banner = el('div', { class: 'iso-banner' });
      ($('#stage') || document.body).append(banner);
    }
    banner.innerHTML = '';
    banner.append(
      el('span', { class: 'iso-path' }, el('strong', {}, ISO.name), V.direct ? ' · Izravni odabir (A)' : ''),
      el('span', { class: 'iso-hint' }, 'Klik = dio · dvoklik = točke · Esc = izlaz'),
      el('button', { class: 'btn btn-ghost btn-sm', onclick: () => saveToBrand() }, '★ Spremi u brend'),
      el('button', { class: 'btn btn-primary btn-sm', onclick: () => { setDirect(false); exitIso(); } }, 'Gotovo'));
    banner.hidden = false;
  }
  function hideBanner() {
    if (!banner) return;
    if (V.direct) { banner.innerHTML = ''; banner.append(el('span', { class: 'iso-path' }, el('strong', {}, 'Izravni odabir (A)'), ' — klikni bilo koji oblik ili grafiku za njezine točke'),
      el('button', { class: 'btn btn-primary btn-sm', onclick: () => setDirect(false) }, 'Gotovo (V)')); banner.hidden = false; }
    else banner.hidden = true;
  }

  /* ======================================================================
   * Izravni odabir (A) — bijela strelica
   * ==================================================================== */
  function setDirect(on) {
    V.direct = !!on;
    const c = C(); if (!c) return;
    if (!on && V.mode === 'points') exitMode(true);
    if (ISO.on) showBanner(); else hideBanner();
    if (on) toast('Izravni odabir: klikni oblik ili grafiku za točke · V ili Esc za kraj');
    API().buildCtx(); c.requestRenderAll();
  }
  /* najdublji dio pod mišem: ulazi u grupe dok ne dođe do oblika */
  function drillTo(e) {
    const c = C();
    for (let i = 0; i < 6; i++) {
      const raw = rawFind(e);
      if (raw && raw.type === 'group' && isGroupLike(raw) && (!ISO.on || ISO.members.has(raw))) { enterIso(raw); continue; }
      if (raw && ISO.on && !ISO.members.has(raw) && raw.type === 'group' && isGroupLike(raw)) { enterIso(raw); continue; }
      return raw;
    }
    return rawFind(e);
  }
  function editPointsAt(e) {
    const t = drillTo(e);
    if (t && isPathLike(t) && !t.locked) { setMode('points', t); return true; }
    if (t) { C().setActiveObject(t); C().requestRenderAll(); API().buildCtx(); }
    return false;
  }
  let rawFind = e => C().findTarget(e, false);

  /* ======================================================================
   * Spremi u brend (s odabirom brenda)
   * ==================================================================== */
  function captureForBrand() {
    const c = C(), a = c.getActiveObject();
    const whole = ISO.on && (!a || (a.type === 'activeSelection' && a.getObjects().length === liveMembers().length));
    if (whole) {
      return withTempGroup(g => {
        if (!g) return null;
        g.setCoords();
        const thumb = g.toDataURL({ format: 'png', multiplier: Math.min(2, 240 / Math.max(g.getScaledWidth(), g.getScaledHeight())) });
        return { objects: [g.toObject(Editor.PROPS)], thumb, name: ISO.name };
      });
    }
    const cap = Editor.captureSelection();
    if (cap && a) cap.name = a.type === 'activeSelection' ? 'Element' : (a.name || 'Element');
    return cap;
  }
  function saveToBrand() {
    const cap = captureForBrand();
    if (!cap) return toast('Najprije odaberi objekt (ili uđi u grafiku) koji želiš spremiti.');
    const own = (Brands.list || []).filter(b => !(Brands.shared || []).some(s => s.id === b.id));
    if (!own.length) return toast('Nemaš vlastiti brend — napravi ga u kartici Brendovi.');
    const act = Brands.active();
    const sel = el('select', {}, ...own.map(b => el('option', { value: b.id, selected: act && act.id === b.id }, b.name)));
    const name = el('input', { type: 'text', value: cap.name && !/^(Grafika \(SVG\)|Element)$/.test(cap.name) ? cap.name : '' , placeholder: 'npr. Mozaik kutak' });
    const go = el('button', { class: 'btn btn-primary', type: 'button' }, 'Spremi element');
    const d = el('dialog', {}, el('div', { class: 'dialog-body' }, el('h3', {}, 'Spremi u brend kao element'),
      el('div', { class: 'brand-save-preview' }, el('img', { src: cap.thumb, alt: '' })),
      el('label', {}, 'Naziv', name), el('label', {}, 'Brend', sel),
      el('p', { class: 'tiny muted' }, 'Sprema se kao novi element (original ostaje). Naći ćeš ga u panelu Brend → Elementi i na stranici brenda.'),
      el('div', { class: 'dialog-actions' }, el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => d.close() }, 'Odustani'), go)));
    document.body.append(d); d.addEventListener('close', () => setTimeout(() => d.remove(), 50)); d.showModal();
    setTimeout(() => name.focus(), 30);
    go.addEventListener('click', async () => {
      const b = own.find(x => x.id === sel.value);
      go.disabled = true;
      b.data.elements = b.data.elements || [];
      b.data.elements.push({ id: Store.newId(), type: 'fabric', name: name.value.trim() || ('Element ' + (b.data.elements.length + 1)), objects: cap.objects, thumb: cap.thumb });
      try {
        await Brands.saveNow(b);
        d.close(); toast(`Spremljeno u brend "${b.name}" ✓`);
        Brands.renderEditorPanel();
      } catch (e) { b.data.elements.pop(); go.disabled = false; toast('Nije spremljeno: ' + (e.message || e)); }
    });
  }

  /* ======================================================================
   * Kontekstna traka: alati ovisno o odabiru i načinu rada
   * ==================================================================== */
  const isPathLike = o => ['path', 'rect', 'circle', 'ellipse', 'polygon', 'polyline', 'triangle', 'line'].includes(o.type) && !o.frame;
  function modeTools() {
    const a = API();
    if (V.mode === 'pen') return [el('span', { class: 'ctx-hint' }, '✒️ Olovka: klik = kut · povuci = krivulja · klik na prvu točku = zatvori'),
      el('button', { class: 'btn btn-primary btn-sm', onclick: () => { finishPen(false); setMode('pen'); } }, 'Završi liniju (Enter)'),
      el('button', { class: 'btn btn-ghost btn-sm', onclick: () => exitMode() }, 'Izađi (Esc)')];
    if (V.mode === 'pencil') {
      const b = C().freeDrawingBrush;
      return [el('span', { class: 'ctx-hint' }, '✏️ Slobodno crtanje'),
        a.colorChip(b.color, v => { if (v) { b.color = v; V.pencilColor = v; } }, { title: 'Boja' }),
        a.slider('Debljina', Math.round(b.width), 1, 80, 1, v => { b.width = v; V.pencilWidth = v; }),
        el('button', { class: 'btn btn-primary btn-sm', onclick: () => exitMode() }, 'Gotovo')];
    }
    if (V.mode === 'points') return [el('span', { class: 'ctx-hint' }, '◇ Uređivanje točaka: povuci · Alt+klik = obriši · Shift+klik = kut/krivulja · dvoklik na rub = dodaj'),
      el('button', { class: 'btn btn-primary btn-sm', onclick: () => exitMode() }, 'Gotovo')];
    if (V.mode === 'ffg') {
      const o = V.target, pts = o.ffPoints || [], cur = pts[V.ffSel] || pts[0];
      return [el('span', { class: 'ctx-hint' }, `🎨 Slobodni gradijent · točka ${V.ffSel + 1}/${pts.length}`),
        cur ? a.colorChip(cur.color, (v, fin) => { if (!v) return; cur.color = v; renderFF(o, fin !== false); }, { title: 'Boja odabrane točke' }) : null,
        el('button', { class: 'btn btn-ghost btn-sm', onclick: () => {
          const bc = Brands.colors(); pts.push({ x: 0.5, y: 0.5, color: bc[pts.length % bc.length] || '#F7C95A' });
          V.ffSel = pts.length - 1; buildFFControls(o); renderFF(o, true); a.buildCtx();
        } }, '+ Točka'),
        pts.length > 2 ? el('button', { class: 'btn btn-ghost btn-sm', onclick: () => {
          pts.splice(V.ffSel, 1); V.ffSel = 0; buildFFControls(o); renderFF(o, true); a.buildCtx();
        } }, 'Ukloni točku') : null,
        el('button', { class: 'btn btn-ghost btn-sm', onclick: () => { const t = o; exitMode(true); removeFF(t); a.record(); a.markDirty(); a.buildCtx(); C().requestRenderAll(); } }, 'Ukloni gradijent'),
        el('button', { class: 'btn btn-primary btn-sm', onclick: () => exitMode() }, 'Gotovo')];
    }
    return null;
  }
  function ctxTools(o) {
    const a = API(), out = [];
    if (!o) return out;
    if (isPathLike(o)) {
      out.push(el('button', { class: 'btn btn-ghost btn-sm', title: 'Uredi sidrišta i krivulje (dvoklik)', onclick: () => setMode('points', o) }, '◇ Uredi točke'));
      out.push(el('button', { class: 'btn btn-ghost btn-sm', title: 'Više boja koje se glatko stapaju', onclick: () => setMode('ffg', o) }, '🎨 Slobodni gradijent'));
    }
    if (o.type === 'textbox') {
      const kern = el('div', { style: 'display:flex;flex-direction:column;gap:10px;min-width:280px' },
        el('strong', {}, 'Kerning (pojedinačna slova)'),
        el('p', { class: 'tiny muted', style: 'margin:0' }, o.isEditing ? 'Primjenjuje se na označena slova (ili slovo prije kursora).' : 'Dvoklikni tekst i označi slova za kerning pojedinih parova. Sada se primjenjuje na cijeli tekst.'),
        a.slider('Kerning', kernValue(o), -300, 400, 5, (v, fin) => kernSelection(o, v, fin)),
        el('button', { class: 'btn btn-ghost btn-sm', onclick: () => { o.text.length && o.setSelectionStyles({ kern: 0 }, 0, o.text.length); o.initDimensions(); C().requestRenderAll(); a.record(); a.markDirty(); a.buildCtx(); } }, 'Poništi kerning'));
      out.push(a.pop(el('button', { class: 'btn btn-ghost btn-sm' }, 'Kerning'), kern));
      out.push(el('button', { class: 'btn btn-ghost btn-sm', title: 'Pretvori slova u vektorske oblike', onclick: async () => {
        try { toast('Pretvaram tekst u krivulje…'); await textToOutlines(o); } catch (e) { toast('Nije uspjelo: ' + (e.message || e)); }
      } }, 'Tekst u krivulje'));
      out.push(el('button', { class: 'btn btn-ghost btn-sm', onclick: () => setMode('ffg', o) }, '🎨 Gradijent'));
    }
    if (o.type === 'image') out.push(el('button', { class: 'btn btn-ghost btn-sm', title: 'Image Trace: slika → vektori', onclick: () => openTrace(o) }, '✦ Vektoriziraj'));
    if (isGroupLike(o)) out.push(el('button', { class: 'btn btn-ghost btn-sm', title: 'Uredi pojedine dijelove i njihove točke (dvoklik)', onclick: () => enterIso(o) }, '◇ Uredi dijelove'));
    out.push(el('button', { class: 'btn btn-ghost btn-sm', title: 'Spremi u brend kao element', onclick: () => saveToBrand() }, '★ U brend'));
    return out;
  }
  function drawTools() {
    return [el('button', { class: 'btn btn-ghost btn-sm', title: 'Olovka (P)', onclick: () => setMode('pen') }, '✒️ Olovka'),
      el('button', { class: 'btn btn-ghost btn-sm', title: 'Slobodno crtanje (B)', onclick: () => setMode('pencil') }, '✏️ Crtanje'),
      el('button', { class: 'btn btn-ghost btn-sm' + (V.direct ? ' active' : ''), title: 'Izravni odabir — točke bilo kojeg oblika ili grafike (A)', onclick: () => setDirect(!V.direct) }, '◇ Izravni odabir')];
  }

  /* ======================================================================
   * Brze radnje na desni klik
   * ==================================================================== */
  let menu = null;
  function closeMenu() { if (menu) { menu.remove(); menu = null; } }
  function openMenu(e) {
    e.preventDefault();
    if (V.mode === 'pen' || V.mode === 'pencil') return;
    if (V.mode) exitMode(true);
    const c = C(), a = API();
    const rawT = rawFind(e);
    const target = c.findTarget(e, false);
    const act = c.getActiveObject();
    if (target && (!act || (act !== target && !(act.type === 'activeSelection' && act.contains(target))))) {
      c.setActiveObject(target); c.requestRenderAll();
    }
    const o = c.getActiveObject();
    const items = [];
    const item = (label, fn, key, danger) => items.push(el('button', { class: 'cm-item' + (danger ? ' danger' : ''), onclick: () => { closeMenu(); fn(); } },
      el('span', {}, label), key ? el('kbd', {}, key) : null));
    const sepI = () => items.push(el('div', { class: 'cm-sep' }));
    const mod = /Mac/i.test(navigator.platform) ? '⌘' : 'Ctrl+';
    if (!o && rawT && isGroupLike(rawT) && !ISO.on) { /* ne bi se trebalo dogoditi */ }
    if (o) {
      item('Kopiraj', a.copy, mod + 'C'); item('Zalijepi', () => a.paste(), mod + 'V'); item('Zalijepi na isto mjesto', () => a.pasteInPlace(), (mod === '⌘' ? '⇧⌘' : 'Ctrl+Shift+') + 'V'); item('Dupliciraj', a.duplicate, mod + 'D');
      sepI();
      if (isPathLike(o)) item('◇ Uredi točke', () => setMode('points', o));
      if (isGroupLike(o)) { item('◇ Uredi točke (dio pod mišem)', () => editPointsAt(e)); item('Uđi u grafiku (uredi dijelove)', () => enterIso(o)); }
      if (isPathLike(o) || o.type === 'textbox') item('🎨 Slobodni gradijent', () => setMode('ffg', o));
      if (o.type === 'textbox') item('Tekst u krivulje', () => textToOutlines(o).catch(err => toast('Nije uspjelo: ' + err.message)));
      if (o.type === 'image') { item('✦ Vektoriziraj (Image Trace)', () => openTrace(o)); item('Postavi kao pozadinu', () => a.setBgImage(o.getSrc()).then(() => C().remove(o))); }
      if (o.type === 'activeSelection') item('Grupiraj', a.group, mod + 'G');
      if (o.type === 'group') item('Razgrupiraj', a.ungroup, (mod === '⌘' ? '⇧⌘' : 'Ctrl+Shift+') + 'G');
      sepI();
      item('Na vrh', () => a.order('front')); item('Naprijed', () => a.order('forward')); item('Natrag', () => a.order('backward')); item('Na dno', () => a.order('back'));
      sepI();
      item('Centriraj na stranici', () => { a.alignToPage('center'); a.alignToPage('middle'); });
      item('Zrcali vodoravno', () => a.flip('x')); item('Zrcali okomito', () => a.flip('y'));
      item(o.locked ? 'Otključaj' : 'Zaključaj', a.toggleLock);
      item('★ Spremi u brend…', saveToBrand);
      if (ISO.on) item('Izađi iz grafike', () => { setDirect(false); exitIso(); }, 'Esc');
      sepI();
      item('Obriši', a.del, 'Del', true);
    } else {
      item('Zalijepi', () => a.paste(), mod + 'V');
      item('Zalijepi na isto mjesto', () => a.pasteInPlace(), (mod === '⌘' ? '⇧⌘' : 'Ctrl+Shift+') + 'V');
      item('Odaberi sve', selectAllIso, mod + 'A');
      sepI();
      item('✒️ Olovka', () => setMode('pen'), 'P'); item('✏️ Slobodno crtanje', () => setMode('pencil'), 'B');
      item('Dodaj tekst', () => a.addText('body'), 'T');
      if (ISO.on) { sepI(); item('★ Spremi cijelu grafiku u brend…', saveToBrand); item('Izađi iz grafike', () => { setDirect(false); exitIso(); }, 'Esc'); }
    }
    menu = el('div', { class: 'ctx-menu' }, ...items);
    document.body.append(menu);
    const r = menu.getBoundingClientRect();
    menu.style.left = Math.min(e.clientX, innerWidth - r.width - 8) + 'px';
    menu.style.top = Math.min(e.clientY, innerHeight - r.height - 8) + 'px';
  }

  /* ======================================================================
   * Povezivanje s uređivačem
   * ==================================================================== */
  /* ======================================================================
   * Okvir za odabir (povuci za odabir)
   *  • s praznog platna ili sa zaključanog objekta (npr. pozadine)
   *  • Cmd/Ctrl + povuci — i preko običnih objekata
   *  • iz sivog prostora oko stranice
   *  • Shift = dodaj postojećem odabiru
   * ==================================================================== */
  function selectables() {
    return C().getObjects().filter(o => o.name !== '__bg' && o.visible !== false && !o.locked && o.selectable !== false && o.evented !== false &&
      (!ISO.on || ISO.members.has(o)));
  }
  function selectInRect(r, add) {
    const c = C(), hit = selectables().filter(o => {
      const b = o.getBoundingRect(true, true);
      return b.left < r.x2 && b.left + b.width > r.x1 && b.top < r.y2 && b.top + b.height > r.y1;
    });
    let list = hit;
    if (add) { const cur = c.getActiveObjects(); list = [...new Set([...cur, ...hit])]; }
    c.discardActiveObject();
    if (list.length === 1) c.setActiveObject(list[0]);
    else if (list.length) c.setActiveObject(new fabric.ActiveSelection(list, { canvas: c }));
    c.requestRenderAll();
    return list.length;
  }
  function bindMarquee(c) {
    let pendingLocked = null;
    // na platnu: zaključani objekt ili Cmd/Ctrl → Fabricov okvir umjesto pomicanja
    c.on('mouse:down:before', opt => {
      pendingLocked = null;
      if (V.mode || V.direct || opt.e.button === 2) return;
      const e = opt.e, a = c._activeObject;
      if (a && a._findTargetCorner && a._findTargetCorner(c.getPointer(e, true))) return;   // ručke odabira
      const t = c._target;
      const mod = e.metaKey || e.ctrlKey;
      if (t && (t.locked || mod) && !(t.isEditing)) {
        if (t.locked && !mod) pendingLocked = t;
        c._target = null;
      }
    });
    c.on('mouse:up', opt => {
      if (!pendingLocked) return;
      const t = pendingLocked; pendingLocked = null;
      if (!c.getActiveObject() && c.getObjects().includes(t)) { c.setActiveObject(t); c.requestRenderAll(); }   // običan klik = odaberi zaključani
    });

    // izvan stranice (sivi prostor)
    const stage = document.getElementById('stage'); if (!stage) return;
    let box = null, start = null;
    stage.addEventListener('mousedown', e => {
      if (e.button !== 0 || V.mode) return;
      if (e.target.closest('canvas, .canvas-container, button, input, select, .ctx-bar, .iso-banner, .ctx-menu, .page-strip, .zoom-bar, .bottom-bar')) return;
      if (e.target.closest('#stage') !== stage) return;
      e.preventDefault();
      start = { x: e.clientX, y: e.clientY, add: e.shiftKey };
      box = el('div', { class: 'marquee-box' });
      document.body.append(box);
      upd(e);
      const move = ev => upd(ev);
      const up = ev => {
        document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up);
        const rr = box.getBoundingClientRect(); box.remove(); box = null;
        if (rr.width < 3 && rr.height < 3) { if (!start.add) { c.discardActiveObject(); c.requestRenderAll(); } return; }
        const cr = c.upperCanvasEl.getBoundingClientRect(), inv = fabric.util.invertTransform(c.viewportTransform);
        const p1 = fabric.util.transformPoint({ x: rr.left - cr.left, y: rr.top - cr.top }, inv);
        const p2 = fabric.util.transformPoint({ x: rr.right - cr.left, y: rr.bottom - cr.top }, inv);
        selectInRect({ x1: Math.min(p1.x, p2.x), y1: Math.min(p1.y, p2.y), x2: Math.max(p1.x, p2.x), y2: Math.max(p1.y, p2.y) }, start.add);
      };
      document.addEventListener('mousemove', move); document.addEventListener('mouseup', up);
    });
    function upd(e) {
      if (!box) return;
      const x = Math.min(start.x, e.clientX), y = Math.min(start.y, e.clientY);
      Object.assign(box.style, { left: x + 'px', top: y + 'px', width: Math.abs(e.clientX - start.x) + 'px', height: Math.abs(e.clientY - start.y) + 'px' });
    }
  }

  function selectAllIso() {
    const c = C();
    if (!ISO.on) return API().selectAll();
    const mem = liveMembers().filter(o => !o.locked && o.visible !== false);
    c.discardActiveObject();
    if (mem.length === 1) c.setActiveObject(mem[0]);
    else if (mem.length) c.setActiveObject(new fabric.ActiveSelection(mem, { canvas: c }));
    c.requestRenderAll();
  }
  function bind() {
    const c = C();
    /* izolacija: samo dijelovi grafike su klikabilni, a spremanje vidi jednu grupu */
    const origFind = c.findTarget.bind(c);
    rawFind = e => origFind(e, false);
    c.findTarget = function (e, skip) {
      const t = origFind(e, skip);
      if (!ISO.on || !t) return t;
      if (t === this._activeObject && t.type === 'activeSelection') return t;
      return ISO.members.has(t) ? t : null;
    };
    const origCollect = c._collectObjects.bind(c);
    c._collectObjects = function (e) {
      const r = origCollect(e).filter(o => !o.locked && o.name !== '__bg');
      return ISO.on ? r.filter(o => ISO.members.has(o)) : r;
    };
    bindMarquee(c);
    const origToObjects = c._toObjects.bind(c);
    c._toObjects = function (methodName, props) { return ISO.on && ISO.members.size ? isoToObjects(this, methodName, props) : origToObjects(methodName, props); };
    c.on('after:render', opt => {
      if (V.mode === 'pen') drawPen();
      if (!ISO.on) return;
      const ctx = opt.ctx || c.contextContainer;
      if (ctx !== c.contextContainer) return;
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,0.62)';
      ctx.fillRect(0, 0, c.width, c.height);
      const v = c.viewportTransform;
      ctx.transform(v[0], v[1], v[2], v[3], v[4], v[5]);
      liveMembers().forEach(o => o.visible !== false && o.render(ctx));
      ctx.restore();
      if (c._activeObject && !c.controlsAboveOverlay) c.drawControls(ctx);   // točke i ručke iznad zatamnjenja
    });
    // mora se izvršiti prije spremanja povijesti u uređivaču → stavi na početak popisa
    const addMember = opt => { if (ISO.on && opt.target && !Editor.restoring) ISO.members.add(opt.target); };
    c.on('object:added', addMember);
    const L = c.__eventListeners['object:added']; L.splice(L.indexOf(addMember), 1); L.unshift(addMember);

    c.on('mouse:down', opt => { if (V.mode === 'pen') return penDown(opt); });
    // izravni odabir: prije Fabricova odabira uđi do dijela pod mišem i pokaži točke
    c.on('mouse:down:before', opt => {
      if (!V.direct || (V.mode && V.mode !== 'points') || opt.e.button === 2) return;
      if (V.mode === 'points' && V.target && V.target._findTargetCorner(c.getPointer(opt.e, true))) return; // klik na točku
      const raw = rawFind(opt.e);
      if (V.mode === 'points' && raw === V.target) return;
      V.busy = true;
      try {
        if (V.mode === 'points') exitMode(true);
        if (!raw) { if (ISO.on) c.discardActiveObject(); return; }
        editPointsAt(opt.e);
      } finally { V.busy = false; c._target = c.findTarget(opt.e, false) || null; }
    });
    c.on('mouse:move', opt => { if (V.mode === 'pen') penMove(opt); });
    c.on('mouse:up', () => { if (V.mode === 'pen') penUp(); });
    c.on('path:created', opt => {
      const p = opt.path; if (!p) return;
      p.set({ name: 'Crtež', isVector: true, strokeUniform: true });
      API().refreshLayers();
    });
    c.on('mouse:dblclick', opt => {
      if (V.mode === 'pen' || V.mode === 'pencil') return;
      if (V.mode === 'points') return;   // dvoklik na rub dodaje točku (insertOnDblClick)
      const t = opt.target;
      if (!t) { if (ISO.on) { setDirect(false); exitIso(); } return; }
      if (t.locked) return;
      if (isGroupLike(t)) { enterIso(t); const inner = c.findTarget(opt.e, false); if (inner && !isGroupLike(inner)) { c.setActiveObject(inner); c.requestRenderAll(); API().buildCtx(); } return; }
      if (isPathLike(t)) setMode('points', t);
    });
    c.on('selection:cleared', () => { if (!V.busy && (V.mode === 'points' || V.mode === 'ffg')) exitMode(); });
    c.on('selection:updated', () => {
      if (V.busy || V.mode !== 'points' && V.mode !== 'ffg') return;
      const a = c.getActiveObject();
      if (a === V.target) return;
      const wasPoints = V.mode === 'points';
      exitMode(true);
      if (wasPoints && a && isPathLike(a) && !a.locked) setMode('points', a); else API().buildCtx();
    });
    // dodavanje iz lijevih panela (oblici, tekst, predlošci, prijenosi, elementi brenda) izlazi iz grafike;
    // boje i slojevi ostaju unutra pa se mogu primijeniti na odabrani dio
    document.addEventListener('pointerdown', e => {
      if (!ISO.on) return;
      const t = e.target.closest('#panel, .rail');
      if (!t || e.target.closest('.swatch, .swatches, [data-section="layers"], .rail-btn')) return;
      if (e.target.closest('button, .asset-tile, .tpl-card, .shape-btn, img, input[type=file], label')) { setDirect(false); exitIso(); }
    }, true);
        // desni klik (i Ctrl+klik na Macu)
    c.upperCanvasEl.addEventListener('contextmenu', openMenu);
    document.addEventListener('mousedown', e => { if (menu && !menu.contains(e.target)) closeMenu(); });
    window.addEventListener('blur', closeMenu);
    document.addEventListener('keydown', e => {
      if (menu && e.key === 'Escape') { closeMenu(); e.preventDefault(); e.stopImmediatePropagation(); return; }
      if ($('#view-editor').classList.contains('hidden')) return;
      if (document.querySelector('dialog[open]')) return;
      const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || (c.getActiveObject() && c.getActiveObject().isEditing);
      const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
      if (V.mode) {
        if (e.key === 'Escape') { stop(); if (V.mode === 'pen' && V.pen && V.pen.pts.length >= 2) { finishPen(false); exitMode(); } else exitMode(); return; }
        if (e.key === 'Enter' && V.mode === 'pen') { stop(); finishPen(false); setMode('pen'); return; }
        if (V.mode === 'pen' && (e.key === 'Backspace' || e.key === 'Delete') && V.pen) { stop(); V.pen.pts.pop(); drawPen(); return; }
        if (V.mode === 'points' || V.mode === 'ffg') { if (e.key === 'Delete' || e.key === 'Backspace') { e.stopImmediatePropagation(); return; } }
      }
      if (typing) return;
      if (e.key === 'Escape' && (ISO.on || V.direct)) {
        stop();
        if (c.getActiveObject() && ISO.on) { c.discardActiveObject(); c.requestRenderAll(); return; }
        if (ISO.on) { exitIso(); return; }
        setDirect(false); return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'a' || e.key === 'A') && ISO.on) { stop(); selectAllIso(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'p' || e.key === 'P') { stop(); setMode('pen'); }
      if (e.key === 'b' || e.key === 'B') { stop(); setMode('pencil'); }
      if (e.key === 'a' || e.key === 'A') { stop(); setDirect(true); }
      if ((e.key === 'v' || e.key === 'V') && V.direct) { stop(); setDirect(false); }
    }, true);
  }

  window.Vector = { bind, modeTools, ctxTools, drawTools, setMode, exitMode, textToOutlines, traceImage, openTrace,
    enterIso, exitIso, dropIso, setDirect, saveToBrand, editPointsAt, get isolated() { return ISO.on; }, get direct() { return !!V.direct; },
    get mode() { return V.mode; } };
})();
