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
      $('#auth-pass2-wrap').classList.toggle('hidden', authMode === 'login');
      $('#auth-pass2').required = authMode !== 'login';
      $('#auth-user-label').textContent = authMode === 'login' ? 'Korisničko ime' : 'Odaberi korisničko ime';
      $('#auth-hint').textContent = authMode === 'login' ? 'Stariji računi se mogu prijaviti i e-mailom.'
        : '3–30 znakova: mala slova, brojke, točka, crtica ili podvlaka. Bez e-maila — zapamti lozinku (administrator je može resetirati).';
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
      const login = $('#auth-email').value.trim(), pass = $('#auth-pass').value;
      if (authMode === 'signup') {
        const u = Store.cleanUsername(login);
        if (u !== login.toLowerCase() || u.length < 3 || u.length > 30) return msg('Korisničko ime: 3–30 znakova, samo mala slova, brojke, točka, crtica ili podvlaka.');
        if (pass !== $('#auth-pass2').value) return msg('Lozinke se ne podudaraju.');
      }
      $('#auth-submit').disabled = true;
      try {
        if (authMode === 'login') {
          await Store.signIn(login, pass);
          ls.set(GUEST_KEY, null); enter();
        } else {
          const r = await Store.signUp(login, pass);
          if (r.session) { ls.set(GUEST_KEY, null); enter(); }
          else msg('Račun je stvoren, ali čeka potvrdu. Javi administratoru.', true);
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
    if (/Invalid login/i.test(m)) return 'Pogrešno korisničko ime ili lozinka.';
    if (/Email not confirmed/i.test(m)) return 'Račun još nije potvrđen.';
    if (/already registered/i.test(m)) return 'Korisničko ime je zauzeto.';
    if (/rate limit/i.test(m)) return 'Previše pokušaja — pričekaj malo pa pokušaj ponovno.';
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

    const renderHomeTemplates = () => {
      const tg = $('#home-templates'); tg.innerHTML = '';
      YS_TEMPLATES.TEMPLATES.forEach(t => tg.append(Editor.templateCard(t, () => createFromTemplate(t))));
    };
    renderHomeTemplates();
    window.addEventListener('ys-templates', renderHomeTemplates);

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
    YS_TEMPLATES.load().catch(e => console.warn(e));   // u pozadini; paneli se osvježe kad stignu
    setupHome();
    $('#user-label').textContent = Store.displayName + (Store.profile && Store.profile.is_admin ? ' · admin' : '');
    $('#htab-admin').classList.toggle('hidden', !(Store.profile && Store.profile.is_admin));
    $('#btn-logout').textContent = Store.mode === 'cloud' ? 'Odjava' : (Store.cloudConfigured ? 'Prijava' : 'Izlaz');
    const h = location.hash;
    if (h.startsWith('#/d/')) {
      try {
        const d = await Store.getDesign(h.slice(4));
        if (d) { await Projects.setContext(d.project_id); return openDesign(d, false); }
      } catch (e) { /* ok */ }
    }
    if (h.startsWith('#/p/')) return Projects.openProject(h.slice(4));
    goHome(h === '#/projekti' ? 'projects' : h === '#/brendovi' ? 'brands' : h === '#/admin' && Store.profile && Store.profile.is_admin ? 'admin' : 'home');
  }

  let homeTab = 'home';
  let logoToHome = false;
  function goHome(tab) {
    if (logoToHome) { logoToHome = false; tab = 'home'; }
    show('home');
    setHomeTab(tab || homeTab);
  }
  function setHomeTab(tab) {
    homeTab = tab;
    document.querySelectorAll('.htab').forEach(b => b.classList.toggle('active', b.dataset.htab === tab));
    document.querySelectorAll('[data-hpane]').forEach(p => p.classList.toggle('hidden', p.dataset.hpane !== tab));
    document.querySelector('.home-search').style.visibility = tab === 'home' ? 'visible' : 'hidden';
    history.replaceState(null, '', location.pathname + location.search + (tab === 'projects' ? '#/projekti' : tab === 'brands' ? '#/brendovi' : tab === 'admin' ? '#/admin' : ''));
    if (tab === 'home') loadDesigns();
    if (tab === 'projects') Projects.renderList();
    if (tab === 'brands') Brands.renderHomeCards();
    if (tab === 'admin') Admin.render();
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
        <div class="card-actions"><button data-a="dup">Kopiraj</button><button data-a="move" title="Premjesti ili kopiraj u projekt">U projekt</button><button data-a="del">Obriši</button></div>`;
      card.querySelector('strong').textContent = d.title || 'Bez naslova';
      card.addEventListener('click', async e => {
        const a = e.target.dataset.a;
        if (a === 'del') {
          e.stopPropagation();
          if (!confirm(`Obrisati "${d.title}"? Ovo se ne može poništiti.`)) return;
          await Store.deleteDesign(d.id); toast('Dizajn obrisan.'); return loadDesigns();
        }
        if (a === 'move') { e.stopPropagation(); return Projects.openMoveCopy(d, loadDesigns); }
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
    if (t.special === 'carousel') return Carousel.open();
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

  Editor.onExit = () => {
    if (logoToHome) { Projects.setContext(null); return goHome('home'); }
    if (!Projects.handleEditorExit()) goHome();
  };

  /* klik na logo = povratak na početnu (sprema promjene kroz postojeće gumbe "natrag") */
  const viewOn = v => !$('#view-' + v).classList.contains('hidden');
  function logoHome() {
    if (viewOn('home')) { logoToHome = true; return goHome('home'); }
    const back = viewOn('editor') ? '#btn-home' : viewOn('project') ? '#project-back' : viewOn('brand') ? '#brand-back' : null;
    if (!back) return;
    logoToHome = true;
    $(back).click();
    if (back === '#brand-back') {          // brend otvoren iz uređivača vraća u uređivač — nastavi do početne
      let n = 0; const t = setInterval(() => {
        if (viewOn('home') || ++n > 40) return clearInterval(t);
        if (viewOn('editor')) { clearInterval(t); $('#btn-home').click(); }
      }, 100);
    }
  }
  document.querySelectorAll('.home-logo, .ed-logo').forEach(img => {
    if (img.closest('#view-auth')) return;
    img.classList.add('logo-link');
    img.setAttribute('role', 'link'); img.setAttribute('tabindex', '0'); img.title = 'Početna';
    img.addEventListener('click', logoHome);
    img.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); logoHome(); } });
  });
  window.YSApp = { show, goHome, openDesign };

  /* ---------------- pokretanje ---------------- */
  async function boot() {
    setupAuth();
    Brands.bind();
    Projects.bind();
    // javni link prezentacije: bez prijave, samo gledanje
    const pm = location.hash.match(/^#\/prezentacija\/([0-9a-f-]{36})/i);
    if (pm) { try { await Store.init(); } catch (e) { /* gost */ } return Viewer.openShared(pm[1]); }
    try { await Store.init(); } catch (e) { console.warn(e); }
    if (Store.mode === 'cloud' || ls.get(GUEST_KEY) === '1') enter();
    else show('auth');
  }
  boot();
})();
