/* YS27 — spremanje: Supabase (oblak) ili IndexedDB (lokalno u pregledniku) */
(function () {
  const cfg = window.YS27_CONFIG || {};
  const cloudConfigured = !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && window.supabase);
  let sb = null;
  if (cloudConfigured) {
    sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
  }
  const BUCKET = cfg.STORAGE_BUCKET || 'uploads';
  const UDOMAIN = cfg.USERNAME_DOMAIN || 'korisnici.ys27.app';
  const cleanUsername = u => String(u || '').trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
  const usernameEmail = u => `${cleanUsername(u)}@${UDOMAIN}`;

  /* ---------- mali IndexedDB omotač ---------- */
  const DB_NAME = 'ys27', DB_VER = 3;
  let dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      const req = indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains('designs')) d.createObjectStore('designs', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('uploads')) d.createObjectStore('uploads', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('brands')) d.createObjectStore('brands', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('projects')) d.createObjectStore('projects', { keyPath: 'id' });
      };
      req.onsuccess = () => res(req.result);
      req.onerror = () => rej(req.error);
    });
    return dbp;
  }
  async function idb(store, mode, fn) {
    const d = await db();
    return new Promise((res, rej) => {
      const tx = d.transaction(store, mode);
      const s = tx.objectStore(store);
      const r = fn(s);
      tx.oncomplete = () => res(r && 'result' in r ? r.result : undefined);
      tx.onerror = () => rej(tx.error);
    });
  }

  const uid = () => (crypto.randomUUID ? crypto.randomUUID() :
    'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16);
    }));

  /* Smanji sliku prije spremanja (štedi prostor) */
  function downscale(file, max = 2400, quality = 0.9) {
    if (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name || '')) {
      // SVG ostaje vektor (ne pretvaramo ga u sliku)
      return new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res({ dataUrl: String(fr.result).replace(/^data:[^;,]*/, 'data:image/svg+xml'), blob: file, type: 'image/svg+xml' }); fr.onerror = rej; fr.readAsDataURL(file); });
    }
    return new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => {
        const img = new Image();
        img.onload = () => {
          const s = Math.min(1, max / Math.max(img.width, img.height));
          if (s === 1 && file.size < 1.5e6) return res({ dataUrl: fr.result, blob: file, type: file.type });
          const c = document.createElement('canvas');
          c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          const type = file.type === 'image/png' || file.type === 'image/svg+xml' ? 'image/png' : 'image/jpeg';
          c.toBlob(blob => res({ dataUrl: c.toDataURL(type, quality), blob, type }), type, quality);
        };
        img.onerror = rej;
        img.src = fr.result;
      };
      fr.onerror = rej;
      fr.readAsDataURL(file);
    });
  }

  const Store = {
    cloudConfigured,
    mode: 'local',
    user: null,
    profile: null,
    cleanUsername,
    isInternalEmail: e => String(e || '').endsWith('@' + UDOMAIN),

    async init() {
      if (!sb) return null;
      const { data } = await sb.auth.getSession();
      if (data && data.session) { this.user = data.session.user; this.mode = 'cloud'; await this.loadProfile(); }
      return this.user;
    },

    async loadProfile() {
      this.profile = null;
      if (this.mode !== 'cloud' || !this.user) return null;
      const { data } = await sb.from('profiles').select('*').eq('id', this.user.id).maybeSingle();
      this.profile = data || { id: this.user.id, username: (this.user.user_metadata || {}).username || (this.user.email || '').split('@')[0], is_admin: false };
      return this.profile;
    },

    get displayName() {
      if (this.mode !== 'cloud' || !this.user) return 'Lokalno (bez računa)';
      return (this.profile && this.profile.username) || this.user.email;
    },

    /* Prijava korisničkim imenom (ili e-mailom za starije račune) */
    async signIn(login, password) {
      const email = login.includes('@') ? login.trim() : usernameEmail(login);
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw error;
      this.user = data.user; this.mode = 'cloud';
      await this.loadProfile();
      return data.user;
    },

    async usernameAvailable(username) {
      const { data, error } = await sb.rpc('ys_username_available', { name: username });
      if (error) throw error;
      return !!data;
    },

    async signUp(username, password) {
      const u = cleanUsername(username);
      if (!(await this.usernameAvailable(u))) { const e = new Error('Korisničko ime je zauzeto.'); e.code = 'taken'; throw e; }
      const { data, error } = await sb.auth.signUp({ email: usernameEmail(u), password, options: { data: { username: u } } });
      if (error) throw error;
      if (data.session) { this.user = data.user; this.mode = 'cloud'; await this.loadProfile(); }
      return data;
    },

    async signOut() {
      if (sb && this.mode === 'cloud') await sb.auth.signOut();
      this.user = null; this.profile = null; this.mode = 'local';
    },

    useLocal() { this.mode = 'local'; this.user = null; this.profile = null; },

    /* ---------- dizajni ---------- */
    // projectId: undefined = osobni dizajni (bez projekta), string = dizajni tog projekta
    async listDesigns(projectId) {
      const cols = 'id,title,width,height,thumbnail,updated_at,project_id,status,publish_at,channel,user_id';
      if (this.mode === 'cloud') {
        let q = sb.from('designs').select(cols).order('updated_at', { ascending: false });
        q = projectId ? q.eq('project_id', projectId) : q.is('project_id', null);
        const { data, error } = await q;
        if (error) throw error;
        return data;
      }
      const all = await idb('designs', 'readonly', s => s.getAll());
      return (all || []).filter(d => projectId ? d.project_id === projectId : !d.project_id)
        .map(d => ({ id: d.id, title: d.title, width: d.width, height: d.height, thumbnail: d.thumbnail,
          updated_at: d.updated_at, project_id: d.project_id || null, status: d.status || 'draft',
          publish_at: d.publish_at || null, channel: d.channel || null }))
        .sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''));
    },

    async getDesign(id) {
      if (this.mode === 'cloud') {
        const { data, error } = await sb.from('designs').select('*').eq('id', id).single();
        if (error) throw error;
        return data;
      }
      return idb('designs', 'readonly', s => s.get(id));
    },

    async saveDesign(d) {
      const rec = { id: d.id || uid(), title: d.title || 'Bez naslova', width: d.width, height: d.height,
        pages: d.pages, thumbnail: d.thumbnail || null, updated_at: new Date().toISOString(),
        project_id: d.project_id || null, status: d.status || 'draft', publish_at: d.publish_at || null, channel: d.channel || null };
      if (this.mode === 'cloud') {
        const { error } = await sb.from('designs').upsert(rec);
        if (error) throw error;
      } else {
        await idb('designs', 'readwrite', s => s.put(rec));
      }
      return rec;
    },

    /* Promijeni samo podatke o dizajnu (status, datum, kanal, naslov) bez stranica */
    async patchDesign(id, fields) {
      const f = { ...fields, updated_at: new Date().toISOString() };
      if (this.mode === 'cloud') {
        const { error } = await sb.from('designs').update(f).eq('id', id);
        if (error) throw error;
        return;
      }
      const d = await idb('designs', 'readonly', s => s.get(id));
      if (d) await idb('designs', 'readwrite', s => s.put({ ...d, ...f }));
    },

    async deleteDesign(id) {
      if (this.mode === 'cloud') {
        const { error } = await sb.from('designs').delete().eq('id', id);
        if (error) throw error;
      } else {
        await idb('designs', 'readwrite', s => s.delete(id));
      }
    },

    async duplicateDesign(id) {
      const d = await this.getDesign(id);
      return this.saveDesign({ ...d, id: uid(), title: d.title + ' (kopija)' });
    },

    /* ---------- javni link za prezentaciju ---------- */
    async getShare(designId) {
      if (!sb || this.mode !== 'cloud') return null;
      const { data, error } = await sb.from('design_shares').select('token').eq('design_id', designId).maybeSingle();
      if (error) throw error;
      return data ? data.token : null;
    },
    async createShare(designId) {
      const { data, error } = await sb.from('design_shares').insert({ design_id: designId }).select('token').single();
      if (error) throw error;
      return data.token;
    },
    async deleteShare(designId) {
      const { error } = await sb.from('design_shares').delete().eq('design_id', designId);
      if (error) throw error;
    },
    async sharedPresentation(token) {
      if (!sb) throw new Error('Nema veze s poslužiteljem');
      const { data, error } = await sb.rpc('ys_shared_presentation', { p_token: token });
      if (error) throw error;
      return data;
    },

    /* ---------- predlošci (vide svi, mijenjaju administratori) ---------- */
    async listTemplates() {
      if (!sb) return [];
      const { data, error } = await sb.from('templates').select('*').order('sort').order('created_at');
      if (error) { console.warn('Predlošci iz baze nisu učitani:', error.message); return []; }
      return data || [];
    },
    async saveTemplate(t) {
      if (!sb || this.mode !== 'cloud') throw new Error('Prijavi se kao administrator');
      const row = { ...t, updated_at: new Date().toISOString() };
      const { id, ...fields } = row;
      const q = id ? sb.from('templates').update(fields).eq('id', id) : sb.from('templates').insert(fields);
      const { data, error } = await q.select().single();
      if (error) throw error;
      return data;
    },
    async deleteTemplate(id) {
      const { error } = await sb.from('templates').delete().eq('id', id);
      if (error) throw error;
    },

    /* ---------- projekti (kampanje) ---------- */
    /* Moji projekti: vlastiti + oni u koje sam pozvan (admin ostale vidi u Admin panelu) */
    async listProjects() {
      if (this.mode === 'cloud') {
        const me = this.user.id;
        const { data: mem, error: e1 } = await sb.from('project_members').select('project_id').eq('user_id', me);
        if (e1) throw e1;
        const ids = (mem || []).map(m => m.project_id);
        let q = sb.from('projects').select('*').order('updated_at', { ascending: false });
        q = ids.length ? q.or(`owner_id.eq.${me},id.in.(${ids.join(',')})`) : q.eq('owner_id', me);
        const { data, error } = await q;
        if (error) throw error;
        return data;
      }
      const all = await idb('projects', 'readonly', s => s.getAll());
      return (all || []).sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''));
    },

    async getProject(id) {
      if (this.mode === 'cloud') {
        const { data, error } = await sb.from('projects').select('*').eq('id', id).single();
        if (error) throw error;
        return data;
      }
      return idb('projects', 'readonly', s => s.get(id));
    },

    async saveProject(p) {
      const now = new Date().toISOString();
      const rec = { id: p.id || uid(), name: p.name || 'Nova kampanja', data: p.data || {}, created_at: p.created_at || now, updated_at: now };
      if (this.mode === 'cloud') {
        const { data, error } = await sb.from('projects').upsert(rec).select().single();
        if (error) throw error;
        return data;
      }
      rec.owner_id = 'local';
      await idb('projects', 'readwrite', s => s.put(rec));
      return rec;
    },

    async deleteProject(id) {
      const designs = await this.listDesigns(id);
      for (const d of designs) await this.deleteDesign(d.id);
      if (this.mode === 'cloud') {
        const { error } = await sb.from('projects').delete().eq('id', id);
        if (error) throw error;
      } else {
        await idb('projects', 'readwrite', s => s.delete(id));
      }
    },

    async usernames(ids) {
      if (this.mode !== 'cloud' || !ids.length) return {};
      const { data } = await sb.from('profiles').select('id,username').in('id', ids);
      return Object.fromEntries((data || []).map(p => [p.id, p.username]));
    },
    async listMembers(projectId) {
      if (this.mode !== 'cloud') return [];
      const { data, error } = await sb.from('project_members').select('user_id,role,created_at').eq('project_id', projectId).order('created_at');
      if (error) throw error;
      const names = await this.usernames(data.map(m => m.user_id));
      return data.map(m => ({ ...m, username: names[m.user_id] || '(nepoznat)' }));
    },
    async addMember(projectId, username) {
      const u = cleanUsername(username);
      const { data: prof } = await sb.from('profiles').select('id').eq('username', u).maybeSingle();
      if (!prof) throw new Error(`Korisnik "${u}" ne postoji. Neka se prvo registrira u YS27.`);
      const { error } = await sb.from('project_members').insert({ project_id: projectId, user_id: prof.id, role: 'editor' });
      if (error) throw error;
    },
    async removeMember(projectId, userId) {
      const { error } = await sb.from('project_members').delete().eq('project_id', projectId).eq('user_id', userId);
      if (error) throw error;
    },

    /* ---------- administracija ---------- */
    async admin(fn, args) {
      const { data, error } = await sb.rpc(fn, args || {});
      if (error) throw error;
      return data;
    },

    newId: uid,

    /* ---------- prijenosi slika ---------- */
    async uploadImage(file) {
      const { dataUrl, blob, type } = await downscale(file);
      if (this.mode === 'cloud') {
        const ext = type === 'image/png' ? 'png' : type === 'image/svg+xml' ? 'svg' : 'jpg';
        const path = `${this.user.id}/${uid()}.${ext}`;
        const { error } = await sb.storage.from(BUCKET).upload(path, blob, { contentType: type, upsert: false });
        if (error) throw error;
        const { data } = sb.storage.from(BUCKET).getPublicUrl(path);
        return data.publicUrl;
      }
      await idb('uploads', 'readwrite', s => s.put({ id: uid(), url: dataUrl, created_at: new Date().toISOString() }));
      return dataUrl;
    },

    /* ---------- brendovi ---------- */
    async listBrands() {
      if (this.mode === 'cloud') {
        const { data, error } = await sb.from('brands').select('*').order('created_at', { ascending: true });
        if (error) throw error;
        return data;
      }
      const all = await idb('brands', 'readonly', s => s.getAll());
      return (all || []).sort((a, b) => (a.created_at || '').localeCompare(b.created_at || ''));
    },

    async saveBrand(b) {
      const now = new Date().toISOString();
      const rec = { id: b.id || uid(), name: b.name || 'Novi brend', data: b.data || {},
        created_at: b.created_at || now, updated_at: now };
      if (this.mode === 'cloud') {
        const { error } = await sb.from('brands').upsert(rec);
        if (error) throw error;
      } else {
        await idb('brands', 'readwrite', s => s.put(rec));
      }
      return rec;
    },

    async deleteBrand(id) {
      if (this.mode === 'cloud') {
        const { error } = await sb.from('brands').delete().eq('id', id);
        if (error) throw error;
      } else {
        await idb('brands', 'readwrite', s => s.delete(id));
      }
    },

    /* Datoteka za brend (logo, element, font). Rasterske slike se smanje, SVG i fontovi ostaju kakvi jesu. */
    async uploadBrandAsset(file) {
      const raster = /^image\/(png|jpe?g|webp|gif)$/.test(file.type);
      let blob = file, type = file.type, dataUrl = null;
      if (raster) ({ dataUrl, blob, type } = await downscale(file));
      if (!type) {
        const ext = (file.name.split('.').pop() || '').toLowerCase();
        type = { woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf', svg: 'image/svg+xml' }[ext] || 'application/octet-stream';
      }
      if (this.mode === 'cloud') {
        const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
        const path = `${this.user.id}/brand/${uid()}.${raster && type === 'image/jpeg' ? 'jpg' : ext}`;
        const { error } = await sb.storage.from(BUCKET).upload(path, blob, { contentType: type, upsert: false });
        if (error) throw error;
        return sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
      }
      if (dataUrl) return dataUrl;
      return new Promise((res, rej) => {
        const fr = new FileReader();
        fr.onload = () => res(String(fr.result).replace(/^data:[^;,]*/, 'data:' + type));
        fr.onerror = rej;
        fr.readAsDataURL(blob);
      });
    },

    async listUploads() {
      if (this.mode === 'cloud') {
        const { data, error } = await sb.storage.from(BUCKET).list(this.user.id, {
          limit: 200, sortBy: { column: 'created_at', order: 'desc' } });
        if (error) return [];
        return data.filter(f => f.id && f.name && !f.name.startsWith('.')).map(f =>
          sb.storage.from(BUCKET).getPublicUrl(`${this.user.id}/${f.name}`).data.publicUrl);
      }
      const all = await idb('uploads', 'readonly', s => s.getAll());
      return (all || []).sort((a, b) => b.created_at.localeCompare(a.created_at)).map(u => u.url);
    }
  };

  window.Store = Store;
})();
