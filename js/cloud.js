/* =========================================================
   Nuvem (Supabase): contas de usuário, sincronização das
   músicas e pastas entre aparelhos e atualização em tempo real.
   Sem config.js preenchido, o app funciona só neste aparelho.
   ========================================================= */
window.Cifra = window.Cifra || {};
(function (C) {
  const cfg = window.CIFRA_CONFIG || {};
  const Cloud = (C.Cloud = {});
  Cloud.configured = !!(cfg.supabaseUrl && cfg.supabaseKey && window.supabase);
  let sb = null, user = null, channel = null;
  let pushT = null, retryT = null, pushing = false, again = false;
  Cloud.status = 'idle';
  Cloud.onStatus = null;
  Cloud.onRemote = null;

  if (Cloud.configured) {
    sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  }
  Cloud.client = () => sb;
  Cloud.user = () => user;

  function setStatus(s) { Cloud.status = s; Cloud.onStatus && Cloud.onStatus(s); }

  // ---------- autenticação ----------
  const MSG = [
    [/invalid login credentials/i, 'E-mail ou senha incorretos.'],
    [/already registered|already been registered|user already exists/i, 'Este e-mail já tem uma conta. Use “Entrar”.'],
    [/email not confirmed/i, 'Confirme seu e-mail: abra o link que enviamos para a sua caixa de entrada.'],
    [/password should be at least|at least 6/i, 'A senha precisa ter pelo menos 6 caracteres.'],
    [/rate limit|too many/i, 'Muitas tentativas. Espere um pouco e tente de novo.'],
    [/invalid email|unable to validate email/i, 'E-mail inválido.'],
    [/failed to fetch|network/i, 'Sem conexão com a internet.'],
  ];
  Cloud.errorText = (e) => { const m = (e && (e.message || e.error_description)) || String(e); const f = MSG.find(([re]) => re.test(m)); return f ? f[1] : m; };

  Cloud.getUser = async function () {
    if (!sb) return null;
    const { data } = await sb.auth.getSession();
    user = data.session ? data.session.user : null;
    return user;
  };
  Cloud.signIn = async (email, password) => { const { data, error } = await sb.auth.signInWithPassword({ email, password }); if (error) throw error; user = data.user; return user; };
  Cloud.signUp = async (email, password, name) => {
    const { data, error } = await sb.auth.signUp({ email, password, options: { data: { name }, emailRedirectTo: location.origin + location.pathname } });
    if (error) throw error;
    if (data.user && data.user.identities && data.user.identities.length === 0) throw new Error('already registered');
    user = data.session ? data.user : null;
    return { user, needsConfirm: !data.session };
  };
  Cloud.resetPassword = async (email) => { const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname }); if (error) throw error; };
  Cloud.updatePassword = async (password) => { const { error } = await sb.auth.updateUser({ password }); if (error) throw error; };
  Cloud.updateName = async (name) => { const { data, error } = await sb.auth.updateUser({ data: { name } }); if (error) throw error; user = data.user; };
  Cloud.signOut = async () => { await flush(); if (channel) sb.removeChannel(channel); channel = null; await sb.auth.signOut(); user = null; };
  Cloud.onAuth = (fn) => sb && sb.auth.onAuthStateChange((ev, session) => fn(ev, session));
  Cloud.displayName = () => (user && ((user.user_metadata && user.user_metadata.name) || user.email.split('@')[0])) || '';

  // ---------- hash para saber o que mudou ----------
  function hash(str) { let h = 5381; for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0; return (h >>> 0).toString(36) + ':' + str.length; }
  const songHash = (s) => hash(JSON.stringify(s));
  const folderRec = (f) => ({ id: f.id, name: f.name, parentId: f.parentId || null, createdAt: f.createdAt || 0 });
  const folderHash = (f) => hash(JSON.stringify(folderRec(f)));
  function syncState(db) { if (!db.sync) db.sync = { songs: {}, folders: {} }; return db.sync; }

  // ---------- baixar e mesclar ----------
  Cloud.pull = async function (db) {
    const sync = syncState(db);
    const [fr, sr] = await Promise.all([
      sb.from('cifra_folders').select('id,name,parent_id,created_at'),
      sb.from('cifra_songs').select('id,data,updated_at'),
    ]);
    if (fr.error) throw fr.error;
    if (sr.error) throw sr.error;
    // músicas
    const remote = new Map(sr.data.map((r) => [r.id, r]));
    const songs = [];
    remote.forEach((r) => {
      const local = db.songs.find((s) => s.id === r.id);
      const remoteSong = C.migrateSong(Object.assign({}, r.data, { id: r.id }));
      if (local && (local.updatedAt || 0) > (r.updated_at || 0) && songHash(local) !== sync.songs[r.id]) songs.push(local); // mudança local ainda não enviada
      else { songs.push(remoteSong); sync.songs[r.id] = songHash(remoteSong); }
    });
    db.songs.forEach((s) => {
      if (remote.has(s.id)) return;
      if (sync.songs[s.id]) delete sync.songs[s.id]; // apagada em outro aparelho
      else songs.push(s); // nova, ainda não enviada
    });
    // pastas
    const rf = new Map(fr.data.map((r) => [r.id, r]));
    const folders = [];
    rf.forEach((r) => {
      const local = db.folders.find((f) => f.id === r.id);
      const remoteF = { id: r.id, name: r.name, parentId: r.parent_id || null, createdAt: r.created_at || 0 };
      if (local && folderHash(local) !== sync.folders[r.id] && sync.folders[r.id] !== undefined && folderHash(remoteF) === sync.folders[r.id]) folders.push(local);
      else { folders.push(remoteF); sync.folders[r.id] = folderHash(remoteF); }
    });
    db.folders.forEach((f) => {
      if (rf.has(f.id)) return;
      if (sync.folders[f.id]) delete sync.folders[f.id];
      else folders.push(f);
    });
    db.songs.splice(0, db.songs.length, ...songs);
    db.folders.splice(0, db.folders.length, ...folders);
    return db;
  };

  // ---------- enviar mudanças ----------
  Cloud.schedulePush = function () {
    if (!user) return;
    clearTimeout(pushT);
    setStatus('pending');
    pushT = setTimeout(push, 900);
  };

  async function push() {
    if (!user || !C.db) return;
    if (pushing) { again = true; return; }
    pushing = true;
    const db = C.db();
    const sync = syncState(db);
    try {
      setStatus('saving');
      const changedF = db.folders.filter((f) => folderHash(f) !== sync.folders[f.id]);
      const changedS = db.songs.filter((s) => songHash(s) !== sync.songs[s.id]);
      const ids = new Set(db.songs.map((s) => s.id)), fids = new Set(db.folders.map((f) => f.id));
      const delS = Object.keys(sync.songs).filter((id) => !ids.has(id));
      const delF = Object.keys(sync.folders).filter((id) => !fids.has(id));
      if (changedF.length) {
        const hashes = changedF.map(folderHash);
        const { error } = await sb.from('cifra_folders').upsert(changedF.map((f) => ({ user_id: user.id, id: f.id, name: f.name, parent_id: f.parentId || null, created_at: f.createdAt || Date.now() })), { onConflict: 'user_id,id' });
        if (error) throw error;
        changedF.forEach((f, i) => (sync.folders[f.id] = hashes[i]));
      }
      if (changedS.length) {
        const hashes = changedS.map(songHash);
        const { error } = await sb.from('cifra_songs').upsert(changedS.map((s) => ({ user_id: user.id, id: s.id, folder_id: s.folderId || null, title: s.title || '', artist: s.artist || '', data: s, updated_at: s.updatedAt || Date.now() })), { onConflict: 'user_id,id' });
        if (error) throw error;
        changedS.forEach((s, i) => (sync.songs[s.id] = hashes[i]));
      }
      if (delS.length) { const { error } = await sb.from('cifra_songs').delete().in('id', delS); if (error) throw error; delS.forEach((id) => delete sync.songs[id]); }
      if (delF.length) { const { error } = await sb.from('cifra_folders').delete().in('id', delF); if (error) throw error; delF.forEach((id) => delete sync.folders[id]); }
      C.saveLocalOnly();
      setStatus('synced');
      clearTimeout(retryT);
    } catch (e) {
      console.warn('Falha ao sincronizar', e);
      setStatus('offline');
      clearTimeout(retryT);
      retryT = setTimeout(push, 15000);
    } finally {
      pushing = false;
      if (again) { again = false; push(); }
    }
  }
  async function flush() { clearTimeout(pushT); await push(); }
  Cloud.flush = flush;
  window.addEventListener('online', () => user && push());

  // ---------- tempo real (outros aparelhos) ----------
  Cloud.subscribe = function () {
    if (!sb || !user || channel) return;
    channel = sb.channel('cifras-' + user.id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cifra_songs', filter: `user_id=eq.${user.id}` }, (p) => applyRemote('song', p))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cifra_folders', filter: `user_id=eq.${user.id}` }, (p) => applyRemote('folder', p))
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'cifra_songs' }, (p) => applyRemote('song', p))
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'cifra_folders' }, (p) => applyRemote('folder', p))
      .subscribe();
  };

  function applyRemote(type, p) {
    const db = C.db();
    const sync = syncState(db);
    if (p.eventType === 'DELETE') {
      const id = p.old && p.old.id;
      if (!id) return;
      if (type === 'song') { const i = db.songs.findIndex((s) => s.id === id); if (i < 0) return; db.songs.splice(i, 1); delete sync.songs[id]; }
      else { const i = db.folders.findIndex((f) => f.id === id); if (i < 0) return; db.folders.splice(i, 1); delete sync.folders[id]; }
      C.saveLocalOnly();
      Cloud.onRemote && Cloud.onRemote({ type, id, deleted: true });
      return;
    }
    const r = p.new;
    if (type === 'song') {
      const incoming = C.migrateSong(Object.assign({}, r.data, { id: r.id }));
      const h = songHash(incoming);
      const local = db.songs.find((s) => s.id === r.id);
      if (local && songHash(local) === h) { sync.songs[r.id] = h; return; }
      if (local && (local.updatedAt || 0) >= (r.updated_at || 0)) return;
      if (local) { Object.keys(local).forEach((k) => delete local[k]); Object.assign(local, incoming); }
      else db.songs.push(incoming);
      sync.songs[r.id] = h;
    } else {
      const incoming = { id: r.id, name: r.name, parentId: r.parent_id || null, createdAt: r.created_at || 0 };
      const h = folderHash(incoming);
      const local = db.folders.find((f) => f.id === r.id);
      if (local && folderHash(local) === h) { sync.folders[r.id] = h; return; }
      if (local) Object.assign(local, incoming); else db.folders.push(incoming);
      sync.folders[r.id] = h;
    }
    C.saveLocalOnly();
    Cloud.onRemote && Cloud.onRemote({ type, id: r.id });
  }
})(window.Cifra);
