/* YS27 — prijava, početni zaslon, usmjeravanje */
(function () {
  const $ = s => document.querySelector(s);
  const toast = msg => { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2600); };
  const GUEST_KEY = 'ys27-guest';
  const ls = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } },
               set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { /* ok */ } } };

  function show(view) {
    ['auth', 'home', 'editor', 'brand', 'project'].forEach(v => $('#view-' + v).classList.toggle('hidden', v !== view));
    window.scrollTo(0, 0);
  }

  /* ---------------- prijava ---------------- */
  let authMode = 'login';
  function setupAuth() {
    YS.fillMosaicEl($('#auth-mosaic'), 35, 27);
    document.querySelectorAll('[data-auth-tab]').forEach(b => b.addEventListener('click', () => {
      authMode = b.dataset.authTab;
      document.querySelectorAll('[data-auth-tab]').forEach(x => x.classList.toggle('active', x === b));
      $('#auth-submit').textContent = authMode === 'login' ? 'Prijavi se' : 'Stvori račun';
      $('#auth-pass').autocomplete = authMode === 'login' ? 'current-password' : 'new-password';
      msg('');
    }));
    if (!Store.cloudConfigured) {
      $('#cloud-note').textContent = 'Prijava u oblak još nije postavljena (vidi README → Supabase). Do tada se dizajni spremaju u ovom pregledniku.';
    } else {
      $('#cloud-note').textContent = 'Bez računa dizajni ostaju samo u ovom pregledniku.';
    }
    $('#auth-form').addEventListener('submit', async e => {
      e.preventDefault();
      if (!Store.cloudConfigured) return msg('Prijava još nije povezana. Upiši Supabase podatke u js/config.js.');
      const email = $('#auth-email').value.trim(), pass = $('#auth-pass').value;
      $('#auth-submit').disabled = true;
      try {
        if (authMode === 'login') {
          await Store.signIn(email, pass);
          ls.set(GUEST_KEY, null); enter();
        } else {
          const r = await Store.signUp(email, pass);
          if (r.session) { ls.set(GUEST_KEY, null); enter(); }
          else msg('Račun je stvoren! Provjeri e-mail i potvrdi adresu, zatim se prijavi.', true);
        }
      } catch (err) {
        msg(translateErr(err));
      } finally { $('#auth-submit').disabled = false; }
    });
    $('#btn-guest').addEventListener('click', () => { Store.useLocal(); ls.set(GUEST_KEY, '1'); enter(); });
  }
  function msg(t, ok) { const m = $('#auth-msg'); m.textContent = t; m.classList.toggle('ok', !!ok); }
  function translateErr(e) {
    const m = (e && e.message) || String(e);
    if (/Invalid login/i.test(m)) return 'Pogrešan e-mail ili lozinka.';
    if (/Email not confirmed/i.test(m)) return 'E-mail još nije potvrđen — provjeri sandučić.';
    if (/already registered/i.test(m)) return 'Ovaj e-mail već ima račun. Prijavi se.';
    if (/Password should be/i.test(m)) return 'Lozinka mora imati barem 6 znakova.';
    return m;
  }

  /* ---------------- početna ---------------- */
  let homeReady = false, allDesigns = [];
  function setupHome() {
    if (homeReady) return; homeReady = true;
    YS.fillMosaicEl(document.querySelector('.hero-shapes'), 8, 41);

    const sg = $('#size-grid');
    YS.SIZES.forEach(s => {
      const r = s.w / s.h, ph = 56;
      const w = r >= 1 ? ph : ph * r, h = r >= 1 ? ph / r : ph;
      const b = document.createElement('button');
      b.className = 'size-card';
      b.innerHTML = `<div class="ph" style="width:${Math.max(14, w)}px;height:${Math.max(14, h)}px"></div><strong>${s.name}</strong><span>${s.w} × ${s.h}</span>`;
      b.addEventListener('click', () => createBlank(s.w, s.h, s.name));
      sg.append(b);
    });
    $('#btn-custom').addEventListener('click', () => {
      const w = parseInt($('#custom-w').value, 10), h = parseInt($('#custom-h').value, 10);
      if (!w || !h || w < 50 || h < 50 || w > 8000 || h > 8000) return toast('Veličina mora biti između 50 i 8000 px.');
      createBlank(w, h, 'Prilagođeni dizajn');
    });

    // uvoz .ys27.json
    const imp = document.createElement('label');
    imp.className = 'btn btn-ghost btn-sm';
    imp.innerHTML = 'Uvezi YS27 datoteku<input type="file" accept=".json,application/json" hidden>';
    imp.querySelector('input').addEventListener('change', async e => {
      const f = e.target.files[0]; if (!f) return;
      try {
        const d = JSON.parse(await f.text());
        if (!d.pages || !d.width) throw new Error('Nije YS27 datoteka');
        openDesign({ id: Store.newId(), title: d.title || 'Uvezeno', width: d.width, height: d.height, pages: d.pages });
      } catch (err) { toast('Uvoz nije uspio: ' + err.message); }
      e.target.value = '';
    });
    $('.custom-size').append(imp);

    const tg = $('#home-templates');
    YS_TEMPLATES.TEMPLATES.forEach(t => tg.append(Editor.templateCard(t, () => createFromTemplate(t))));

    $('#home-search').addEventListener('input', renderDesigns);
    document.querySelectorAll('.htab').forEach(b => b.addEventListener('click', () => setHomeTab(b.dataset.htab)));
    $('#btn-logout').addEventListener('click', async () => {
      await Store.signOut(); ls.set(GUEST_KEY, null); location.hash = ''; show('auth');
    });
  }

  /* nakon prijave (ili "bez računa"): učitaj brendove i otvori ono što je u adresi */
  async function enter() {
    // pričekaj fontove prije prvih sličica predložaka
    await Promise.all(['Unbounded', 'Raleway', 'Lato'].map(f => YS.loadFont(f)));
    await Brands.load();
    setupHome();
    $('#user-label').textContent = Store.mode === 'cloud' ? Store.user.email : 'Lokalno (bez računa)';
    $('#btn-logout').textContent = Store.mode === 'cloud' ? 'Odjava' : (Store.cloudConfigured ? 'Prijava' : 'Izlaz');
    const h = location.hash;
    if (h.startsWith('#/d/')) {
      try {
        const d = await Store.getDesign(h.slice(4));
        if (d) { await Projects.setContext(d.project_id); return openDesign(d, false); }
      } catch (e) { /* ok */ }
    }
    if (h.startsWith('#/p/')) return Projects.openProject(h.slice(4));
    goHome(h === '#/projekti' ? 'projects' : h === '#/brendovi' ? 'brands' : 'home');
  }

  let homeTab = 'home';
  function goHome(tab) {
    show('home');
    setHomeTab(tab || homeTab);
  }
  function setHomeTab(tab) {
    homeTab = tab;
    document.querySelectorAll('.htab').forEach(b => b.classList.toggle('active', b.dataset.htab === tab));
    document.querySelectorAll('[data-hpane]').forEach(p => p.classList.toggle('hidden', p.dataset.hpane !== tab));
    document.querySelector('.home-search').style.visibility = tab === 'home' ? 'visible' : 'hidden';
    history.replaceState(null, '', location.pathname + location.search + (tab === 'projects' ? '#/projekti' : tab === 'brands' ? '#/brendovi' : ''));
    if (tab === 'home') loadDesigns();
    if (tab === 'projects') Projects.renderList();
    if (tab === 'brands') Brands.renderHomeCards();
  }

  async function loadDesigns() {
    try { allDesigns = await Store.listDesigns(); }
    catch (e) { console.error(e); allDesigns = []; toast('Ne mogu učitati dizajne: ' + e.message); }
    renderDesigns();
  }

  function renderDesigns() {
    const q = $('#home-search').value.trim().toLowerCase();
    const list = allDesigns.filter(d => !q || (d.title || '').toLowerCase().includes(q));
    const g = $('#design-grid'); g.innerHTML = '';
    $('#no-designs').hidden = allDesigns.length > 0;
    list.forEach(d => {
      const card = document.createElement('div');
      card.className = 'design-card';
      const when = d.updated_at ? new Date(d.updated_at).toLocaleString('hr-HR', { dateStyle: 'medium', timeStyle: 'short' }) : '';
      card.innerHTML = `<div class="thumb">${d.thumbnail ? `<img src="${d.thumbnail}" alt="">` : ''}</div>
        <div class="meta"><strong></strong><span>${d.width} × ${d.height} · ${when}</span></div>
        <div class="card-actions"><button data-a="dup">Kopiraj</button><button data-a="del">Obriši</button></div>`;
      card.querySelector('strong').textContent = d.title || 'Bez naslova';
      card.addEventListener('click', async e => {
        const a = e.target.dataset.a;
        if (a === 'del') {
          e.stopPropagation();
          if (!confirm(`Obrisati "${d.title}"? Ovo se ne može poništiti.`)) return;
          await Store.deleteDesign(d.id); toast('Dizajn obrisan.'); return loadDesigns();
        }
        if (a === 'dup') { e.stopPropagation(); await Store.duplicateDesign(d.id); toast('Kopija napravljena.'); return loadDesigns(); }
        try { openDesign(await Store.getDesign(d.id)); } catch (err) { toast('Ne mogu otvoriti dizajn: ' + err.message); }
      });
      g.append(card);
    });
  }

  /* ---------------- otvaranje / stvaranje ---------------- */
  function createBlank(w, h, title) {
    openDesign({ id: Store.newId(), title: title || 'Bez naslova', width: w, height: h,
      pages: [{ version: fabric.version, objects: [], background: '#ffffff' }] }, true, true);
  }

  async function createFromTemplate(t) {
    toast('Pripremam predložak…');
    const pages = [];
    for (const p of t.pages) pages.push(await Editor.templatePageToJSON(p, t.w, t.h, t.w, t.h));
    openDesign({ id: Store.newId(), title: t.name, width: t.w, height: t.h, pages }, true, true);
  }

  async function openDesign(d, setHash = true, isNew = false) {
    await Projects.setContext(d.project_id);
    show('editor');
    await Editor.open(d);
    if (isNew) Editor.save();
    if (setHash) history.replaceState(null, '', '#/d/' + d.id);
  }

  Editor.onExit = () => { if (!Projects.handleEditorExit()) goHome(); };
  window.YSApp = { show, goHome, openDesign };

  /* ---------------- pokretanje ---------------- */
  async function boot() {
    setupAuth();
    Brands.bind();
    Projects.bind();
    try { await Store.init(); } catch (e) { console.warn(e); }
    if (Store.mode === 'cloud' || ls.get(GUEST_KEY) === '1') enter();
    else show('auth');
  }
  boot();
})();
