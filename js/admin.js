/* YS27 — Administracija: korisnici, lozinke, administratori, sve kampanje */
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
  const when = d => d ? new Date(d).toLocaleString('hr-HR', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
  const A = { users: [], projects: [], q: '' };

  function dialog(title, body, okLabel, onOk) {
    const ok = el('button', { class: 'btn btn-primary', type: 'button' }, okLabel);
    const d = el('dialog', {}, el('div', { class: 'dialog-body' }, el('h3', {}, title), body,
      el('div', { class: 'dialog-actions' }, el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => d.close() }, 'Odustani'), ok)));
    document.body.append(d);
    d.addEventListener('close', () => setTimeout(() => d.remove(), 50));
    ok.addEventListener('click', async () => { ok.disabled = true; try { if ((await onOk()) !== false) d.close(); } finally { ok.disabled = false; } });
    d.showModal();
    return d;
  }

  async function load() {
    [A.users, A.projects] = await Promise.all([Store.admin('ys_admin_users'), Store.admin('ys_admin_projects')]);
  }

  async function render() {
    const box = $('#admin-pane'); if (!box) return;
    if (!(Store.profile && Store.profile.is_admin)) { box.innerHTML = '<p class="muted">Nemaš administratorska prava.</p>'; return; }
    box.innerHTML = '<p class="muted">Učitavanje…</p>';
    try { await load(); } catch (e) { box.innerHTML = ''; box.append(el('p', { class: 'muted' }, 'Greška: ' + (e.message || e))); return; }
    draw();
  }

  function draw() {
    const box = $('#admin-pane'); box.innerHTML = '';
    const totalDesigns = A.users.reduce((s, u) => s + Number(u.designs || 0), 0);
    box.append(el('div', { class: 'stat-row' },
      stat('Korisnici', A.users.length), stat('Administratori', A.users.filter(u => u.is_admin).length),
      stat('Dizajni', totalDesigns), stat('Kampanje', A.projects.length)));

    // korisnici
    const search = el('input', { type: 'search', placeholder: 'Traži korisnika…', value: A.q });
    search.addEventListener('input', () => { A.q = search.value; drawUsers(tbody); });
    const tbody = el('tbody');
    box.append(el('section', { class: 'brand-section' },
      el('div', { class: 'brand-section-head' }, el('div', {}, el('h2', {}, 'Korisnici'),
        el('p', { class: 'muted tiny' }, 'Korisnici bez e-maila ne mogu sami resetirati lozinku — to radiš ovdje gumbom "Nova lozinka".')), search),
      el('div', { class: 'table-wrap' }, el('table', { class: 'admin-table' },
        el('thead', {}, el('tr', {}, ...['Korisnik', 'Registriran', 'Zadnja prijava', 'Dizajni', 'Kampanje', ''].map(h => el('th', {}, h)))), tbody))));
    drawUsers(tbody);

    // predlošci
    box.append(templatesSection());

    // kampanje
    const pt = el('tbody');
    A.projects.forEach(p => {
      const tr = el('tr', { class: 'clickable', title: 'Otvori kampanju' },
        el('td', {}, el('strong', {}, p.name)), el('td', {}, '@' + (p.owner_username || '?')),
        el('td', {}, String(p.designs)), el('td', {}, String(p.members)), el('td', {}, when(p.updated_at)));
      tr.addEventListener('click', () => Projects.openProject(p.id));
      pt.append(tr);
    });
    box.append(el('section', { class: 'brand-section' },
      el('div', { class: 'brand-section-head' }, el('div', {}, el('h2', {}, 'Sve kampanje'),
        el('p', { class: 'muted tiny' }, 'Kao administrator možeš otvoriti i urediti svaku kampanju, upravljati timom i brisati.'))),
      A.projects.length ? el('div', { class: 'table-wrap' }, el('table', { class: 'admin-table' },
        el('thead', {}, el('tr', {}, ...['Kampanja', 'Vlasnik', 'Dizajni', 'Članovi', 'Zadnja izmjena'].map(h => el('th', {}, h)))), pt))
        : el('p', { class: 'muted' }, 'Još nema kampanja.')));
  }

  function templatesSection() {
    const T = YS_TEMPLATES, sec = el('section', { class: 'brand-section' });
    const rows = [];
    T.TEMPLATES.forEach(t => rows.push(el('tr', {},
      el('td', {}, el('strong', {}, t.name)), el('td', {}, t.size || ''),
      el('td', {}, t.builtinId ? (T.changedBuiltins().some(b => b.id === t.builtinId) ? 'ugrađeni · izmijenjen' : 'ugrađeni') : 'vlastiti'),
      el('td', { class: 'actions' },
        t.builtinId && T.changedBuiltins().some(b => b.id === t.builtinId)
          ? el('button', { class: 'btn btn-ghost btn-sm', onclick: () => act(() => T.restore(t.builtinId), 'Vraćen izvorni predložak.') }, 'Vrati izvornik') : null,
        el('button', { class: 'btn btn-ghost btn-sm danger', onclick: () => {
          if (!confirm(`Ukloniti predložak "${t.name}" za sve korisnike?`)) return;
          act(() => T.hide(t), 'Predložak uklonjen.');
        } }, t.builtinId ? 'Sakrij' : 'Obriši')))));
    T.hiddenBuiltins().forEach(b => rows.push(el('tr', { class: 'muted' },
      el('td', {}, el('strong', {}, b.name)), el('td', {}, b.size), el('td', {}, 'ugrađeni · skriven'),
      el('td', { class: 'actions' }, el('button', { class: 'btn btn-ghost btn-sm', onclick: () => act(() => T.restore(b.id), 'Predložak ponovno vidljiv.') }, 'Vrati')))));
    sec.append(el('div', { class: 'brand-section-head' }, el('div', {}, el('h2', {}, 'Predlošci'),
      el('p', { class: 'muted tiny' }, 'Predloške vide svi korisnici. Nove dodaješ u uređivaču: panel Predlošci → "Spremi ovaj dizajn kao predložak". Postojeće uređuješ ikonom ✎ na predlošku.'))),
      el('div', { class: 'table-wrap' }, el('table', { class: 'admin-table' },
        el('thead', {}, el('tr', {}, ...['Predložak', 'Format', 'Vrsta', ''].map(h => el('th', {}, h)))), el('tbody', {}, ...rows))));
    async function act(fn, msg) {
      try { await fn(); toast(msg); draw(); } catch (e) { toast('Nije uspjelo: ' + (e.message || e)); }
    }
    return sec;
  }

  function stat(label, n) { return el('div', { class: 'stat' }, el('strong', {}, String(n)), el('span', {}, label)); }

  function drawUsers(tbody) {
    tbody.innerHTML = '';
    const q = A.q.trim().toLowerCase();
    A.users.filter(u => !q || (u.username || '').includes(q) || (!Store.isInternalEmail(u.email) && (u.email || '').toLowerCase().includes(q)))
      .forEach(u => {
        const self = Store.user && u.id === Store.user.id;
        tbody.append(el('tr', {},
          el('td', {}, el('div', { class: 'user-cell' }, el('span', { class: 'avatar' }, (u.username || '?')[0].toUpperCase()),
            el('div', {}, el('strong', {}, '@' + (u.username || '?') + (self ? ' (ti)' : '')),
              el('div', { class: 'tiny muted' }, Store.isInternalEmail(u.email) ? 'korisničko ime' : 'e-mail račun: ' + u.email)),
            u.is_admin ? el('span', { class: 'badge' }, 'Admin') : null)),
          el('td', {}, when(u.created_at)), el('td', {}, when(u.last_sign_in_at)),
          el('td', {}, String(u.designs)), el('td', {}, String(u.projects)),
          el('td', { class: 'actions' },
            el('button', { class: 'btn btn-ghost btn-sm', onclick: () => resetPassword(u) }, 'Nova lozinka'),
            self ? null : el('button', { class: 'btn btn-ghost btn-sm', onclick: () => toggleAdmin(u) }, u.is_admin ? 'Ukloni admina' : 'Postavi za admina'),
            self ? null : el('button', { class: 'btn btn-ghost btn-sm danger', onclick: () => deleteUser(u) }, 'Obriši'))));
      });
  }

  function resetPassword(u) {
    const p1 = el('input', { type: 'password', autocomplete: 'new-password', minlength: 6 });
    const p2 = el('input', { type: 'password', autocomplete: 'new-password', minlength: 6 });
    dialog(`Nova lozinka za @${u.username}`, el('div', { class: 'wizard' },
      el('label', {}, 'Nova lozinka', p1), el('label', {}, 'Ponovi lozinku', p2),
      el('p', { class: 'tiny muted' }, 'Javi lozinku osobi uživo ili privatnom porukom; neka je promijeni čim se prijavi.')), 'Spremi lozinku', async () => {
      if (p1.value.length < 6) { toast('Lozinka mora imati barem 6 znakova.'); return false; }
      if (p1.value !== p2.value) { toast('Lozinke se ne podudaraju.'); return false; }
      try { await Store.admin('ys_admin_set_password', { uid: u.id, new_password: p1.value }); toast(`Lozinka za @${u.username} je promijenjena.`); }
      catch (e) { toast('Nije uspjelo: ' + e.message); return false; }
    });
  }

  async function toggleAdmin(u) {
    const make = !u.is_admin;
    if (!confirm(make ? `Dati @${u.username} administratorska prava? Moći će upravljati svim korisnicima i kampanjama.` : `Ukloniti administratorska prava korisniku @${u.username}?`)) return;
    try { await Store.admin('ys_admin_set_admin', { uid: u.id, make_admin: make }); u.is_admin = make; draw(); toast('Spremljeno.'); }
    catch (e) { toast('Nije uspjelo: ' + e.message); }
  }

  function deleteUser(u) {
    const conf = el('input', { type: 'text', placeholder: u.username, autocapitalize: 'none' });
    dialog(`Obrisati @${u.username}?`, el('div', { class: 'wizard' },
      el('p', {}, `Briše se račun i svi njegovi dizajni (${u.designs}), brendovi i kampanje (${u.projects}). Ovo se ne može poništiti.`),
      el('label', {}, 'Za potvrdu upiši korisničko ime', conf)), 'Obriši zauvijek', async () => {
      if (conf.value.trim().toLowerCase() !== u.username) { toast('Korisničko ime se ne podudara.'); return false; }
      try { await Store.admin('ys_admin_delete_user', { uid: u.id }); A.users = A.users.filter(x => x.id !== u.id); draw(); toast(`@${u.username} je obrisan.`); }
      catch (e) { toast('Nije uspjelo: ' + e.message); return false; }
    });
  }

  window.Admin = { render };
})();
