/* YS27 — vizualni identitet: boje, fontovi, formati, mozaik oblici */
(function () {
  const COLORS = [
    { name: 'YS ljubičasta', hex: '#7053C7' },
    { name: 'Tamna ljubičasta', hex: '#331B65' },
    { name: 'Lavanda', hex: '#A78BF9' },
    { name: 'Sunce', hex: '#F7C95A' },
    { name: 'Narančasta', hex: '#F0965A' },
    { name: 'Magla', hex: '#F1EFFD' },
    { name: 'Bijela', hex: '#FFFFFF' },
    { name: 'Tinta', hex: '#1D1238' }
  ];

  const EXTRA_COLORS = ['#000000', '#4B4168', '#8A8A9E', '#D9D6E5', '#E5484D', '#F76B15', '#FFC53D',
    '#46A758', '#12A594', '#0090FF', '#3E63DD', '#8E4EC6', '#D6409F', '#FFE7C2'];

  const BRAND_FONTS = [
    { family: 'Unbounded', weight: 800, role: 'Naslovi' },
    { family: 'Raleway', weight: 800, role: 'Podnaslovi' },
    { family: 'Lato', weight: 400, role: 'Tekst' }
  ];

  const FONTS = ['Unbounded', 'Raleway', 'Lato', 'Montserrat', 'Poppins', 'Inter', 'Space Grotesk',
    'Playfair Display', 'DM Serif Display', 'Merriweather', 'Bebas Neue', 'Oswald', 'Archivo Black',
    'Roboto', 'Nunito', 'Rubik', 'Caveat', 'Pacifico', 'Permanent Marker', 'Courier Prime'];

  const loaded = new Set(['Unbounded', 'Raleway', 'Lato']);

  /* Vlastiti fontovi (preneseni u brend) — učitavaju se preko FontFace API-ja */
  const custom = new Map(); // family -> { url, face, promise }
  function registerFont(family, url) {
    if (!family || !url) return;
    const cur = custom.get(family);
    if (cur && cur.url === url) return;
    custom.set(family, { url, face: null, promise: null });
  }
  function isCustomFont(family) { return custom.has(family); }
  function customFonts() { return [...custom.keys()]; }
  async function loadCustom(family) {
    const c = custom.get(family);
    if (!c.promise) {
      c.face = new FontFace(family, `url("${c.url}")`);
      c.promise = c.face.load().then(f => { document.fonts.add(f); }).catch(e => console.warn('Font se nije učitao', family, e));
    }
    return c.promise;
  }

  async function loadFont(family) {
    if (!family) return;
    if (custom.has(family)) return loadCustom(family);
    if (!loaded.has(family)) {
      loaded.add(family);
      const l = document.createElement('link');
      l.rel = 'stylesheet';
      l.href = 'https://fonts.googleapis.com/css2?family=' + family.replace(/ /g, '+') +
        ':ital,wght@0,400;0,700;0,800;1,400;1,700&display=swap';
      document.head.appendChild(l);
      await new Promise(r => { l.onload = r; l.onerror = r; setTimeout(r, 2500); });
    }
    try {
      await Promise.all([
        document.fonts.load(`400 20px "${family}"`),
        document.fonts.load(`700 20px "${family}"`),
        document.fonts.load(`800 20px "${family}"`)
      ]);
    } catch (e) { /* tiho */ }
  }

  const SIZES = [
    { id: 'ig-post', name: 'Instagram objava', w: 1080, h: 1080, group: 'Društvene mreže' },
    { id: 'ig-portrait', name: 'Instagram portret', w: 1080, h: 1350, group: 'Društvene mreže' },
    { id: 'ig-story', name: 'Story / Reel', w: 1080, h: 1920, group: 'Društvene mreže' },
    { id: 'fb-post', name: 'Facebook objava', w: 1200, h: 630, group: 'Društvene mreže' },
    { id: 'fb-cover', name: 'Facebook naslovna', w: 1640, h: 624, group: 'Društvene mreže' },
    { id: 'fb-event', name: 'Facebook događaj', w: 1920, h: 1005, group: 'Društvene mreže' },
    { id: 'li-post', name: 'LinkedIn objava', w: 1200, h: 1200, group: 'Društvene mreže' },
    { id: 'li-banner', name: 'LinkedIn banner', w: 1584, h: 396, group: 'Društvene mreže' },
    { id: 'yt-thumb', name: 'YouTube minijatura', w: 1280, h: 720, group: 'Društvene mreže' },
    { id: 'presentation', name: 'Prezentacija 16:9', w: 1920, h: 1080, group: 'Prezentacije' },
    { id: 'a4', name: 'A4 dokument', w: 2480, h: 3508, group: 'Ispis' },
    { id: 'poster', name: 'Plakat 50×70', w: 2480, h: 3472, group: 'Ispis' },
    { id: 'flyer', name: 'Letak A5', w: 1748, h: 2480, group: 'Ispis' },
    { id: 'card', name: 'Posjetnica', w: 1050, h: 600, group: 'Ispis' },
    { id: 'certificate', name: 'Certifikat', w: 3508, h: 2480, group: 'Ispis' },
    { id: 'badge', name: 'Akreditacija', w: 1050, h: 1500, group: 'Ispis' }
  ];

  /* Oblici u kutiji 100×100 (SVG path). Mozaik oblici dolaze iz YS identiteta. */
  const SHAPES = [
    { id: 'rect', name: 'Kvadrat', d: 'M0 0H100V100H0Z' },
    { id: 'rounded', name: 'Zaobljeni', d: 'M20 0H80A20 20 0 0 1 100 20V80A20 20 0 0 1 80 100H20A20 20 0 0 1 0 80V20A20 20 0 0 1 20 0Z' },
    { id: 'circle', name: 'Krug', d: 'M50 0A50 50 0 1 1 49.99 0Z' },
    { id: 'quarter', name: 'Četvrtina kruga', d: 'M0 100V0A100 100 0 0 1 100 100Z' },
    { id: 'half', name: 'Polukrug', d: 'M0 100A50 50 0 0 1 100 100Z', h: 50, vb: '0 50 100 50' },
    { id: 'leaf', name: 'List', d: 'M0 100A100 100 0 0 1 100 0A100 100 0 0 1 0 100Z' },
    { id: 'drop', name: 'Kap', d: 'M0 0H50A50 50 0 0 1 100 50V50A50 50 0 0 1 50 100A50 50 0 0 1 0 50Z' },
    { id: 'arch', name: 'Luk', d: 'M0 100V50A50 50 0 0 1 100 50V100Z' },
    { id: 'triangle', name: 'Trokut', d: 'M50 0L100 100H0Z' },
    { id: 'rtriangle', name: 'Pravokutni trokut', d: 'M0 0L100 100H0Z' },
    { id: 'diamond', name: 'Romb', d: 'M50 0L100 50L50 100L0 50Z' },
    { id: 'hexagon', name: 'Šesterokut', d: 'M25 3H75L100 50L75 97H25L0 50Z' },
    { id: 'star', name: 'Zvijezda', d: 'M50 0L61.8 35.4H99L69 57.3L80.9 92.7L50 70.8L19.1 92.7L31 57.3L1 35.4H38.2Z' },
    { id: 'heart', name: 'Srce', d: 'M50 92L8 50A24 24 0 0 1 50 14A24 24 0 0 1 92 50Z' },
    { id: 'arrow', name: 'Strelica', d: 'M0 35H60V10L100 50L60 90V65H0Z' },
    { id: 'bubble', name: 'Oblačić', d: 'M10 0H90A10 10 0 0 1 100 10V65A10 10 0 0 1 90 75H40L18 98V75H10A10 10 0 0 1 0 65V10A10 10 0 0 1 10 0Z' },
    { id: 'ring', name: 'Prsten', ring: true, d: 'M50 0A50 50 0 1 1 49.99 0ZM50 25A25 25 0 1 0 50.01 25Z' },
    { id: 'plus', name: 'Plus', d: 'M35 0H65V35H100V65H65V100H35V65H0V35H35Z' },
    { id: 'cross-half', name: 'Polukrug bočni', d: 'M0 0A50 50 0 0 1 0 100Z', vb: '0 0 50 100' },
    { id: 'blob', name: 'Mrlja', d: 'M52 2C78 0 100 20 98 48C96 76 80 98 50 98C22 98 2 80 2 52C2 26 26 4 52 2Z' }
  ];

  const MOSAIC_TILES = ['rect', 'circle', 'quarter', 'leaf', 'drop', 'arch', 'ring'];
  const MOSAIC_COLORS = ['#7053C7', '#331B65', '#A78BF9', '#F7C95A', '#F0965A', '#F1EFFD'];

  function shapeById(id) { return SHAPES.find(s => s.id === id); }

  /* SVG markup za ikonu / CSS dekoraciju */
  function shapeSVG(id, fill, rot = 0, bg = null) {
    const s = shapeById(id);
    const vb = s.vb || '0 0 100 100';
    return `<svg viewBox="${vb}" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:100%;display:block">` +
      (bg ? `<rect x="-1" y="-1" width="102" height="102" fill="${bg}" style="stroke:none"/>` : '') +
      `<path d="${s.d}" fill="${fill}" fill-rule="evenodd" style="stroke:none" transform="rotate(${rot} 50 50)"/></svg>`;
  }

  /* Pseudo-slučajni generator s pomakom (seed) — mozaik je uvijek isti za isti seed */
  function rng(seed) { let x = seed || 1; return () => (x = (x * 16807) % 2147483647) / 2147483647; }

  function mosaicCells(n, seed) {
    const r = rng(seed);
    const cells = [];
    for (let i = 0; i < n; i++) {
      const bgI = Math.floor(r() * MOSAIC_COLORS.length);
      let fgI = Math.floor(r() * MOSAIC_COLORS.length);
      if (fgI === bgI) fgI = (fgI + 2) % MOSAIC_COLORS.length;
      cells.push({
        shape: MOSAIC_TILES[Math.floor(r() * MOSAIC_TILES.length)],
        bg: MOSAIC_COLORS[bgI], fg: MOSAIC_COLORS[fgI], rot: [0, 90, 180, 270][Math.floor(r() * 4)]
      });
    }
    return cells;
  }

  function fillMosaicEl(el, count, seed) {
    el.innerHTML = mosaicCells(count, seed).map(c =>
      `<div>${shapeSVG(c.shape, c.fg, c.rot, c.bg)}</div>`).join('');
  }

  window.YS = { COLORS, EXTRA_COLORS, BRAND_FONTS, FONTS, SIZES, SHAPES, MOSAIC_COLORS,
    loadFont, registerFont, isCustomFont, customFonts, customFontUrl: f => custom.has(f) ? custom.get(f).url : null, shapeById, shapeSVG, mosaicCells, fillMosaicEl, rng };
})();
