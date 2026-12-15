/* YS27 — Brendovi: palete, fontovi, logotipi i elementi */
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
  const toast = msg => { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2600); };
  const ls = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } },
               set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* ok */ } } };
  const ACTIVE_KEY = 'ys27-brand';
  const ROLES = [
    { key: 'heading', label: 'Naslov', sample: 'Naslov koji privlači' },
    { key: 'subheading', label: 'Podnaslov', sample: 'Podnaslov za kontekst' },
    { key: 'body', label: 'Tijelo teksta', sample: 'Ovako izgleda običan tekst u tvom brendu, za opise i detalje.' }
  ];
  const WEIGHTS = [[300, 'Tanko'], [400, 'Normalno'], [600, 'Polu'], [700, 'Podebljano'], [800, 'Ekstra'], [900, 'Crno']];
  const rid = () => Store.newId();

  /* ---------------- podaci ---------------- */
  function ys27Brand() {
    return {
      name: 'YS27',
      data: {
        palettes: [
          { id: rid(), name: 'Primarna', colors: ['#7053C7', '#331B65', '#A78BF9', '#F7C95A', '#F0965A', '#F1EFFD'] },
          { id: rid(), name: 'Neutralne', colors: ['#FFFFFF', '#F1EFFD', '#4B4168', '#1D1238'] }
        ],
        fonts: { heading: { family: 'Unbounded', weight: 800 }, subheading: { family: 'Raleway', weight: 800 }, body: { family: 'Lato', weight: 400 } },
        customFonts: [],
        logos: [
          { id: rid(), name: 'YS27 logo', url: 'assets/logo.svg' },
          { id: rid(), name: 'YS27 logo bijeli', url: 'assets/logo-white.svg', dark: true },
          { id: rid(), name: 'YS27 znak', url: 'assets/favicon.svg' }
        ],
        elements: []
      }
    };
  }
  function blankBrand(name) {
    return {
      name: name || 'Novi brend',
      data: {
        palettes: [{ id: rid(), name: 'Paleta 1', colors: ['#1D1238', '#FFFFFF'] }],
        fonts: { heading: { family: 'Montserrat', weight: 800 }, subheading: { family: 'Montserrat', weight: 600 }, body: { family: 'Lato', weight: 400 } },
        customFonts: [], logos: [], elements: []
      }
    };
  }
  function normalize(b) {
    const d = b.data = b.data || {};
    d.palettes = Array.isArray(d.palettes) ? d.palettes : [];
    d.palettes.forEach(p => { p.id = p.id || rid(); p.colors = p.colors || []; });
    d.fonts = d.fonts || {};
    ROLES.forEach(r => { d.fonts[r.key] = d.fonts[r.key] || { family: 'Lato', weight: 400 }; });
    d.customFonts = d.customFonts || [];
    d.spots = d.spots && typeof d.spots === 'object' ? d.spots : {};
    d.logos = d.logos || [];
    d.elements = d.elements || [];
    return b;
  }

  const B = { list: [], shared: [], activeId: null, loaded: false, timers: {}, editing: null, returnTo: 'home' };

  async function load() {
    try {
      const all = (await Store.listBrands()).map(normalize);
      const me = Store.mode === 'cloud' && Store.user ? Store.user.id : null;
      // brendovi drugih korisnika vidljivi su samo kroz zajedničke projekte (samo za čitanje)
      B.list = all.filter(b => !me || !b.user_id || b.user_id === me);
      B.shared = all.filter(b => me && b.user_id && b.user_id !== me);
      if (!B.list.length) B.list = [normalize(await Store.saveBrand(ys27Brand()))];
    } catch (e) {
      console.error(e);
      toast('Brendovi se nisu učitali: ' + (e.message || e));
      B.list = [normalize({ id: 'ys27-offline', ...ys27Brand() })];
    }
    registerAllFonts();
    const saved = ls.get(ACTIVE_KEY);
    B.activeId = B.list.some(b => b.id === saved) ? saved : B.list[0].id;
    B.loaded = true;
  }

  function registerAllFonts() {
    [...B.list, ...B.shared].forEach(b => b.data.customFonts.forEach(f => YS.registerFont(f.family, f.url)));
  }

  const active = () => B.list.find(b => b.id === B.activeId) || B.shared.find(b => b.id === B.activeId) || B.list[0];
  const byId = id => B.list.find(b => b.id === id) || B.shared.find(b => b.id === id);
  function setActive(id) { B.activeId = id; ls.set(ACTIVE_KEY, id); }

  function colors() {
    const a = active(); if (!a) return YS.COLORS.map(c => c.hex);
    return [...new Set(a.data.palettes.flatMap(p => p.colors.map(c => c.toUpperCase())))];
  }
  function font(role) {
    const a = active();
    return (a && a.data.fonts[role]) || { family: 'Lato', weight: 400 };
  }
  function customFontFamilies() { return YS.customFonts(); }

  function markDirty(b) {
    setStatus('Nespremljene promjene');
    clearTimeout(B.timers[b.id]);
    B.timers[b.id] = setTimeout(() => saveNow(b), 700);
  }
  async function saveNow(b) {
    clearTimeout(B.timers[b.id]);
    setStatus('Spremanje…');
    try { const r = await Store.saveBrand(b); b.updated_at = r.updated_at; setStatus('Spremljeno ✓'); }
    catch (e) { console.error(e); setStatus('Greška pri spremanju'); toast('Brend nije spremljen: ' + (e.message || e)); }
  }
  async function flushAll() { await Promise.all(B.list.filter(b => B.timers[b.id]).map(b => saveNow(b))); }
  function setStatus(t) { const s = $('#brand-status'); if (s) s.textContent = t; }

  async function createBrand() {
    const b = normalize(await Store.saveBrand(blankBrand('Novi brend ' + (B.list.length + 1))));
    B.list.push(b);
    return b;
  }
  async function duplicateBrand(id) {
    const src = B.list.find(b => b.id === id);
    const copy = JSON.parse(JSON.stringify(src));
    delete copy.id; delete copy.created_at;
    copy.name = src.name + ' (kopija)';
    const b = normalize(await Store.saveBrand(copy));
    B.list.push(b);
    return b;
  }
  async function deleteBrand(id) {
    if (B.list.length < 2) return toast('Mora postojati barem jedan brend.');
    const b = B.list.find(x => x.id === id);
    if (!confirm(`Obrisati brend "${b.name}"? Ovo se ne može poništiti.`)) return false;
    await Store.deleteBrand(id);
    B.list = B.list.filter(x => x.id !== id);
    if (B.activeId === id) setActive(B.list[0].id);
    return true;
  }

  /* ---------------- zajednički dijelovi ---------------- */
  function assetTile(item, { onClick, onDelete, title } = {}) {
    const t = el('div', { class: 'asset-tile' + (item.dark ? ' dark' : ''), title: title || item.name || '' });
    const img = el('img', { src: item.thumb || item.url, alt: item.name || '', loading: 'lazy' });
    img.crossOrigin = 'anonymous';
    t.append(img);
    if (onClick) { t.classList.add('clickable'); t.addEventListener('click', onClick); }
    if (onDelete) t.append(el('button', { class: 'tile-x', title: 'Ukloni', onclick: e => { e.stopPropagation(); onDelete(); } }, '✕'));
    return t;
  }
  function fileButton(label, accept, multiple, onFiles) {
    const inp = el('input', { type: 'file', accept, hidden: true });
    if (multiple) inp.multiple = true;
    inp.addEventListener('change', async () => { const fs = [...inp.files]; inp.value = ''; if (fs.length) await onFiles(fs); });
    return el('label', { class: 'btn btn-ghost btn-sm' }, label, inp);
  }
  function fontOptions(selected) {
    const fams = [...new Set([...customFontFamilies(), ...YS.FONTS])];
    if (selected && !fams.includes(selected)) fams.unshift(selected);
    return fams.map(f => el('option', { value: f, selected: f === selected }, YS.isCustomFont(f) ? `${f} (vlastiti)` : f));
  }
  const fontName = file => file.name.replace(/\.(woff2?|ttf|otf)$/i, '').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40) || 'Vlastiti font';

  /* ---------------- početna: kartice brendova ---------------- */
  function renderHomeCards() {
    const g = $('#brand-grid'); if (!g) return;
    g.innerHTML = '';
    B.list.forEach(b => {
      const strip = el('div', { class: 'brand-strip' }, ...b.data.palettes.flatMap(p => p.colors).slice(0, 8).map(c => el('span', { style: `background:${c}` })));
      const logo = b.data.logos.find(l => !l.dark) || b.data.logos[0];
      const card = el('div', { class: 'brand-card', title: 'Uredi brend' },
        el('div', { class: 'brand-card-top' + (logo && logo.dark ? ' dark' : '') },
          logo ? el('img', { src: logo.url, alt: '' }) : el('span', { class: 'brand-initial', style: `font-family:'${b.data.fonts.heading.family}'` }, (b.name || '?').slice(0, 2))),
        strip,
        el('div', { class: 'meta' },
          el('strong', {}, b.name),
          el('span', {}, `${b.data.fonts.heading.family} · ${b.data.logos.length} logo · ${b.data.elements.length} el.`),
          b.id === B.activeId ? el('span', { class: 'badge' }, 'Aktivni') : null),
        el('div', { class: 'card-actions' },
          el('button', { onclick: async e => { e.stopPropagation(); await duplicateBrand(b.id); renderHomeCards(); toast('Kopija brenda napravljena.'); } }, 'Kopiraj'),
          el('button', { onclick: async e => { e.stopPropagation(); if (await deleteBrand(b.id)) renderHomeCards(); } }, 'Obriši')));
      card.addEventListener('click', () => openBrand(b.id, 'home'));
      g.append(card);
    });
    g.append(el('button', { class: 'brand-card add', onclick: async () => { const b = await createBrand(); openBrand(b.id, 'home'); } },
      el('span', { class: 'plus' }, '+'), el('strong', {}, 'Novi brend')));
  }

  /* ---------------- stranica za uređivanje brenda ---------------- */
  function openBrand(id, returnTo) {
    B.editing = B.list.find(b => b.id === id);
    B.returnTo = returnTo || 'home';
    YSApp.show('brand');
    renderBrandView();
    setStatus('');
  }

  async function closeBrand() {
    await flushAll();
    const back = B.returnTo;
    B.editing = null;
    if (back === 'editor') { YSApp.show('editor'); renderEditorPanel(); Editor.refreshCtx && Editor.refreshCtx(); }
    else YSApp.goHome('brands');
  }

  function renderBrandView() {
    const b = B.editing; if (!b) return;
    const d = b.data;
    const dirty = () => markDirty(b);
    $('#brand-name').value = b.name;
    const act = $('#brand-activate');
    act.textContent = b.id === B.activeId ? '✓ Aktivni brend' : 'Postavi kao aktivni';
    act.classList.toggle('btn-primary', b.id !== B.activeId);
    act.classList.toggle('btn-ghost', b.id === B.activeId);

    const main = $('#brand-main'); main.innerHTML = '';

    /* --- Palete --- */
    const palWrap = el('div', { class: 'brand-list' });
    d.palettes.forEach((p, pi) => {
      const sw = el('div', { class: 'pal-swatches' });
      p.colors.forEach((c, ci) => {
        const inp = el('input', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(c) ? c : '#000000' });
        inp.addEventListener('input', () => { p.colors[ci] = inp.value.toUpperCase(); chip.style.background = inp.value; code.textContent = inp.value.toUpperCase(); dirty(); });
        const code = el('span', { class: 'hex' }, c.toUpperCase());
        const chip = el('label', { class: 'pal-chip', style: `background:${c}`, title: 'Klikni za promjenu boje' }, inp);
        const x = el('button', { class: 'tile-x', title: 'Ukloni boju', onclick: () => { p.colors.splice(ci, 1); dirty(); renderBrandView(); } }, '✕');
        sw.append(el('div', { class: 'pal-item' }, chip, x, code));
      });
      const add = el('input', { type: 'color', value: '#7053C7' });
      add.addEventListener('change', () => { p.colors.push(add.value.toUpperCase()); dirty(); renderBrandView(); });
      sw.append(el('div', { class: 'pal-item' }, el('label', { class: 'pal-chip add', title: 'Dodaj boju' }, '+', add), el('span', { class: 'hex' }, 'Dodaj')));
      const hexIn = el('input', { type: 'text', placeholder: 'Zalijepi HEX kodove, npr. #7053C7, #F7C95A' });
      const addHex = () => {
        const found = (hexIn.value.match(/#?[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi) || []).map(h => {
          h = h.replace('#', ''); if (h.length === 3) h = h.split('').map(x => x + x).join('');
          return '#' + h.toUpperCase();
        });
        if (!found.length) return toast('Nisam pronašao HEX kodove.');
        p.colors.push(...found); dirty(); renderBrandView();
      };
      hexIn.addEventListener('keydown', e => { if (e.key === 'Enter') addHex(); });
      const name = el('input', { type: 'text', class: 'pal-name', value: p.name });
      name.addEventListener('input', () => { p.name = name.value; dirty(); });
      palWrap.append(el('div', { class: 'pal-card' },
        el('div', { class: 'pal-head' }, name,
          el('button', { class: 'btn btn-ghost btn-sm', onclick: () => { d.palettes.splice(pi, 1); dirty(); renderBrandView(); } }, 'Obriši paletu')),
        sw,
        el('div', { class: 'hex-row' }, hexIn, el('button', { class: 'btn btn-ghost btn-sm', onclick: addHex }, 'Dodaj kodove'))));
    });
    main.append(section('Palete boja', 'Boje se pojavljuju u svim biračima boja i u panelu Brend u uređivaču.',
      el('button', { class: 'btn btn-primary btn-sm', onclick: () => { d.palettes.push({ id: rid(), name: 'Paleta ' + (d.palettes.length + 1), colors: [] }); dirty(); renderBrandView(); } }, '+ Nova paleta'),
      palWrap.children.length ? palWrap : el('p', { class: 'muted' }, 'Još nema paleta.')));

    /* --- Spot boje za tisak --- */
    const uniq = [...new Set(d.palettes.flatMap(p => p.colors.map(c => c.toUpperCase())))];
    const spotRows = uniq.map(hex => {
      const sp = d.spots[hex] || {}, auto = rgbToCmyk(hex);
      const name = el('input', { type: 'text', placeholder: 'npr. PANTONE 2665 C', value: sp.name || '' });
      const nums = ['c', 'm', 'y', 'k'].map((k, i) => {
        const n = el('input', { type: 'number', min: 0, max: 100, step: 1, placeholder: String(auto[i]), value: sp[k] != null ? sp[k] : '', title: k.toUpperCase() + ' %' });
        n.addEventListener('input', () => upd());
        return n;
      });
      function upd() {
        const v = { name: name.value.trim() };
        ['c', 'm', 'y', 'k'].forEach((k, i) => { if (nums[i].value !== '') v[k] = Math.max(0, Math.min(100, +nums[i].value)); });
        if (!v.name && Object.keys(v).length === 1) delete d.spots[hex]; else d.spots[hex] = v;
        dirty();
      }
      name.addEventListener('input', upd);
      return el('div', { class: 'spot-row' }, el('span', { class: 'spot-chip', style: `background:${hex}` }), el('code', {}, hex), name,
        ...nums.map((n, i) => el('label', { class: 'spot-num' }, 'CMYK'[i], n)));
    });
    main.append(section('Spot boje za tisak', 'Upiši Pantone/spot naziv i CMYK vrijednosti od tiskare. Prikazuju se na traci boja u "PDF za tisak". Prazna polja = automatska procjena (sivi broj).',
      null, spotRows.length ? el('div', { class: 'spot-list' }, ...spotRows) : el('p', { class: 'muted' }, 'Najprije dodaj boje u palete.')));

    /* --- Fontovi --- */
    const roles = el('div', { class: 'font-roles' });
    ROLES.forEach(r => {
      const f = d.fonts[r.key];
      const prev = el('div', { class: 'font-preview', style: `font-family:'${f.family}';font-weight:${f.weight};font-size:${r.key === 'heading' ? 30 : r.key === 'subheading' ? 22 : 15}px` }, r.sample);
      YS.loadFont(f.family);
      const fs = el('select', {}, ...fontOptions(f.family));
      const ws = el('select', {}, ...WEIGHTS.map(([v, n]) => el('option', { value: v, selected: Number(f.weight) === v }, n)));
      fs.addEventListener('change', async () => { f.family = fs.value; await YS.loadFont(f.family); prev.style.fontFamily = `'${f.family}'`; dirty(); });
      ws.addEventListener('change', () => { f.weight = Number(ws.value); prev.style.fontWeight = f.weight; dirty(); });
      roles.append(el('div', { class: 'font-role' }, el('span', { class: 'role-label' }, r.label), el('div', { class: 'role-ctrls' }, fs, ws), prev));
    });
    const customList = el('div', { class: 'custom-fonts' });
    d.customFonts.forEach((cf, i) => {
      YS.loadFont(cf.family);
      customList.append(el('div', { class: 'custom-font' },
        el('span', { class: 'cf-prev', style: `font-family:'${cf.family}'` }, 'Aa Bb Čč Šš 123'),
        el('strong', {}, cf.family),
        el('button', { class: 'tile-x static', title: 'Ukloni font', onclick: () => {
          if (!confirm(`Ukloniti font "${cf.family}" iz brenda? Dizajni koji ga koriste prikazat će zamjenski font.`)) return;
          d.customFonts.splice(i, 1); dirty(); renderBrandView();
        } }, '✕')));
    });
    main.append(section('Fontovi', 'Odaberi font za naslov, podnaslov i tijelo, ili prenesi vlastiti (.ttf, .otf, .woff, .woff2). Pazi da imaš licencu za korištenje fonta.',
      fileButton('Prenesi font', '.ttf,.otf,.woff,.woff2', true, async files => {
        for (const f of files) {
          try {
            toast('Prenosim ' + f.name + '…');
            const url = await Store.uploadBrandAsset(f);
            let family = fontName(f);
            while (customFontFamilies().includes(family) && !d.customFonts.some(c => c.family === family)) family += ' 2';
            YS.registerFont(family, url);
            await YS.loadFont(family);
            d.customFonts = d.customFonts.filter(c => c.family !== family).concat({ id: rid(), family, url });
          } catch (e) { toast('Font nije prenesen: ' + (e.message || e)); }
        }
        dirty(); renderBrandView();
      }),
      roles,
      d.customFonts.length ? el('div', {}, el('h4', {}, 'Vlastiti fontovi'), customList) : null));

    /* --- Logotipi --- */
    const logos = el('div', { class: 'asset-grid' });
    d.logos.forEach((l, i) => {
      const tile = assetTile(l, { onDelete: () => { d.logos.splice(i, 1); dirty(); renderBrandView(); } });
      tile.append(el('button', { class: 'tile-bg', title: 'Tamna/svijetla podloga', onclick: e => { e.stopPropagation(); l.dark = !l.dark; dirty(); renderBrandView(); } }, '◐'));
      logos.append(tile);
    });
    main.append(section('Logotipi', 'Najbolje SVG ili PNG s prozirnom pozadinom. ◐ mijenja podlogu za pregled svijetlih logotipa.',
      fileButton('Prenesi logo', 'image/*,.svg', true, async files => {
        for (const f of files) {
          try { toast('Prenosim ' + f.name + '…'); d.logos.push({ id: rid(), name: f.name.replace(/\.[^.]+$/, ''), url: await Store.uploadBrandAsset(f) }); }
          catch (e) { toast('Logo nije prenesen: ' + (e.message || e)); }
        }
        dirty(); renderBrandView();
      }),
      d.logos.length ? logos : el('p', { class: 'muted' }, 'Još nema logotipa.')));

    /* --- Elementi --- */
    const els = el('div', { class: 'asset-grid' });
    d.elements.forEach((x, i) => els.append(assetTile(x, { onDelete: () => { d.elements.splice(i, 1); dirty(); renderBrandView(); } })));
    main.append(section('Elementi', 'Grafike, ikone, uzorci, ilustracije. Možeš ih prenijeti ovdje, ili u uređivaču odabrati objekte → Brend → "Spremi odabir kao element".',
      fileButton('Prenesi elemente', 'image/*,.svg', true, async files => {
        for (const f of files) {
          try { toast('Prenosim ' + f.name + '…'); d.elements.push({ id: rid(), type: 'image', name: f.name.replace(/\.[^.]+$/, ''), url: await Store.uploadBrandAsset(f) }); }
          catch (e) { toast('Element nije prenesen: ' + (e.message || e)); }
        }
        dirty(); renderBrandView();
      }),
      d.elements.length ? els : el('p', { class: 'muted' }, 'Još nema elemenata.')));
  }

  function section(title, hint, action, ...body) {
    return el('section', { class: 'brand-section' },
      el('div', { class: 'brand-section-head' }, el('div', {}, el('h2', {}, title), el('p', { class: 'muted tiny' }, hint)), action),
      ...body);
  }

  /* ---------------- panel u uređivaču ---------------- */
  function applyColor(hex) {
    const a = Editor.active();
    if (!a) return Editor.setBgColor(hex);
    const isLine = a.type === 'path' && !a.fill && a.stroke;
    Editor.setProp(isLine ? 'stroke' : 'fill', hex);
    Editor.refreshCtx();
  }

  function renderEditorPanel() {
    const box = $('#brand-panel'); if (!box || !B.loaded) return;
    box.innerHTML = '';
    const a = active();
    const sel = el('select', { class: 'brand-select' },
      ...B.list.map(b => el('option', { value: b.id, selected: b.id === a.id }, b.name)),
      ...B.shared.map(b => el('option', { value: b.id, selected: b.id === a.id }, b.name + ' (projekt)')));
    const isShared = B.shared.some(b => b.id === a.id);
    sel.addEventListener('change', () => { setActive(sel.value); renderEditorPanel(); renderBgSwatches(); Editor.refreshCtx(); });
    box.append(el('div', { class: 'brand-pick' }, sel,
      isShared ? null : el('button', { class: 'btn btn-ghost btn-sm', onclick: async () => { await Editor.save(); openBrand(active().id, 'editor'); } }, 'Uredi')));

    // palete
    box.append(el('h3', {}, 'Boje'));
    if (!a.data.palettes.length) box.append(el('p', { class: 'tiny muted' }, 'Brend nema paleta.'));
    a.data.palettes.forEach(p => {
      box.append(el('div', { class: 'tiny muted pal-label' }, p.name));
      box.append(el('div', { class: 'swatches' }, ...p.colors.map(c => el('button', { class: 'swatch', style: `background:${c}`, title: `${c} — klik: primijeni na odabrano (ili pozadinu)`, onclick: () => applyColor(c) }))));
    });

    // fontovi
    box.append(el('h3', {}, 'Fontovi'));
    ROLES.forEach(r => {
      const f = a.data.fonts[r.key];
      YS.loadFont(f.family);
      box.append(el('button', { class: 'font-sample', style: `font-family:'${f.family}';font-weight:${f.weight};font-size:${r.key === 'heading' ? 18 : r.key === 'subheading' ? 15 : 13}px`,
        title: 'Klik: dodaj tekst, ili primijeni na odabrani tekst',
        onclick: async () => {
          const t = Editor.active();
          await YS.loadFont(f.family);
          if (t && (t.type === 'textbox' || (t.type === 'activeSelection' && t.getObjects().every(o => o.type === 'textbox')))) {
            Editor.setProp('fontFamily', f.family, { history: false }); Editor.setProp('fontWeight', f.weight); Editor.refreshCtx();
          } else Editor.addText(r.key);
        } }, r.label, el('div', { class: 'tiny muted', style: 'font-family:Lato;font-weight:400;font-size:11px' }, `${f.family} · ${f.weight}`)));
    });

    // logotipi
    box.append(el('h3', {}, 'Logotipi'));
    const lg = el('div', { class: 'asset-grid small' });
    a.data.logos.forEach(l => lg.append(assetTile(l, { onClick: async () => { await Editor.addImage(l.url); if (window.Layout) Layout.markInserted(a, 'logo', l.id || l.url); }, title: 'Dodaj ' + (l.name || 'logo') })));
    box.append(a.data.logos.length ? lg : el('p', { class: 'tiny muted' }, 'Nema logotipa — dodaj ih u "Uredi".'));

    // elementi
    box.append(el('h3', {}, 'Elementi'));
    const eg = el('div', { class: 'asset-grid small' });
    a.data.elements.forEach(x => eg.append(assetTile(x, { title: 'Dodaj ' + (x.name || 'element'),
      onClick: async () => { await (x.type === 'fabric' ? Editor.insertSerialized(x.objects) : Editor.addImage(x.url)); if (window.Layout) Layout.markInserted(a, 'element', x.id); } })));
    if (a.data.elements.length) box.append(eg);
    if (!isShared) box.append(el('button', { class: 'btn btn-ghost btn-block', style: 'margin-top:8px', onclick: async () => {
      if (window.Vector) return Vector.saveToBrand();
      const cap = Editor.captureSelection();
      if (!cap) return toast('Najprije odaberi jedan ili više objekata na platnu.');
      const name = prompt('Naziv elementa:', 'Element ' + (a.data.elements.length + 1));
      if (name === null) return;
      a.data.elements.push({ id: rid(), type: 'fabric', name: name || 'Element', objects: cap.objects, thumb: cap.thumb });
      await saveNow(a);
      renderEditorPanel();
      toast('Spremljeno u brend "' + a.name + '".');
    } }, '+ Spremi odabir kao element'));
    box.append(el('p', { class: 'tiny muted' }, 'Klikni boju za odabrani objekt, font za novi tekst, logo ili element za dodavanje.'));
  }

  function renderBgSwatches() {
    const g = $('#bg-brand-swatches'); if (!g) return;
    g.innerHTML = '';
    colors().forEach(c => g.append(el('button', { class: 'swatch', style: `background:${c}`, title: c, onclick: () => Editor.setBgColor(c) })));
  }

  /* ---------------- povezivanje ---------------- */
  function bind() {
    $('#brand-back').addEventListener('click', closeBrand);
    $('#brand-name').addEventListener('input', e => { if (!B.editing) return; B.editing.name = e.target.value || 'Bez naziva'; markDirty(B.editing); });
    $('#brand-activate').addEventListener('click', () => { if (!B.editing) return; setActive(B.editing.id); renderBrandView(); toast('"' + B.editing.name + '" je sada aktivni brend.'); });
  }

  function rgbToCmyk(hex) {
    const c = new fabric.Color(hex).getSource(), r = c[0] / 255, g = c[1] / 255, b = c[2] / 255, k = 1 - Math.max(r, g, b);
    if (k >= 1) return [0, 0, 0, 100];
    return [(1 - r - k) / (1 - k), (1 - g - k) / (1 - k), (1 - b - k) / (1 - k), k].map(v => Math.round(v * 100));
  }
  /* spot podaci za boju: aktivni brend prvo, pa ostali */
  function spotFor(hex) {
    hex = (hex || '').toUpperCase();
    const list = [active(), ...B.list, ...(B.shared || [])].filter(Boolean);
    for (const b of list) { const sp = b.data && b.data.spots && b.data.spots[hex]; if (sp) return sp; }
    return null;
  }
  window.Brands = { saveNow, rgbToCmyk, spotFor, load, active, colors, font, customFontFamilies, setActive, renderHomeCards, renderEditorPanel, renderBgSwatches,
    openBrand, bind, flushAll, byId, get list() { return B.list; }, get shared() { return B.shared; } };
})();
