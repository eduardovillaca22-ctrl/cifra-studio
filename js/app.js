/* =========================================================
   App: biblioteca de pastas, cabeçalho, acordes, ritmo,
   editor de digitação manual, capotraste e exportação.
   ========================================================= */
(function (C) {
  const $ = (s) => document.querySelector(s);
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

  let db = null, song = null, stamp = null, currentFolder = null, search = '';
  const playingCard = { name: null };

  // ---------------------------------------------------------
  // Utilidades de UI: toast, modais
  // ---------------------------------------------------------
  let toastT = null;
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2300); }

  function openModal(html, onMount) {
    const m = $('#modal'), card = $('#modalCard');
    card.innerHTML = html;
    m.classList.remove('hidden');
    onMount && onMount(card);
  }
  function closeModal() { $('#modal').classList.add('hidden'); $('#modalCard').innerHTML = ''; $('#modalCard').className = 'modal-card'; }
  const modalApi = { open: (h, m) => openModal(h, m), close: () => closeModal() };
  $('#modal').addEventListener('pointerdown', (e) => { if (e.target.id === 'modal') { closeModal(); modalResolve && modalResolve(null); } });

  let modalResolve = null;
  function ask(title, value = '', placeholder = '') {
    return new Promise((res) => {
      modalResolve = res;
      openModal(`<h3>${esc(title)}</h3><input class="full" id="askIn" value="${esc(value)}" placeholder="${esc(placeholder)}"><div class="row"><button class="btn" id="askNo">Cancelar</button><button class="btn primary" id="askOk">OK</button></div>`, (card) => {
        const inp = card.querySelector('#askIn');
        setTimeout(() => { inp.focus(); inp.select(); }, 0);
        const done = (v) => { modalResolve = null; closeModal(); res(v); };
        card.querySelector('#askOk').onclick = () => done(inp.value.trim() || null);
        card.querySelector('#askNo').onclick = () => done(null);
        inp.onkeydown = (e) => { if (e.key === 'Enter') done(inp.value.trim() || null); if (e.key === 'Escape') done(null); };
      });
    });
  }
  function confirmBox(title, text = '', okLabel = 'Confirmar', danger = true) {
    return new Promise((res) => {
      modalResolve = (v) => res(!!v);
      openModal(`<h3>${esc(title)}</h3><p>${esc(text)}</p><div class="row"><button class="btn" id="cNo">Cancelar</button><button class="btn ${danger ? 'danger' : 'primary'}" id="cOk">${esc(okLabel)}</button></div>`, (card) => {
        const done = (v) => { modalResolve = null; closeModal(); res(v); };
        card.querySelector('#cOk').onclick = () => done(true);
        card.querySelector('#cNo').onclick = () => done(false);
        setTimeout(() => card.querySelector('#cOk').focus(), 0);
      });
    });
  }
  function choose(title, options, text = '') {
    return new Promise((res) => {
      modalResolve = res;
      openModal(`<h3>${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ''}<div style="display:flex;flex-direction:column;gap:6px;max-height:50vh;overflow:auto">${options.map((o, i) => `<button class="btn" style="text-align:left" data-i="${i}">${esc(o.label)}</button>`).join('')}</div><div class="row"><button class="btn" id="chNo">Cancelar</button></div>`, (card) => {
        const done = (v) => { modalResolve = null; closeModal(); res(v); };
        card.querySelectorAll('[data-i]').forEach((b) => (b.onclick = () => done(options[+b.dataset.i].value)));
        card.querySelector('#chNo').onclick = () => done(null);
      });
    });
  }

  // ---------------------------------------------------------
  // Dados da música atual
  // ---------------------------------------------------------
  const isKeys = () => C.INSTRUMENTS[song.instrument].kind === 'keys';

  function songChords(s = song) {
    const seen = new Set(), out = [];
    s.blocks.forEach((b) => { if (b.type === 'lyrics') b.lines.forEach((l) => l.chords.forEach((c) => { if (!seen.has(c.name)) { seen.add(c.name); out.push(c.name); } })); });
    (s.extraChords || []).forEach((n) => { if (!seen.has(n)) { seen.add(n); out.push(n); } });
    return out;
  }
  function progression() {
    const seq = [];
    song.blocks.forEach((b) => { if (b.type === 'lyrics') b.lines.forEach((l) => l.chords.forEach((c) => { if (seq[seq.length - 1] !== c.name) seq.push(c.name); })); });
    if (!seq.length) return (song.extraChords || []).slice();
    if (seq.length > 1 && seq[0] === seq[seq.length - 1]) seq.pop();
    return seq;
  }
  function voicingFor(name, s = song) {
    if (s.shapes && s.shapes[name]) return C.makeVoicing(s.shapes[name]);
    const list = C.stringVoicings(name, s.instrument);
    return list[(s.voicingIdx && s.voicingIdx[name]) || 0] || list[0] || null;
  }
  function diagramFor(name, width, color, accent, ink, s = song) {
    const o = { color };
    if (accent) o.accent = accent;
    if (ink) o.ink = ink;
    if (C.INSTRUMENTS[s.instrument].kind === 'keys') return C.pianoDiagramSVG(C.pianoVoicing(name), Object.assign(o, { width: width ? width * 1.6 : 150 }));
    return C.stringDiagramSVG(voicingFor(name, s), s.instrument, Object.assign(o, { width: width || 92 }));
  }
  const soundTranspose = () => (isKeys() ? 0 : song.capo || 0);

  function playChordNow(name, quiet) {
    if (C.isPlaying()) return;
    const v = voicingFor(name);
    if (!isKeys() && song.shapes[name]) {
      // digitação manual: toca as notas da forma desenhada
      const t = C.INSTRUMENTS[song.instrument].tuning;
      const ctx = C.audioCtx();
      v.frets.forEach((f, s) => { if (f >= 0) C.playNote(t[s] + f + soundTranspose(), song.instrument, ctx.currentTime + 0.03 + s * 0.03, { voice: 's' + s }); });
      return;
    }
    C.playChord(name, song.instrument, { transpose: soundTranspose(), voicingIndex: song.voicingIdx[name] || 0, volume: quiet ? 0.7 : 1 });
  }

  // ---------------------------------------------------------
  // Mudanças / salvamento
  // ---------------------------------------------------------
  function change(kind) {
    if (!song) return;
    if (song._readonly) { if (['chords', 'lyrics', 'blocks', 'extra', 'shapes', 'instrument', 'transpose'].includes(kind)) { renderChordStrip(); renderPalette(); } if (typeof renderReadExtras === 'function') renderReadExtras(); return; }
    song.updatedAt = Date.now();
    touchSong(song);
    $('#saveState').textContent = 'salvando…';
    C.saveDB();
    if (['chords', 'lyrics', 'blocks', 'extra', 'shapes', 'instrument', 'transpose'].includes(kind)) { renderChordStrip(); renderPalette(); }
    if (['rhythm', 'bpm', 'key', 'capo', 'instrument'].includes(kind) && typeof renderReadExtras === 'function') renderReadExtras();
    if (['title', 'blocks', 'lyrics'].includes(kind)) renderTreeSoon();
  }
  C.onSaved = () => { $('#saveState').textContent = 'salvo ✓'; };

  // ---------------------------------------------------------
  // Biblioteca: barra lateral (pastas) + tela de pasta/lista
  // ---------------------------------------------------------
  let treeT = null;
  let libKey = 'all';
  let prevKey = 'all';
  const IC = (n, c) => C.icon(n, c);
  function renderTreeSoon() { clearTimeout(treeT); treeT = setTimeout(() => { renderTree(); if (!song) renderLibrary(); }, 250); }

  const FAV_ID = 'preset-fav';
  const PRESET_ORDER = { 'preset-can': 1, 'preset-want': 2, 'preset-fav': 3 };
  const PRESET_ICON = { 'preset-can': 'thumb', 'preset-want': 'target', 'preset-fav': 'heart-file' };
  const folderIcon = (f) => PRESET_ICON[f && f.id] || 'folder';
  const inFolder = (s, fid) => s.folderId === fid || (s.lists || []).includes(fid);
  function folderSongCount(fid) {
    const ids = new Set([fid]);
    let grew = true;
    while (grew) { grew = false; db.folders.forEach((f) => { if (f.parentId && ids.has(f.parentId) && !ids.has(f.id)) { ids.add(f.id); grew = true; } }); }
    return db.songs.filter((s) => ids.has(s.folderId) || (s.lists || []).some((x) => ids.has(x))).length;
  }
  // recentes: as 50 últimas músicas abertas, tocadas ou editadas (automático)
  function recentSongs() { return db.songs.filter((s) => s.lastUsedAt).sort((a, b) => b.lastUsedAt - a.lastUsedAt).slice(0, 50); }
  function touchSong(s) { if (s) s.lastUsedAt = Date.now(); }
  const hasFavFolder = () => !!db.folders.find((f) => f.id === FAV_ID);
  const isFav = (s) => inFolder(s, FAV_ID);
  const byName = (a, b) => (a.name || '').localeCompare(b.name || '', 'pt');
  const subfolders = (pid) => db.folders.filter((f) => (f.parentId || null) === pid).sort((a, b) => (PRESET_ORDER[a.id] || 99) - (PRESET_ORDER[b.id] || 99) || byName(a, b));
  const folderName = (id) => { const f = db.folders.find((x) => x.id === id); return f ? f.name : ''; };

  function renderTree() {
    // navegação
    const active = song ? (song.folderId || null) : libKey;
    document.querySelectorAll('#sideNav button').forEach((b) => b.classList.toggle('active', !song && b.dataset.nav === libKey));
    $('#cntAll').textContent = db.songs.length || '';
    // pastas
    const tree = $('#tree');
    tree.innerHTML = '';
    const open = db.settings.openFolders || (db.settings.openFolders = {});
    const level = (pid, container, depth) => {
      subfolders(pid).forEach((f) => {
        const kids = subfolders(f.id);
        const isOpen = !!open[f.id];
        const row = el('div', 'tree-row' + (active === f.id ? ' active' : ''));
        row.style.paddingLeft = 8 + depth * 14 + 'px';
        row.innerHTML = `<button class="caret ${kids.length ? '' : 'none'} ${isOpen ? 'open' : ''}" title="Abrir/fechar">${IC('chev-right')}</button>${IC(folderIcon(f), 'f-ic')}<span class="name"></span><span class="count">${folderSongCount(f.id) || ''}</span><button class="row-more" title="Opções da pasta">${IC('more')}</button>`;
        row.querySelector('.name').textContent = f.name;
        row.onclick = (e) => {
          if (e.target.closest('.caret')) { open[f.id] = !isOpen; C.saveDB(); renderTree(); return; }
          if (e.target.closest('.row-more')) { folderMenu(f, e.target.closest('.row-more')); return; }
          showLibrary(f.id);
          closeSidebarMobile();
        };
        makeDraggable(row, { type: 'folder', id: f.id });
        makeDrop(row, f.id);
        container.appendChild(row);
        if (isOpen && kids.length) level(f.id, container, depth + 1);
      });
    };
    level(null, tree, 0);
    if (!db.folders.length) tree.innerHTML = '<div class="tree-empty">Crie pastas para organizar por repertório, estilo, show…</div>';
  }

  // ---------- menu suspenso genérico ----------
  function popMenu(anchor, items) {
    closePopMenu();
    const m = el('div', 'pop-menu');
    m.id = 'popMenu';
    items.forEach((it) => {
      if (it === '-') { m.appendChild(el('div', 'pm-sep')); return; }
      const b = el('button', it.danger ? 'danger' : '');
      b.innerHTML = `${IC(it.icon)}<span></span>`;
      b.querySelector('span').textContent = it.label;
      b.onclick = (e) => { e.stopPropagation(); closePopMenu(); it.action(); };
      m.appendChild(b);
    });
    document.body.appendChild(m);
    const r = anchor.getBoundingClientRect();
    const w = m.offsetWidth, hgt = m.offsetHeight;
    let left = Math.min(window.innerWidth - w - 8, Math.max(8, r.right - w));
    let top = r.bottom + 4;
    if (top + hgt > window.innerHeight - 8) top = Math.max(8, r.top - hgt - 4);
    m.style.left = left + 'px'; m.style.top = top + 'px';
    setTimeout(() => document.addEventListener('pointerdown', outsideMenu), 0);
  }
  function outsideMenu(e) { if (!e.target.closest('#popMenu')) closePopMenu(); }
  function closePopMenu() { const m = $('#popMenu'); if (m) m.remove(); document.removeEventListener('pointerdown', outsideMenu); }

  // ---------- ações de pasta ----------
  async function newFolderDialog(parentId) {
    const n = await ask(parentId ? `Nova subpasta em “${folderName(parentId)}”` : 'Nova pasta', '', 'ex: Louvor, Rock nacional, Show 12/12');
    if (!n) return;
    const f = C.newFolder(n, parentId || null);
    if (parentId) db.settings.openFolders[parentId] = true;
    C.saveDB(); renderTree(); if (!song) renderLibrary();
    toast('Pasta criada');
    return f;
  }
  async function renameFolder(f) { const n = await ask('Renomear pasta', f.name); if (n) { f.name = n; C.saveDB(); renderTree(); if (song) renderCrumbs(); else renderLibrary(); } }
  async function deleteFolderDialog(f) {
    const n = folderSongCount(f.id);
    if (await confirmBox(`Excluir a pasta “${f.name}”?`, n ? `As ${n} música(s) dentro dela não são apagadas: vão para a pasta de cima.` : 'A pasta está vazia.', 'Excluir pasta')) {
      const parent = f.parentId || null;
      C.deleteFolder(f.id);
      renderTree();
      if (!song && (libKey === f.id || !db.folders.find((x) => x.id === libKey) && !['all', 'recent', 'fav', 'search'].includes(libKey))) showLibrary(parent || 'all'); else if (!song) renderLibrary();
      if (song) renderCrumbs();
      toast('Pasta excluída');
    }
  }
  async function moveFolderDialog(f) {
    const opts = [{ label: 'Biblioteca (pasta principal)', value: '__root' }];
    const walk = (pid, depth) => subfolders(pid).forEach((x) => { if (x.id === f.id || C.isDescendant(x.id, f.id)) return; opts.push({ label: '   '.repeat(depth) + x.name, value: x.id }); walk(x.id, depth + 1); });
    walk(null, 0);
    const v = await choose(`Mover a pasta “${f.name}” para…`, opts);
    if (!v) return;
    f.parentId = v === '__root' ? null : v;
    C.saveDB(); renderTree(); if (!song) renderLibrary(); toast('Pasta movida');
  }
  function folderMenu(f, anchor) {
    popMenu(anchor, [
      { icon: 'open', label: 'Abrir', action: () => showLibrary(f.id) },
      { icon: 'plus', label: 'Nova música aqui', action: () => createSong(f.id) },
      { icon: 'folder-plus', label: 'Nova subpasta', action: () => newFolderDialog(f.id) },
      '-',
      { icon: 'pencil', label: 'Renomear', action: () => renameFolder(f) },
      { icon: 'image', label: f.image ? 'Trocar foto da pasta' : 'Colocar foto na pasta', action: () => folderPhoto(f) },
      ...(f.image ? [{ icon: 'x', label: 'Remover foto da pasta', action: () => folderPhoto(f, true) }] : []),
      { icon: 'folder-move', label: 'Mover pasta', action: () => moveFolderDialog(f) },
      { icon: 'trash', label: 'Excluir pasta', danger: true, action: () => deleteFolderDialog(f) },
    ]);
  }

  // ---------- autoria: só quem criou a música pode alterá-la ----------
  const myId = () => (C.Cloud.user() ? C.Cloud.user().id : 'local');
  const me = () => ({ id: myId(), name: C.Cloud.user() ? C.Cloud.displayName() : 'Você' });
  const isOwner = (s) => !s || !s.owner || s.owner.id === myId();
  const real = (s) => (s && db.songs.find((x) => x.id === s.id)) || s;
  function syncClone(s) { if (song && song._readonly && song.id === s.id) { song.folderId = s.folderId; song.lists = s.lists; } }
  function ensureOwners(fromLocal) {
    let changed = false;
    db.songs.forEach((s) => {
      if (!s.owner || (fromLocal && s.owner.id === 'local')) { s.owner = me(); changed = true; }
    });
    if (changed) C.saveDB(true);
  }
  function readonlyToast() { toast('Esta cifra é de ' + ((song && song.owner && song.owner.name) || 'outra pessoa') + '. Só o autor pode alterar.'); }

  // ---------- ações de música ----------
  function toggleFav(s) {
    s = real(s);
    if (!hasFavFolder()) { toast('A pasta Favoritas foi apagada. Use “Adicionar à pasta”.'); return; }
    if (isFav(s)) removeFromFolder(s, FAV_ID, true); else addToFolder(s, FAV_ID, true);
    if (song && song.id === s.id) renderFav();
    toast(isFav(s) ? 'Adicionada às Favoritas' : 'Removida das Favoritas');
  }
  function addToFolder(s, fid, quiet) {
    s = real(s);
    if (inFolder(s, fid)) return;
    if (!s.folderId) s.folderId = fid; else s.lists = [...(s.lists || []), fid];
    syncClone(s);
    s.updatedAt = Date.now(); C.saveDB(); renderTree(); if (!song) renderLibrary(); else renderCrumbs();
    if (!quiet) toast(`Adicionada em “${folderName(fid)}”`);
  }
  function removeFromFolder(s, fid, quiet) {
    s = real(s);
    if (s.folderId === fid) { const rest = (s.lists || []); s.folderId = rest[0] || null; s.lists = rest.slice(1); }
    else s.lists = (s.lists || []).filter((x) => x !== fid);
    syncClone(s);
    s.updatedAt = Date.now(); C.saveDB(); renderTree(); if (!song) renderLibrary(); else renderCrumbs();
    if (!quiet) toast(`Removida de “${folderName(fid)}”`);
  }
  async function addToFolderDialog(s) {
    s = real(s);
    const opts = [];
    const walk = (pid, depth) => subfolders(pid).forEach((f) => { if (!inFolder(s, f.id)) opts.push({ label: '\u00a0\u00a0\u00a0'.repeat(depth) + f.name, value: f.id }); walk(f.id, depth + 1); });
    walk(null, 0);
    if (!opts.length) { toast(db.folders.length ? 'A música já está em todas as pastas' : 'Crie uma pasta primeiro'); return; }
    const v = await choose(`Adicionar “${s.title || 'Sem título'}” à pasta…`, opts, 'A música continua nas pastas onde já está.');
    if (v) addToFolder(s, v);
  }
  function duplicateSong(s) {
    const copy = JSON.parse(JSON.stringify(s));
    copy.id = C.uid(); copy.title = (s.title || 'Música') + ' (cópia)'; copy.createdAt = copy.updatedAt = Date.now(); copy.fav = false; copy.owner = me(); delete copy._readonly;
    copy.blocks.forEach((b) => (b.id = C.uid()));
    db.songs.push(copy); C.saveDB();
    return copy;
  }
  async function deleteSongDialog(s) {
    s = real(s);
    if (!isOwner(s)) {
      if (!(await confirmBox(`Tirar “${s.title || 'Sem título'}” da sua biblioteca?`, 'A cifra continua existindo para o autor. Só some da sua lista.', 'Tirar da biblioteca'))) return false;
    } else if (!(await confirmBox(`Excluir “${s.title || 'Sem título'}”?`, 'A música será apagada permanentemente. Esta ação não pode ser desfeita.', 'Excluir música'))) return false;
    const i = db.songs.findIndex((x) => x.id === s.id); if (i >= 0) db.songs.splice(i, 1);
    C.saveDB(true);
    toast('Música excluída');
    return true;
  }
  function songMenu(s, anchor) {
    popMenu(anchor, [
      { icon: 'open', label: 'Abrir', action: () => openSong(s.id) },
      ...(hasFavFolder() ? [{ icon: 'heart-file', label: isFav(s) ? 'Tirar das Favoritas' : 'Adicionar às Favoritas', action: () => toggleFav(s) }] : []),
      { icon: 'folder-plus', label: 'Adicionar à pasta…', action: () => addToFolderDialog(s) },
      ...(!song && db.folders.find((f) => f.id === libKey) && inFolder(s, libKey) ? [{ icon: 'x', label: `Remover de “${folderName(libKey)}”`, action: () => removeFromFolder(s, libKey) }] : []),
      { icon: 'folder-move', label: 'Mover para pasta', action: () => moveSongDialog(s) },
      ...(isOwner(s) ? [
        { icon: 'image', label: s.cover ? 'Trocar foto da música' : 'Colocar foto na música', action: () => songPhoto(s) },
        ...(s.cover ? [{ icon: 'x', label: 'Remover foto da música', action: () => { delete s.cover; s.updatedAt = Date.now(); C.saveDB(); afterPhoto(); } }] : []),
        { icon: 'copy', label: 'Duplicar', action: () => { duplicateSong(s); renderTree(); renderLibrary(); toast('Música duplicada'); } },
      ] : []),
      '-',
      { icon: 'trash', label: isOwner(s) ? 'Excluir' : 'Tirar da minha biblioteca', danger: true, action: async () => { if (await deleteSongDialog(s)) { renderTree(); renderLibrary(); } } },
    ]);
  }

  async function moveSongDialog(s) {
    s = real(s);
    const opts = [{ label: 'Sem pasta (só em “Todas as músicas”)', value: '__root' }];
    const walk = (pid, depth) => subfolders(pid).forEach((f) => { opts.push({ label: '   '.repeat(depth) + f.name + (s.folderId === f.id ? '  ✓' : ''), value: f.id }); walk(f.id, depth + 1); });
    walk(null, 0);
    if (opts.length === 1) { toast('Crie uma pasta primeiro'); return; }
    const v = await choose(`Mover “${s.title || 'Sem título'}” para…`, opts);
    if (!v) return;
    s.folderId = v === '__root' ? null : v;
    syncClone(s);
    s.updatedAt = Date.now();
    C.saveDB(); renderTree(); if (song) renderCrumbs(); else renderLibrary(); toast('Música movida');
  }

  // ---------- arrastar e soltar ----------
  let dragData = null;
  function makeDraggable(node, data) {
    node.draggable = true;
    node.addEventListener('dragstart', (e) => { dragData = data; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', data.id); node.classList.add('dragging'); });
    node.addEventListener('dragend', () => { dragData = null; node.classList.remove('dragging'); document.querySelectorAll('.drop').forEach((x) => x.classList.remove('drop')); });
  }
  function makeDrop(node, folderId) {
    node.addEventListener('dragover', (e) => {
      if (!dragData) return;
      if (dragData.type === 'folder' && (dragData.id === folderId || (folderId && C.isDescendant(folderId, dragData.id)))) return;
      e.preventDefault(); node.classList.add('drop');
    });
    node.addEventListener('dragleave', () => node.classList.remove('drop'));
    node.addEventListener('drop', (e) => {
      e.preventDefault(); node.classList.remove('drop');
      if (!dragData) return;
      if (dragData.type === 'song') { const s = db.songs.find((x) => x.id === dragData.id); if (s) { s.folderId = folderId; s.updatedAt = Date.now(); toast(`Movida para “${folderName(folderId) || 'sem pasta'}”`); } }
      else { const f = db.folders.find((x) => x.id === dragData.id); if (f && f.id !== folderId) f.parentId = folderId; }
      if (folderId) db.settings.openFolders[folderId] = true;
      C.saveDB(); renderTree(); if (song) renderCrumbs(); else renderLibrary();
    });
  }

  // ---------- tela da biblioteca ----------
  function relTime(ts) {
    if (!ts) return '';
    const d = (Date.now() - ts) / 1000;
    if (d < 60) return 'agora';
    if (d < 3600) return `há ${Math.floor(d / 60)} min`;
    if (d < 86400) return `há ${Math.floor(d / 3600)} h`;
    if (d < 86400 * 7) { const n = Math.floor(d / 86400); return n === 1 ? 'ontem' : `há ${n} dias`; }
    return new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
  }

  function showLibrary(key) {
    C.stop(); stopUI();
    if (typeof stopScroll === 'function') stopScroll();
    if (key === 'fav') key = hasFavFolder() ? FAV_ID : 'all';
    if (key !== 'search') prevKey = key;
    libKey = key;
    currentFolder = ['all', 'recent', 'fav', 'search', 'lists', 'public'].includes(key) ? null : key;
    song = null;
    db.settings.lastSong = null;
    if (key !== 'search') db.settings.lastView = key;
    C.saveDB();
    C.Editor.closePopover && C.Editor.closePopover();
    $('#songView').classList.add('hidden');
    $('#libraryView').classList.remove('hidden');
    document.body.classList.remove('has-song');
    if (typeof applyMode === 'function') applyMode();
    $('#libFilter').value = '';
    renderTree();
    renderLibrary();
    renderTopbar();
    $('#main').scrollTop = 0;
  }

  function songsForKey() {
    const q = ($('#libFilter').value || '').trim().toLowerCase();
    let list;
    if (libKey === 'search') {
      const g = search.toLowerCase();
      list = db.songs.filter((s) => (s.title + ' ' + s.artist + ' ' + s.blocks.map((b) => (b.lines || []).map((l) => l.text).join(' ')).join(' ')).toLowerCase().includes(g));
    } else if (libKey === 'all' || libKey === 'lists') list = db.songs.slice();
    else if (libKey === 'recent') list = recentSongs();
    else list = db.songs.filter((s) => inFolder(s, libKey));
    if (q) list = list.filter((s) => ((s.title || '') + ' ' + (s.artist || '')).toLowerCase().includes(q));
    const sort = $('#libSort').value;
    if (libKey !== 'recent') {
      if (sort === 'artist') list.sort((a, b) => (a.artist || '~').localeCompare(b.artist || '~', 'pt') || (a.title || '').localeCompare(b.title || '', 'pt'));
      else if (sort === 'recent') list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      else list.sort((a, b) => (a.title || '').localeCompare(b.title || '', 'pt'));
    }
    return list;
  }

  function renderLibrary() {
    if (song) return;
    if (typeof renderLibraryMobile === 'function') { renderLibraryMobile(); return; }
    if (libKey === 'lists') libKey = 'all';
    const isFolder = !['all', 'recent', 'fav', 'search'].includes(libKey);
    const folder = isFolder ? db.folders.find((f) => f.id === libKey) : null;
    if (isFolder && !folder) { libKey = 'all'; return renderLibrary(); }
    const titles = { all: 'Todas as músicas', recent: 'Recentes', fav: 'Favoritas', search: `Busca: “${search}”` };
    $('#libTitle').textContent = folder ? folder.name : titles[libKey];
    // trilha
    const crumbs = $('#libCrumbs');
    crumbs.innerHTML = '';
    const addCrumb = (label, key) => { const b = el('button', '', label); b.onclick = () => showLibrary(key); crumbs.appendChild(b); };
    if (folder) {
      addCrumb('Biblioteca', 'all');
      const chain = []; let f = folder; while (f && f.parentId) { f = db.folders.find((x) => x.id === f.parentId); if (f) chain.unshift(f); }
      chain.forEach((x) => { crumbs.appendChild(el('span', 'sep', '›')); addCrumb(x.name, x.id); });
    }
    // ações
    const acts = $('#libActions');
    acts.innerHTML = '';
    const mkBtn = (cls, icon, label, fn, title) => { const b = el('button', cls); b.innerHTML = `${IC(icon)}${label ? `<span>${label}</span>` : ''}`; if (title) b.title = title; b.onclick = fn; acts.appendChild(b); return b; };
    const target = folder ? folder.id : null;
    mkBtn('btn primary', 'plus', 'Nova música', () => createSong(target));
    mkBtn('btn', 'paste', 'Colar cifra', () => pasteDialog(target));
    if (libKey === 'all' || folder) mkBtn('btn', 'folder-plus', folder ? 'Subpasta' : 'Nova pasta', () => newFolderDialog(target));
    if (folder) { const more = mkBtn('icon-btn', 'more', '', () => folderMenu(folder, more), 'Opções da pasta'); }

    const body = $('#libBody');
    body.innerHTML = '';
    // biblioteca totalmente vazia: boas-vindas
    if (!db.songs.length && !db.folders.length && libKey === 'all') {
      $('#libToolbar').classList.add('hidden');
      body.innerHTML = `<div class="welcome">
        <div class="logo big">♪</div>
        <h2>Bem-vindo${C.Cloud.user() ? ', ' + esc(C.Cloud.displayName()) : ''}!</h2>
        <p>Sua biblioteca está vazia. Comece pela sua primeira cifra:</p>
        <div class="welcome-actions">
          <button data-w="new">${IC('plus')}<b>Nova música</b><small>Digite ou cole a letra e toque nas palavras para colocar os acordes.</small></button>
          <button data-w="paste">${IC('paste')}<b>Colar cifra pronta</b><small>Copie uma cifra de qualquer lugar (acordes em cima da letra) e eu monto tudo.</small></button>
          <button data-w="folder">${IC('folder-plus')}<b>Criar pasta</b><small>Organize por repertório, estilo, show, ministério…</small></button>
        </div></div>`;
      body.querySelector('[data-w="new"]').onclick = () => createSong(null);
      body.querySelector('[data-w="paste"]').onclick = () => pasteDialog(null);
      body.querySelector('[data-w="folder"]').onclick = () => newFolderDialog(null);
      return;
    }
    $('#libToolbar').classList.toggle('hidden', libKey === 'recent');
    // pastas (cartões)
    const folders = libKey === 'all' ? subfolders(null) : folder ? subfolders(folder.id) : [];
    if (folders.length) {
      body.appendChild(el('div', 'lib-sec', folder ? 'Subpastas' : 'Pastas'));
      const grid = el('div', 'folder-grid');
      folders.forEach((f) => {
        const nSongs = folderSongCount(f.id), nSub = subfolders(f.id).length;
        const c = el('div', 'fcard');
        c.innerHTML = `${IC(folderIcon(f), 'fc-ic')}<div class="fc-txt"><b></b><small>${nSongs} música${nSongs === 1 ? '' : 's'}${nSub ? ` · ${nSub} pasta${nSub === 1 ? '' : 's'}` : ''}</small></div><button class="row-more" title="Opções">${IC('more')}</button>`;
        c.querySelector('b').textContent = f.name;
        c.onclick = (e) => { if (e.target.closest('.row-more')) return folderMenu(f, e.target.closest('.row-more')); showLibrary(f.id); };
        makeDraggable(c, { type: 'folder', id: f.id });
        makeDrop(c, f.id);
        grid.appendChild(c);
      });
      body.appendChild(grid);
    }
    // músicas
    const list = songsForKey();
    const sec = el('div', 'lib-sec', `Músicas${list.length ? ` · ${list.length}` : ''}`);
    body.appendChild(sec);
    if (!list.length) {
      const msgs = {
        fav: 'Nenhuma favorita ainda. Toque na estrela ☆ de uma música para ela aparecer aqui.',
        recent: 'As músicas que você abrir vão aparecer aqui.',
        search: 'Nada encontrado. Tente outro nome, autor ou trecho da letra.',
      };
      const empty = el('div', 'lib-empty');
      empty.innerHTML = `${IC(libKey === 'fav' ? 'star' : libKey === 'recent' ? 'clock' : 'music', 'le-ic')}<p></p>`;
      empty.querySelector('p').textContent = $('#libFilter').value ? 'Nenhuma música com esse filtro.' : msgs[libKey] || (folder ? 'Esta pasta ainda não tem músicas. Crie uma nova, cole uma cifra ou arraste músicas para cá.' : 'Nenhuma música ainda.');
      body.appendChild(empty);
      return;
    }
    const showPath = !folder;
    const wrap = el('div', 'song-list');
    list.forEach((s) => {
      const r = el('div', 'srow');
      const path = showPath && s.folderId ? C.folderPath(s.folderId).join(' › ') : '';
      r.innerHTML = `<button class="star ${isFav(s) ? 'on' : ''} ${hasFavFolder() ? '' : 'hidden'}" title="${isFav(s) ? 'Tirar das Favoritas' : 'Adicionar às Favoritas'}">${IC('star')}</button>
        <div class="s-main"><b></b><small></small></div>
        ${s.key ? `<span class="s-key">${esc(s.key)}</span>` : ''}
        <span class="s-date">${relTime(s.updatedAt)}</span>
        <button class="row-more" title="Opções">${IC('more')}</button>`;
      r.querySelector('b').textContent = s.title || 'Sem título';
      r.querySelector('small').textContent = [s.artist, path].filter(Boolean).join(' · ') || ' ';
      r.onclick = (e) => {
        if (e.target.closest('.star')) return toggleFav(s);
        if (e.target.closest('.row-more')) return songMenu(s, e.target.closest('.row-more'));
        openSong(s.id);
      };
      makeDraggable(r, { type: 'song', id: s.id });
      wrap.appendChild(r);
    });
    body.appendChild(wrap);
  }

  // ---------- colar cifra pronta ----------
  const SECTION_RE = /^\s*\[?\s*(intro|introdução|introducao|refrão|refrao|coro|verso|estrofe|ponte|solo|pré-refrão|pre-refrão|pré refrão|final|fim|interlúdio|interludio|primeira parte|segunda parte|terceira parte|parte \d+|riff|tab|tablatura|outro|bridge|chorus|verse|pre-chorus)\s*\d*\s*\]?\s*:?\s*$/i;
  function textToBlocks(raw) {
    const parsed = C.Editor.parseText(raw);
    const blocks = [];
    let cur = null;
    const start = (label) => { cur = { id: C.uid(), type: 'lyrics', label: label || '', lines: [] }; blocks.push(cur); };
    parsed.lines.forEach((l) => {
      const text = l.text || '';
      const chords = l.chords || [];
      const bracket = /^\s*\[([^\]]{1,30})\]\s*$/.exec(text);
      if (!chords.length && (SECTION_RE.test(text) || bracket)) { start((bracket ? bracket[1] : text).replace(/[:\[\]]/g, '').trim()); return; }
      if (!text.trim() && !chords.length) { if (cur && cur.lines.length) cur = null; return; }
      if (!cur) start('');
      cur.lines.push({ text, chords });
    });
    return { blocks: blocks.filter((b) => b.lines.length || b.label), imported: parsed.imported };
  }
  function pasteDialog(folderId) {
    const folderOpts = ['<option value="">Sem pasta</option>'];
    const walk = (pid, depth) => subfolders(pid).forEach((f) => { folderOpts.push(`<option value="${f.id}" ${f.id === folderId ? 'selected' : ''}>${'  '.repeat(depth)}${esc(f.name)}</option>`); walk(f.id, depth + 1); });
    walk(null, 0);
    openModal(`<h3>Colar cifra</h3>
      <p>Cole a letra com os acordes (do jeito que vem nos sites: acordes numa linha e a letra embaixo). Partes como “Refrão” ou “[Intro]” viram seções.</p>
      <div class="paste-grid">
        <label class="field"><span>Nome da música</span><input class="full" id="pTitle" placeholder="ex: Asa Branca"></label>
        <label class="field"><span>Autor / artista</span><input class="full" id="pArtist" placeholder="ex: Luiz Gonzaga"></label>
        <label class="field"><span>Tom (opcional)</span><input class="full" id="pKey" placeholder="ex: G"></label>
        <label class="field"><span>Pasta</span><select id="pFolder">${folderOpts.join('')}</select></label>
        <label class="field"><span>Quem pode ver</span><select id="pVis"><option value="private">🔒 Só eu (privada)</option><option value="public" ${C.Cloud.user() ? '' : 'disabled'}>🌐 Todos (pública)${C.Cloud.user() ? '' : ' — precisa de conta'}</option></select></label>
      </div>
      <textarea class="paste-area" id="pText" spellcheck="false" placeholder="G              D/F#\nQuando a noite cai sobre a cidade\nEm                C\nEu lembro de você…"></textarea>
      <div class="paste-info" id="pInfo"></div>
      <div class="row"><button class="btn" id="pCancel">Cancelar</button><button class="btn primary" id="pOk">Criar música</button></div>`, (card) => {
      card.classList.add('paste-dialog');
      const ta = card.querySelector('#pText');
      const info = card.querySelector('#pInfo');
      const upd = () => {
        const v = ta.value;
        if (!v.trim()) { info.textContent = ''; return; }
        const r = textToBlocks(v);
        const chords = new Set(); r.blocks.forEach((b) => b.lines.forEach((l) => l.chords.forEach((c) => chords.add(c.name))));
        info.textContent = `${r.blocks.length} seção(ões) · ${chords.size} acorde(s) reconhecido(s)${chords.size ? ': ' + [...chords].slice(0, 12).join(', ') : ''}`;
        // sugere título/artista se a 1ª linha parecer título
        const tIn = card.querySelector('#pTitle');
        if (!tIn.value) { const first = v.split('\n').map((x) => x.trim()).find(Boolean); if (first && first.length < 50 && !C.Editor.isChordLine(first) && !SECTION_RE.test(first)) tIn.placeholder = first; }
      };
      ta.addEventListener('input', upd);
      setTimeout(() => card.querySelector('#pTitle').focus(), 30);
      card.querySelector('#pCancel').onclick = closeModal;
      card.querySelector('#pOk').onclick = () => {
        const raw = ta.value;
        if (!raw.trim()) { toast('Cole a cifra no campo grande'); return; }
        const r = textToBlocks(raw);
        const s = C.newSong(card.querySelector('#pFolder').value || null);
        s.owner = me();
        s.title = card.querySelector('#pTitle').value.trim() || card.querySelector('#pTitle').placeholder.replace(/^ex: .*/, '') || 'Nova música';
        s.artist = card.querySelector('#pArtist').value.trim();
        s.key = card.querySelector('#pKey').value.trim();
        s.visibility = card.querySelector('#pVis').value === 'public' && C.Cloud.user() ? 'public' : 'private';
        s.blocks = r.blocks.length ? r.blocks : [{ id: C.uid(), type: 'lyrics', label: '', lines: [{ text: '', chords: [] }] }];
        s.updatedAt = Date.now();
        C.saveDB();
        closeModal();
        editMode = false;
        openSong(s.id);
        toast(r.imported ? `Música criada · ${r.imported} linha(s) de acordes convertida(s) ✓` : 'Música criada ✓ Toque em Editar para pôr os acordes');
      };
    });
  }

  // ---------------------------------------------------------
  // Abrir / criar músicas
  // ---------------------------------------------------------
  async function createSong(folderId) {
    let vis = 'private';
    if (C.Cloud.user()) {
      const v = await choose('Quem pode ver esta música?', [
        { label: '🔒 Só eu (privada)', value: 'private' },
        { label: '🌐 Todos os usuários (pública)', value: 'public' },
      ], 'Você pode mudar depois, ao editar a música.');
      if (!v) return;
      vis = v;
    }
    editMode = true;
    const s = C.newSong(folderId === undefined ? currentFolder : folderId);
    s.owner = me();
    s.visibility = vis;
    if (s.folderId) db.settings.openFolders[s.folderId] = true;
    openSong(s.id);
    setTimeout(() => { const t = $('#fTitle'); t.focus(); t.select(); }, 30);
    closeSidebarMobile();
  }

  function openSong(id) {
    C.stop();
    stopUI();
    if (typeof stopScroll === 'function') stopScroll();
    closePopMenu();
    if (!song) returnKey = libKey;
    const target = db.songs.find((s) => s.id === id) || null;
    if (!target) { showLibrary(['all', 'recent', 'fav'].includes(prevKey) || db.folders.find((f) => f.id === prevKey) ? prevKey : 'all'); return; }
    touchSong(target);
    let view = target;
    if (!isOwner(target)) { view = JSON.parse(JSON.stringify(target)); view._readonly = true; editMode = false; }
    enterSong(view);
    if (target.ref) refreshSaved(target);
  }

  function enterSong(obj) {
    C.stop(); stopUI();
    song = obj;
    if (song._readonly) editMode = false;
    document.body.classList.toggle('readonly-song', !!song._readonly);
    db.settings.lastSong = song.id;
    touchSong(song);
    C.saveDB();
    $('#libraryView').classList.add('hidden');
    $('#songView').classList.remove('hidden');
    document.body.classList.add('has-song');
    if (song.folderId) currentFolder = song.folderId;
    renderTree();
    stamp = null;
    $('#fTitle').value = song.title;
    $('#fArtist').value = song.artist;
    $('#fKey').value = song.key || '';
    $('#fVisibility').value = song.visibility === 'public' ? 'public' : 'private';
    $('#fInstrument').value = song.instrument;
    $('#fCapo').value = song.capo || 0;
    $('#fBpm').value = song.bpm;
    renderCrumbs();
    renderFav();
    renderSongCover();
    renderMeta();
    renderReadMeta();
    applyMode();
    renderTopbar();
    renderReadExtras();
    if (typeof setReadTab === 'function') setReadTab('cifra');
    renderChordStrip();
    renderRhythm();
    renderPalette();
    C.Editor.mount(song, editorHooks);
    $('#main').scrollTop = 0;
    closeSidebarMobile();
  }

  let returnKey = 'all';
  function backKey() {
    if (['all', 'recent', 'fav', 'lists', 'search', 'public'].includes(returnKey) || db.folders.find((f) => f.id === returnKey)) return returnKey;
    return song && song.folderId && db.folders.find((f) => f.id === song.folderId) ? song.folderId : 'all';
  }
  function renderCrumbs() {
    const k = backKey();
    $('#backLabel').textContent = { all: 'Todas as músicas', recent: 'Recentes', fav: 'Favoritas', lists: 'Pastas', search: 'Busca', public: 'Músicas públicas' }[k] || folderName(k);
    const p = C.folderPath(song.folderId);
    $('#crumbs').innerHTML = `${IC('folder')}<span>${p.length ? p.map(esc).join(' › ') : 'Sem pasta'}</span> · <a href="#" id="crumbMove">mover</a>`;
    $('#crumbMove').onclick = (e) => { e.preventDefault(); moveSongDialog(song); };
  }
  function renderFav() { const b = $('#btnFav'); if (!b || !song) return; const rs = real(song); b.classList.toggle('hidden', !hasFavFolder()); b.classList.toggle('on', isFav(rs)); b.title = isFav(rs) ? 'Tirar das Favoritas' : 'Adicionar às Favoritas'; }
  function renderTopbar() {
    const inSong = !!song;
    $('#openSidebar').classList.toggle('hidden', inSong);
    $('#topBack').classList.toggle('hidden', !inSong);
    if (!inSong) { $('#topTitle').textContent = $('#libTitle').textContent || 'Cifra Studio'; $('#topArtist').textContent = ''; }
  }

  function renderMeta() {
    const keys = isKeys();
    $('#capoField').style.display = keys ? 'none' : '';
    const info = $('#capoInfo');
    if (!keys && song.capo) {
      const k = song.key && C.parseChord(song.key) ? ` · formas de ${esc(song.key)}, soa em <b>${esc(niceTranspose(song.key, song.capo))}</b>` : '';
      info.innerHTML = `🎸 Capotraste na <b>${song.capo}ª casa</b>${k}`;
    } else info.innerHTML = '';
    $('#addTab').title = keys ? 'Tablatura é para instrumentos de corda (violão, guitarra, ukulele, cavaco)' : '';
  }

  // ---------------------------------------------------------
  // Acordes no topo
  // ---------------------------------------------------------
  function renderChordStrip() {
    const strip = $('#chordStrip');
    strip.innerHTML = '';
    const list = songChords();
    if (!list.length) { strip.appendChild(el('div', 'none', song._readonly ? 'Esta cifra ainda não tem acordes.' : 'Os acordes que você colocar na letra aparecem aqui automaticamente, com o desenho de como tocar.')); return; }
    const inLyrics = new Set();
    song.blocks.forEach((b) => { if (b.type === 'lyrics') b.lines.forEach((l) => l.chords.forEach((c) => inLyrics.add(c.name))); });
    list.forEach((name) => {
      const card = el('div', 'ccard');
      card.dataset.name = name;
      const parsed = C.parseChord(name);
      const custom = !isKeys() && song.shapes[name];
      const voicings = !isKeys() && parsed ? C.stringVoicings(name, song.instrument) : [];
      const vi = song.voicingIdx[name] || 0;
      card.innerHTML = `${custom ? '<span class="custom-tag">MANUAL</span>' : ''}${!inLyrics.has(name) ? '<button class="extra-x" title="Remover do topo">✕</button>' : ''}<div class="cname"></div><div class="cdiag">${parsed ? diagramFor(name, isKeys() ? 70 : 62) : '<div style="color:var(--danger);font-size:12px;padding:20px 6px">não reconhecido</div>'}</div>
        <div class="cbar">${!isKeys() && !custom && voicings.length > 1 ? `<button data-a="prev" title="Outra digitação">‹</button><span class="vi">${vi + 1}/${voicings.length}</span><button data-a="next" title="Outra digitação">›</button>` : ''}${!isKeys() ? '<button data-a="edit" title="Editar digitação manualmente">' + C.icon('pencil') + '</button>' : ''}<button data-a="play" title="Ouvir">▶</button></div>`;
      card.querySelector('.cname').textContent = name;
      card.onclick = (e) => {
        const a = e.target.closest('[data-a]');
        const x = e.target.closest('.extra-x');
        if (x) { song.extraChords = song.extraChords.filter((n) => n !== name); change('extra'); return; }
        if (!a) { playChordNow(name); return; }
        if (a.dataset.a === 'prev' || a.dataset.a === 'next') {
          const n = voicings.length;
          song.voicingIdx[name] = (vi + (a.dataset.a === 'next' ? 1 : -1) + n) % n;
          change('shapes'); playChordNow(name);
        } else if (a.dataset.a === 'edit') shapeEditor(name);
        else playChordNow(name);
      };
      strip.appendChild(card);
    });
  }

  function addChordFromInput() {
    const inp = $('#addChordInput');
    let v = inp.value.trim().replace(/\s+/g, '');
    if (!v) return;
    v = v.charAt(0).toUpperCase() + v.slice(1);
    if (!C.parseChord(v)) { toast('Acorde não reconhecido. Ex: G, Am7, F#m7(11), D/F#, C7M'); return; }
    if (!songChords().includes(v)) song.extraChords.push(v);
    inp.value = '';
    change('extra');
    playChordNow(v);
    setTimeout(() => { const c = $(`.ccard[data-name="${CSS.escape(v)}"]`); c && c.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); }, 30);
  }

  // ---------------------------------------------------------
  // Editor manual de digitação
  // ---------------------------------------------------------
  const TEMPLATES = [
    ['', [0, 4, 7]], ['m', [0, 3, 7]], ['7', [0, 4, 7, 10]], ['m7', [0, 3, 7, 10]], ['7M', [0, 4, 7, 11]], ['m(7M)', [0, 3, 7, 11]],
    ['6', [0, 4, 7, 9]], ['m6', [0, 3, 7, 9]], ['9', [0, 2, 4, 7]], ['m(9)', [0, 2, 3, 7]], ['7(9)', [0, 2, 4, 7, 10]], ['m7(9)', [0, 2, 3, 7, 10]],
    ['7M(9)', [0, 2, 4, 7, 11]], ['4', [0, 5, 7]], ['sus2', [0, 2, 7]], ['7(4)', [0, 5, 7, 10]], ['°', [0, 3, 6, 9]], ['m7(b5)', [0, 3, 6, 10]],
    ['dim', [0, 3, 6]], ['+', [0, 4, 8]], ['5', [0, 7]], ['7(13)', [0, 4, 7, 9, 10]], ['7(b9)', [0, 1, 4, 7, 10]], ['7(#9)', [0, 3, 4, 7, 10]],
    ['m7(11)', [0, 3, 5, 7, 10]], ['6(9)', [0, 2, 4, 7, 9]], ['7(#5)', [0, 4, 8, 10]], ['7(b5)', [0, 4, 6, 10]], ['add11', [0, 4, 5, 7]],
  ];
  C.identifyChord = function (midis, flats) {
    const notes = midis.filter((m) => m !== null);
    if (!notes.length) return [];
    const pcs = [...new Set(notes.map((m) => m % 12))];
    const bass = Math.min(...notes) % 12;
    const found = [];
    for (let root = 0; root < 12; root++) {
      if (!pcs.includes(root)) continue;
      const ivs = new Set(pcs.map((p) => (p - root + 12) % 12));
      for (const [suf, t] of TEMPLATES) {
        const ts = new Set(t);
        const exact = ivs.size === ts.size && [...ivs].every((x) => ts.has(x));
        const noFifth = !exact && t.includes(7) && t.length >= 4 && ivs.size === ts.size - 1 && [...ivs].every((x) => ts.has(x) && x !== 7);
        if (exact || noFifth) {
          let name = C.noteName(root, flats) + suf;
          if (bass !== root) name += '/' + C.noteName(bass, flats);
          const score = (exact ? 0 : 2) + (bass === root ? 0 : 3) + t.length * 0.1;
          found.push({ name, score });
        }
      }
    }
    found.sort((a, b) => a.score - b.score);
    return [...new Set(found.map((f) => f.name))].slice(0, 4);
  };

  function shapeEditor(name) {
    const inst = C.INSTRUMENTS[song.instrument];
    const n = inst.tuning.length;
    let frets = (voicingFor(name) || { frets: new Array(n).fill(-1) }).frets.slice();
    let curName = name;
    const fretted = frets.filter((f) => f > 0);
    let start = fretted.length && Math.max(...fretted) > 5 ? Math.min(...fretted) : 1;
    const W = 260, top = 46, rows = 5, gapY = 44, padX = 30;
    const gapX = (W - padX * 2) / (n - 1);
    const H = top + rows * gapY + 30;

    openModal(`<h3>Digitação de <span id="seTitle" style="color:var(--accent)"></span></h3>
      <p>Toque nas casas para marcar onde o dedo vai. Toque acima do braço para alternar corda <b>solta (○)</b> / <b>abafada (✕)</b>. Use para inversões, baixos diferentes ou formas que você prefere.</p>
      <div class="shape-editor">
        <div class="fretboard" id="seBoard"></div>
        <div class="shape-side">
          <label class="field"><span>Nome do acorde</span><div style="display:flex;gap:6px"><input class="full" id="seName" spellcheck="false" style="font-weight:800;color:var(--chord)"><button class="btn small" id="seAuto" title="Gerar a digitação automaticamente a partir do nome">Gerar</button></div></label>
          <label class="field"><span>Começar na casa</span><select id="seStart">${Array.from({ length: 15 }, (_, i) => `<option value="${i + 1}">${i + 1}ª casa</option>`).join('')}</select></label>
          <div><div class="field"><span>Acorde detectado</span></div><div class="detected" id="seDetect"></div><div class="notes" id="seNotes"></div></div>
          <button class="btn" id="sePlay">▶ Ouvir</button>
          <button class="btn small ghost" id="seClear">Limpar tudo</button>
        </div>
      </div>
      <div class="row">
        ${song.shapes[name] ? '<button class="btn danger" id="seReset" style="margin-right:auto">Voltar ao automático</button>' : ''}
        <button class="btn" id="seCancel">Cancelar</button>
        <button class="btn primary" id="seSave">Salvar digitação</button>
      </div>`, (card) => {
      const board = card.querySelector('#seBoard');
      const nameIn = card.querySelector('#seName');
      const startSel = card.querySelector('#seStart');
      nameIn.value = name;
      card.querySelector('#seTitle').textContent = name;
      startSel.value = start;

      const draw = () => {
        let s = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`;
        if (start === 1) s += `<rect x="${padX - 2}" y="${top - 6}" width="${W - padX * 2 + 4}" height="6" rx="2" fill="#e8e2d4"/>`;
        else s += `<text x="${padX - 10}" y="${top + gapY / 2 + 5}" text-anchor="end" fill="#ccc" font-size="14" font-weight="700">${start}ª</text>`;
        for (let r = 0; r <= rows; r++) s += `<line x1="${padX}" y1="${top + r * gapY}" x2="${W - padX}" y2="${top + r * gapY}" stroke="#7d8696" stroke-width="2"/>`;
        [3, 5, 7, 9, 12, 15].forEach((m) => { const r = m - start; if (r >= 0 && r < rows) s += `<circle cx="${W / 2}" cy="${top + (r + 0.5) * gapY}" r="5" fill="#343c48"/>`; });
        for (let i = 0; i < n; i++) {
          const x = padX + i * gapX;
          s += `<line x1="${x}" y1="${top}" x2="${x}" y2="${top + rows * gapY}" stroke="#c8c2b4" stroke-width="${1.2 + (n - 1 - i) * 0.35}"/>`;
          const f = frets[i];
          if (f < 0) s += `<text x="${x}" y="${top - 16}" text-anchor="middle" fill="#ef6b6b" font-size="17" font-weight="700">✕</text>`;
          else if (f === 0) s += `<circle cx="${x}" cy="${top - 22}" r="7" fill="none" stroke="#e8e2d4" stroke-width="2"/>`;
          else if (f >= start && f < start + rows) {
            const y = top + (f - start + 0.5) * gapY;
            s += `<circle cx="${x}" cy="${y}" r="14" fill="#f5b942"/><text x="${x}" y="${y + 5}" text-anchor="middle" font-size="13" font-weight="800" fill="#1a1408">${C.noteName(inst.tuning[i] + f)}</text>`;
          } else s += `<text x="${x}" y="${top - 16}" text-anchor="middle" fill="#5fb3f9" font-size="11">${f}</text>`;
          s += `<text x="${x}" y="${H - 6}" text-anchor="middle" fill="#8f99a6" font-size="12" font-weight="700">${inst.labels[i]}</text>`;
        }
        // áreas clicáveis
        for (let i = 0; i < n; i++) {
          const x = padX + i * gapX - gapX / 2;
          s += `<rect data-s="${i}" data-r="-1" x="${x}" y="0" width="${gapX}" height="${top}" fill="transparent"/>`;
          for (let r = 0; r < rows; r++) s += `<rect data-s="${i}" data-r="${r}" x="${x}" y="${top + r * gapY}" width="${gapX}" height="${gapY}" fill="transparent"/>`;
        }
        s += '</svg>';
        board.innerHTML = s;
        const midis = frets.map((f, i) => (f >= 0 ? inst.tuning[i] + f : null));
        const ids = C.identifyChord(midis, C.parseChord(nameIn.value) && C.parseChord(nameIn.value).useFlats);
        card.querySelector('#seDetect').textContent = ids.length ? ids.join('  ou  ') : '—';
        card.querySelector('#seNotes').textContent = 'Notas: ' + (midis.filter((m) => m !== null).map((m) => C.noteName(m)).join(' · ') || '—');
      };
      board.onclick = (e) => {
        const r = e.target.closest('rect[data-s]');
        if (!r) return;
        const s = +r.dataset.s, row = +r.dataset.r;
        if (row < 0) frets[s] = frets[s] < 0 ? 0 : -1;
        else { const f = start + row; frets[s] = frets[s] === f ? 0 : f; C.playNote(inst.tuning[s] + f + soundTranspose(), song.instrument, undefined, { voice: 'se' + s }); }
        draw();
      };
      startSel.onchange = () => { start = +startSel.value; draw(); };
      nameIn.oninput = () => { card.querySelector('#seTitle').textContent = nameIn.value; draw(); };
      card.querySelector('#seAuto').onclick = () => {
        const v = nameIn.value.trim();
        if (!C.parseChord(v)) return toast('Nome de acorde não reconhecido');
        const vs = C.stringVoicings(v, song.instrument);
        if (!vs.length) return toast('Não encontrei digitação automática');
        frets = vs[0].frets.slice();
        const fr = frets.filter((f) => f > 0);
        start = fr.length && Math.max(...fr) > 5 ? Math.min(...fr) : 1;
        startSel.value = start; draw();
      };
      card.querySelector('#sePlay').onclick = () => {
        const ctx = C.audioCtx();
        frets.forEach((f, s) => { if (f >= 0) C.playNote(inst.tuning[s] + f + soundTranspose(), song.instrument, ctx.currentTime + 0.03 + s * 0.035, { voice: 'se' + s }); });
      };
      card.querySelector('#seClear').onclick = () => { frets = new Array(n).fill(-1); draw(); };
      card.querySelector('#seCancel').onclick = closeModal;
      const reset = card.querySelector('#seReset');
      if (reset) reset.onclick = () => { delete song.shapes[name]; closeModal(); change('shapes'); toast('Digitação automática restaurada'); };
      card.querySelector('#seSave').onclick = () => {
        let nn = nameIn.value.trim().replace(/\s+/g, '');
        if (!nn) return toast('Dê um nome ao acorde');
        nn = nn.charAt(0).toUpperCase() + nn.slice(1);
        if (!C.parseChord(nn)) return toast('Nome de acorde não reconhecido');
        if (frets.every((f) => f < 0)) return toast('Marque pelo menos uma corda');
        song.shapes[nn] = frets.slice();
        if (nn !== name && !songChords().includes(nn)) song.extraChords.push(nn);
        curName = nn;
        closeModal(); change('shapes'); toast(`Digitação de ${curName} salva nesta música ✓`);
      };
      draw();
    });
  }

  // ---------------------------------------------------------
  // Ritmo
  // ---------------------------------------------------------
  const PRESETS = {
    strings: [
      ['Pop / Folk', '4', 2, 'D - D U - U D U'],
      ['Balada', '4', 2, 'D - D - D U D U'],
      ['Pop com abafado', '4', 2, 'D - X U - U X U'],
      ['Rock (colcheias)', '4', 2, 'D D D D D D D D'],
      ['Sertanejo', '4', 2, 'B - D U B - D U'],
      ['Reggae', '4', 2, '- U - U - U - U'],
      ['Bossa nova', '4', 2, 'B A - A B - A -'],
      ['Samba / Pagode', '2', 4, 'B - A A B A - A'],
      ['Baião / Xote', '2', 4, 'B - - A - A B -'],
      ['Valsa (3/4)', '3', 2, 'B - A - A -'],
      ['Guarânia (3/4)', '3', 2, 'D - D U D U'],
      ['Balada 6/8', '6/8', 3, 'D - U D U D'],
      ['Uma batida por tempo', '4', 1, 'D D D D'],
    ],
    keys: [
      ['Bloco (acorde inteiro)', '4', 2, 'BA - A - A - A -'],
      ['Baixo + acorde', '4', 2, 'B - A - B - A -'],
      ['Balada piano', '4', 2, 'BA - A A B A A A'],
      ['Arpejo', '4', 2, 'B U - U B U - U'],
      ['Sustentado', '4', 2, 'BA - - - - - - -'],
      ['Valsa (3/4)', '3', 2, 'B - A - A -'],
      ['Balada 6/8', '6/8', 3, 'B A A B A A'],
    ],
  };
  const LABEL = { D: '↓︎', U: '↑︎', X: '✕', B: 'B', A: 'A', BA: '●', '-': '·' };
  const CLS = { D: 'd', U: 'u', X: 'x', B: 'b', A: 'a', BA: 'ba', '-': 'rest' };
  const CYCLE = { strings: ['D', 'U', 'X', 'B', 'A', '-'], keys: ['BA', 'B', 'A', 'U', '-'] };

  function meterInfo(r) {
    if (r.meter === '6/8') return { beats: 2, sub: 3 };
    return { beats: +(r.meter || r.beatsPerBar || 4), sub: r.cellsPerBeat || 2 };
  }

  function renderRhythm() {
    const r = song.rhythm;
    if (!r.meter) r.meter = String(r.beatsPerBar || 4);
    const kind = isKeys() ? 'keys' : 'strings';
    const pre = $('#rPreset');
    pre.innerHTML = '<option value="">Ritmos prontos…</option>' + PRESETS[kind].map((p, i) => `<option value="${i}">${esc(p[0])}</option>`).join('');
    $('#rMeter').value = r.meter;
    $('#rSub').value = r.meter === '6/8' ? '2' : String(r.cellsPerBeat);
    $('#rSub').disabled = r.meter === '6/8';
    $('#rBars').value = String(r.barsPerChord || 1);
    $('#rHint').innerHTML = kind === 'keys'
      ? 'Clique nas células: <b>●</b> baixo + acorde · <b>B</b> só baixo (mão esquerda) · <b>A</b> só acorde (mão direita) · <b>↑</b> arpejo · <b>·</b> pausa'
      : 'Clique nas células: <b>↓</b> batida para baixo · <b>↑</b> para cima · <b>✕</b> abafada · <b>B</b> baixo (polegar) · <b>A</b> acorde (dedos) · <b>·</b> pausa';
    const grid = $('#rGrid');
    grid.innerHTML = '';
    const { sub } = meterInfo(r);
    const counts = sub === 1 ? [''] : sub === 2 ? ['', 'e'] : sub === 3 ? (r.meter === '6/8' ? null : ['', 'e', 'a']) : ['', 'é', 'e', 'a'];
    r.pattern.forEach((st, i) => {
      const cell = el('div', 'rcell' + (i % sub === 0 ? ' beat' : '') + (i > 0 && i % sub === 0 ? ' gap' : ''));
      const b = el('button', CLS[st] || '', LABEL[st] || st);
      b.onclick = () => {
        const cyc = CYCLE[kind];
        const k = cyc.indexOf(st);
        r.pattern[i] = cyc[(k + 1) % cyc.length];
        change('rhythm'); renderRhythm();
        if (r.pattern[i] !== '-') { const ch = progression()[0] || songChords()[0]; if (ch && !C.isPlaying()) C.playStroke(ch, song.instrument, r.pattern[i], undefined, { transpose: soundTranspose(), voicingIndex: song.voicingIdx[ch] || 0 }); }
      };
      b.oncontextmenu = (e) => { e.preventDefault(); r.pattern[i] = '-'; change('rhythm'); renderRhythm(); };
      cell.appendChild(b);
      const lab = counts ? (i % sub === 0 ? String(i / sub + 1) : counts[i % sub]) : String(i + 1);
      cell.appendChild(el('small', '', lab));
      grid.appendChild(cell);
    });
  }

  function resizePattern() {
    const r = song.rhythm;
    const { beats, sub } = meterInfo(r);
    const len = beats * sub;
    const p = r.pattern.slice(0, len);
    while (p.length < len) p.push('-');
    r.pattern = p;
    r.beatsPerBar = beats;
  }

  let playingTab = null;
  function stopUI() {
    $('#btnPlay').classList.remove('on');
    $('#btnPlay .pi').textContent = '▶';
    if (typeof setPlayIcons === 'function') setPlayIcons(false);
    document.querySelectorAll('.rr-cell.now').forEach((x) => x.classList.remove('now'));
    document.querySelectorAll('.rcell.now').forEach((x) => x.classList.remove('now'));
    document.querySelectorAll('.ccard.playing').forEach((x) => x.classList.remove('playing'));
    $('#nowPlaying').textContent = '';
    if (playingTab) { playingTab.btn.textContent = '▶ Tocar'; C.Editor.highlightTabCol(playingTab.bid, null); playingTab = null; }
  }

  function togglePlay() {
    if (C.isPlaying()) { C.stop(); stopUI(); return; }
    touchSong(real(song)); C.saveDB();
    const chords = progression().filter((c) => C.parseChord(c));
    if (!chords.length) { toast('Coloque acordes na letra (ou adicione no topo) para tocar'); return; }
    const r = song.rhythm;
    const { beats, sub } = meterInfo(r);
    $('#btnPlay').classList.add('on');
    $('#btnPlay .pi').textContent = '■';
    setPlayIcons(true);
    $('#nowPlaying').textContent = 'Progressão: ' + chords.join(' → ');
    let lastChord = -1;
    C.playProgression({
      chords, instrument: song.instrument, pattern: r.pattern, cellsPerBeat: sub, beatsPerBar: beats, bpm: song.bpm,
      metronome: $('#btnMetro').classList.contains('on'), transpose: soundTranspose(), loop: true, barsPerChord: r.barsPerChord || 1,
      voicingOf: (n) => song.voicingIdx[n] || 0,
      onStep: (ci, cell) => {
        document.querySelectorAll('.rcell.now').forEach((x) => x.classList.remove('now'));
        const c = $('#rGrid').children[cell]; c && c.classList.add('now');
        document.querySelectorAll('.rr-cell.now').forEach((x) => x.classList.remove('now'));
        const rc = document.querySelectorAll('#readRhythm .rr-cell')[cell]; rc && rc.classList.add('now');
        if (ci !== lastChord) {
          lastChord = ci;
          document.querySelectorAll('.ccard.playing').forEach((x) => x.classList.remove('playing'));
          const card = $(`.ccard[data-name="${CSS.escape(chords[ci])}"]`);
          if (card) { card.classList.add('playing'); card.scrollIntoView({ inline: 'nearest', block: 'nearest' }); }
          $('#nowPlaying').innerHTML = 'Progressão: ' + chords.map((n, i) => (i === ci ? `<b style="color:var(--accent);font-size:14px">${esc(n)}</b>` : esc(n))).join(' → ');
        }
      },
      onStop: stopUI,
    });
  }
  function restartIfPlaying() { if (C.isPlaying() && !playingTab) { C.stop(); stopUI(); togglePlay(); } }

  // ---------------------------------------------------------
  // Paleta de carimbo
  // ---------------------------------------------------------
  function renderPalette() {
    const pal = $('#palette');
    pal.innerHTML = '';
    const used = songChords();
    const sugs = song.key ? C.keyChords(song.key).filter((c) => !used.includes(c)) : [];
    if (stamp && !used.includes(stamp) && !sugs.includes(stamp)) used.push(stamp);
    used.forEach((n) => pal.appendChild(chip(n, false)));
    if (sugs.length) {
      const sep = el('span', 'sep'); sep.title = 'Campo harmônico do tom ' + song.key;
      pal.appendChild(sep);
      sugs.slice(0, 8).forEach((n) => pal.appendChild(chip(n, true)));
    }
    if (!used.length && !sugs.length) pal.appendChild(el('span', 'palette-label', 'preencha o Tom para ver sugestões →'));
    document.body.classList.toggle('stamping', !!stamp);
  }
  function chip(n, sug) {
    const c = el('button', 'chip' + (sug ? ' sug' : '') + (stamp === n ? ' on' : ''), n);
    c.title = stamp === n ? 'Clique de novo para desligar o carimbo (Esc)' : `Carimbar ${n}: clique depois nas palavras`;
    c.onclick = () => { stamp = stamp === n ? null : n; C.Editor.closePopover(); renderPalette(); if (stamp) { playChordNow(stamp, true); toast(`Carimbo ${stamp}: clique nas letras para colocar · Esc para sair`); } };
    return c;
  }

  // ---------------------------------------------------------
  // Hooks do editor
  // ---------------------------------------------------------
  const editorHooks = {
    change,
    toast,
    confirm: (t, x) => confirmBox(t, x, 'Excluir'),
    getStamp: () => stamp,
    snap: () => $('#btnSnap').classList.contains('on'),
    songChords: () => songChords(),
    keyChords: () => (song.key ? C.keyChords(song.key) : []),
    diagramFor: (n, w) => diagramFor(n, w),
    playChord: (n, quiet) => playChordNow(n, quiet),
    previewTabNote: (b, s, fret) => {
      if (C.isPlaying()) return;
      const inst = C.INSTRUMENTS[song.instrument];
      const tuning = inst.tuning && inst.tuning.length === b.strings ? inst.tuning : C.INSTRUMENTS.violao.tuning;
      C.playNote(tuning[b.strings - 1 - s] + fret + soundTranspose(), inst.kind === 'keys' ? 'violao' : song.instrument, undefined, { voice: 'tp' + s, dur: 1.2 });
    },
    playTab: (b, btn) => {
      if (playingTab && playingTab.bid === b.id) { C.stop(); stopUI(); return; }
      C.stop(); stopUI();
      const inst = C.INSTRUMENTS[song.instrument];
      const instKey = inst.kind === 'keys' || inst.tuning.length !== b.strings ? (b.strings === 4 ? 'ukulele' : 'violao') : song.instrument;
      playingTab = { bid: b.id, btn };
      btn.textContent = '■ Parar';
      C.playTab({ cols: b.cols, instrument: instKey, bpm: song.bpm, transpose: soundTranspose(), onStep: (cid) => C.Editor.highlightTabCol(b.id, cid), onStop: stopUI });
    },
  };

  // ---------------------------------------------------------
  // Exportação / importação
  // ---------------------------------------------------------
  const printCtx = () => ({
    chords: songChords().filter((c) => C.parseChord(c)),
    diagramFor: (n, w, color, accent, ink) => diagramFor(n, w, color, accent, ink),
  });
  async function doExport(kind) {
    $('#exportMenu').classList.remove('open');
    const ctx = printCtx();
    if (kind === 'pdf') C.openPrintDialog(song, ctx, modalApi);
    else if (kind === 'doc') { await C.Export.toDoc(song, ctx); toast('Documento Word baixado'); }
    else if (kind === 'txt') { C.Export.download(new Blob([C.Export.toText(song)], { type: 'text/plain;charset=utf-8' }), C.Export.fileName(song, 'txt')); toast('Arquivo de texto baixado'); }
    else if (kind === 'copy') { try { await navigator.clipboard.writeText(C.Export.toText(song)); toast('Cifra copiada como texto ✓'); } catch (e) { toast('Não foi possível copiar'); } }
    else if (kind === 'cho') { C.Export.download(new Blob([C.Export.toChordPro(song)], { type: 'text/plain;charset=utf-8' }), C.Export.fileName(song, 'cho')); toast('Arquivo ChordPro baixado'); }
    else if (kind === 'json') { C.Export.download(new Blob([JSON.stringify({ cifraStudioSong: 1, song }, null, 1)], { type: 'application/json' }), C.Export.fileName(song, 'json')); }
  }

  // ---------- backup: escolher músicas e baixar PDFs (ou o arquivo do app) ----------
  function backup() { backupDialog(); }
  function ctxFor(s) { return { chords: songChords(s).filter((c) => C.parseChord(c)), diagramFor: (n, w, color, accent, ink) => diagramFor(n, w, color, accent, ink, s) }; }
  let pdfLibP = null;
  function loadPdfLib() {
    if (window.html2pdf) return Promise.resolve();
    if (!pdfLibP) pdfLibP = new Promise((res, rej) => {
      const sc = document.createElement('script');
      sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js';
      sc.onload = () => res();
      sc.onerror = () => { pdfLibP = null; rej(new Error('Não consegui carregar o gerador de PDF. Confira a internet.')); };
      document.head.appendChild(sc);
    });
    return pdfLibP;
  }
  function printOpts() { try { return Object.assign({ size: 13 }, JSON.parse(localStorage.getItem('cifra-print-opts') || '{}')); } catch (e) { return { size: 13 }; } }
  async function songsToPdf(list, fileName) {
    await loadPdfLib();
    const o = printOpts();
    // o gerador monta a página a partir do HTML (um elemento escondido sairia em branco)
    const html = '<div class="pdf-doc">' + list.map((s, i) => `<div class="pdf-page ${i ? 'pdf-break' : ''}">${C.Export.printHTML(s, ctxFor(s), o)}</div>`).join('') + '</div>';
    {
      await window.html2pdf().set({
        margin: [10, 10, 12, 10], filename: fileName,
        image: { type: 'jpeg', quality: 0.95 },
        html2canvas: { scale: 2, backgroundColor: '#ffffff', useCORS: true, logging: false },
        jsPDF: { unit: 'mm', format: 'a4', orientation: o.orientation === 'landscape' ? 'landscape' : 'portrait' },
        pagebreak: { mode: ['css', 'legacy'], before: '.pdf-break', avoid: ['.pr-block', '.pr-chords', '.pr-head', '.line'] },
      }).from(html, 'string').save();
    }
  }
  const pdfName = (s) => C.Export.fileName(s, 'pdf');

  function backupDialog() {
    if (!db.songs.length) { toast('Você ainda não tem músicas para salvar'); return; }
    const songs = db.songs.slice().sort((a, b) => (a.title || '').localeCompare(b.title || '', 'pt'));
    const sel = new Set(song ? [song.id] : []);
    let fmt = 'each';
    openModal(`<h3>Backup das músicas</h3>
      <p>Escolha as músicas e como quer salvar.</p>
      <div class="bk-tools">
        <div class="lib-filter">${IC('search')}<input id="bkFilter" placeholder="Filtrar músicas" autocomplete="off"></div>
        <label class="chk"><input type="checkbox" id="bkAll"> Selecionar todas</label>
      </div>
      <div class="bk-list" id="bkList"></div>
      <div class="opt-group bk-fmt"><span>Formato</span>
        <div class="seg-choice" id="bkFmt"><button data-f="each" class="on">PDF de cada música</button><button data-f="one">Um PDF com todas</button><button data-f="json">Arquivo do app</button></div>
      </div>
      <p class="bk-hint" id="bkHint"></p>
      <div class="row"><button class="btn" id="bkCancel">Cancelar</button><button class="btn primary" id="bkGo">Baixar</button></div>`, (card) => {
      card.classList.add('backup-dialog');
      const list = card.querySelector('#bkList');
      const filter = card.querySelector('#bkFilter');
      const renderList = () => {
        const q = filter.value.trim().toLowerCase();
        const vis = songs.filter((s) => !q || ((s.title || '') + ' ' + (s.artist || '')).toLowerCase().includes(q));
        list.innerHTML = vis.map((s) => `<label class="bk-row"><input type="checkbox" value="${s.id}" ${sel.has(s.id) ? 'checked' : ''}><span><b>${esc(s.title || 'Sem título')}</b><small>${esc([s.artist, C.folderPath(s.folderId).join(' › ')].filter(Boolean).join(' · ') || ' ')}</small></span></label>`).join('') || '<div class="tree-empty">Nenhuma música com esse filtro.</div>';
        card.querySelector('#bkAll').checked = vis.length > 0 && vis.every((s) => sel.has(s.id));
        update();
      };
      const update = () => {
        const n = sel.size;
        const hints = {
          each: `Baixa ${n || 'cada'} PDF separado, pronto para imprimir ou enviar. ${n > 1 ? 'Se o navegador perguntar, permita baixar vários arquivos.' : ''}`,
          one: 'Junta as músicas escolhidas num único PDF, uma por página.',
          json: 'Arquivo técnico para restaurar ou passar as músicas para outra conta (em Importar). Não é para ler.',
        };
        card.querySelector('#bkHint').textContent = hints[fmt];
        card.querySelector('#bkGo').textContent = n ? `Baixar ${n} música${n === 1 ? '' : 's'}` : 'Escolha as músicas';
        card.querySelector('#bkGo').disabled = !n;
      };
      list.addEventListener('change', (e) => { const c = e.target; if (c.type !== 'checkbox') return; if (c.checked) sel.add(c.value); else sel.delete(c.value); renderList(); });
      card.querySelector('#bkAll').onchange = (e) => { list.querySelectorAll('input[type=checkbox]').forEach((c) => { if (e.target.checked) sel.add(c.value); else sel.delete(c.value); }); renderList(); };
      filter.oninput = renderList;
      card.querySelector('#bkFmt').onclick = (e) => { const b = e.target.closest('[data-f]'); if (!b) return; fmt = b.dataset.f; card.querySelectorAll('#bkFmt button').forEach((x) => x.classList.toggle('on', x === b)); update(); };
      card.querySelector('#bkCancel').onclick = closeModal;
      card.querySelector('#bkGo').onclick = async () => {
        const chosen = songs.filter((s) => sel.has(s.id));
        if (!chosen.length) return;
        const go = card.querySelector('#bkGo');
        go.disabled = true;
        try {
          if (fmt === 'json') {
            const d = new Date();
            const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            const fids = new Set(); chosen.forEach((s) => { if (s.folderId) fids.add(s.folderId); (s.lists || []).forEach((x) => fids.add(x)); });
            let grew = true; while (grew) { grew = false; db.folders.forEach((f) => { if (fids.has(f.id) && f.parentId && !fids.has(f.parentId)) { fids.add(f.parentId); grew = true; } }); }
            C.Export.download(new Blob([JSON.stringify({ cifraStudioBackup: 1, date: d.toISOString(), folders: db.folders.filter((f) => fids.has(f.id)), songs: chosen })], { type: 'application/octet-stream' }), `cifra-studio-backup-${stamp}.json`);
            closeModal(); toast('Arquivo de backup baixado');
          } else if (fmt === 'one') {
            go.textContent = 'Gerando PDF…';
            await songsToPdf(chosen, chosen.length === 1 ? pdfName(chosen[0]) : `Cifras (${chosen.length} músicas).pdf`);
            closeModal(); toast('PDF baixado ✓');
          } else {
            for (let i = 0; i < chosen.length; i++) {
              go.textContent = `Gerando ${i + 1} de ${chosen.length}…`;
              await songsToPdf([chosen[i]], pdfName(chosen[i]));
              await new Promise((r) => setTimeout(r, 400));
            }
            closeModal(); toast(chosen.length === 1 ? 'PDF baixado ✓' : `${chosen.length} PDFs baixados ✓`);
          }
        } catch (e) {
          console.warn(e); toast(e.message || 'Não foi possível gerar o PDF');
          go.disabled = false; update();
        }
      };
      renderList();
    });
  }


  function addImportedSong(partial) {
    const s = C.newSong(currentFolder);
    Object.assign(s, partial, { id: s.id, folderId: currentFolder || null, createdAt: Date.now(), updatedAt: Date.now() });
    s.blocks = (s.blocks || []).map((b) => Object.assign(b, { id: C.uid() }));
    if (!s.blocks.length) s.blocks = [{ id: C.uid(), type: 'lyrics', label: '', lines: [{ text: '', chords: [] }] }];
    C.saveDB();
    openSong(s.id);
  }

  async function importFile(file) {
    const text = await file.text();
    const ext = file.name.split('.').pop().toLowerCase();
    if (ext === 'json') {
      let data;
      try { data = JSON.parse(text); } catch (e) { return toast('Arquivo inválido'); }
      if (data.cifraStudioBackup) {
        const mode = await choose('Importar backup', [
          { label: `➕ Juntar com o que já tenho (${data.songs.length} músicas, ${data.folders.length} pastas)`, value: 'merge' },
          { label: '♻️ Substituir tudo pelo backup', value: 'replace' },
        ], 'Como você quer importar?');
        if (!mode) return;
        if (mode === 'replace') {
          if (!(await confirmBox('Substituir tudo?', 'Todas as músicas e pastas atuais serão trocadas pelas do backup.', 'Substituir'))) return;
          C.replaceDB({ folders: data.folders, songs: data.songs, settings: Object.assign({}, db.settings, { lastSong: null }), sync: db.sync });
        } else {
          const ids = new Set(db.songs.map((s) => s.id));
          const fids = new Set(db.folders.map((f) => f.id));
          data.folders.forEach((f) => { if (!fids.has(f.id)) db.folders.push(f); });
          data.songs.forEach((s) => { if (ids.has(s.id)) s.id = C.uid(); db.songs.push(s); });
          C.replaceDB(db);
        }
        db = C.db();
        renderTree();
        openSong((db.songs[0] || {}).id);
        toast('Backup importado ✓');
      } else if (data.cifraStudioSong && data.song) { addImportedSong(data.song); toast('Música importada ✓'); }
      else toast('Arquivo não reconhecido');
      return;
    }
    if (ext === 'cho' || ext === 'chordpro' || /\{\s*(title|t)\s*:/i.test(text)) { addImportedSong(C.Export.fromChordPro(text)); toast('ChordPro importado ✓'); return; }
    // texto simples: primeira linha = título, se a segunda não for letra com acordes
    const rows = text.replace(/\r/g, '').split('\n');
    let title = file.name.replace(/\.[^.]+$/, '');
    let artist = '';
    if (rows[0] && !C.Editor.isChordLine(rows[0]) && rows[0].trim().length < 60) { title = rows.shift().trim(); if (rows[0] && rows[0].trim() && !C.Editor.isChordLine(rows[0]) && rows[0].trim().length < 40 && (!rows[1] || !rows[1].trim())) artist = rows.shift().trim(); }
    const parsed = C.Editor.parseText(rows.join('\n').replace(/^\n+/, ''));
    const lines = parsed.lines.map((l) => ({ text: l.text, chords: l.chords || [] }));
    addImportedSong({ title, artist, blocks: [{ type: 'lyrics', label: '', lines }] });
    toast(`Texto importado ✓ ${parsed.imported ? '(' + parsed.imported + ' linhas de acordes convertidas)' : ''}`);
  }

  // ---------------------------------------------------------
  // Mobile
  // ---------------------------------------------------------
  function closeSidebarMobile() { $('#sidebar').classList.remove('open'); }

  // ---------------------------------------------------------
  // Inicialização e eventos
  // ---------------------------------------------------------
  let inited = false;
  function init() {
    if (inited) return;
    inited = true;
    $('#fCapo').innerHTML = '<option value="0">Sem capo</option>' + Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}">${i + 1}ª casa</option>`).join('');
    C.Editor.bind();

    $('#btnNewSong').onclick = () => createSong();
    $('#btnNewFolder').onclick = () => newFolderDialog(null);
    $('#btnPaste').onclick = () => { closeSidebarMobile(); pasteDialog(currentFolder); };
    $('#search').oninput = (e) => { search = e.target.value.trim(); if (search) showLibrary('search'); else showLibrary(prevKey); };
    $('#search').onkeydown = (e) => { if (e.key === 'Enter') closeSidebarMobile(); };
    document.querySelectorAll('#sideNav button').forEach((b) => (b.onclick = () => { $('#search').value = ''; search = ''; showLibrary(b.dataset.nav); closeSidebarMobile(); }));
    $('#libFilter').oninput = () => renderLibrary();
    $('#libSort').onchange = () => { db.settings.libSort = $('#libSort').value; C.saveDB(); renderLibrary(); };
    $('#backLink').onclick = () => showLibrary(backKey());
    $('#topBack').onclick = () => showLibrary(backKey());
    $('#btnFav').onclick = () => toggleFav(song);
    $('#btnDoneEdit').onclick = () => setEditMode(false);
    $('#songCover').onclick = (e) => { if (song._readonly) return; songPhoto(song, e.currentTarget); };
    $('#btnBackup').onclick = backup;
    $('#fileImport').onchange = (e) => { const f = e.target.files[0]; if (f) importFile(f); e.target.value = ''; };
    $('#openSidebar').onclick = () => $('#sidebar').classList.add('open');
    $('#closeSidebar').onclick = closeSidebarMobile;

    $('#fTitle').oninput = (e) => { song.title = e.target.value; change('title'); renderReadMeta(); };
    $('#fArtist').oninput = (e) => { song.artist = e.target.value; change('title'); renderReadMeta(); };
    $('#fVisibility').onchange = (e) => {
      if (e.target.value === 'public' && !C.Cloud.user()) { e.target.value = 'private'; toast('Entre com uma conta para publicar músicas'); return; }
      song.visibility = e.target.value; change('visibility'); renderReadExtras();
      toast(song.visibility === 'public' ? 'Pública: todos os usuários podem ver e tocar' : 'Privada: só você vê');
    };
    $('#fKey').oninput = (e) => { song.key = e.target.value.trim(); change('key'); renderPalette(); renderMeta(); };
    $('#fInstrument').onchange = (e) => {
      const was = isKeys();
      song.instrument = e.target.value;
      if (was !== isKeys()) { const r = song.rhythm; r.pattern = r.pattern.map((s) => (isKeys() ? ({ D: 'BA', X: 'A' }[s] || s) : ({ BA: 'D' }[s] || s))); }
      C.stop(); stopUI();
      change('instrument'); renderMeta(); renderRhythm(); C.Editor.render(); renderReadExtras();
      toast(`Diagramas para ${C.INSTRUMENTS[song.instrument].name}`);
    };
    $('#fCapo').onchange = (e) => { song.capo = +e.target.value; change('capo'); renderMeta(); renderReadExtras(); restartIfPlaying(); };
    const transpose = (d) => {
      const flats = song.key ? ['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Dm', 'Gm', 'Cm', 'Fm', 'Bbm', 'Ebm'].includes(C.transposeChord(song.key, d)) : undefined;
      const tr = (n) => C.transposeChord(n, d, flats);
      song.blocks.forEach((b) => { if (b.type === 'lyrics') b.lines.forEach((l) => l.chords.forEach((c) => (c.name = tr(c.name)))); });
      song.extraChords = song.extraChords.map(tr);
      song.shapes = {}; // formas manuais não valem no novo tom
      song.voicingIdx = {};
      if (song.key && C.parseChord(song.key)) { song.key = tr(song.key); $('#fKey').value = song.key; }
      if (stamp) stamp = tr(stamp);
      C.Editor.render(); change('transpose'); renderMeta(); renderReadMeta(); renderReadExtras();
      toast(`Transposto ${d > 0 ? '+' : '−'}½ tom${song.key ? ' · tom: ' + song.key : ''}`);
    };
    C._transpose = transpose;
    $('#trUp').onclick = () => transpose(1);
    $('#trDown').onclick = () => transpose(-1);

    $('#btnExport').onclick = (e) => { e.stopPropagation(); $('#exportMenu').classList.toggle('open'); };
    document.addEventListener('click', (e) => { if (!e.target.closest('.dropdown')) $('#exportMenu').classList.remove('open'); });
    $('#exportMenu').querySelectorAll('[data-exp]').forEach((b) => (b.onclick = () => doExport(b.dataset.exp)));
    $('#btnDeleteSong').onclick = async () => { const back = backKey(); if (await deleteSongDialog(song)) showLibrary(back); };
    $('#btnDuplicate').onclick = () => { const copy = duplicateSong(song); openSong(copy.id); toast('Música duplicada'); };

    $('#addChordBtn').onclick = addChordFromInput;
    $('#addChordInput').onkeydown = (e) => { if (e.key === 'Enter') addChordFromInput(); };

    $('#rPreset').onchange = (e) => {
      if (e.target.value === '') return;
      const p = PRESETS[isKeys() ? 'keys' : 'strings'][+e.target.value];
      song.rhythm.meter = p[1]; song.rhythm.cellsPerBeat = p[2]; song.rhythm.pattern = p[3].split(' ');
      resizePattern(); change('rhythm'); renderRhythm(); restartIfPlaying();
      toast('Ritmo: ' + p[0]);
    };
    $('#rMeter').onchange = (e) => { song.rhythm.meter = e.target.value; if (e.target.value === '6/8') song.rhythm.cellsPerBeat = 3; else if (song.rhythm.cellsPerBeat === 3) song.rhythm.cellsPerBeat = 2; resizePattern(); change('rhythm'); renderRhythm(); restartIfPlaying(); };
    $('#rSub').onchange = (e) => {
      const r = song.rhythm; const old = r.cellsPerBeat; const nw = +e.target.value;
      const { beats } = meterInfo(r);
      const np = [];
      for (let b = 0; b < beats; b++) for (let k = 0; k < nw; k++) { const srcK = (k * old) / nw; np.push(Number.isInteger(srcK) ? r.pattern[b * old + srcK] || '-' : '-'); }
      r.pattern = np; r.cellsPerBeat = nw; change('rhythm'); renderRhythm(); restartIfPlaying();
    };
    $('#rBars').onchange = (e) => { song.rhythm.barsPerChord = +e.target.value; change('rhythm'); restartIfPlaying(); };
    $('#btnPlay').onclick = togglePlay;
    const setBpm = (v) => { song.bpm = Math.max(30, Math.min(260, Math.round(v) || 90)); $('#fBpm').value = song.bpm; change('bpm'); renderReadMeta(); renderReadExtras(); };
    $('#fBpm').onchange = (e) => { setBpm(+e.target.value); restartIfPlaying(); };
    $('#bpmUp').onclick = () => { setBpm(song.bpm + 2); restartIfPlaying(); };
    $('#bpmDown').onclick = () => { setBpm(song.bpm - 2); restartIfPlaying(); };
    let taps = [];
    $('#btnTap').onclick = () => {
      const now = performance.now();
      taps = taps.filter((t) => now - t < 2500); taps.push(now);
      if (taps.length >= 2) { const iv = (taps[taps.length - 1] - taps[0]) / (taps.length - 1); setBpm(60000 / iv); }
      C.audioCtx();
    };
    $('#btnMetro').onclick = (e) => { e.currentTarget.classList.toggle('on'); restartIfPlaying(); };
    $('#fVolume').oninput = (e) => C.setVolume(+e.target.value);

    $('#paletteInput').onkeydown = (e) => {
      if (e.key !== 'Enter') return;
      let v = e.target.value.trim().replace(/\s+/g, '');
      if (!v) return;
      v = v.charAt(0).toUpperCase() + v.slice(1);
      if (!C.parseChord(v)) return toast('Acorde não reconhecido');
      stamp = v; e.target.value = ''; renderPalette(); playChordNow(v, true);
      toast(`Carimbo ${v}: clique nas letras para colocar`);
    };
    $('#btnSnap').onclick = (e) => { e.currentTarget.classList.toggle('on'); db.settings.snap = e.currentTarget.classList.contains('on'); C.saveDB(); };
    $('#fontSize').onchange = (e) => { document.documentElement.style.setProperty('--font-size', e.target.value + 'px'); db.settings.fontSize = e.target.value; C.saveDB(); C.Editor.fixAllOverlaps(); };

    $('#addLyrics').onclick = () => C.Editor.addLyricsBlock();
    $('#addTab').onclick = () => { if (isKeys()) toast('Dica: tablatura é para cordas; vou criar uma de violão'); C.Editor.addTabBlock(); };

    document.addEventListener('keydown', (e) => {
      const typing = e.target.closest && e.target.closest('input, textarea, select, [contenteditable]');
      if (e.key === 'Escape' && recording) { finishRecording(false); return; }
      if (e.key === 'Escape' && document.body.classList.contains('stage') && $('#modal').classList.contains('hidden')) { setStage(false); return; }
      if (e.key === 'Escape') { if (stamp) { stamp = null; renderPalette(); } if (!$('#modal').classList.contains('hidden') && modalResolve) { const r = modalResolve; modalResolve = null; closeModal(); r(null); } else if (!$('#modal').classList.contains('hidden')) closeModal(); }
      if (typing) return;
      if (e.code === 'Space' && song) { e.preventDefault(); togglePlay(); }
    });
    window.addEventListener('beforeunload', () => C.saveDB(true));

    $('#btnPrint').onclick = () => C.openPrintDialog(song, printCtx(), modalApi);
    $('#btnStage').onclick = () => setStage(!document.body.classList.contains('stage'));
    $('#hideTip').onclick = () => { $('#sheetTip').classList.add('hide'); db.settings.hideTip = true; C.saveDB(); };
    document.querySelectorAll('.panel-head h3').forEach((h) => (h.onclick = () => {
      const p = h.closest('.panel');
      p.classList.toggle('collapsed');
      db.settings.collapsed = db.settings.collapsed || {};
      db.settings.collapsed[p.id] = p.classList.contains('collapsed');
      C.saveDB();
    }));
    initScroll();
    initMobile();
    initMobileNav();
  }

  // aplica preferências e abre a última música
  function startLibrary() {
    init();
    $('#sheetTip').classList.toggle('hide', !!db.settings.hideTip);
    const col = db.settings.collapsed || {};
    ['chordsPanel', 'rhythmPanel'].forEach((id) => $('#' + id).classList.toggle('collapsed', !!col[id]));
    $('#btnSnap').classList.toggle('on', !!db.settings.snap);
    if (db.settings.fontSize) { $('#fontSize').value = db.settings.fontSize; document.documentElement.style.setProperty('--font-size', db.settings.fontSize + 'px'); }
    customSpeed = db.settings.scrollSpeed || 5;
    renderAccount();
    renderTree();
    const last = db.settings.lastSong && db.songs.find((s) => s.id === db.settings.lastSong);
    if (db.settings.libSort) $('#libSort').value = db.settings.libSort;
    const lastView = db.settings.lastView && (['all', 'recent', 'fav'].includes(db.settings.lastView) || db.folders.find((f) => f.id === db.settings.lastView)) ? db.settings.lastView : 'all';
    prevKey = lastView;
    showLibrary('all'); // sempre abre na tela inicial
  }

  // ---------------------------------------------------------
  // Modo palco
  // ---------------------------------------------------------
  function setStage(on) {
    document.body.classList.toggle('stage', on);
    $('#btnStage').textContent = on ? '✕ Sair do palco' : '🎤 Modo palco';
    C.Editor.closePopover();
    if (stamp) { stamp = null; renderPalette(); }
    setTimeout(C.Editor.fixAllOverlaps, 50);
    renderScrollBar();
    if (on) toast('Modo palco: toque em “Rolar” lá embaixo para a cifra subir sozinha');
  }

  // ---------------------------------------------------------
  // Rolagem automática: “da música” (definida pelo autor) ou personalizada
  // ---------------------------------------------------------
  let scrollMode = null, scrollPaused = false, scrollRAF = null, customSpeed = 5, scrollAcc = 0;
  let songT = 0, lastFrame = 0, lastManual = 0, songBase = 0, baseNow = 0;
  const rebase = () => { songBase = songT; baseNow = performance.now(); };
  let recording = null;
  const fmt = (sec) => { sec = Math.max(0, Math.round(sec)); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); };
  const parseTime = (v) => { v = String(v || '').trim(); if (!v) return 0; if (v.includes(':')) { const [m, s2] = v.split(':'); return (+m || 0) * 60 + (+s2 || 0); } return +v || 0; };

  function sheetRange() {
    const main = $('#main');
    const mr = main.getBoundingClientRect(), sr = $('#sheet').getBoundingClientRect();
    const stick = document.body.classList.contains('stage') ? $('.stage-top').offsetHeight : 0;
    const start = Math.max(0, main.scrollTop + (sr.top - mr.top) - stick - 12);
    const end = Math.max(start + 1, main.scrollTop + (sr.bottom - mr.top) - main.clientHeight + 90);
    return { start, end };
  }
  const curFrac = () => { const r = sheetRange(); return Math.max(0, Math.min(1, ($('#main').scrollTop - r.start) / (r.end - r.start))); };
  const setFrac = (f) => { const r = sheetRange(); $('#main').scrollTop = r.start + f * (r.end - r.start); };

  function songScroll() { return song && song.scroll && (song.scroll.type === 'recorded' ? song.scroll.points && song.scroll.points.length > 1 : song.scroll.duration > 0) ? song.scroll : null; }
  function songTotal(sc) { return sc.type === 'recorded' ? sc.points[sc.points.length - 1][0] : sc.duration; }
  function fracAt(sc, t) {
    if (sc.type === 'recorded') {
      const p = sc.points;
      if (t <= p[0][0]) return p[0][1];
      for (let i = 1; i < p.length; i++) if (t <= p[i][0]) { const [t0, f0] = p[i - 1], [t1, f1] = p[i]; return f0 + (f1 - f0) * ((t - t0) / (t1 - t0 || 1)); }
      return p[p.length - 1][1];
    }
    const d = sc.delay || 0;
    return t <= d ? 0 : Math.min(1, (t - d) / Math.max(1, sc.duration - d));
  }
  function timeForFrac(sc, f) {
    const total = songTotal(sc);
    if (f <= 0.001) return 0;
    for (let t = 0; t <= total; t += 0.25) if (fracAt(sc, t) >= f) return t;
    return total;
  }
  function songInfoText() {
    const sc = songScroll();
    if (!sc) return 'Ainda não definida. Toque para definir.';
    return sc.type === 'recorded' ? `Gravada pelo autor · ${fmt(songTotal(sc))}` : `${fmt(sc.duration)}${sc.delay ? ' · começa em ' + fmt(sc.delay) : ''}`;
  }

  function initScroll() {
    $('#scrollMain').onclick = () => {
      if (recording) return;
      if (scrollMode) { scrollPaused = !scrollPaused; lastFrame = performance.now(); if (!scrollPaused) { rebase(); loop(); } renderScrollBar(); return; }
      const pop = $('#scrollPop');
      pop.classList.toggle('hidden');
      $('#scrollSongInfo').textContent = songInfoText();
      $('#scrollRange').value = customSpeed;
    };
    $('#scrollSong').onclick = () => {
      $('#scrollPop').classList.add('hidden');
      if (!songScroll()) { scrollSetup(); return; }
      startScroll('song');
    };
    $('#scrollCustomGo').onclick = () => { $('#scrollPop').classList.add('hidden'); startScroll('custom'); };
    const setSpeed = (v) => { customSpeed = Math.max(1, Math.min(20, v)); document.querySelectorAll('.js-speed').forEach((r) => (r.value = customSpeed)); document.querySelectorAll('.js-speed-val').forEach((x) => (x.textContent = customSpeed)); db.settings.scrollSpeed = customSpeed; C.saveDB(); };
    C._setSpeed = setSpeed;
    $('#scrollRange').oninput = (e) => setSpeed(+e.target.value);
    $('#scrollSlower').onclick = () => setSpeed(customSpeed - 1);
    $('#scrollFaster').onclick = () => setSpeed(customSpeed + 1);
    $('#scrollSetup').onclick = () => { $('#scrollPop').classList.add('hidden'); scrollSetup(); };
    const manual = () => { lastManual = performance.now(); };
    $('#main').addEventListener('wheel', manual, { passive: true });
    $('#main').addEventListener('touchmove', manual, { passive: true });
    document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#scrollDock')) $('#scrollPop').classList.add('hidden'); });
    renderScrollBar();
  }

  function startScroll(mode) {
    scrollMode = mode; scrollPaused = false; scrollAcc = 0;
    if (mode === 'song') { const sc = songScroll(); songT = timeForFrac(sc, curFrac()); rebase(); }
    lastFrame = performance.now();
    renderScrollBar();
    loop();
  }
  function stopScroll() { scrollMode = null; scrollPaused = false; cancelAnimationFrame(scrollRAF); renderScrollBar(); }

  function loop() {
    cancelAnimationFrame(scrollRAF);
    const step = (now) => {
      if (!scrollMode || scrollPaused) return;
      const dt = Math.min(0.1, (now - lastFrame) / 1000); lastFrame = now;
      const main = $('#main');
      if (scrollMode === 'custom') {
        scrollAcc += dt * customSpeed * 6;
        if (scrollAcc >= 1) { const px = Math.floor(scrollAcc); scrollAcc -= px; main.scrollTop += px; }
        if (main.scrollTop + main.clientHeight >= main.scrollHeight - 2) { stopScroll(); toast('Fim da cifra'); return; }
      } else {
        const sc = songScroll();
        if (!sc) { stopScroll(); return; }
        if (now - lastManual < 900) { songT = timeForFrac(sc, curFrac()); rebase(); } // a pessoa rolou com a mão: continua dali
        else { songT = songBase + (now - baseNow) / 1000; setFrac(fracAt(sc, songT)); }
        const t = $('#scrollTime'); if (t) t.textContent = `${fmt(songT)} / ${fmt(songTotal(sc))}`;
        if (songT >= songTotal(sc)) { stopScroll(); toast('Fim da rolagem'); return; }
      }
      scrollRAF = requestAnimationFrame(step);
    };
    scrollRAF = requestAnimationFrame(step);
  }

  function renderScrollBar() {
    const bar = $('#scrollBar');
    if (!bar) return;
    const stage = document.body.classList.contains('stage');
    let h = '';
    bar.classList.remove('idle');
    if (recording) {
      h = `<span class="rec-dot">●</span><span class="rec-time" id="recTime">${fmt((performance.now() - recording.t0) / 1000)}</span><span class="rec-hint">Toque e role a tela no seu ritmo</span><button class="btn small primary" id="recSave">■ Parar e salvar</button><button class="btn small" id="recCancel">Cancelar</button>`;
    } else if (!scrollMode) {
      bar.classList.add('idle');
      h = `<button class="btn primary" id="scrollMainB">⇣ Rolar</button>${stage ? '<button class="btn small" id="stageExitB">Sair do palco</button>' : ''}`;
    } else {
      h = `<button class="btn ${scrollPaused ? 'primary' : ''}" id="scrollMainB">${scrollPaused ? '▶' : '❚❚'}</button>`;
      if (scrollMode === 'custom') h += `<div class="scroll-slider"><button class="icon-btn" data-sp="-1">−</button><input type="range" class="js-speed" min="1" max="20" value="${customSpeed}"><button class="icon-btn" data-sp="1">＋</button><span class="js-speed-val">${customSpeed}</span></div>`;
      else h += `<span class="scroll-label">🎵 Da música</span><span class="scroll-time" id="scrollTime">${fmt(songT)} / ${fmt(songTotal(songScroll() || { duration: 0 }))}</span>`;
      h += `<button class="icon-btn" id="scrollStop" title="Parar">■</button>`;
    }
    bar.innerHTML = h;
    const mb = $('#scrollMainB'); if (mb) mb.onclick = () => $('#scrollMain').click();
    const se = $('#stageExitB'); if (se) se.onclick = () => setStage(false);
    const st = $('#scrollStop'); if (st) st.onclick = stopScroll;
    bar.querySelectorAll('[data-sp]').forEach((b) => (b.onclick = () => C._setSpeed(customSpeed + +b.dataset.sp)));
    const r = bar.querySelector('.js-speed'); if (r) r.oninput = (e) => C._setSpeed(+e.target.value);
    const rs = $('#recSave'); if (rs) rs.onclick = () => finishRecording(true);
    const rc = $('#recCancel'); if (rc) rc.onclick = () => finishRecording(false);
  }

  // ----- o autor define a rolagem da música -----
  function scrollSetup() {
    const sc = (song.scroll && song.scroll.type) ? song.scroll : null;
    let tab = sc && sc.type === 'recorded' ? 'rec' : 'dur';
    openModal(`<h3>Rolagem desta música</h3>
      <p>Defina como a cifra rola quando alguém escolher <b>“Da música”</b>. Quem toca ainda pode usar a rolagem personalizada.</p>
      <div class="seg-choice" id="scTabs"><button data-t="dur">⏱ Pela duração</button><button data-t="rec">🎙 Gravar tocando</button></div>
      <div id="scDur" style="margin-top:14px">
        <div style="display:flex;gap:12px;flex-wrap:wrap">
          <label class="field"><span>Duração da música</span><input class="full" id="scDuration" placeholder="ex: 3:40" style="width:130px" value="${sc && sc.type === 'duration' ? fmt(sc.duration) : ''}"></label>
          <label class="field"><span>Começar a rolar depois de</span><input class="full" id="scDelay" placeholder="ex: 0:15 (intro)" style="width:150px" value="${sc && sc.type === 'duration' && sc.delay ? fmt(sc.delay) : ''}"></label>
        </div>
        <p style="margin-top:10px;font-size:12px">A cifra inteira rola de forma uniforme até o fim da música. Dica: use a duração da gravação original.</p>
      </div>
      <div id="scRec" style="margin-top:14px">
        <p>Toque a música e vá rolando a tela no seu ritmo, com o dedo, o mouse ou as setas. O app grava os seus movimentos (pausas no solo, partes mais rápidas) e repete igual para quem for tocar.</p>
        ${sc && sc.type === 'recorded' ? `<p style="color:#8fd18f">✓ Rolagem gravada (${fmt(songTotal(sc))}). Gravar de novo substitui a atual.</p>` : ''}
        <button class="btn primary" id="scRecGo">● Começar a gravar</button>
      </div>
      <div class="row">
        ${sc ? '<button class="btn danger" id="scRemove" style="margin-right:auto">Remover rolagem</button>' : ''}
        <button class="btn" id="scCancel">Cancelar</button>
        <button class="btn primary" id="scSave">Salvar</button>
      </div>`, (card) => {
      const show = () => {
        card.querySelectorAll('#scTabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === tab));
        card.querySelector('#scDur').style.display = tab === 'dur' ? '' : 'none';
        card.querySelector('#scRec').style.display = tab === 'rec' ? '' : 'none';
        card.querySelector('#scSave').style.display = tab === 'dur' ? '' : 'none';
      };
      card.querySelectorAll('#scTabs button').forEach((b) => (b.onclick = () => { tab = b.dataset.t; show(); }));
      card.querySelector('#scCancel').onclick = closeModal;
      const rm = card.querySelector('#scRemove');
      if (rm) rm.onclick = () => { delete song.scroll; change('scroll'); closeModal(); toast('Rolagem removida'); };
      card.querySelector('#scSave').onclick = () => {
        const d = parseTime(card.querySelector('#scDuration').value), delay = parseTime(card.querySelector('#scDelay').value);
        if (d < 10) return toast('Informe a duração, ex: 3:40');
        if (delay >= d) return toast('O início precisa ser antes do fim da música');
        song.scroll = { type: 'duration', duration: d, delay };
        change('scroll'); closeModal(); toast('Rolagem da música salva ✓');
      };
      card.querySelector('#scRecGo').onclick = () => { closeModal(); startRecording(); };
      show();
    });
  }

  function startRecording() {
    stopScroll();
    setFrac(0);
    let n = 3;
    const cd = () => {
      if (n > 0) { toast(`Gravação começa em ${n}…`); n--; setTimeout(cd, 900); return; }
      recording = { t0: performance.now(), points: [[0, curFrac()]] };
      toast('● Gravando: toque a música e role a tela');
      recording.timer = setInterval(() => {
        const t = (performance.now() - recording.t0) / 1000;
        const f = curFrac();
        const p = recording.points;
        if (Math.abs(f - p[p.length - 1][1]) > 0.0005 || t - p[p.length - 1][0] > 2) p.push([+t.toFixed(2), +f.toFixed(4)]);
        const rt = $('#recTime'); if (rt) rt.textContent = fmt(t);
      }, 200);
      renderScrollBar();
    };
    cd();
  }
  function finishRecording(save) {
    if (!recording) return;
    clearInterval(recording.timer);
    const t = (performance.now() - recording.t0) / 1000;
    const pts = recording.points;
    pts.push([+t.toFixed(2), +curFrac().toFixed(4)]);
    recording = null;
    renderScrollBar();
    if (!save) { toast('Gravação cancelada'); return; }
    if (t < 5 || pts[pts.length - 1][1] - pts[0][1] < 0.05) { toast('Gravação muito curta: role a tela enquanto grava'); return; }
    // tira pontos redundantes (mesma posição seguida), mantendo início e fim das pausas
    const out = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) { if (pts[i][1] === pts[i - 1][1] && pts[i][1] === pts[i + 1][1]) continue; out.push(pts[i]); }
    out.push(pts[pts.length - 1]);
    song.scroll = { type: 'recorded', points: out };
    change('scroll');
    toast(`Rolagem gravada (${fmt(t)}) ✓ Agora “Da música” repete esse movimento`);
  }

  // ---------------------------------------------------------
  // Contas e sincronização
  // ---------------------------------------------------------
  const SYNC_TXT = { idle: '', pending: '● alterações', saving: '↻ salvando…', synced: '☁ sincronizado', offline: '⚠ sem internet, salvo aqui', expired: '⚠ sessão expirou, entre de novo' };
  function renderAccount() {
    const a = $('#account');
    const u = C.Cloud.user();
    if (!u) {
      a.innerHTML = C.Cloud.configured ? '<span class="who"><small>Sem conta (só neste aparelho)</small></span><button class="btn small" id="accLogin">Entrar</button>' : '';
      const b = $('#accLogin');
      if (b) b.onclick = () => { localStorage.removeItem('cifras-local-mode'); location.reload(); };
      return;
    }
    const name = C.Cloud.displayName();
    a.innerHTML = `<div class="avatar" id="sideAvatar"></div><div class="who"><b>${esc(name)}</b><small class="sync" id="syncState"></small></div><button class="icon-btn" id="accMenu" title="Minha conta">${C.icon('gear')}</button>`;
    renderAvatar($('#sideAvatar'));
    $('#accMenu').onclick = accountDialog;
    renderSync();
  }
  function renderSync() {
    const e2 = $('#syncState');
    if (!e2) return;
    const st = C.Cloud.status;
    e2.textContent = SYNC_TXT[st] || '';
    e2.className = 'sync ' + (st === 'offline' ? 'err' : st === 'synced' ? 'ok' : '');
    $('#saveState').textContent = '';
  }
  function accountDialog() {
    const u = C.Cloud.user();
    openModal(`<h3>Minha conta</h3>
      <div class="acc-photo"><div class="avatar big" id="accAvatar"></div><div><button class="btn small" id="accPhoto">${C.icon('image')} Trocar foto</button> ${u.avatar ? `<button class="btn small ghost" id="accPhotoDel">Remover</button>` : ''}</div></div>
      <label class="field" style="margin-bottom:10px"><span>Nome</span><input class="full" id="accName" value="${esc(C.Cloud.displayName())}"></label>
      <p style="margin:0 0 10px">E-mail: <b style="color:var(--text)">${esc(u.email)}</b></p>
      <div class="ms-row" style="border:0;padding:0 0 12px"><span>Cor do app</span><div class="seg-choice" style="width:200px" id="accTheme"><button data-t="dark" class="${document.documentElement.dataset.theme !== 'light' ? 'on' : ''}">☾ Escuro</button><button data-t="light" class="${document.documentElement.dataset.theme === 'light' ? 'on' : ''}">☀ Claro</button></div></div>
      <div style="display:flex;gap:10px;flex-wrap:wrap"><label class="field" style="flex:1;min-width:160px"><span>Senha atual</span><input class="full" id="accCur" type="password" placeholder="para trocar a senha" autocomplete="current-password"></label>
      <label class="field" style="flex:1;min-width:160px"><span>Nova senha</span><input class="full" id="accPass" type="password" placeholder="mínimo 6 caracteres" autocomplete="new-password"></label></div>
      <p style="margin-top:12px;font-size:12px">Suas músicas ficam salvas na nuvem e aparecem em qualquer aparelho em que você entrar com esta conta.</p>
      <div class="row"><button class="btn danger" id="accOut" style="margin-right:auto">Sair da conta</button><button class="btn" id="accCancel">Fechar</button><button class="btn primary" id="accSave">Salvar</button></div>`, (card) => {
      card.querySelector('#accCancel').onclick = closeModal;
      renderAvatar(card.querySelector('#accAvatar'));
      card.querySelector('#accTheme').onclick = (e) => { const b = e.target.closest('[data-t]'); if (!b) return; setTheme(b.dataset.t); card.querySelectorAll('#accTheme button').forEach((x) => x.classList.toggle('on', x === b)); };
      card.querySelector('#accPhoto').onclick = async () => {
        const d = await pickImage(256); if (!d) return;
        try { await C.Cloud.updateAvatar(d); renderAvatar(card.querySelector('#accAvatar')); renderAccount(); toast('Foto de perfil salva ✓'); } catch (e) { toast(C.Cloud.errorText(e)); }
      };
      const del = card.querySelector('#accPhotoDel');
      if (del) del.onclick = async () => { try { await C.Cloud.updateAvatar(null); renderAvatar(card.querySelector('#accAvatar')); renderAccount(); del.remove(); toast('Foto removida'); } catch (e) { toast(C.Cloud.errorText(e)); } };
      card.querySelector('#accOut').onclick = async () => { closeModal(); await C.Cloud.signOut(); location.reload(); };
      card.querySelector('#accSave').onclick = async () => {
        try {
          const n = card.querySelector('#accName').value.trim();
          const p = card.querySelector('#accPass').value;
          if (n && n !== C.Cloud.displayName()) await C.Cloud.updateName(n);
          if (p) { if (p.length < 6) return toast('A senha precisa ter pelo menos 6 caracteres'); await C.Cloud.updatePassword(p, card.querySelector('#accCur').value); }
          closeModal(); renderAccount(); toast('Conta atualizada ✓');
        } catch (e) { toast(C.Cloud.errorText(e)); }
      };
    });
  }

  function onRemote(ev) {
    renderTree();
    if (!song) { renderLibrary(); return; }
    if (ev.deleted && ev.type === 'song' && ev.id === song.id) { showLibrary(backKey()); toast('Esta música foi apagada em outro aparelho'); return; }
    if (ev.type === 'song' && ev.id === song.id) {
      const active = document.activeElement;
      if (active && active.closest && active.closest('#songView') && /INPUT|TEXTAREA/.test(active.tagName)) return;
      if (scrollMode || recording) return;
      const top = $('#main').scrollTop;
      openSong(song.id);
      $('#main').scrollTop = top;
      toast('Atualizado de outro aparelho');
    }
    if (ev.type === 'folder') renderCrumbs();
  }

  // ---------------------------------------------------------
  // Tela de login
  // ---------------------------------------------------------
  function showAuth() {
    const auth = $('#auth');
    auth.classList.remove('hidden');
    let mode = 'in';
    const msg = (t, ok) => { const m = $('#authMsg'); m.textContent = t || ''; m.classList.toggle('ok', !!ok); };
    const setMode = (m) => {
      mode = m;
      document.querySelectorAll('#authTabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === m));
      $('.auth-name').classList.toggle('hidden', m !== 'up');
      $('.auth-pass').classList.toggle('hidden', m === 'reset');
      $('#authPass').autocomplete = m === 'up' ? 'new-password' : 'current-password';
      $('#authSubmit').textContent = { in: 'Entrar', up: 'Criar minha conta', reset: 'Enviar link para trocar a senha' }[m];
      msg('');
    };
    document.querySelectorAll('#authTabs button').forEach((b) => (b.onclick = () => setMode(b.dataset.t)));
    $('#authForgot').onclick = (e) => { e.preventDefault(); setMode('reset'); };
    $('#authForgot').style.display = C.Cloud.canReset ? '' : 'none';
    $('#authLocal').onclick = (e) => { e.preventDefault(); localStorage.setItem('cifras-local-mode', '1'); auth.classList.add('hidden'); startLocal(); };
    $('#authForm').onsubmit = async (e) => {
      e.preventDefault();
      const email = $('#authEmail').value.trim(), pass = $('#authPass').value, name = $('#authName').value.trim();
      const btn = $('#authSubmit');
      btn.disabled = true; msg('');
      try {
        if (mode === 'reset') { await C.Cloud.resetPassword(email); msg('Pronto! Enviamos um link para o seu e-mail.', true); }
        else if (mode === 'up') {
          if (pass.length < 6) throw new Error('at least 6');
          const r = await C.Cloud.signUp(email, pass, name);
          if (r.needsConfirm) msg('Conta criada! Abra o link que enviamos para o seu e-mail e depois entre aqui.', true);
          else { auth.classList.add('hidden'); await startCloud(r.user); }
        } else {
          const u = await C.Cloud.signIn(email, pass);
          auth.classList.add('hidden');
          await startCloud(u);
        }
      } catch (err) { msg(C.Cloud.errorText(err)); }
      btn.disabled = false;
    };
    setTimeout(() => $('#authEmail').focus(), 50);
  }

  function ensureLocalPresets() {
    if (db.settings.presetsDone) return;
    db.settings.presetsDone = true;
    let t = Date.now();
    [['preset-can', 'Consigo tocar'], ['preset-want', 'Quero tocar'], [FAV_ID, 'Favoritas']].forEach(([id, name]) => { if (!db.folders.find((f) => f.id === id)) db.folders.push({ id, name, parentId: null, createdAt: t++ }); });
    C.saveDB(true);
  }
  function migrateOldFavs() {
    if (!hasFavFolder()) return;
    let changed = false;
    db.songs.forEach((s) => { if (s.fav) { if (!inFolder(s, FAV_ID)) { if (!s.folderId) s.folderId = FAV_ID; else s.lists = [...(s.lists || []), FAV_ID]; } delete s.fav; s.updatedAt = Date.now(); changed = true; } });
    if (changed) C.saveDB(true);
  }
  function startLocal() {
    C.setStorageKey(C.LOCAL_KEY);
    db = C.loadDB();
    ensureLocalPresets();
    migrateOldFavs();
    ensureOwners(false);
    startLibrary();
  }

  async function startCloud(user) {
    localStorage.removeItem('cifras-local-mode');
    C.setStorageKey('cifras-u-' + user.id);
    db = C.loadDB({ seed: false });
    C.Cloud.onStatus = renderSync;
    C.Cloud.onRemote = onRemote;
    startLibrary();
    try {
      const e2 = $('#syncState'); if (e2) e2.textContent = '↻ baixando suas músicas…';
      await C.Cloud.pull(db);
      migrateOldFavs();
      ensureOwners(true);
      const local = C.peekLocal(C.LOCAL_KEY);
      if (local && local.songs && local.songs.length && !(local.settings && local.settings.migrated)) {
        const n = local.songs.length;
        if (await confirmBox('Trazer músicas deste aparelho?', `Encontrei ${n} música(s) salvas neste aparelho sem conta. Quer copiá-las para a sua conta?`, 'Copiar para a conta', false)) {
          const ids = new Set(db.songs.map((x) => x.id)), fids = new Set(db.folders.map((x) => x.id));
          local.folders.forEach((f) => { if (!fids.has(f.id)) db.folders.push(f); });
          local.songs.forEach((x) => { if (!ids.has(x.id)) db.songs.push(C.migrateSong(x)); });
        }
        local.settings = Object.assign(local.settings || {}, { migrated: true });
        localStorage.setItem(C.LOCAL_KEY, JSON.stringify(local));
      }
      C.saveDB(true);
      renderTree();
      // continua onde a pessoa está (normalmente a tela inicial); só reabre a música se ela já tiver aberto uma
      if (song && db.songs.find((x) => x.id === song.id)) openSong(song.id); else showLibrary(libKey || 'all');
      C.Cloud.subscribe();
      C.Cloud.schedulePush();
    } catch (e) {
      console.warn(e);
      toast('Sem conexão: usando a cópia salva neste aparelho');
      C.Cloud.onStatus && C.Cloud.onStatus('offline');
    }
  }

  async function boot() {
    try {
      if (await C.Cloud.detect()) {
        C.Cloud.onAuth((ev) => {
          if (ev === 'PASSWORD_RECOVERY') setTimeout(async () => {
            const p = await ask('Digite sua nova senha', '', 'mínimo 6 caracteres');
            if (p) { try { await C.Cloud.updatePassword(p); toast('Senha alterada ✓'); } catch (e) { toast(C.Cloud.errorText(e)); } }
          }, 300);
        });
        const u = await C.Cloud.getUser();
        if (u) await startCloud(u);
        else if (localStorage.getItem('cifras-local-mode')) startLocal();
        else showAuth();
      } else startLocal();
    } finally {
      const b = $('#boot'); if (b) b.remove();
    }
  }


  // ---------------------------------------------------------
  // Celular: modo leitura (estilo site de cifras) x modo edição
  // ---------------------------------------------------------
  const mq = window.matchMedia('(max-width: 860px)');
  let editMode = false;
  const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* sem armazenamento */ } };

  function applyTheme(t) {
    document.documentElement.dataset.theme = t;
    const tb = document.getElementById('btnTheme');
    if (tb) { tb.innerHTML = C.icon(t === 'light' ? 'moon' : 'sun'); tb.title = t === 'light' ? 'Mudar para tema escuro' : 'Mudar para tema claro'; }
    const m = document.querySelector('meta[name="theme-color"]');
    if (m) m.content = t === 'light' ? '#ffffff' : '#0e1014';
  }
  applyTheme(lsGet('cifra-theme', 'dark'));
  document.documentElement.style.setProperty('--read-size', lsGet('cifra-read-size', '17') + 'px');
  document.body.classList.toggle('hide-chords', lsGet('cifra-hide-chords', '0') === '1');

  function isReading() { return document.body.classList.contains('reading'); }
  function applyMode() {
    const reading = !editMode && !!song;
    const was = isReading();
    document.body.classList.toggle('reading', reading);
    const b = $('#btnEditMode');
    if (b) { b.innerHTML = editMode ? C.icon('check') + ' Pronto' : C.icon('pencil') + ' Editar'; b.classList.toggle('primary', editMode); b.style.display = song ? '' : 'none'; }
    if (reading !== was) {
      C.Editor.closePopover();
      if (stamp) { stamp = null; renderPalette(); }
      setTimeout(C.Editor.fixAllOverlaps, 30);
    }
    renderScrollBar();
  }
  function setEditMode(on) { if (on && song && song._readonly) { readonlyToast(); return; } editMode = on; applyMode(); $('#main').scrollTop = 0; if (on) toast('Modo edição: toque numa letra para colocar o acorde'); }

  function renderReadMeta() {
    if (!song) { $('#topTitle').textContent = 'Cifra Studio'; $('#topArtist').textContent = ''; return; }
    $('#topTitle').textContent = song.title || 'Sem título';
    $('#topArtist').textContent = song.artist || '';
    const parts = [];
    parts.push(`<button data-rm="tom">Tom: <b>${esc(song.key || '—')}</b></button>`);
    if (!isKeys() && song.capo) parts.push(`<span>Capo <b>${song.capo}ª casa</b></span>`);
    parts.push(`<span><b>${song.bpm}</b> BPM</span>`);
    parts.push(`<button data-rm="chords">${esc(C.INSTRUMENTS[song.instrument].name)}</button>`);
    $('#readMeta').innerHTML = parts.join('');
    $('#readMeta').querySelectorAll('[data-rm]').forEach((x) => (x.onclick = () => openSheet(x.dataset.rm)));
  }

  // ---------- folhas da barra inferior ----------
  function closeSheet() { $('#msheet').classList.add('hidden'); $('#msheetCard').innerHTML = ''; document.querySelectorAll('.mbar button').forEach((b) => b.classList.remove('on')); }
  function openSheet(kind) {
    if (!song) return;
    if (kind === 'scroll') { closeSheet(); $('#scrollMain').click(); return; }
    if (kind === 'play') { closeSheet(); togglePlay(); return; }
    const card = $('#msheetCard');
    let h = '';
    if (kind === 'tom') {
      h = `<h4>Tom</h4>
        <div class="ms-row"><span>Tom da música<small>Sobe ou desce todos os acordes</small></span><div class="ms-step"><button data-x="tr-">−½</button><b id="msKey">${esc(song.key || '—')}</b><button data-x="tr+">+½</button></div></div>`;
      if (!isKeys()) h += `<div class="ms-row"><span>Capotraste</span><select id="msCapo">${'<option value="0">Sem capo</option>' + Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}" ${song.capo === i + 1 ? 'selected' : ''}>${i + 1}ª casa</option>`).join('')}</select></div>`;
    } else if (kind === 'font') {
      const size = +lsGet('cifra-read-size', '17');
      const theme = document.documentElement.dataset.theme;
      h = `<h4>Texto</h4>
        <div class="ms-row"><span>Tamanho da letra</span><div class="ms-step"><button data-x="fs-">A−</button><b id="msSize">${size}</b><button data-x="fs+">A＋</button></div></div>
        <div class="ms-row"><span>Tema</span><div class="seg-choice" style="width:180px"><button data-x="th-light" class="${theme === 'light' ? 'on' : ''}">☀ Claro</button><button data-x="th-dark" class="${theme !== 'light' ? 'on' : ''}">☾ Escuro</button></div></div>`;
    } else if (kind === 'chords') {
      const hidden = document.body.classList.contains('hide-chords');
      h = `<h4>Acordes</h4>
        <div class="ms-row"><span>Mostrar desenhos dos acordes</span><input type="checkbox" id="msShowChords" ${hidden ? '' : 'checked'} style="width:22px;height:22px;accent-color:var(--accent)"></div>
        <div class="ms-row"><span>Instrumento</span><select id="msInst">${Object.entries(C.INSTRUMENTS).map(([k, v]) => `<option value="${k}" ${song.instrument === k ? 'selected' : ''}>${v.name}</option>`).join('')}</select></div>`;
    } else if (kind === 'more') {
      h = `<h4>${esc(song.title || 'Música')}</h4><div class="ms-list">
        ${song._readonly ? `<div class="ro-note">${C.icon('lock')}Cifra de ${esc((song.owner && song.owner.name) || 'outra pessoa')}: você pode tocar, imprimir e salvar em PDF.</div>` : `<button data-x="edit">${C.icon('pencil')}Editar cifra</button>`}
        <button data-x="print">${C.icon('print')}Imprimir / salvar PDF</button>
        <button data-x="copy">${C.icon('copy')}Copiar como texto</button>
        <button data-x="doc">${C.icon('file')}Baixar documento Word</button>
        ${song._public && !savedCopyOf(song._public) ? `<button data-x="savelib">${C.icon('plus')}Salvar na minha biblioteca</button>` : `<button data-x="move">${C.icon('folder-move')}Mover para pasta</button>`}
        ${song._readonly ? '' : `<button data-x="photo">${C.icon('image')}${song.cover ? 'Trocar foto da música' : 'Colocar foto na música'}</button>
        <button data-x="dup">${C.icon('copy')}Duplicar</button>`}
        <button data-x="del" class="danger">${C.icon('trash')}${song._readonly ? 'Tirar da minha biblioteca' : 'Excluir música'}</button>
      </div>`;
    }
    card.innerHTML = h;
    $('#msheet').classList.remove('hidden');
    document.querySelectorAll('.mbar button').forEach((b) => b.classList.toggle('on', b.dataset.m === kind || (kind === 'tom' && b.dataset.m === 'tom')));
    card.onclick = (e) => {
      const x = e.target.closest('[data-x]'); if (!x) return;
      const a = x.dataset.x;
      if (a === 'tr-' || a === 'tr+') { C._transpose(a === 'tr+' ? 1 : -1); $('#msKey').textContent = song.key || '—'; }
      else if (a === 'fs-' || a === 'fs+') {
        const v = Math.max(13, Math.min(28, +lsGet('cifra-read-size', '17') + (a === 'fs+' ? 1 : -1)));
        lsSet('cifra-read-size', String(v)); document.documentElement.style.setProperty('--read-size', v + 'px'); $('#msSize').textContent = v;
        setTimeout(C.Editor.fixAllOverlaps, 20);
      } else if (a.startsWith('th-')) {
        const t = a.slice(3); applyTheme(t); lsSet('cifra-theme', t);
        card.querySelectorAll('[data-x^="th-"]').forEach((b) => b.classList.toggle('on', b === x));
        renderChordStrip();
      } else {
        closeSheet();
        if (a === 'edit') setEditMode(true);
        else if (a === 'print') C.openPrintDialog(song, printCtx(), modalApi);
        else if (a === 'copy' || a === 'doc') doExport(a);
        else if (a === 'move') moveSongDialog(song);
        else if (a === 'savelib') saveToLibrary();
        else if (a === 'photo') songPhoto(song);
        else if (a === 'dup') $('#btnDuplicate').click();
        else if (a === 'del') $('#btnDeleteSong').click();
      }
    };
    const capo = card.querySelector('#msCapo');
    if (capo) capo.onchange = () => { $('#fCapo').value = capo.value; $('#fCapo').dispatchEvent(new Event('change')); renderReadMeta(); };
    const show = card.querySelector('#msShowChords');
    if (show) show.onchange = () => { document.body.classList.toggle('hide-chords', !show.checked); lsSet('cifra-hide-chords', show.checked ? '0' : '1'); };
    const inst = card.querySelector('#msInst');
    if (inst) inst.onchange = () => { $('#fInstrument').value = inst.value; $('#fInstrument').dispatchEvent(new Event('change')); renderReadMeta(); };
  }

  function initMobile() {
    $('#btnEditMode').onclick = () => setEditMode(!editMode);
    document.querySelectorAll('.mbar button').forEach((b) => (b.onclick = () => openSheet(b.dataset.m)));
    $('#msheet').addEventListener('pointerdown', (e) => { if (e.target.id === 'msheet') closeSheet(); });
    const onChange = () => { applyMode(); setTimeout(C.Editor.fixAllOverlaps, 50); };
    if (mq.addEventListener) mq.addEventListener('change', onChange); else mq.addListener(onChange);
  }


  // ---------------------------------------------------------
  // Celular: navegação inferior, telas de pastas e tela da música
  // ---------------------------------------------------------
  const STROKE_GLYPH = { D: '↓', U: '↑', X: '✕', B: 'B', A: 'A', BA: '↓', '-': '' };
  function setPlayIcons(on) {
    const b = document.querySelector('.mbar [data-m="play"]');
    if (b) { b.querySelector('.ic, .mi') && (b.querySelector('svg').outerHTML = C.icon(on ? 'stop-circle' : 'play-circle', 'mi')); b.classList.toggle('on', on); }
    const rp = $('#rrPlay'); if (rp) rp.innerHTML = C.icon(on ? 'stop-circle' : 'play-circle');
  }

  // nome do tom soando: Bb, Eb, Ab, Db com bemol; F# com sustenido
  function niceTranspose(name, semis) {
    const p = C.parseChord(name); if (!p) return name;
    const pc = (p.root + semis) % 12;
    return C.transposeChord(name, semis, [1, 3, 8, 10].includes(pc));
  }
  function renderReadExtras() {
    if (!song) return;
    // dropdown de instrumento
    const sel = $('#readInst');
    sel.innerHTML = Object.entries(C.INSTRUMENTS).map(([k, v]) => `<option value="${k}" ${song.instrument === k ? 'selected' : ''}>Acordes para ${v.name.toLowerCase().replace(' / teclado', '')}</option>`).join('');
    // tom / capo
    const keys = isKeys();
    let info = '';
    if (song.key) {
      if (!keys && song.capo && C.parseChord(song.key)) info += `<div>Tom: <b>${esc(niceTranspose(song.key, song.capo))} (com forma de ${esc(song.key)})</b></div>`;
      else info += `<div>Tom: <b>${esc(song.key)}</b></div>`;
    }
    if (!keys && song.capo) info += `<div>Capotraste: <b>${song.capo}ª casa</b></div>`;
    const ownerName = esc((song.owner && song.owner.name) || 'outra pessoa');
    if (song._public && !savedCopyOf(song._public)) info = `<div class="ro-badge pub">${C.icon('globe')}<span>Música pública de <b>${ownerName}</b>. Você pode tocar, mudar o tom só para você, imprimir e salvar em PDF.</span><button class="btn small primary" id="saveToLib">${C.icon('plus')} Salvar na minha biblioteca</button></div>` + info;
    else if (song._readonly) info = `<div class="ro-badge">${C.icon(song.ref ? 'globe' : 'lock')}<span>Cifra de <b>${ownerName}</b>${song.ref ? ' (pública, salva na sua biblioteca)' : ''}. Você pode tocar, mudar o tom só para você, imprimir e salvar em PDF.</span></div>` + info;
    else if (song.visibility === 'public') info = `<div class="ro-badge mine">${C.icon('globe')}<span><b>Pública</b>: aparece para todos os usuários. Mude em Editar › Quem pode ver.</span></div>` + info;
    $('#readInfo').innerHTML = info;
    // ritmo em setas
    const r = song.rhythm;
    const { sub } = meterInfo(r);
    const cells = r.pattern.map((st, i) => {
      const beat = i % sub === 0;
      const glyph = STROKE_GLYPH[st] || '';
      return `<span class="rr-cell ${beat ? 'beat' : ''} ${st === 'X' ? 'x' : ''}"><i>${glyph}</i><small>${beat ? i / sub + 1 : '|'}</small></span>`;
    }).join('');
    const rrW = Math.max(16, Math.min(30, Math.floor((Math.min(window.innerWidth, 760) - 48) / Math.max(1, r.pattern.length))));
    $('#readRhythm').style.setProperty('--rr-w', rrW + 'px');
    $('#readRhythm').innerHTML = `<div class="rr-head"><button id="rrPlay" title="Tocar o ritmo">${C.icon(C.isPlaying() ? 'stop-circle' : 'play-circle')}</button><b>[Ritmo]</b><em>${song.bpm} bpm</em></div><div class="rr-cells">${cells}</div>`;
    $('#rrPlay').onclick = togglePlay;
    const sv = $('#saveToLib'); if (sv) sv.onclick = saveToLibrary;
  }

  function setReadTab(t) {
    if (t === 'edit') { setEditMode(true); return; }
    document.body.classList.toggle('lyrics-only', t === 'letra');
    document.querySelectorAll('#readTabs button').forEach((b) => b.classList.toggle('on', b.dataset.rt === t));
    setTimeout(C.Editor.fixAllOverlaps, 20);
  }

  // ----- tela "Mais" (conta e configurações) -----
  function openMoreSheet() {
    const u = C.Cloud.user();
    const theme = document.documentElement.dataset.theme;
    $('#msheetCard').innerHTML = `
      ${u ? `<div class="ms-user"><div class="avatar">${u.avatar ? imgTag(u.avatar) : esc(C.Cloud.displayName().charAt(0).toUpperCase())}</div><div><b>${esc(C.Cloud.displayName())}</b><small>${esc(u.email)}</small></div></div>` : `<div class="ms-user"><div class="avatar">${C.icon('user')}</div><div><b>Sem conta</b><small>As músicas ficam só neste aparelho</small></div></div>`}
      <div class="ms-row"><span>Tema</span><div class="seg-choice" style="width:180px"><button data-x="th-dark" class="${theme !== 'light' ? 'on' : ''}">☾ Escuro</button><button data-x="th-light" class="${theme === 'light' ? 'on' : ''}">☀ Claro</button></div></div>
      <div class="ms-list">
        ${u ? `<button data-x="account">${C.icon('gear')}Minha conta (nome e senha)</button>` : (C.Cloud.configured ? `<button data-x="login">${C.icon('user')}Entrar ou criar conta</button>` : '')}
        <button data-x="backup">${C.icon('download')}Baixar backup das músicas</button>
        <button data-x="import">${C.icon('upload')}Importar backup ou arquivo</button>
        ${u ? `<button data-x="logout" class="danger">${C.icon('arrow-left')}Sair da conta</button>` : ''}
      </div>`;
    $('#msheet').classList.remove('hidden');
    $('#msheetCard').onclick = async (e) => {
      const x = e.target.closest('[data-x]'); if (!x) return;
      const a = x.dataset.x;
      if (a.startsWith('th-')) { const t = a.slice(3); applyTheme(t); lsSet('cifra-theme', t); $('#msheetCard').querySelectorAll('[data-x^="th-"]').forEach((b) => b.classList.toggle('on', b === x)); return; }
      closeSheet();
      if (a === 'account') accountDialog();
      else if (a === 'login') { localStorage.removeItem('cifras-local-mode'); location.reload(); }
      else if (a === 'backup') backup();
      else if (a === 'import') $('#fileImport').click();
      else if (a === 'logout') { await C.Cloud.signOut(); location.reload(); }
    };
  }

  // ----- telas da biblioteca no celular -----
  const SPECIAL = {
    recent: { name: 'Recentes', icon: 'history' },
    all: { name: 'Todas as músicas', icon: 'music-box' },
  };
  let listChip = 'all';
  let mFilterOpen = false;

  function mHeader(title, opts = {}) {
    return `<div class="m-head"><h1>${esc(title)}</h1><div class="m-head-acts">
      ${opts.search !== false ? `<button class="icon-btn" data-h="search" title="Buscar">${C.icon('search')}</button>` : ''}
      <button class="icon-btn" data-h="add" title="Adicionar">${C.icon('plus')}</button></div></div>`;
  }
  function addMenu(anchor, folderId) {
    const items = [
      { icon: 'plus', label: 'Nova música', action: () => createSong(folderId || null) },
      { icon: 'paste', label: 'Colar cifra pronta', action: () => pasteDialog(folderId || null) },
      { icon: 'folder-plus', label: folderId ? 'Nova subpasta' : 'Nova pasta', action: () => newFolderDialog(folderId || null) },
    ];
    popMenu(anchor, items);
  }
  function mSongRows(list, numbered) {
    if (!list.length) return '';
    return `<div class="m-songs">${list.map((s, i) => `<div class="m-srow" data-sid="${s.id}">
      <div class="m-thumb">${s.cover ? imgTag(s.cover) : C.icon('music')}</div>
      ${numbered ? `<span class="m-num">${i + 1}</span>` : ''}
      <div class="m-main"><b>${esc(s.title || 'Sem título')}</b><small>${esc([s.artist, s.key].filter(Boolean).join(' • ') || ' ')}</small></div>
      <button class="m-more" data-more="${s.id}">${C.icon('more-v')}</button></div>`).join('')}</div>`;
  }
  function mListCard(key, name, icon, count, isFolder) {
    const f = isFolder ? db.folders.find((x) => x.id === key) : null;
    return `<div class="m-lcard" data-key="${key}">
      <div class="m-tile ${f && f.image ? 'has-img' : ''}">${f && f.image ? imgTag(f.image) : C.icon(icon)}</div>
      <div class="m-main"><b>${esc(name)}</b><small>${count} música${count === 1 ? '' : 's'}</small></div>
      ${isFolder ? `<button class="m-more" data-fmore="${key}">${C.icon('more-v')}</button>` : ''}</div>`;
  }

  function renderLibraryMobile() {
    const body = $('#libBody');
    const tabKey = libKey === 'all' ? 'home' : libKey === 'search' ? 'search' : 'lists';
    if (libKey === 'public') {
      document.querySelectorAll('#tabbar button').forEach((b) => b.classList.toggle('on', b.dataset.tab === 'lists'));
      let ph = `<div class="m-hero">
        <div class="m-hero-acts"><button class="icon-btn" data-h="back" title="Voltar">${C.icon('arrow-left')}</button><span></span></div>
        <div class="m-hero-tile">${C.icon('globe')}</div><h1>Músicas públicas</h1><p>Cifras que os usuários deixaram públicas</p></div>
        <div class="m-sheet-body"><div class="m-search">${C.icon('search')}<input id="pubSearch" placeholder="Buscar nas músicas públicas" value="${esc(pubCache.q || '')}" autocomplete="off"></div>${publicSectionHTML(pubCache.q || '')}</div>`;
      body.innerHTML = ph;
      if (pubCache.q === null) loadPublic('', () => { if (libKey === 'public' && !song) renderLibraryMobile(); });
      body.onclick = (e) => {
        const r = e.target.closest('[data-pub]'); if (r) { const [o, i] = r.dataset.pub.split('|'); openPublicSong(o, i); return; }
        if (e.target.closest('[data-h="back"]')) showLibrary('lists');
      };
      const ps = $('#pubSearch');
      ps.oninput = () => { const q = ps.value.trim(); loadPublic(q, () => { if (libKey !== 'public' || song) return; const pos = ps.selectionStart; renderLibraryMobile(); const n = $('#pubSearch'); n.focus(); n.setSelectionRange(pos, pos); }); };
      return;
    }
    document.querySelectorAll('#tabbar button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tabKey));
    let h = '';
    const isFolder = !['all', 'recent', 'fav', 'search', 'lists'].includes(libKey);
    const folder = isFolder ? db.folders.find((f) => f.id === libKey) : null;
    if (isFolder && !folder) { libKey = 'lists'; return renderLibraryMobile(); }

    if (libKey === 'lists') {
      h += mHeader('Pastas');
      h += `<div class="m-chips">${[['all', 'Tudo'], ['folders', 'Minhas pastas']].map(([k, l]) => `<button data-chip="${k}" class="${listChip === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
      h += '<div class="m-lcards">';
      if (listChip !== 'folders') {
        h += mListCard('recent', 'Recentes', 'history', recentSongs().length);
        h += `<div class="m-lcard" data-key="public"><div class="m-tile">${C.icon('globe')}</div><div class="m-main"><b>Músicas públicas</b><small>De todos os usuários</small></div></div>`;
      }
      {
        subfolders(null).forEach((f) => { h += mListCard(f.id, f.name, folderIcon(f), folderSongCount(f.id), true); });
        h += `<div class="m-lcard m-new" data-new="folder"><div class="m-tile plain">${C.icon('plus')}</div><div class="m-main"><b>Nova pasta</b></div></div>`;
      }
      h += '</div>';
      const sync = C.Cloud.user() ? (C.Cloud.status === 'offline' ? 'Sem internet · salvo neste aparelho' : 'Sincronizado na sua conta') : 'Salvo neste aparelho';
      h += `<div class="m-summary"><b>${db.songs.length} música${db.songs.length === 1 ? '' : 's'}, ${db.folders.length} pasta${db.folders.length === 1 ? '' : 's'}</b><small>${C.icon(C.Cloud.user() ? 'cloud' : 'download')}${sync}</small></div>`;
    } else if (libKey === 'all' || libKey === 'search') {
      if (libKey === 'search') {
        h += `<div class="m-head"><h1>Busca</h1></div><div class="m-search">${C.icon('search')}<input id="mSearch" placeholder="Música, artista ou trecho da letra" value="${esc(search)}" autocomplete="off"></div>`;
      } else {
        const name = C.Cloud.user() ? C.Cloud.displayName().split(' ')[0] : '';
        h += mHeader(name ? `Olá, ${name}` : 'Início');
      }
      if (!db.songs.length && !db.folders.length && libKey === 'all') {
        h += `<div class="welcome m-welcome"><div class="logo big">♪</div><h2>Sua biblioteca está vazia</h2><p>Comece pela sua primeira cifra.</p>
          <div class="welcome-actions">
            <button data-w="new">${C.icon('plus')}<b>Nova música</b><small>Digite a letra e toque nas palavras para pôr os acordes.</small></button>
            <button data-w="paste">${C.icon('paste')}<b>Colar cifra pronta</b><small>Cole de qualquer lugar e eu monto tudo.</small></button>
            <button data-w="folder">${C.icon('folder-plus')}<b>Criar pasta</b><small>Organize por repertório, estilo ou show.</small></button>
          </div></div>`;
      } else if (libKey === 'search' && !search) {
        h += `<div class="lib-empty">${C.icon('search', 'le-ic')}<p>Digite para buscar nas suas músicas.</p></div>`;
      } else {
        if (libKey === 'all') {
          const rec = recentSongs().slice(0, 4);
          if (rec.length) h += `<div class="m-sec">Abertas recentemente</div>` + mSongRows(rec);
          h += `<div class="m-sec">Todas as músicas · ${db.songs.length}</div>`;
          h += `<div class="m-chips">${[['name', 'Ordem alfabética'], ['artist', 'Artista'], ['recent', 'Recentes']].map(([k, l]) => `<button data-sort="${k}" class="${$('#libSort').value === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
        }
        const list = songsForKey();
        if (libKey === 'search') h += `<div class="m-sec">Na sua biblioteca</div>`;
        h += list.length ? mSongRows(list) : `<div class="lib-empty">${C.icon('search', 'le-ic')}<p>${libKey === 'search' ? 'Nada na sua biblioteca.' : 'Nenhuma música ainda.'}</p></div>`;
        if (libKey === 'search') {
          h += `<div class="m-sec">Músicas públicas</div>` + publicSectionHTML(search);
          if (pubCache.q !== search && !pubCache.loading) loadPublic(search, () => { if (libKey === 'search' && !song) { const i = $('#mSearch'); const pos = i ? i.selectionStart : null; renderLibraryMobile(); const n = $('#mSearch'); if (n && pos !== null && document.activeElement !== n) { n.focus(); n.setSelectionRange(pos, pos); } } });
        }
      }
    } else {
      // pasta, recentes ou favoritas: cabeçalho grande
      const sp = SPECIAL[libKey];
      const name = folder ? folder.name : sp.name;
      const icon = folder ? folderIcon(folder) : sp.icon;
      const list = songsForKey();
      const subs = folder ? subfolders(folder.id) : [];
      h += `<div class="m-hero">
        <div class="m-hero-acts"><button class="icon-btn" data-h="back" title="Voltar">${C.icon('arrow-left')}</button><span></span>
          <button class="icon-btn" data-h="filter" title="Filtrar">${C.icon('search')}</button>
          ${libKey !== 'recent' ? `<button class="icon-btn" data-h="add" title="Adicionar">${C.icon('plus')}</button>` : ''}
          ${folder ? `<button class="icon-btn" data-h="fmenu" title="Opções">${C.icon('more-v')}</button>` : ''}</div>
        <div class="m-hero-tile ${folder && folder.image ? 'has-img' : ''}">${folder && folder.image ? imgTag(folder.image) : C.icon(icon)}</div>
        <h1>${esc(name)}</h1>
        <p>${list.length} música${list.length === 1 ? '' : 's'}${subs.length ? ` · ${subs.length} pasta${subs.length === 1 ? '' : 's'}` : ''}</p></div>`;
      h += `<div class="m-sheet-body">`;
      if (mFilterOpen) h += `<div class="m-search">${C.icon('search')}<input id="mFilter" placeholder="Filtrar nesta lista" value="${esc($('#libFilter').value)}" autocomplete="off"></div>`;
      if (libKey !== 'recent') h += `<div class="m-chips">${[['name', 'Ordem alfabética'], ['artist', 'Artista'], ['recent', 'Recentes']].map(([k, l]) => `<button data-sort="${k}" class="${$('#libSort').value === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
      if (subs.length) h += '<div class="m-lcards compact">' + subs.map((f) => mListCard(f.id, f.name, folderIcon(f), folderSongCount(f.id), true)).join('') + '</div>';
      h += list.length ? mSongRows(list, true) : `<div class="lib-empty">${C.icon(icon, 'le-ic')}<p>${libKey === 'recent' ? 'As últimas 50 músicas que você abrir, tocar ou editar aparecem aqui sozinhas.' : 'Pasta vazia. Toque em ⋮ numa música › “Adicionar à pasta”, ou em + para criar uma.'}</p></div>`;
      h += '</div>';
    }
    body.innerHTML = h;
    // eventos
    body.onclick = (e) => {
      const t = e.target;
      const more = t.closest('[data-more]');
      if (more) { const s = db.songs.find((x) => x.id === more.dataset.more); if (s) songMenu(s, more); return; }
      const fmore = t.closest('[data-fmore]');
      if (fmore) { const f = db.folders.find((x) => x.id === fmore.dataset.fmore); if (f) folderMenu(f, fmore); return; }
      const row = t.closest('[data-sid]'); if (row) { openSong(row.dataset.sid); return; }
      const pr = t.closest('[data-pub]'); if (pr) { const [o, i] = pr.dataset.pub.split('|'); openPublicSong(o, i); return; }
      const card = t.closest('[data-key]'); if (card) { mFilterOpen = false; $('#libFilter').value = ''; showLibrary(card.dataset.key); return; }
      if (t.closest('[data-new="folder"]')) { newFolderDialog(null); return; }
      const chip = t.closest('[data-chip]'); if (chip) { listChip = chip.dataset.chip; renderLibraryMobile(); return; }
      const so = t.closest('[data-sort]'); if (so) { $('#libSort').value = so.dataset.sort; db.settings.libSort = so.dataset.sort; C.saveDB(); renderLibraryMobile(); return; }
      const w = t.closest('[data-w]'); if (w) { ({ new: () => createSong(null), paste: () => pasteDialog(null), folder: () => newFolderDialog(null) })[w.dataset.w](); return; }
      const hb = t.closest('[data-h]'); if (!hb) return;
      const a = hb.dataset.h;
      if (a === 'search') showLibrary('search');
      else if (a === 'add') addMenu(hb, folder ? folder.id : null);
      else if (a === 'back') { mFilterOpen = false; $('#libFilter').value = ''; showLibrary(folder && folder.parentId ? folder.parentId : 'lists'); }
      else if (a === 'filter') { mFilterOpen = !mFilterOpen; renderLibraryMobile(); setTimeout(() => { const i = $('#mFilter'); i && i.focus(); }, 20); }
      else if (a === 'fmenu') folderMenu(folder, hb);
    };
    const ms = $('#mSearch');
    if (ms) { ms.oninput = () => { search = ms.value.trim(); const pos = ms.selectionStart; renderLibraryMobile(); const n = $('#mSearch'); n.focus(); n.setSelectionRange(pos, pos); }; if (!search) setTimeout(() => ms.focus(), 30); }
    const mf = $('#mFilter');
    if (mf) mf.oninput = () => { $('#libFilter').value = mf.value; const pos = mf.selectionStart; renderLibraryMobile(); const n = $('#mFilter'); n.focus(); n.setSelectionRange(pos, pos); };
  }

  function setTheme(t) { applyTheme(t); lsSet('cifra-theme', t); if (song) renderChordStrip(); }
  function initMobileNav() {
    $('#btnTheme').onclick = () => setTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');
    applyTheme(document.documentElement.dataset.theme || 'dark');
    document.querySelectorAll('#tabbar button').forEach((b) => (b.onclick = () => {
      const t = b.dataset.tab;
      if (t === 'more') { openMoreSheet(); return; }
      mFilterOpen = false; $('#libFilter').value = '';
      showLibrary(t === 'home' ? 'all' : t === 'search' ? 'search' : 'lists');
    }));
    document.querySelectorAll('#readTabs button').forEach((b) => (b.onclick = () => setReadTab(b.dataset.rt)));
    $('#readInst').onchange = (e) => { $('#fInstrument').value = e.target.value; $('#fInstrument').dispatchEvent(new Event('change')); renderReadMeta(); };
    $('#chordsCollapse').onclick = () => { const hid = !document.body.classList.contains('hide-chords'); document.body.classList.toggle('hide-chords', hid); lsSet('cifra-hide-chords', hid ? '1' : '0'); };
    const re = () => { if (!song) renderLibrary(); };
    if (mq.addEventListener) mq.addEventListener('change', re); else mq.addListener(re);
  }


  // ---------------------------------------------------------
  // Fotos: escolher, recortar quadrado e reduzir (JPEG pequeno)
  // ---------------------------------------------------------
  function pickImage(size = 360) {
    return new Promise((resolve) => {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = 'image/*';
      inp.onchange = () => {
        const file = inp.files && inp.files[0];
        if (!file) return resolve(null);
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
          const side = Math.min(img.width, img.height);
          const c = document.createElement('canvas');
          c.width = c.height = Math.min(size, side);
          const ctx = c.getContext('2d');
          ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, c.width, c.height);
          URL.revokeObjectURL(url);
          resolve(c.toDataURL('image/jpeg', 0.82));
        };
        img.onerror = () => { URL.revokeObjectURL(url); toast('Não consegui abrir essa imagem'); resolve(null); };
        img.src = url;
      };
      inp.click();
    });
  }
  const imgTag = (src, cls = '') => `<img class="${cls}" src="${src}" alt="">`;

  async function songPhoto(s, anchor) {
    const pick = async () => { const d = await pickImage(); if (!d) return; s.cover = d; s.updatedAt = Date.now(); C.saveDB(); afterPhoto(); toast('Foto da música salva ✓'); };
    if (!s.cover || !anchor) return pick();
    popMenu(anchor, [
      { icon: 'pencil', label: 'Trocar foto', action: pick },
      { icon: 'trash', label: 'Remover foto', danger: true, action: () => { delete s.cover; s.updatedAt = Date.now(); C.saveDB(); afterPhoto(); toast('Foto removida'); } },
    ]);
  }
  async function folderPhoto(f, remove) {
    if (remove) { delete f.image; C.saveDB(); afterPhoto(); toast('Foto removida'); return; }
    const d = await pickImage(); if (!d) return;
    f.image = d; C.saveDB(); afterPhoto(); toast('Foto da pasta salva ✓');
  }
  function afterPhoto() { renderTree(); if (song) renderSongCover(); else renderLibrary(); }
  function renderSongCover() {
    const b = $('#songCover'); if (!b || !song) return;
    b.classList.toggle('hidden', !song.cover && document.body.classList.contains('reading'));
    b.innerHTML = song.cover ? imgTag(song.cover) : C.icon('plus') + '<small>Foto</small>';
    b.classList.toggle('empty', !song.cover);
    document.querySelector('.song-head').classList.toggle('with-cover', !b.classList.contains('hidden'));
  }
  function renderAvatar(el, size) {
    const u = C.Cloud.user();
    if (u && u.avatar) el.innerHTML = imgTag(u.avatar);
    else el.textContent = (C.Cloud.displayName() || '?').charAt(0).toUpperCase();
  }


  // ---------------------------------------------------------
  // Músicas públicas (de todos os usuários)
  // ---------------------------------------------------------
  const savedCopyOf = (p) => p && db.songs.find((s) => s.ref && s.ref.owner === p.owner && s.ref.id === p.id);
  let pubCache = { q: null, list: [], loading: false, error: '' };
  let pubT = null;
  function loadPublic(q, cb) {
    if (!C.Cloud.user()) { pubCache = { q, list: [], loading: false, error: 'login' }; cb && cb(); return; }
    clearTimeout(pubT);
    pubCache.loading = true; pubCache.q = q;
    pubT = setTimeout(async () => {
      try { const list = await C.Cloud.publicList(q); if (pubCache.q === q) pubCache = { q, list, loading: false, error: '' }; }
      catch (e) { pubCache = { q, list: [], loading: false, error: C.Cloud.errorText(e) }; }
      cb && cb();
    }, q ? 300 : 0);
  }
  function pubRows(list) {
    return `<div class="m-songs">${list.map((p) => `<div class="m-srow" data-pub="${esc(p.owner)}|${esc(p.id)}">
      <div class="m-thumb">${p.cover ? imgTag(p.cover) : C.icon('music')}</div>
      <div class="m-main"><b>${esc(p.title)}</b><small>${esc([p.artist, p.key].filter(Boolean).join(' • '))}${p.artist || p.key ? ' · ' : ''}${p.mine ? 'sua' : 'por ' + esc(p.ownerName)}</small></div>
      ${savedCopyOf(p) ? `<span class="pub-saved" title="Na sua biblioteca">${C.icon('check')}</span>` : ''}</div>`).join('')}</div>`;
  }
  function publicSectionHTML(q) {
    if (!C.Cloud.user()) return '<div class="lib-empty"><p>Entre com uma conta para ver as músicas públicas de outros usuários.</p></div>';
    if (pubCache.loading && pubCache.q === q && !pubCache.list.length) return '<div class="lib-empty"><p>Carregando músicas públicas…</p></div>';
    if (pubCache.error) return `<div class="lib-empty"><p>${esc(pubCache.error)}</p></div>`;
    if (!pubCache.list.length) return `<div class="lib-empty">${C.icon('globe', 'le-ic')}<p>${q ? 'Nenhuma música pública encontrada.' : 'Ainda não há músicas públicas. Torne uma música sua pública em Editar › Quem pode ver.'}</p></div>`;
    return pubRows(pubCache.list);
  }
  async function openPublicSong(owner, id) {
    if (owner === myId() && db.songs.find((s) => s.id === id)) return openSong(id);
    const saved = savedCopyOf({ owner, id });
    if (saved) return openSong(saved.id);
    try {
      const p = await C.Cloud.publicGet(owner, id);
      if (!song) returnKey = libKey;
      const obj = C.migrateSong(Object.assign({}, p.data, { id: p.id }));
      obj.owner = { id: p.owner, name: p.ownerName };
      obj._readonly = true; obj._public = { owner: p.owner, id: p.id, updatedAt: p.updatedAt };
      delete obj.folderId; delete obj.lists; delete obj.lastUsedAt;
      enterSong(obj);
    } catch (e) { toast(e.status === 404 ? 'Esta música não está mais pública' : C.Cloud.errorText(e)); }
  }
  function saveToLibrary() {
    if (!song || !song._public) return;
    if (savedCopyOf(song._public)) { toast('Já está na sua biblioteca'); return; }
    const copy = JSON.parse(JSON.stringify(song));
    delete copy._readonly; delete copy._public;
    copy.id = C.uid();
    copy.ref = { owner: song._public.owner, id: song._public.id };
    copy.owner = song.owner;
    copy.visibility = 'private';
    copy.folderId = null; copy.lists = [];
    copy.updatedAt = song._public.updatedAt || Date.now();
    copy.lastUsedAt = Date.now();
    db.songs.push(C.migrateSong(copy));
    C.saveDB();
    renderTree(); renderReadExtras();
    toast('Salva na sua biblioteca ✓ Ela acompanha as mudanças do autor.');
  }
  // cópia salva acompanha o autor; se ele deixar privada, sai da biblioteca
  async function refreshSaved(local) {
    if (!C.Cloud.user() || !local.ref) return;
    try {
      const p = await C.Cloud.publicGet(local.ref.owner, local.ref.id);
      const name = p.ownerName;
      if ((p.updatedAt || 0) <= (local.updatedAt || 0) && local.owner && local.owner.name === name) return;
      const keep = { id: local.id, folderId: local.folderId, lists: local.lists, lastUsedAt: local.lastUsedAt, ref: local.ref };
      Object.keys(local).forEach((k) => delete local[k]);
      Object.assign(local, C.migrateSong(Object.assign({}, p.data)), keep, { owner: { id: p.owner, name }, visibility: 'private', updatedAt: p.updatedAt });
      C.saveDB();
      if (song && song.id === local.id) { const v = JSON.parse(JSON.stringify(local)); v._readonly = true; enterSong(v); toast('Atualizada com a versão mais nova do autor'); }
    } catch (e) {
      if (e.status !== 404) return;
      const i = db.songs.findIndex((s) => s.id === local.id);
      if (i >= 0) db.songs.splice(i, 1);
      C.saveDB(true);
      toast(`O autor deixou “${local.title || 'a música'}” privada. Ela saiu da sua biblioteca.`);
      if (song && song.id === local.id) showLibrary(backKey());
      else renderTree();
    }
  }

  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  boot();
})(window.Cifra);
