/* YS27 — javni link samo za prezentaciju.
 *  • #/prezentacija/<token> otvara gledanje bez prijave i bez uređivača
 *  • strelice, razmaknica, povlačenje prstom, cijeli zaslon
 *  • karusel se prikazuje kao zasebni slajdovi
 *  • vlasnik link uključuje/isključuje u uređivaču (🔗 Podijeli)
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
  const toast = msg => { const t = $('#toast'); if (!t) return; t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2600); };
  const linkFor = token => `${location.origin}${location.pathname}#/prezentacija/${token}`;

  /* ---------------- dijalog u uređivaču ---------------- */
  async function shareDialog(design, save) {
    if (!design) return;
    if (Store.mode !== 'cloud') return toast('Za dijeljenje linka prijavi se (u načinu gosta dizajni su samo na ovom računalu).');
    const body = el('div', { class: 'dialog-body share-body' }, el('h3', {}, 'Link za prezentaciju'), el('p', { class: 'muted tiny' }, 'Učitavam…'));
    const d = el('dialog', { class: 'share-dialog' }, body);
    document.body.append(d); d.addEventListener('close', () => setTimeout(() => d.remove(), 50)); d.showModal();
    let token = null;
    try { await save(); token = await Store.getShare(design.id); }
    catch (e) { body.lastChild.textContent = 'Ne mogu učitati postavke dijeljenja: ' + (e.message || e) + ' (je li pokrenut SQL za dijeljenje?)'; return; }
    const render = () => {
      body.innerHTML = '';
      const on = el('input', { type: 'checkbox', checked: !!token });
      const row = el('label', { class: 'share-toggle' }, on, el('span', {}, el('strong', {}, 'Svatko s linkom može gledati'),
        el('small', {}, 'Samo prezentacija — bez uređivanja, bez prijave. Prikazuje zadnju spremljenu verziju.')));
      body.append(el('h3', {}, 'Link za prezentaciju'), row);
      if (token) {
        const inp = el('input', { type: 'text', readonly: true, value: linkFor(token), onfocus: e => e.target.select() });
        const copy = el('button', { type: 'button', class: 'btn btn-primary', onclick: async () => {
          try { await navigator.clipboard.writeText(inp.value); copy.textContent = 'Kopirano ✓'; setTimeout(() => copy.textContent = 'Kopiraj', 1600); }
          catch (e) { inp.select(); document.execCommand && document.execCommand('copy'); copy.textContent = 'Kopirano ✓'; }
        } }, 'Kopiraj');
        body.append(el('div', { class: 'share-link' }, inp, copy),
          el('div', { class: 'share-actions' },
            el('a', { class: 'btn btn-ghost btn-sm', href: linkFor(token), target: '_blank', rel: 'noopener' }, '↗ Otvori kao gledatelj'),
            el('button', { type: 'button', class: 'btn btn-ghost btn-sm', title: 'Stari link prestaje raditi', onclick: async () => {
              try { await Store.deleteShare(design.id); token = await Store.createShare(design.id); render(); toast('Napravljen novi link — stari više ne radi.'); }
              catch (e) { toast('Nije uspjelo: ' + (e.message || e)); }
            } }, '↻ Novi link')));
      } else body.append(el('p', { class: 'muted tiny' }, 'Link je isključen — nitko ne može vidjeti prezentaciju bez prijave.'));
      body.append(el('div', { class: 'dialog-actions' }, el('button', { type: 'button', class: 'btn btn-ghost', onclick: () => d.close() }, 'Zatvori')));
      on.addEventListener('change', async () => {
        on.disabled = true;
        try {
          if (on.checked) { await save(); token = await Store.createShare(design.id); toast('Link uključen ✓'); }
          else { await Store.deleteShare(design.id); token = null; toast('Link isključen.'); }
        } catch (e) { toast('Nije uspjelo: ' + (e.message || e)); on.checked = !on.checked; }
        render();
      });
    };
    render();
  }

  /* ---------------- javno gledanje ---------------- */
  const V = { slides: [], i: 0 };
  async function openShared(token) {
    document.querySelectorAll('.view').forEach(v => v.classList.add('hidden'));
    const root = el('div', { class: 'viewer' },
      el('div', { class: 'viewer-top' }, el('img', { src: 'assets/logo-white.svg', alt: 'YS27', class: 'viewer-logo' }), el('span', { class: 'viewer-title' }, '')),
      el('div', { class: 'viewer-stage' }, el('div', { class: 'viewer-loading' }, el('div', { class: 'spinner' }), el('p', {}, 'Učitavam prezentaciju…'))),
      el('div', { class: 'viewer-bar' },
        el('button', { class: 'viewer-btn', id: 'v-prev', title: 'Prethodni (←)' }, '‹'),
        el('span', { class: 'viewer-count', id: 'v-count' }, ''),
        el('button', { class: 'viewer-btn', id: 'v-next', title: 'Sljedeći (→)' }, '›'),
        el('button', { class: 'viewer-btn', id: 'v-full', title: 'Cijeli zaslon (F)' }, '⛶')));
    document.body.append(root);
    document.title = 'Prezentacija · YS27';
    let data;
    try { data = await Store.sharedPresentation(token); }
    catch (e) { return fail(root, 'Prezentacija se nije mogla učitati. Provjeri internetsku vezu.'); }
    if (!data) return fail(root, 'Ovaj link više ne radi — vlasnik ga je isključio ili zamijenio novim.');
    root.querySelector('.viewer-title').textContent = data.title || '';
    document.title = (data.title || 'Prezentacija') + ' · YS27';
    (data.fonts || []).forEach(f => f && f.family && f.url && YS.registerFont(f.family, f.url));
    const pages = data.pages || [];
    const W = data.width, H = data.height;
    const car = pages[0] && pages[0].carousel;
    const scale = Math.min(2, Math.max(1, (window.innerWidth * (window.devicePixelRatio || 1)) / (car ? W / car.cols : W)));
    const loading = root.querySelector('.viewer-loading p');
    V.slides = [];
    for (let p = 0; p < pages.length; p++) {
      loading.textContent = `Pripremam slajd ${p + 1} / ${pages.length}…`;
      const url = await Editor.renderPage(pages[p], W, H, { scale: car ? Math.min(scale, 1.5) : scale, format: 'jpeg', quality: 0.9 });
      if (car && (car.cols > 1 || car.rows > 1)) V.slides.push(...await cutCarousel(url, W, H, car));
      else V.slides.push(url);
    }
    const stage = root.querySelector('.viewer-stage');
    stage.innerHTML = '';
    const img = el('img', { class: 'viewer-slide', alt: '' });
    stage.append(img,
      el('button', { class: 'viewer-hit left', 'aria-label': 'Prethodni', onclick: () => go(-1) }),
      el('button', { class: 'viewer-hit right', 'aria-label': 'Sljedeći', onclick: () => go(1) }));
    V.img = img; V.i = 0; show();
    $('#v-prev').onclick = () => go(-1);
    $('#v-next').onclick = () => go(1);
    $('#v-full').onclick = () => toggleFull(root);
    document.addEventListener('keydown', e => {
      if (['ArrowRight', 'ArrowDown', ' ', 'PageDown', 'Enter'].includes(e.key)) { e.preventDefault(); go(1); }
      if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key)) { e.preventDefault(); go(-1); }
      if (e.key === 'f' || e.key === 'F') toggleFull(root);
      if (e.key === 'Home') { V.i = 0; show(); }
      if (e.key === 'End') { V.i = V.slides.length - 1; show(); }
    });
    let sx = null;
    stage.addEventListener('touchstart', e => { sx = e.touches[0].clientX; }, { passive: true });
    stage.addEventListener('touchend', e => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1); sx = null; });
    // pokazivač i traka se skrivaju kad miruješ
    let idle; const wake = () => { root.classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => root.classList.add('idle'), 2500); };
    document.addEventListener('mousemove', wake); wake();
  }
  function go(d) { V.i = Math.max(0, Math.min(V.slides.length - 1, V.i + d)); show(); }
  function show() {
    if (!V.img) return;
    V.img.src = V.slides[V.i] || '';
    $('#v-count').textContent = V.slides.length ? `${V.i + 1} / ${V.slides.length}` : '';
    $('#v-prev').disabled = V.i === 0; $('#v-next').disabled = V.i >= V.slides.length - 1;
  }
  function toggleFull(root) {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else (root.requestFullscreen ? root.requestFullscreen() : Promise.reject()).catch(() => {});
  }
  function fail(root, msg) {
    root.querySelector('.viewer-stage').innerHTML = '';
    root.querySelector('.viewer-stage').append(el('div', { class: 'viewer-loading' }, el('p', {}, msg), el('a', { class: 'btn btn-primary', href: location.pathname }, 'Otvori YS27')));
    root.querySelector('.viewer-bar').hidden = true;
  }
  async function cutCarousel(url, W, H, car) {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const sx = img.width / W, sw = W / car.cols * sx, sh = H / car.rows * sx, out = [];
    for (let r = 0; r < car.rows; r++) for (let c = 0; c < car.cols; c++) {
      const cv = document.createElement('canvas'); cv.width = Math.round(sw); cv.height = Math.round(sh);
      cv.getContext('2d').drawImage(img, c * sw, r * sh, sw, sh, 0, 0, cv.width, cv.height);
      out.push(cv.toDataURL('image/jpeg', 0.9));
    }
    return out;
  }

  window.Viewer = { shareDialog, openShared, linkFor };
})();
