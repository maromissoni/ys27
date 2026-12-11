/* YS27 — predlošci u vizualnom identitetu (Mozaik).
 * Svaki predložak je popis jednostavnih "specifikacija" objekata koje editor.js pretvara u Fabric objekte.
 * Novi predložak dodaješ tako da u TEMPLATES dodaš objekt istog oblika.
 */
(function () {
  const V = '#7053C7', D = '#331B65', L = '#A78BF9', Y = '#F7C95A', O = '#F0965A', M = '#F1EFFD', W = '#FFFFFF', I = '#1D1238';

  const H = (text, x, y, w, size, color, o = {}) => ({ t: 'text', text, x, y, w, size, color, font: 'Unbounded', weight: 800, lh: 1.05, ...o });
  const S = (text, x, y, w, size, color, o = {}) => ({ t: 'text', text, x, y, w, size, color, font: 'Raleway', weight: 800, lh: 1.15, ...o });
  const B = (text, x, y, w, size, color, o = {}) => ({ t: 'text', text, x, y, w, size, color, font: 'Lato', weight: 400, lh: 1.35, ...o });
  const R = (x, y, w, h, fill, rx = 0) => ({ t: 'rect', x, y, w, h, fill, rx });
  const SH = (id, x, y, w, h, fill, o = {}) => ({ t: 'shape', id, x, y, w, h, fill, ...o });
  const MZ = (x, y, cell, cols, rows, seed) => ({ t: 'mosaic', x, y, cell, cols, rows, seed });
  const LOGO = (x, y, h, white = false) => ({ t: 'logo', x, y, h, white });
  const FRAME = (id, x, y, w, h) => SH(id, x, y, w, h, L, { frame: true });

  const TEMPLATES = [
    {
      id: 'prijave', name: 'Prijave su otvorene', size: 'Instagram objava', w: 1080, h: 1080,
      pages: [{ bg: V, objects: [
        MZ(720, 0, 120, 3, 9, 7),
        LOGO(72, 72, 52, true),
        H('PRIJAVE SU OTVORENE', 72, 280, 600, 92, W),
        B('Postani dio YS27 tima i stvaraj promjenu s nama.', 72, 640, 560, 34, W),
        R(72, 860, 400, 100, Y, 50),
        S('Prijavi se do 15.1.', 72, 888, 400, 34, D, { align: 'center' })
      ] }]
    },
    {
      id: 'story', name: 'Najava događaja', size: 'Story', w: 1080, h: 1920,
      pages: [{ bg: D, objects: [
        MZ(0, 0, 180, 6, 4, 3),
        LOGO(80, 810, 60, true),
        H('YS27 FORUM', 80, 940, 920, 120, Y),
        S('Mladi. Ideje. Utjecaj.', 80, 1200, 920, 60, W),
        B('24.–26. ožujka 2027 · Zagreb', 80, 1300, 920, 40, L),
        R(80, 1640, 560, 120, O, 60),
        S('Saznaj više →', 80, 1672, 560, 46, D, { align: 'center' })
      ] }]
    },
    {
      id: 'govornik', name: 'Najava govornika', size: 'Instagram portret', w: 1080, h: 1350,
      pages: [{ bg: M, objects: [
        MZ(60, 180, 125, 2, 4, 21),
        FRAME('circle', 450, 150, 560, 560),
        R(60, 760, 360, 80, V, 40),
        S('GOVORNIK', 60, 780, 360, 34, W, { align: 'center', ls: 120 }),
        H('Ime Prezime', 60, 880, 960, 84, D),
        B('Titula, organizacija', 60, 1000, 960, 38, I),
        LOGO(60, 1220, 56)
      ] }]
    },
    {
      id: 'citat', name: 'Citat', size: 'Instagram objava', w: 1080, h: 1080,
      pages: [{ bg: Y, objects: [
        H('“', 70, 40, 300, 300, V, { lh: 1 }),
        S('Budućnost ne čekamo — mi je gradimo.', 80, 330, 920, 72, D),
        B('— Ime Prezime', 80, 720, 920, 36, D),
        MZ(0, 900, 180, 6, 1, 17)
      ] }]
    },
    {
      id: 'plakat', name: 'Plakat foruma', size: 'A4', w: 2480, h: 3508,
      pages: [{ bg: M, objects: [
        MZ(0, 0, 310, 8, 5, 11),
        H('YS27', 200, 1760, 2080, 420, D),
        S('Forum mladih o budućnosti rada, obrazovanja i održivosti.', 200, 2300, 2000, 120, V),
        B('24.–26. ožujka 2027\nZagreb, Hrvatska\nys27.hr', 200, 2780, 1600, 84, I),
        LOGO(1640, 3250, 120)
      ] }]
    },
    {
      id: 'prezentacija', name: 'Prezentacija', size: '16:9 · 4 slajda', w: 1920, h: 1080,
      pages: [
        { bg: V, objects: [
          MZ(1440, 0, 120, 4, 9, 5),
          LOGO(120, 120, 64, true),
          H('Naslov prezentacije', 120, 380, 1200, 110, W),
          B('Podnaslov ili ime govornika', 120, 720, 1100, 44, W)
        ] },
        { bg: W, objects: [
          MZ(0, 0, 60, 32, 1, 9),
          H('Dnevni red', 120, 160, 1600, 80, D),
          ...['Uvod i dobrodošlica', 'Ključni izazovi', 'Radionice', 'Zaključak i sljedeći koraci'].flatMap((t, i) => [
            SH('circle', 120, 340 + i * 160, 100, 100, [Y, O, L, V][i]),
            H(String(i + 1), 120, 364 + i * 160, 100, 44, D, { align: 'center' }),
            S(t, 260, 364 + i * 160, 1400, 48, D)
          ])
        ] },
        { bg: M, objects: [
          H('Ključna poruka', 120, 140, 820, 72, D),
          B('Ovdje napiši glavnu misao ovog slajda. Kratko, jasno i s jednom porukom koju publika treba zapamtiti.', 120, 320, 780, 36, I),
          MZ(120, 820, 100, 4, 1, 2),
          FRAME('arch', 1040, 140, 760, 800)
        ] },
        { bg: D, objects: [
          H('Hvala!', 0, 360, 1920, 180, Y, { align: 'center' }),
          B('pitanja@ys27.hr', 0, 640, 1920, 44, W, { align: 'center' }),
          MZ(0, 960, 120, 16, 1, 13)
        ] }
      ]
    },
    {
      id: 'linkedin', name: 'LinkedIn banner', size: 'LinkedIn banner', w: 1584, h: 396,
      pages: [{ bg: D, objects: [
        MZ(1089, 0, 99, 5, 4, 19),
        LOGO(80, 80, 50, true),
        H('Stvaramo mlade lidere.', 80, 190, 950, 56, W)
      ] }]
    },
    {
      id: 'certifikat', name: 'Certifikat', size: 'A4 položeno', w: 3508, h: 2480,
      pages: [{ bg: W, objects: [
        MZ(0, 0, 310, 1, 8, 4),
        LOGO(560, 240, 140),
        H('CERTIFIKAT', 560, 620, 2700, 220, D),
        S('o sudjelovanju', 560, 900, 2700, 90, V),
        H('Ime Prezime', 560, 1200, 2700, 160, V),
        R(560, 1440, 1800, 8, L),
        B('za aktivno sudjelovanje na YS27 Forumu, 24.–26. ožujka 2027., Zagreb.', 560, 1520, 2600, 70, I),
        R(560, 2100, 800, 6, D),
        B('Potpis', 560, 2140, 800, 56, I)
      ] }]
    }
  ];

  /* Brze kombinacije teksta za panel "Tekst" */
  const TEXT_COMBOS = [
    { label: 'Prijave su otvorene', bg: V, fg: W, items: [
      H('PRIJAVE SU', 0, 0, 600, 72, W), H('OTVORENE', 0, 80, 600, 72, Y) ] },
    { label: 'Datum', bg: Y, fg: D, items: [
      S('SPREMI DATUM', 0, 0, 500, 32, D, { ls: 150 }), H('24.03.', 0, 50, 500, 110, D) ] },
    { label: 'Citat', bg: M, fg: D, items: [
      S('„Budućnost ne čekamo — mi je gradimo.”', 0, 0, 600, 48, D), B('— Ime Prezime', 0, 130, 600, 28, I) ] },
    { label: 'Naslov + tekst', bg: D, fg: W, items: [
      H('Naslov', 0, 0, 600, 80, W), B('Kratki opis ispod naslova koji objašnjava više.', 0, 100, 600, 30, L) ] }
  ];

  /* Paketi za kampanje: svaki stvara projekt s briefom i nizom dizajna.
   * item: tpl = id predloška (ili null za prazan dizajn), size = id formata iz YS.SIZES,
   *       day = koliko dana nakon početka kampanje se objavljuje */
  const CAMPAIGNS = [
    {
      id: 'regrutacija', name: 'Regrutacijska kampanja', icon: '📣',
      desc: 'Otvorene prijave: objava, story, citat sudionika, LinkedIn i plakat.',
      brief: { goal: 'Prikupiti što više kvalitetnih prijava.', message: 'Prijave su otvorene — postani dio tima!',
        audience: 'Studenti 18–30', channels: ['Instagram', 'Facebook', 'LinkedIn', 'Tisak'] },
      items: [
        { tpl: 'prijave', size: 'ig-post', title: 'Objava — prijave otvorene', channel: 'Instagram', day: 0 },
        { tpl: 'story', size: 'ig-story', title: 'Story — najava', channel: 'Instagram', day: 1 },
        { tpl: 'citat', size: 'ig-post', title: 'Citat sudionika', channel: 'Instagram', day: 4 },
        { tpl: 'linkedin', size: 'li-banner', title: 'LinkedIn banner', channel: 'LinkedIn', day: 0 },
        { tpl: 'prijave', size: 'fb-post', title: 'Facebook objava', channel: 'Facebook', day: 2 },
        { tpl: 'plakat', size: 'a4', title: 'Plakat za faks', channel: 'Tisak', day: 0 },
        { tpl: 'story', size: 'ig-story', title: 'Story — zadnji dan za prijave', channel: 'Instagram', day: 13 }
      ]
    },
    {
      id: 'dogadaj', name: 'Najava događaja', icon: '🎤',
      desc: 'Događaj s govornicima: najava, govornici, Facebook događaj, prezentacija i certifikat.',
      brief: { goal: 'Napuniti dvoranu i podići vidljivost događaja.', message: 'Mladi. Ideje. Utjecaj.',
        audience: 'Mladi i partneri', channels: ['Instagram', 'Facebook', 'Prezentacija', 'Tisak'] },
      items: [
        { tpl: 'story', size: 'ig-story', title: 'Story — save the date', channel: 'Instagram', day: 0 },
        { tpl: 'prijave', size: 'fb-event', title: 'Naslovna Facebook događaja', channel: 'Facebook', day: 0 },
        { tpl: 'govornik', size: 'ig-portrait', title: 'Govornik #1', channel: 'Instagram', day: 3 },
        { tpl: 'govornik', size: 'ig-portrait', title: 'Govornik #2', channel: 'Instagram', day: 5 },
        { tpl: 'govornik', size: 'ig-portrait', title: 'Govornik #3', channel: 'Instagram', day: 7 },
        { tpl: 'prezentacija', size: 'presentation', title: 'Prezentacija na događaju', channel: 'Prezentacija', day: 14 },
        { tpl: 'certifikat', size: 'certificate', title: 'Certifikat sudionika', channel: 'Tisak', day: 14 }
      ]
    },
    {
      id: 'forum', name: 'Forum / konferencija', icon: '🏛',
      desc: 'Veliki događaj: plakat, LinkedIn, objave, story, akreditacija, prezentacija i certifikat.',
      brief: { goal: 'Predstaviti forum partnerima i sudionicima.', message: 'Forum mladih o budućnosti rada, obrazovanja i održivosti.',
        audience: 'Studenti, partneri, mediji', channels: ['Instagram', 'LinkedIn', 'Web', 'Tisak', 'Prezentacija'] },
      items: [
        { tpl: 'plakat', size: 'poster', title: 'Glavni plakat', channel: 'Tisak', day: 0 },
        { tpl: 'linkedin', size: 'li-banner', title: 'LinkedIn banner', channel: 'LinkedIn', day: 0 },
        { tpl: 'prijave', size: 'ig-post', title: 'Objava — kotizacije otvorene', channel: 'Instagram', day: 1 },
        { tpl: 'govornik', size: 'ig-portrait', title: 'Govornik — najava', channel: 'Instagram', day: 4 },
        { tpl: 'citat', size: 'ig-post', title: 'Citat govornika', channel: 'Instagram', day: 6 },
        { tpl: 'story', size: 'ig-story', title: 'Story — odbrojavanje', channel: 'Instagram', day: 10 },
        { tpl: null, size: 'badge', title: 'Akreditacija', channel: 'Tisak', day: 12 },
        { tpl: 'prezentacija', size: 'presentation', title: 'Uvodna prezentacija', channel: 'Prezentacija', day: 14 },
        { tpl: 'certifikat', size: 'certificate', title: 'Certifikat', channel: 'Tisak', day: 14 }
      ]
    }
  ];

  window.YS_TEMPLATES = { TEMPLATES, TEXT_COMBOS, CAMPAIGNS, H, S, B };

  /* ---------- predlošci iz baze (admin ih dodaje, mijenja i skriva; vide ih svi) ---------- */
  if (window.Carousel) TEMPLATES.unshift(window.Carousel.TEMPLATE);
  const BUILTIN = TEMPLATES.slice();
  const fromRow = r => ({ id: r.builtin_id || r.id, dbId: r.id, builtinId: r.builtin_id || null, name: r.name, size: r.size || `${r.width} × ${r.height}`,
    w: r.width, h: r.height, pages: r.pages, json: true, thumb: r.thumbnail || null, rev: r.updated_at });
  let ROWS = [];
  async function load() {
    ROWS = await Store.listTemplates();
    TEMPLATES.length = 0;
    BUILTIN.forEach(b => {
      const r = ROWS.find(x => x.builtin_id === b.id);
      if (r && r.hidden) return;
      if (r && r.pages && r.pages.length) TEMPLATES.push(fromRow(r));
      else TEMPLATES.push(Object.assign(b, { builtinId: b.id, dbId: r ? r.id : null }));
    });
    ROWS.filter(r => !r.builtin_id && !r.hidden).forEach(r => TEMPLATES.push(fromRow(r)));
    window.dispatchEvent(new Event('ys-templates'));
    return TEMPLATES;
  }
  const hiddenBuiltins = () => BUILTIN.filter(b => ROWS.some(r => r.builtin_id === b.id && r.hidden));
  const changedBuiltins = () => BUILTIN.filter(b => ROWS.some(r => r.builtin_id === b.id && !r.hidden && r.pages && r.pages.length));
  const rowFor = builtinId => ROWS.find(r => r.builtin_id === builtinId);
  async function hide(t) {
    if (t.builtinId) await Store.saveTemplate({ ...(rowFor(t.builtinId) ? { id: rowFor(t.builtinId).id } : {}), builtin_id: t.builtinId, name: t.name, size: t.size, width: t.w, height: t.h, hidden: true });
    else await Store.deleteTemplate(t.dbId);
    await load();
  }
  async function restore(builtinId) { const r = rowFor(builtinId); if (r) await Store.deleteTemplate(r.id); await load(); }
  async function save({ dbId, builtinId, name, size, w, h, pages, thumbnail }) {
    let id = dbId || null;
    if (!id && builtinId && rowFor(builtinId)) id = rowFor(builtinId).id;
    const row = await Store.saveTemplate({ ...(id ? { id } : {}), builtin_id: builtinId || null, name, size, width: w, height: h, pages, thumbnail, hidden: false });
    await load();
    return row;
  }

  Object.assign(window.YS_TEMPLATES, { BUILTIN, load, hide, restore, save, hiddenBuiltins, changedBuiltins });
})();
