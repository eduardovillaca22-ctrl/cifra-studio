/* =========================================================
   Nuvem (funções do Vercel + banco Neon): contas de usuário e
   sincronização das músicas e pastas entre aparelhos.
   Se o servidor não existir (ex.: abrindo o arquivo direto),
   o app funciona só neste aparelho.
   ========================================================= */
window.Cifra = window.Cifra || {};
(function (C) {
  const API = ((window.CIFRA_CONFIG && window.CIFRA_CONFIG.api) || 'api').replace(/\/$/, '');
  const Cloud = (C.Cloud = {});
  Cloud.configured = false;
  Cloud.canReset = false; // troca de senha por e-mail ainda não disponível
  let user = null;
  let pushT = null, retryT = null, pollT = null, pushing = false, again = false;
  Cloud.status = 'idle';
  Cloud.onStatus = null;
  Cloud.onRemote = null;
  Cloud.user = () => user;

  function setStatus(s) { Cloud.status = s; Cloud.onStatus && Cloud.onStatus(s); }

  async function api(path, opts = {}) {
    const r = await fetch(`${API}/${path}`, Object.assign({ credentials: 'same-origin', keepalive: opts.method === 'POST' && (opts.body || '').length < 60000, headers: { 'Content-Type': 'application/json' } }, opts));
    let data = {};
    try { data = await r.json(); } catch (e) { /* resposta vazia */ }
    if (!r.ok) { const err = new Error(data.error || 'HTTP ' + r.status); err.status = r.status; throw err; }
    return data;
  }

  // ---------- autenticação ----------
  const MSG = [
    [/invalid login credentials/i, 'E-mail ou senha incorretos.'],
    [/already registered/i, 'Este e-mail já tem uma conta. Use “Entrar”.'],
    [/at least 6/i, 'A senha precisa ter pelo menos 6 caracteres.'],
    [/wrong current password/i, 'A senha atual está incorreta.'],
    [/invalid email/i, 'E-mail inválido.'],
    [/not logged/i, 'Sua sessão expirou. Entre de novo.'],
    [/failed to fetch|network|load failed/i, 'Sem conexão com a internet.'],
    [/banco de dados não configurado/i, 'O servidor ainda não tem banco de dados configurado.'],
  ];
  Cloud.errorText = (e) => { const m = (e && e.message) || String(e); const f = MSG.find(([re]) => re.test(m)); return f ? f[1] : m; };

  // descobre se há servidor e se já existe sessão
  Cloud.detect = async function () {
    if (location.protocol === 'file:') return false;
    try {
      const d = await api('auth', { method: 'GET' });
      Cloud.configured = !!d.ok;
      user = d.user || null;
    } catch (e) {
      // 503 = servidor existe mas sem banco; 404 = sem servidor (ex.: GitHub Pages)
      Cloud.configured = false;
    }
    return Cloud.configured;
  };
  Cloud.getUser = async () => user;
  Cloud.signIn = async (email, password) => { const d = await api('auth', { method: 'POST', body: JSON.stringify({ action: 'login', email, password }) }); user = d.user; return user; };
  Cloud.signUp = async (email, password, name) => { const d = await api('auth', { method: 'POST', body: JSON.stringify({ action: 'signup', email, password, name }) }); user = d.user; return { user, needsConfirm: false }; };
  Cloud.resetPassword = async () => { throw new Error('Troca de senha por e-mail ainda não está disponível.'); };
  Cloud.updatePassword = async (newPassword, currentPassword) => { const d = await api('auth', { method: 'POST', body: JSON.stringify({ action: 'update', newPassword, currentPassword }) }); user = d.user; };
  Cloud.publicList = async (q) => (await api('public?q=' + encodeURIComponent(q || ''), { method: 'GET' })).songs;
  Cloud.publicGet = async (owner, id) => (await api('public?owner=' + encodeURIComponent(owner) + '&id=' + encodeURIComponent(id), { method: 'GET' })).song;
  Cloud.updateAvatar = async (avatar) => { const d = await api('auth', { method: 'POST', body: JSON.stringify({ action: 'update', avatar }) }); user = d.user; };
  Cloud.updateName = async (name) => { const d = await api('auth', { method: 'POST', body: JSON.stringify({ action: 'update', name }) }); user = d.user; };
  Cloud.signOut = async () => { try { await flush(); } catch (e) { /* offline */ } clearInterval(pollT); pollT = null; await api('auth', { method: 'POST', body: JSON.stringify({ action: 'logout' }) }).catch(() => {}); user = null; };
  Cloud.onAuth = () => {};
  Cloud.displayName = () => (user && (user.name || user.email.split('@')[0])) || '';

  // ---------- hash para saber o que mudou ----------
  function hash(str) { let h = 5381; for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0; return (h >>> 0).toString(36) + ':' + str.length; }
  const songHash = (s) => hash(JSON.stringify(s));
  const folderRec = (f) => Object.assign({ id: f.id, name: f.name, parentId: f.parentId || null, createdAt: f.createdAt || 0 }, f.image ? { image: f.image } : {});
  const folderHash = (f) => hash(JSON.stringify(folderRec(f)));
  function syncState(db) { if (!db.sync || !db.sync.songs) db.sync = { songs: {}, folders: {}, rev: 0 }; return db.sync; }

  // ---------- aplica uma alteração vinda do servidor ----------
  function applySong(db, r, initial) {
    const sync = syncState(db);
    const i = db.songs.findIndex((s) => s.id === r.id);
    const local = i >= 0 ? db.songs[i] : null;
    if (r.deleted) {
      if (!local) { delete sync.songs[r.id]; return false; }
      if (sync.songs[r.id] === undefined && initial) return false; // criada aqui antes de sincronizar
      db.songs.splice(i, 1); delete sync.songs[r.id];
      return true;
    }
    if (!local && sync.songs[r.id] !== undefined) return false; // apagada neste aparelho, exclusão ainda vai ser enviada
    const incoming = C.migrateSong(Object.assign({}, r.data, { id: r.id }));
    const h = songHash(incoming);
    if (local && songHash(local) === h) { sync.songs[r.id] = h; return false; }
    // mudança local mais nova ainda não enviada: mantém a local
    if (local && (local.updatedAt || 0) > (r.updatedAt || 0) && songHash(local) !== sync.songs[r.id]) return false;
    if (local) { Object.keys(local).forEach((k) => delete local[k]); Object.assign(local, incoming); }
    else db.songs.push(incoming);
    sync.songs[r.id] = h;
    return true;
  }
  function applyFolder(db, r) {
    const sync = syncState(db);
    const i = db.folders.findIndex((f) => f.id === r.id);
    const local = i >= 0 ? db.folders[i] : null;
    if (r.deleted) {
      if (!local) { delete sync.folders[r.id]; return false; }
      db.folders.splice(i, 1); delete sync.folders[r.id];
      return true;
    }
    if (!local && sync.folders[r.id] !== undefined) return false; // apagada neste aparelho, exclusão ainda vai ser enviada
    const incoming = Object.assign({ id: r.id, name: r.name, parentId: r.parentId || null, createdAt: r.createdAt || 0 }, r.image ? { image: r.image } : {});
    const h = folderHash(incoming);
    if (local && folderHash(local) === h) { sync.folders[r.id] = h; return false; }
    if (local && sync.folders[r.id] !== undefined && folderHash(local) !== sync.folders[r.id]) return false; // renomeada aqui, ainda não enviada
    if (local) { delete local.image; Object.assign(local, incoming); } else db.folders.push(incoming);
    sync.folders[r.id] = h;
    return true;
  }

  // ---------- baixar ----------
  Cloud.pull = async function (db) {
    const sync = syncState(db);
    const first = !sync.rev;
    const d = await api('sync?since=' + (sync.rev || 0), { method: 'GET' });
    if (first) {
      // primeira vez neste aparelho: o que não está no servidor e já tinha sido sincronizado foi apagado em outro lugar
      const remoteSongs = new Set(d.songs.filter((s) => !s.deleted).map((s) => s.id));
      const remoteFolders = new Set(d.folders.filter((f) => !f.deleted).map((f) => f.id));
      db.songs = db.songs.filter((s) => remoteSongs.has(s.id) || sync.songs[s.id] === undefined);
      db.folders = db.folders.filter((f) => remoteFolders.has(f.id) || sync.folders[f.id] === undefined);
      C.db().songs = db.songs; C.db().folders = db.folders;
    }
    d.folders.forEach((f) => applyFolder(db, f));
    d.songs.forEach((s) => applySong(db, s, first));
    sync.rev = d.rev;
    C.saveLocalOnly();
    return db;
  };

  // ---------- enviar ----------
  Cloud.schedulePush = function () {
    if (!user) return;
    clearTimeout(pushT);
    setStatus('pending');
    pushT = setTimeout(() => { pushT = null; push(); }, 900);
  };

  async function push() {
    if (!user || !C.db) return;
    if (pushing) { again = true; return; }
    pushing = true;
    const db = C.db();
    const sync = syncState(db);
    try {
      const changedF = db.folders.filter((f) => folderHash(f) !== sync.folders[f.id]);
      const changedS = db.songs.filter((s) => songHash(s) !== sync.songs[s.id]);
      const ids = new Set(db.songs.map((s) => s.id)), fids = new Set(db.folders.map((f) => f.id));
      const delS = Object.keys(sync.songs).filter((id) => !ids.has(id));
      const delF = Object.keys(sync.folders).filter((id) => !fids.has(id));
      if (!changedF.length && !changedS.length && !delS.length && !delF.length) { setStatus('synced'); return; }
      setStatus('saving');
      // envia em lotes para não estourar o limite de tamanho
      const fh = changedF.map(folderHash), sh = changedS.map(songHash);
      for (let i = 0; i < Math.max(changedF.length, changedS.length, 1); i += 40) {
        const songs = changedS.slice(i, i + 40), folders = changedF.slice(i, i + 40);
        const body = { songs, folders: folders.map(folderRec) };
        if (i === 0) { body.deleteSongs = delS; body.deleteFolders = delF; }
        await api('sync', { method: 'POST', body: JSON.stringify(body) });
        folders.forEach((f, k) => (sync.folders[f.id] = fh[i + k]));
        songs.forEach((s, k) => (sync.songs[s.id] = sh[i + k]));
        if (i === 0) { delS.forEach((id) => delete sync.songs[id]); delF.forEach((id) => delete sync.folders[id]); }
      }
      C.saveLocalOnly();
      setStatus('synced');
      clearTimeout(retryT);
    } catch (e) {
      console.warn('Falha ao sincronizar', e);
      setStatus(e.status === 401 ? 'expired' : 'offline');
      clearTimeout(retryT);
      if (e.status !== 401) retryT = setTimeout(push, 15000);
    } finally {
      pushing = false;
      if (again) { again = false; push(); }
    }
  }
  async function flush() { clearTimeout(pushT); await push(); }
  Cloud.flush = flush;
  window.addEventListener('online', () => user && push());
  // ao fechar/atualizar ou trocar de aba, envia na hora o que estiver pendente
  const flushNow = () => { if (user && pushT) { clearTimeout(pushT); pushT = null; push(); } };
  window.addEventListener('pagehide', flushNow);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flushNow(); });

  // ---------- busca alterações de outros aparelhos ----------
  async function poll() {
    if (!user || document.hidden || pushing) return;
    const db = C.db();
    const sync = syncState(db);
    try {
      const d = await api('sync?since=' + (sync.rev || 0), { method: 'GET' });
      let changed = [];
      d.folders.forEach((f) => { if (applyFolder(db, f)) changed.push({ type: 'folder', id: f.id, deleted: f.deleted }); });
      d.songs.forEach((s) => { if (applySong(db, s, false)) changed.push({ type: 'song', id: s.id, deleted: s.deleted }); });
      sync.rev = Math.max(sync.rev || 0, d.rev);
      C.saveLocalOnly();
      changed.forEach((ev) => Cloud.onRemote && Cloud.onRemote(ev));
      if (Cloud.status === 'offline') setStatus('synced');
    } catch (e) {
      if (e.status === 401) setStatus('expired'); else setStatus('offline');
    }
  }
  Cloud.subscribe = function () {
    if (pollT) return;
    pollT = setInterval(poll, 8000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
  };
})(window.Cifra);
