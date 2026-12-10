/* YS27 — Projekti (kampanje): dizajni, brief, brend, resursi, tim, kalendar, izvoz */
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

  const STATUSES = [
    { id: 'draft', label: 'Skica', color: '#A78BF9' },
    { id: 'review', label: 'Na pregledu', color: '#F7C95A' },
    { id: 'approved', label: 'Odobreno', color: '#46A758' },
    { id: 'published', label: 'Objavljeno', color: '#331B65' }
  ];
  const CHANNELS = ['Instagram', 'Facebook', 'LinkedIn', 'TikTok', 'YouTube', 'Web', 'E-mail', 'Tisak', 'Prezentacija', 'Ostalo'];
  const channelFor = sizeId => ({ 'ig-post': 'Instagram', 'ig-portrait': 'Instagram', 'ig-story': 'Instagram', 'fb-post': 'Facebook', 'fb-cover': 'Facebook',
    'fb-event': 'Facebook', 'li-post': 'LinkedIn', 'li-banner': 'LinkedIn', 'yt-thumb': 'YouTube', presentation: 'Prezentacija', a4: 'Tisak', poster: 'Tisak',
    flyer: 'Tisak', card: 'Tisak', certificate: 'Tisak', badge: 'Tisak' })[sizeId] || null;
  const statusOf = id => STATUSES.find(s => s.id === id) || STATUSES[0];
  const sizeName = (w, h) => { const s = YS.SIZES.find(x => x.w === w && x.h === h); return s ? s.name : `${w} × ${h}`; };
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseYmd = s => { if (!s) return null; const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parseYmd(s); if (!d) return null; d.setDate(d.getDate() + n); return ymd(d); };
  const hrDate = s => { const d = parseYmd(s); return d ? d.toLocaleDateString('hr-HR', { day: 'numeric', month: 'short' }) : ''; };
  const MONTHS = ['siječanj', 'veljača', 'ožujak', 'travanj', 'svibanj', 'lipanj', 'srpanj', 'kolovoz', 'rujan', 'listopad', 'studeni', 'prosinac'];

  const P = { list: [], current: null, designs: [], members: [], tab: 'designs', filter: 'all', cal: null, ctx: null, timer: null };

  function normalize(p) {
    p.data = p.data || {};
    const d = p.data;
    d.brief = Object.assign({ goal: '', message: '', audience: '', channels: [], start: '', end: '', hashtags: '', notes: '' }, d.brief || {});
    d.assets = d.assets || [];
    return p;
  }
  const me = () => (Store.mode === 'cloud' && Store.user ? Store.user.id : 'local');
  const isOwner = p => Store.mode !== 'cloud' || p.owner_id === me();
  const canManage = p => isOwner(p) || !!(Store.profile && Store.profile.is_admin);

  /* ================== popis projekata ================== */
  async function loadList() {
    try { P.list = (await Store.listProjects()).map(normalize); }
    catch (e) { console.error(e); P.list = []; toast('Projekti se nisu učitali: ' + (e.message || e)); }
  }

  async function renderList() {
    const g = $('#project-grid'); if (!g) return;
    await loadList();
    g.innerHTML = '';
    g.append(el('button', { class: 'project-card add', onclick: openWizard }, el('span', { class: 'plus' }, '+'), el('strong', {}, 'Nova kampanja'),
      el('span', { class: 'muted tiny' }, 'Prazna ili iz paketa kampanje')));
    P.list.forEach(p => {
      const b = p.data.brief;
      const brand = p.data.brandId && Brands.byId(p.data.brandId);
      const camp = (YS_TEMPLATES.CAMPAIGNS.find(c => c.id === p.data.campaign) || {});
      const strip = el('div', { class: 'brand-strip' }, ...((brand ? brand.data.palettes.flatMap(x => x.colors) : YS.MOSAIC_COLORS).slice(0, 8).map(c => el('span', { style: `background:${c}` }))));
      const card = el('div', { class: 'project-card' },
        el('div', { class: 'project-top' }, el('span', { class: 'project-icon' }, camp.icon || '🗂'),
          !isOwner(p) ? el('span', { class: 'badge shared' }, 'Dijeljeno sa mnom') : null),
        el('strong', { class: 'project-name' }, p.name),
        el('span', { class: 'muted tiny' }, [b.start && b.end ? `${hrDate(b.start)} – ${hrDate(b.end)}` : (b.start ? 'od ' + hrDate(b.start) : 'Bez datuma'),
          brand ? ' · ' + brand.name : ''].join('')),
        b.message ? el('span', { class: 'project-msg' }, b.message) : null,
        strip);
      card.addEventListener('click', () => openProject(p.id));
      g.append(card);
    });
  }

  /* ================== čarobnjak za novu kampanju ================== */
  function dialog(id, title, body, actions) {
    let d = document.getElementById(id);
    if (d) d.remove();
    d = el('dialog', { id, class: 'wide' }, el('div', { class: 'dialog-body' }, el('h3', {}, title), body, el('div', { class: 'dialog-actions' }, ...actions)));
    document.body.append(d);
    d.addEventListener('close', () => setTimeout(() => d.remove(), 50));
    d.showModal();
    return d;
  }

  function openWizard() {
    const today = ymd(new Date());
    const state = { pack: null };
    const name = el('input', { type: 'text', value: 'Nova kampanja' });
    const brandSel = el('select', {}, el('option', { value: '' }, '— bez brenda —'),
      ...Brands.list.map(b => el('option', { value: b.id, selected: b.id === Brands.active().id }, b.name)));
    const start = el('input', { type: 'date', value: today });
    const end = el('input', { type: 'date', value: addDays(today, 14) });
    const items = el('div', { class: 'wizard-items' });
    const packs = el('div', { class: 'pack-grid' });
    const renderItems = () => {
      items.innerHTML = '';
      if (state.pack) {
        items.append(el('p', { class: 'tiny muted' }, 'Dizajni koji će se stvoriti (odznači one koje ne trebaš):'));
        state.pack.items.forEach((it, i) => {
          const sz = YS.SIZES.find(s => s.id === it.size);
          items.append(el('label', { class: 'row check-row' }, el('input', { type: 'checkbox', checked: true, 'data-i': i }),
            el('span', {}, it.title), el('span', { class: 'muted tiny' }, `${sz ? sz.name : it.size} · ${it.channel} · ${it.day ? '+' + it.day + ' d' : 'dan 1'}`)));
        });
      } else {
        items.append(el('p', { class: 'tiny muted' }, 'Odaberi formate — za svaki se stvara prazan dizajn (možeš i preskočiti i dodavati poslije):'));
        const grid = el('div', { class: 'size-check-grid' });
        YS.SIZES.forEach(s => grid.append(el('label', { class: 'row check-row' }, el('input', { type: 'checkbox', 'data-size': s.id }),
          el('span', {}, s.name), el('span', { class: 'muted tiny' }, `${s.w}×${s.h}`))));
        items.append(grid);
      }
    };
    const packCard = (c) => {
      const b = el('button', { type: 'button', class: 'pack-card' + (state.pack === c ? ' sel' : '') },
        el('span', { class: 'project-icon' }, c ? c.icon : '🗂'), el('strong', {}, c ? c.name : 'Prazna kampanja'),
        el('span', { class: 'tiny muted' }, c ? c.desc : 'Sam biraš formate i dodaješ dizajne.'));
      b.addEventListener('click', () => {
        state.pack = c;
        packs.querySelectorAll('.pack-card').forEach(x => x.classList.remove('sel')); b.classList.add('sel');
        if (c && (name.value === 'Nova kampanja' || YS_TEMPLATES.CAMPAIGNS.some(x => x.name === name.value))) name.value = c.name;
        renderItems();
      });
      return b;
    };
    packs.append(packCard(null), ...YS_TEMPLATES.CAMPAIGNS.map(packCard));
    renderItems();
    const body = el('div', { class: 'wizard' },
      el('label', {}, 'Naziv kampanje', name),
      el('div', { class: 'tiny muted', style: 'font-weight:700;color:var(--ink)' }, 'Paket kampanje'), packs,
      el('div', { class: 'wizard-row' }, el('label', {}, 'Brend', brandSel), el('label', {}, 'Početak', start), el('label', {}, 'Kraj', end)),
      items);
    const create = el('button', { class: 'btn btn-primary', type: 'button' }, 'Stvori kampanju');
    const d = dialog('project-wizard', 'Nova kampanja', body, [el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => d.close() }, 'Odustani'), create]);
    create.addEventListener('click', async () => {
      create.disabled = true; create.textContent = 'Stvaram…';
      try {
        const chosen = state.pack
          ? [...items.querySelectorAll('input[data-i]')].filter(x => x.checked).map(x => state.pack.items[+x.dataset.i])
          : [...items.querySelectorAll('input[data-size]')].filter(x => x.checked).map(x => ({ tpl: null, size: x.dataset.size, title: YS.SIZES.find(s => s.id === x.dataset.size).name, channel: null, day: null }));
        const p = await createProject({ name: name.value.trim() || 'Nova kampanja', pack: state.pack, brandId: brandSel.value || null, start: start.value, end: end.value, items: chosen });
        d.close();
        openProject(p.id);
      } catch (e) {
        console.error(e); toast('Kampanja nije stvorena: ' + (e.message || e));
        create.disabled = false; create.textContent = 'Stvori kampanju';
      }
    });
  }

  async function designFromItem(it, project, start) {
    const size = it.w ? { w: it.w, h: it.h, name: it.title } : (YS.SIZES.find(s => s.id === it.size) || { w: 1080, h: 1080, name: it.size });
    let pages = [{ version: fabric.version, objects: [], background: '#ffffff' }];
    const tpl = it.tpl && YS_TEMPLATES.TEMPLATES.find(t => t.id === it.tpl);
    if (tpl) {
      pages = [];
      for (const pg of tpl.pages) pages.push(await Editor.templatePageToJSON(pg, tpl.w, tpl.h, size.w, size.h));
    }
    let thumbnail = null;
    try { thumbnail = await Editor.renderPage(pages[0], size.w, size.h, { scale: Math.min(1, 480 / Math.max(size.w, size.h)), format: 'jpeg', quality: 0.8 }); } catch (e) { /* ok */ }
    return Store.saveDesign({ id: Store.newId(), title: it.title || size.name, width: size.w, height: size.h, pages, thumbnail,
      project_id: project.id, status: 'draft', channel: it.channel || null, publish_at: start && it.day != null ? addDays(start, it.day) : null });
  }

  async function createProject({ name, pack, brandId, start, end, items }) {
    const brief = Object.assign({ goal: '', message: '', audience: '', channels: [], hashtags: '', notes: '' }, pack ? JSON.parse(JSON.stringify(pack.brief)) : {}, { start, end });
    const p = normalize(await Store.saveProject({ name, data: { brief, brandId, assets: [], campaign: pack ? pack.id : null } }));
    for (let i = 0; i < items.length; i++) {
      toast(`Stvaram dizajne ${i + 1}/${items.length}…`);
      await designFromItem(items[i], p, start);
    }
    return p;
  }

  /* ================== stranica projekta ================== */
  async function openProject(id, tab) {
    try {
      P.current = normalize(await Store.getProject(id));
    } catch (e) { toast('Projekt se nije otvorio: ' + (e.message || e)); return; }
    P.tab = tab || P.tab || 'designs';
    P.filter = 'all';
    const s = parseYmd(P.current.data.brief.start) || new Date();
    P.cal = new Date(s.getFullYear(), s.getMonth(), 1);
    YSApp.show('project');
    history.replaceState(null, '', '#/p/' + id);
    await refresh();
  }

  async function refresh() {
    try { P.designs = await Store.listDesigns(P.current.id); } catch (e) { P.designs = []; toast('Dizajni se nisu učitali: ' + e.message); }
    try { P.members = await Store.listMembers(P.current.id); } catch (e) { P.members = []; }
    render();
  }

  function markDirty() {
    $('#project-status').textContent = 'Nespremljeno';
    clearTimeout(P.timer);
    P.timer = setTimeout(saveNow, 700);
  }
  async function saveNow() {
    clearTimeout(P.timer);
    if (!P.current) return;
    $('#project-status').textContent = 'Spremanje…';
    try { const r = await Store.saveProject(P.current); P.current.updated_at = r.updated_at; $('#project-status').textContent = 'Spremljeno ✓'; }
    catch (e) { $('#project-status').textContent = 'Greška pri spremanju'; toast('Projekt nije spremljen: ' + (e.message || e)); }
  }

  function render() {
    const p = P.current; if (!p) return;
    $('#project-name').value = p.name;
    $('#project-delete').classList.toggle('hidden', !canManage(p));
    document.querySelectorAll('.ptab').forEach(b => b.classList.toggle('active', b.dataset.ptab === P.tab));
    const main = $('#project-main'); main.innerHTML = '';
    ({ designs: renderDesigns, calendar: renderCalendar, brief: renderBrief, assets: renderAssets, team: renderTeam })[P.tab](main);
  }

  /* ---------- Dizajni ---------- */
  function renderDesigns(main) {
    const counts = Object.fromEntries(STATUSES.map(s => [s.id, P.designs.filter(d => (d.status || 'draft') === s.id).length]));
    const chips = el('div', { class: 'status-filter' },
      el('button', { class: 'chip' + (P.filter === 'all' ? ' on' : ''), onclick: () => { P.filter = 'all'; render(); } }, `Svi (${P.designs.length})`),
      ...STATUSES.map(s => el('button', { class: 'chip' + (P.filter === s.id ? ' on' : ''), onclick: () => { P.filter = s.id; render(); } },
        el('span', { class: 'dot', style: `background:${s.color}` }), `${s.label} (${counts[s.id]})`)));
    const progress = P.designs.length ? Math.round(100 * P.designs.filter(d => ['approved', 'published'].includes(d.status)).length / P.designs.length) : 0;
    main.append(el('div', { class: 'project-bar' }, chips,
      el('div', { class: 'progress', title: 'Odobreno ili objavljeno' }, el('div', { style: `width:${progress}%` }), el('span', {}, `${progress}% spremno`))));

    const grid = el('div', { class: 'design-grid project-designs' });
    grid.append(el('button', { class: 'project-card add small', onclick: openNewDesign }, el('span', { class: 'plus' }, '+'), el('strong', {}, 'Novi dizajn')));
    const list = P.designs.filter(d => P.filter === 'all' || (d.status || 'draft') === P.filter)
      .sort((a, b) => (a.publish_at || '9999').localeCompare(b.publish_at || '9999') || (a.title || '').localeCompare(b.title || ''));
    list.forEach(d => grid.append(designCard(d)));
    main.append(grid);
    if (!P.designs.length) main.append(el('p', { class: 'muted' }, 'Kampanja još nema dizajna. Dodaj prvi!'));
  }

  function designCard(d) {
    const st = statusOf(d.status);
    const statusSel = el('select', { class: 'status-select', style: `border-left:6px solid ${st.color}` },
      ...STATUSES.map(s => el('option', { value: s.id, selected: s.id === st.id }, s.label)));
    statusSel.addEventListener('click', e => e.stopPropagation());
    statusSel.addEventListener('change', () => patch(d, { status: statusSel.value }, true));
    const chSel = el('select', {}, el('option', { value: '' }, 'Kanal…'), ...CHANNELS.map(c => el('option', { value: c, selected: c === d.channel }, c)));
    chSel.addEventListener('click', e => e.stopPropagation());
    chSel.addEventListener('change', () => patch(d, { channel: chSel.value || null }));
    const date = el('input', { type: 'date', value: d.publish_at ? d.publish_at.slice(0, 10) : '', title: 'Datum objave' });
    date.addEventListener('click', e => e.stopPropagation());
    date.addEventListener('change', () => patch(d, { publish_at: date.value || null }));
    const card = el('div', { class: 'design-card pd-card' },
      el('div', { class: 'thumb' }, d.thumbnail ? el('img', { src: d.thumbnail, alt: '' }) : null),
      el('div', { class: 'meta' }, el('strong', {}, d.title || 'Bez naslova'), el('span', {}, sizeName(d.width, d.height))),
      el('div', { class: 'pd-fields' }, statusSel, el('div', { class: 'pd-row' }, chSel, date)),
      el('div', { class: 'card-actions' },
        el('button', { onclick: e => { e.stopPropagation(); openVersions(d); }, title: 'Napravi iste dizajne u drugim formatima' }, 'Verzije'),
        el('button', { onclick: async e => { e.stopPropagation(); await Store.duplicateDesign(d.id); toast('Kopija napravljena.'); refresh(); } }, 'Kopiraj'),
        el('button', { onclick: e => { e.stopPropagation(); openMoveCopy(d, refresh); }, title: 'Premjesti ili kopiraj u drugi projekt' }, 'Premjesti'),
        el('button', { onclick: async e => {
          e.stopPropagation();
          if (!confirm(`Obrisati "${d.title}"? Ovo se ne može poništiti.`)) return;
          try { await Store.deleteDesign(d.id); toast('Dizajn obrisan.'); refresh(); } catch (err) { toast('Brisanje nije uspjelo: ' + err.message); }
        } }, 'Obriši')));
    card.addEventListener('click', () => openDesign(d.id));
    return card;
  }

  async function patch(d, fields, rerender) {
    try { await Store.patchDesign(d.id, fields); Object.assign(d, fields); if (rerender) render(); }
    catch (e) { toast('Promjena nije spremljena: ' + (e.message || e)); }
  }

  /* novi dizajn u projektu: prazan format ili predložak */
  function openNewDesign() {
    const sizes = el('div', { class: 'size-list' }, ...YS.SIZES.map(s => el('button', { type: 'button', onclick: () => go({ tpl: null, size: s.id, title: s.name, channel: null, day: null }) }, s.name, el('span', {}, `${s.w} × ${s.h} px`))));
    const tpls = el('div', { class: 'template-grid small' });
    YS_TEMPLATES.TEMPLATES.forEach(t => tpls.append(Editor.templateCard(t, () => {
      const size = YS.SIZES.find(s => s.w === t.w && s.h === t.h);
      go({ tpl: t.id, size: size ? size.id : null, title: t.name, w: t.w, h: t.h, channel: null, day: null });
    })));
    const d = dialog('project-new-design', 'Novi dizajn u kampanji', el('div', { class: 'wizard' },
      el('strong', {}, 'Prazan format'), sizes, el('strong', {}, 'Iz predloška'), tpls), [el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => d.close() }, 'Odustani')]);
    async function go(it) {
      d.close();
      toast('Stvaram dizajn…');
      const rec = await designFromItem(it, P.current, null);
      openDesign(rec.id);
    }
  }

  /* Premjesti / kopiraj dizajn u drugi projekt (ili u osobne dizajne) */
  async function openMoveCopy(d, onDone) {
    let projects = [];
    try { projects = await Store.listProjects(); } catch (e) { toast('Ne mogu učitati projekte: ' + e.message); return; }
    const mine = !d.user_id || !Store.user || d.user_id === Store.user.id;
    const here = d.project_id || null;
    const opts = [{ id: null, name: 'Osobni dizajni (bez projekta)' }, ...projects.map(p => ({ id: p.id, name: p.name }))];
    const list = el('div', { class: 'move-list' }, ...opts.map(o => el('label', { class: 'row check-row' + (o.id === here ? ' current' : '') },
      el('input', { type: 'radio', name: 'move-target', value: o.id || '', disabled: o.id === here }),
      el('span', {}, o.name), o.id === here ? el('span', { class: 'muted tiny' }, 'trenutno ovdje') : null)));
    const first = list.querySelector('input:not([disabled])'); if (first) first.checked = true;
    const target = () => { const r = list.querySelector('input:checked'); return r ? (r.value || null) : undefined; };
    const run = async move => {
      const t = target();
      if (t === undefined) return toast('Odaberi odredište.');
      if (move && t === null && !mine) return toast('Tuđi dizajn ne možeš premjestiti u svoje osobne — kopiraj ga.');
      try {
        if (move) await Store.patchDesign(d.id, { project_id: t });
        else {
          const full = await Store.getDesign(d.id);
          await Store.saveDesign({ ...full, id: Store.newId(), project_id: t, publish_at: null, title: full.title + (t === here ? ' (kopija)' : '') });
        }
        const name = opts.find(o => o.id === t).name;
        toast((move ? 'Premješteno u: ' : 'Kopirano u: ') + name);
        dlg.close(); onDone && onDone();
      } catch (e) { toast((move ? 'Premještanje' : 'Kopiranje') + ' nije uspjelo: ' + (e.message || e)); }
    };
    const dlg = dialog('design-move', `Premjesti ili kopiraj: ${d.title || 'Bez naslova'}`, el('div', { class: 'wizard' },
      el('p', { class: 'tiny muted' }, 'Premještanje seli dizajn; kopiranje ostavlja original i stvara kopiju u odabranom projektu.'), list),
      [el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => dlg.close() }, 'Odustani'),
       el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => run(false) }, 'Kopiraj ovamo'),
       el('button', { class: 'btn btn-primary', type: 'button', onclick: () => run(true) }, 'Premjesti')]);
  }

  /* "Verzije": isti dizajn u drugim formatima */
  function openVersions(d) {
    const grid = el('div', { class: 'size-check-grid' }, ...YS.SIZES.filter(s => !(s.w === d.width && s.h === d.height)).map(s =>
      el('label', { class: 'row check-row' }, el('input', { type: 'checkbox', 'data-size': s.id }), el('span', {}, s.name), el('span', { class: 'muted tiny' }, `${s.w}×${s.h}`))));
    const go = el('button', { class: 'btn btn-primary', type: 'button' }, 'Napravi verzije');
    const dlg = dialog('project-versions', `Verzije: ${d.title}`, el('div', { class: 'wizard' },
      el('p', { class: 'tiny muted' }, 'Sadržaj se prilagodi i centrira u svakom novom formatu; pozadina se proširi. Nakon toga otvori verziju i dotjeraj raspored.'), grid),
      [el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => dlg.close() }, 'Odustani'), go]);
    go.addEventListener('click', async () => {
      const ids = [...grid.querySelectorAll('input:checked')].map(x => x.dataset.size);
      if (!ids.length) return toast('Odaberi barem jedan format.');
      go.disabled = true; go.textContent = 'Stvaram…';
      try {
        const full = await Store.getDesign(d.id);
        for (let i = 0; i < ids.length; i++) {
          const s = YS.SIZES.find(x => x.id === ids[i]);
          toast(`Verzija ${i + 1}/${ids.length}: ${s.name}`);
          const pages = full.pages.map(pg => Editor.scaleJSON(pg, full.width, full.height, s.w, s.h, true));
          let thumbnail = null;
          try { thumbnail = await Editor.renderPage(pages[0], s.w, s.h, { scale: Math.min(1, 480 / Math.max(s.w, s.h)), format: 'jpeg', quality: 0.8 }); } catch (e) { /* ok */ }
          await Store.saveDesign({ id: Store.newId(), title: `${full.title} · ${s.name}`, width: s.w, height: s.h, pages, thumbnail,
            project_id: P.current.id, status: 'draft', channel: channelFor(s.id) || full.channel, publish_at: full.publish_at });
        }
        dlg.close(); toast(`Napravljeno verzija: ${ids.length}.`); refresh();
      } catch (e) { console.error(e); toast('Verzije nisu napravljene: ' + (e.message || e)); go.disabled = false; go.textContent = 'Napravi verzije'; }
    });
  }

  /* ---------- Kalendar ---------- */
  function renderCalendar(main) {
    const b = P.current.data.brief;
    const m = P.cal, y = m.getFullYear(), mo = m.getMonth();
    const head = el('div', { class: 'cal-head' },
      el('button', { class: 'btn btn-ghost btn-sm', onclick: () => { P.cal = new Date(y, mo - 1, 1); render(); } }, '‹'),
      el('h2', {}, `${MONTHS[mo]} ${y}`),
      el('button', { class: 'btn btn-ghost btn-sm', onclick: () => { P.cal = new Date(y, mo + 1, 1); render(); } }, '›'),
      el('button', { class: 'btn btn-ghost btn-sm', onclick: () => { const t = new Date(); P.cal = new Date(t.getFullYear(), t.getMonth(), 1); render(); } }, 'Danas'),
      el('span', { class: 'muted tiny' }, 'Povuci dizajn na drugi dan za promjenu datuma objave.'));
    const grid = el('div', { class: 'cal-grid' }, ...['Pon', 'Uto', 'Sri', 'Čet', 'Pet', 'Sub', 'Ned'].map(d => el('div', { class: 'cal-dow' }, d)));
    const first = new Date(y, mo, 1);
    const offset = (first.getDay() + 6) % 7;
    const days = new Date(y, mo + 1, 0).getDate();
    const today = ymd(new Date());
    const cells = Math.ceil((offset + days) / 7) * 7;
    for (let i = 0; i < cells; i++) {
      const date = new Date(y, mo, i - offset + 1);
      const key = ymd(date);
      const inCampaign = b.start && b.end && key >= b.start && key <= b.end;
      const cell = el('div', { class: 'cal-cell' + (date.getMonth() !== mo ? ' other' : '') + (key === today ? ' today' : '') + (inCampaign ? ' campaign' : ''), 'data-date': key },
        el('span', { class: 'cal-num' }, String(date.getDate())));
      P.designs.filter(d => d.publish_at && d.publish_at.slice(0, 10) === key).forEach(d => cell.append(calChip(d)));
      dropTarget(cell, key);
      grid.append(cell);
    }
    const unscheduled = el('div', { class: 'cal-unscheduled' }, el('h3', {}, 'Bez datuma objave'));
    const none = P.designs.filter(d => !d.publish_at);
    none.forEach(d => unscheduled.append(calChip(d)));
    if (!none.length) unscheduled.append(el('p', { class: 'tiny muted' }, 'Svi dizajni imaju datum. 🎉'));
    dropTarget(unscheduled, null);
    main.append(head, grid, unscheduled);
  }
  function calChip(d) {
    const st = statusOf(d.status);
    const c = el('div', { class: 'cal-chip', draggable: 'true', style: `border-left-color:${st.color}`, title: `${d.title} · ${st.label}${d.channel ? ' · ' + d.channel : ''}` },
      d.thumbnail ? el('img', { src: d.thumbnail, alt: '' }) : null, el('span', {}, d.title));
    c.addEventListener('dragstart', e => e.dataTransfer.setData('text/ys-design', d.id));
    c.addEventListener('click', () => openDesign(d.id));
    return c;
  }
  function dropTarget(node, date) {
    node.addEventListener('dragover', e => { e.preventDefault(); node.classList.add('drop'); });
    node.addEventListener('dragleave', () => node.classList.remove('drop'));
    node.addEventListener('drop', async e => {
      e.preventDefault(); node.classList.remove('drop');
      const id = e.dataTransfer.getData('text/ys-design');
      const d = P.designs.find(x => x.id === id); if (!d) return;
      await patch(d, { publish_at: date }, true);
    });
  }

  /* ---------- Brief ---------- */
  function renderBrief(main) {
    const p = P.current, b = p.data.brief;
    const field = (label, key, type = 'text', ph = '') => {
      const inp = type === 'area' ? el('textarea', { rows: 4, placeholder: ph }) : el('input', { type, placeholder: ph });
      inp.value = b[key] || '';
      inp.addEventListener('input', () => { b[key] = inp.value; markDirty(); });
      return el('label', {}, label, inp);
    };
    const channels = el('div', { class: 'chips' }, ...CHANNELS.map(c => {
      const on = b.channels.includes(c);
      return el('button', { type: 'button', class: 'chip' + (on ? ' on' : ''), onclick: () => {
        b.channels = on ? b.channels.filter(x => x !== c) : [...b.channels, c]; markDirty(); render();
      } }, c);
    }));
    const brandSel = el('select', {}, el('option', { value: '' }, '— bez brenda —'),
      ...[...Brands.list, ...Brands.shared].map(x => el('option', { value: x.id, selected: x.id === p.data.brandId }, x.name)));
    brandSel.addEventListener('change', () => { p.data.brandId = brandSel.value || null; markDirty(); });
    main.append(el('section', { class: 'brand-section brief' },
      el('div', { class: 'brief-grid' },
        field('Cilj kampanje', 'goal', 'text', 'npr. 300 prijava do kraja mjeseca'),
        field('Ključna poruka', 'message', 'text', 'Jedna rečenica koju publika treba zapamtiti'),
        field('Ciljana publika', 'audience', 'text', 'npr. studenti 18–30, Zagreb'),
        field('Hashtagovi', 'hashtags', 'text', '#YS27 #AIESEC'),
        field('Početak', 'start', 'date'), field('Kraj', 'end', 'date'),
        el('label', {}, 'Brend kampanje', brandSel, el('span', { class: 'tiny muted', style: 'font-weight:400' }, 'Otvara se automatski u uređivaču za dizajne ove kampanje.'))),
      el('label', {}, 'Kanali'), channels,
      field('Bilješke', 'notes', 'area', 'Rokovi, odgovorne osobe, linkovi, upute za tim…')));
  }

  /* ---------- Resursi ---------- */
  function assetUploader(label) {
    const inp = el('input', { type: 'file', accept: 'image/*,.svg', hidden: true });
    inp.multiple = true;
    inp.addEventListener('change', async () => {
      const files = [...inp.files]; inp.value = '';
      for (const f of files) {
        try { toast('Prenosim ' + f.name + '…'); P.current.data.assets.push({ id: Store.newId(), name: f.name.replace(/\.[^.]+$/, ''), url: await Store.uploadBrandAsset(f) }); }
        catch (e) { toast('Prijenos nije uspio: ' + (e.message || e)); }
      }
      await saveNow();
      if (!$('#view-project').classList.contains('hidden')) render();
      renderEditorAssets();
    });
    return el('label', { class: 'btn btn-ghost btn-sm' }, label, inp);
  }
  function renderAssets(main) {
    const p = P.current;
    const grid = el('div', { class: 'asset-grid' });
    p.data.assets.forEach((a, i) => {
      const t = el('div', { class: 'asset-tile', title: a.name }, el('img', { src: a.url, alt: a.name, loading: 'lazy' }),
        el('button', { class: 'tile-x', title: 'Ukloni', onclick: () => { p.data.assets.splice(i, 1); markDirty(); render(); } }, '✕'));
      grid.append(t);
    });
    main.append(el('section', { class: 'brand-section' },
      el('div', { class: 'brand-section-head' }, el('div', {}, el('h2', {}, 'Zajednički resursi'),
        el('p', { class: 'muted tiny' }, 'Fotografije, grafike i logotipi partnera za ovu kampanju. Dostupni su svim dizajnima kampanje u uređivaču (Prijenosi → Resursi kampanje) i cijelom timu.')),
        assetUploader('Prenesi resurse')),
      p.data.assets.length ? grid : el('p', { class: 'muted' }, 'Još nema resursa.')));
  }

  /* ---------- Tim ---------- */
  async function renderTeam(main) {
    const p = P.current;
    const sec = el('section', { class: 'brand-section' }, el('div', { class: 'brand-section-head' },
      el('div', {}, el('h2', {}, 'Tim'), el('p', { class: 'muted tiny' }, 'Pozvani članovi vide i uređuju dizajne, brief i resurse ove kampanje. Pozivaš ih po korisničkom imenu iz YS27.'))));
    main.append(sec);
    if (Store.mode !== 'cloud') {
      sec.append(el('p', { class: 'muted' }, 'Za rad u timu prijavi se s računom — u lokalnom načinu projekti postoje samo u ovom pregledniku.'));
      return;
    }
    const manage = canManage(p);
    const ownerName = (await Store.usernames([p.owner_id]))[p.owner_id] || 'vlasnik';
    const list = el('div', { class: 'member-list' },
      el('div', { class: 'member' }, el('span', { class: 'avatar' }, '★'),
        el('strong', {}, '@' + ownerName + (p.owner_id === me() ? ' (ti)' : '')), el('span', { class: 'badge' }, 'Vlasnik')));
    P.members.forEach(m => {
      const self = m.user_id === me();
      list.append(el('div', { class: 'member' }, el('span', { class: 'avatar' }, (m.username || '?')[0].toUpperCase()),
        el('strong', {}, '@' + m.username + (self ? ' (ti)' : '')), el('span', { class: 'badge muted-badge' }, 'Urednik'),
        manage || self ? el('button', { class: 'btn btn-ghost btn-sm', onclick: async () => {
          if (!confirm(self ? 'Napustiti ovaj projekt?' : `Ukloniti @${m.username} iz projekta?`)) return;
          try { await Store.removeMember(p.id, m.user_id); if (self && !manage) { YSApp.goHome('projects'); return; } refresh(); }
          catch (e) { toast('Nije uspjelo: ' + e.message); }
        } }, self ? 'Napusti' : 'Ukloni') : null));
    });
    sec.append(list);
    if (manage) {
      const uname = el('input', { type: 'text', placeholder: 'korisničko ime, npr. ana.horvat', autocapitalize: 'none', spellcheck: 'false' });
      const invite = async () => {
        const v = Store.cleanUsername(uname.value.replace(/^@/, ''));
        if (v.length < 3) return toast('Upiši korisničko ime.');
        if (Store.profile && v === Store.profile.username) return toast('To si ti. 🙂');
        try { await Store.addMember(p.id, v); uname.value = ''; toast(`@${v} dodan u tim.`); refresh(); }
        catch (e) { toast(/duplicate/i.test(e.message) ? 'Već je u timu.' : e.message); }
      };
      uname.addEventListener('keydown', e => { if (e.key === 'Enter') invite(); });
      sec.append(el('div', { class: 'hex-row' }, uname, el('button', { class: 'btn btn-primary btn-sm', onclick: invite }, 'Pozovi')),
        el('p', { class: 'tiny muted' }, 'Osoba se prvo mora registrirati na YS27 (Registracija → korisničko ime i lozinka). Nakon poziva kampanja joj se pojavi pod Projekti.'));
    }
  }

  /* ================== izvoz cijele kampanje ================== */
  function openExport() {
    const fmt = el('select', {}, el('option', { value: 'png' }, 'PNG (svaka stranica posebno)'), el('option', { value: 'pdf' }, 'PDF (jedan po dizajnu)'), el('option', { value: 'jpg' }, 'JPG'));
    const which = el('select', {}, el('option', { value: 'all' }, 'Svi dizajni'), el('option', { value: 'ready' }, 'Samo odobreni i objavljeni'));
    const scale = el('select', {}, el('option', { value: '1' }, '1×'), el('option', { value: '2', selected: true }, '2× (oštrije)'));
    const go = el('button', { class: 'btn btn-primary', type: 'button' }, 'Preuzmi ZIP');
    const d = dialog('project-export', 'Preuzmi kampanju', el('div', { class: 'wizard' },
      el('label', {}, 'Format', fmt), el('label', {}, 'Dizajni', which), el('label', {}, 'Kvaliteta', scale),
      el('p', { class: 'tiny muted' }, 'ZIP sadrži mape po kanalu i datoteku plan-objava.csv s datumima, kanalima i statusima.')),
      [el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => d.close() }, 'Odustani'), go]);
    go.addEventListener('click', async () => {
      go.disabled = true;
      try { await exportZip(fmt.value, which.value, parseFloat(scale.value), n => { go.textContent = n; }); d.close(); }
      catch (e) { console.error(e); toast('Izvoz nije uspio: ' + (e.message || e)); go.disabled = false; go.textContent = 'Preuzmi ZIP'; }
    });
  }

  const slug = s => (s || 'dizajn').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .replace(/[^\w-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'dizajn';

  async function exportZip(fmt, which, scale, progress) {
    const list = P.designs.filter(d => which === 'all' || ['approved', 'published'].includes(d.status));
    if (!list.length) throw new Error('nema dizajna za izvoz');
    const zip = new JSZip();
    const root = zip.folder(slug(P.current.name));
    const rows = [['naziv', 'format', 'kanal', 'datum objave', 'status', 'datoteka']];
    const used = new Set();
    for (let i = 0; i < list.length; i++) {
      progress(`Pripremam ${i + 1}/${list.length}…`);
      const d = await Store.getDesign(list[i].id);
      const folder = root.folder(slug(d.channel || 'ostalo'));
      let base = slug(`${d.publish_at ? d.publish_at.slice(0, 10) + '-' : ''}${d.title}`);
      while (used.has(folder.root + base)) base += '-2';
      used.add(folder.root + base);
      const s = Math.min(scale, 6000 / Math.max(d.width, d.height));
      let file;
      if (fmt === 'pdf') {
        const { jsPDF } = window.jspdf;
        const pdf = new jsPDF({ orientation: d.width > d.height ? 'landscape' : 'portrait', unit: 'px', format: [d.width, d.height], hotfixes: ['px_scaling'], compress: true });
        for (let k = 0; k < d.pages.length; k++) {
          const url = await Editor.renderPage(d.pages[k], d.width, d.height, { scale: Math.min(s, 1.5), format: 'jpeg', quality: 0.92 });
          if (k) pdf.addPage([d.width, d.height], d.width > d.height ? 'landscape' : 'portrait');
          pdf.addImage(url, 'JPEG', 0, 0, d.width, d.height, undefined, 'FAST');
        }
        file = base + '.pdf';
        folder.file(file, pdf.output('blob'));
      } else {
        for (let k = 0; k < d.pages.length; k++) {
          const url = await Editor.renderPage(d.pages[k], d.width, d.height, { scale: s, format: fmt === 'jpg' ? 'jpeg' : 'png', quality: 0.92 });
          const name = d.pages.length > 1 ? `${base}-${k + 1}.${fmt}` : `${base}.${fmt}`;
          folder.file(name, url.split(',')[1], { base64: true });
          file = file ? file + '; ' + name : name;
        }
      }
      rows.push([d.title, `${d.width}x${d.height}`, d.channel || '', d.publish_at ? d.publish_at.slice(0, 10) : '', statusOf(d.status).label, `${slug(d.channel || 'ostalo')}/${file}`]);
    }
    root.file('plan-objava.csv', '﻿' + rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\r\n'));
    progress('Pakiram ZIP…');
    const blob = await zip.generateAsync({ type: 'blob' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = slug(P.current.name) + '.zip';
    document.body.append(a); a.click(); a.remove();
    toast(`Preuzeto: ${list.length} dizajna.`);
  }

  /* ================== uređivač ================== */
  async function openDesign(id) {
    try {
      const d = await Store.getDesign(id);
      await setContext(d.project_id);
      await YSApp.openDesign(d);
    } catch (e) { toast('Dizajn se nije otvorio: ' + (e.message || e)); }
  }

  /* Uređivač zna kojoj kampanji pripada dizajn (za brend i resurse) */
  async function setContext(projectId) {
    P.ctx = projectId || null;
    if (!projectId) return;
    if (!P.current || P.current.id !== projectId) {
      try { P.current = normalize(await Store.getProject(projectId)); } catch (e) { P.ctx = null; return; }
    }
    const bid = P.current.data.brandId;
    if (bid && Brands.byId(bid)) Brands.setActive(bid);
  }

  /* Povratak iz uređivača: ako je dizajn iz kampanje, vrati se u kampanju */
  function handleEditorExit() {
    if (!P.ctx) return false;
    const id = P.ctx; P.ctx = null;
    openProject(id, P.tab);
    return true;
  }

  function renderEditorAssets() {
    const box = $('#project-assets'); if (!box) return;
    box.innerHTML = '';
    const d = Editor.design;
    if (!d || !d.project_id || !P.current || P.current.id !== d.project_id) return;
    box.append(el('h3', {}, 'Resursi kampanje'), el('p', { class: 'tiny muted' }, P.current.name));
    const g = el('div', { class: 'upload-grid' });
    P.current.data.assets.forEach(a => {
      const img = el('img', { src: a.url, alt: a.name, title: a.name, loading: 'lazy', draggable: 'true' });
      img.crossOrigin = 'anonymous';
      img.addEventListener('click', () => Editor.addImage(a.url));
      img.addEventListener('dragstart', e => e.dataTransfer.setData('text/ys-img', a.url));
      g.append(img);
    });
    if (P.current.data.assets.length) box.append(g);
    box.append(assetUploader('+ Dodaj u resurse kampanje'));
    box.append(el('h3', {}, 'Moji prijenosi'));
  }

  /* ================== povezivanje ================== */
  function bind() {
    $('#project-back').addEventListener('click', async () => { await saveNow(); YSApp.goHome('projects'); });
    $('#project-name').addEventListener('input', e => { if (!P.current) return; P.current.name = e.target.value || 'Bez naziva'; markDirty(); });
    document.querySelectorAll('.ptab').forEach(b => b.addEventListener('click', () => { P.tab = b.dataset.ptab; render(); }));
    $('#project-export').addEventListener('click', openExport);
    $('#project-delete').addEventListener('click', async () => {
      if (!confirm(`Obrisati kampanju "${P.current.name}" i sve njezine dizajne (${P.designs.length})? Ovo se ne može poništiti.`)) return;
      try { await Store.deleteProject(P.current.id); P.current = null; toast('Kampanja obrisana.'); YSApp.goHome('projects'); }
      catch (e) { toast('Brisanje nije uspjelo: ' + e.message); }
    });
  }

  window.Projects = { openMoveCopy, bind, renderList, openProject, openDesign, setContext, handleEditorExit, renderEditorAssets, STATUSES };
})();
