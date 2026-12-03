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
    song.updatedAt = Date.now();
    $('#saveState').textContent = 'salvando…';
    C.saveDB();
    if (['chords', 'lyrics', 'blocks', 'extra', 'shapes', 'instrument', 'transpose'].includes(kind)) { renderChordStrip(); renderPalette(); }
    if (['title', 'blocks', 'lyrics'].includes(kind)) renderTreeSoon();
  }
  C.onSaved = () => { $('#saveState').textContent = 'salvo ✓'; };

  // ---------------------------------------------------------
  // Biblioteca (árvore de pastas)
  // ---------------------------------------------------------
  let treeT = null;
  function renderTreeSoon() { clearTimeout(treeT); treeT = setTimeout(renderTree, 250); }

  function folderSongCount(fid) {
    let n = db.songs.filter((s) => s.folderId === fid).length;
    db.folders.filter((f) => f.parentId === fid).forEach((f) => (n += folderSongCount(f.id)));
    return n;
  }

  function renderTree() {
    const tree = $('#tree');
    tree.innerHTML = '';
    if (search) {
      const q = search.toLowerCase();
      const res = db.songs.filter((s) => (s.title + ' ' + s.artist + ' ' + s.blocks.map((b) => (b.lines || []).map((l) => l.text).join(' ')).join(' ')).toLowerCase().includes(q));
      tree.appendChild(el('div', 'tree-section', `${res.length} resultado(s)`));
      res.forEach((s) => tree.appendChild(songRow(s, true)));
      return;
    }
    const head = el('div', 'tree-section', 'Biblioteca');
    makeDrop(head, null);
    tree.appendChild(head);
    const open = db.settings.openFolders;
    const renderLevel = (parentId, container) => {
      db.folders.filter((f) => f.parentId === parentId).sort((a, b) => a.name.localeCompare(b.name, 'pt')).forEach((f) => {
        const row = el('div', 'tree-row' + (currentFolder === f.id ? ' active' : ''));
        const isOpen = !!open[f.id];
        row.innerHTML = `<span class="caret ${isOpen ? 'open' : ''}">▶</span><span class="ico">${isOpen ? '📂' : '📁'}</span><span class="name"></span><span class="count">${folderSongCount(f.id)}</span><span class="acts"><button title="Nova música aqui">＋♪</button><button title="Nova subpasta">＋📁</button><button title="Renomear">✎</button><button title="Excluir pasta">🗑</button></span>`;
        row.querySelector('.name').textContent = f.name;
        row.onclick = (e) => {
          if (e.target.closest('.acts')) return;
          open[f.id] = !isOpen; currentFolder = f.id; C.saveDB(); renderTree();
        };
        const [bSong, bFolder, bRen, bDel] = row.querySelectorAll('.acts button');
        bSong.onclick = () => { open[f.id] = true; createSong(f.id); };
        bFolder.onclick = async () => { const n = await ask('Nome da subpasta', '', 'ex: Ensaio de sábado'); if (n) { C.newFolder(n, f.id); open[f.id] = true; C.saveDB(); renderTree(); } };
        bRen.onclick = async () => { const n = await ask('Renomear pasta', f.name); if (n) { f.name = n; C.saveDB(); renderTree(); if (song) renderCrumbs(); } };
        bDel.onclick = async () => {
          if (await confirmBox(`Excluir a pasta "${f.name}"?`, 'As subpastas também serão excluídas. As músicas dentro dela NÃO são apagadas: vão para a pasta de cima.', 'Excluir pasta')) {
            C.deleteFolder(f.id); renderTree(); if (song) renderCrumbs(); toast('Pasta excluída');
          }
        };
        makeDraggable(row, { type: 'folder', id: f.id });
        makeDrop(row, f.id);
        container.appendChild(row);
        if (isOpen) {
          const kids = el('div', 'tree-children');
          renderLevel(f.id, kids);
          const songs = db.songs.filter((s) => s.folderId === f.id).sort((a, b) => a.title.localeCompare(b.title, 'pt'));
          songs.forEach((s) => kids.appendChild(songRow(s)));
          if (!kids.children.length) kids.appendChild(el('div', 'tree-empty', 'pasta vazia'));
          container.appendChild(kids);
        }
      });
    };
    renderLevel(null, tree);
    db.songs.filter((s) => !s.folderId).sort((a, b) => a.title.localeCompare(b.title, 'pt')).forEach((s) => tree.appendChild(songRow(s)));
  }

  function songRow(s, withPath) {
    const row = el('div', 'tree-row' + (song && song.id === s.id ? ' active' : ''));
    row.innerHTML = `<span class="caret"></span><span class="ico">♪</span><span class="name"></span><span class="sub"></span><span class="acts"><button title="Mover para pasta">⇄</button></span>`;
    row.querySelector('.name').textContent = s.title || 'Sem título';
    row.querySelector('.sub').textContent = withPath ? C.folderPath(s.folderId).join(' / ') : s.artist;
    row.onclick = (e) => { if (e.target.closest('.acts')) return; openSong(s.id); closeSidebarMobile(); };
    row.querySelector('.acts button').onclick = () => moveSongDialog(s);
    makeDraggable(row, { type: 'song', id: s.id });
    return row;
  }

  async function moveSongDialog(s) {
    const opts = [{ label: '🏠 Biblioteca (sem pasta)', value: '__root' }];
    const walk = (pid, depth) => db.folders.filter((f) => f.parentId === pid).sort((a, b) => a.name.localeCompare(b.name, 'pt')).forEach((f) => { opts.push({ label: '  '.repeat(depth) + '📁 ' + f.name, value: f.id }); walk(f.id, depth + 1); });
    walk(null, 0);
    const v = await choose(`Mover "${s.title}" para…`, opts);
    if (!v) return;
    s.folderId = v === '__root' ? null : v;
    if (s.folderId) db.settings.openFolders[s.folderId] = true;
    C.saveDB(); renderTree(); if (song) renderCrumbs(); toast('Música movida');
  }

  let dragData = null;
  function makeDraggable(row, data) {
    row.draggable = true;
    row.addEventListener('dragstart', (e) => { dragData = data; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', data.id); });
    row.addEventListener('dragend', () => { dragData = null; document.querySelectorAll('.drop').forEach((x) => x.classList.remove('drop')); });
  }
  function makeDrop(row, folderId) {
    row.addEventListener('dragover', (e) => {
      if (!dragData) return;
      if (dragData.type === 'folder' && (dragData.id === folderId || (folderId && C.isDescendant(folderId, dragData.id)))) return;
      e.preventDefault(); row.classList.add('drop');
    });
    row.addEventListener('dragleave', () => row.classList.remove('drop'));
    row.addEventListener('drop', (e) => {
      e.preventDefault(); row.classList.remove('drop');
      if (!dragData) return;
      if (dragData.type === 'song') { const s = db.songs.find((x) => x.id === dragData.id); if (s) s.folderId = folderId; }
      else { const f = db.folders.find((x) => x.id === dragData.id); if (f && f.id !== folderId) f.parentId = folderId; }
      if (folderId) db.settings.openFolders[folderId] = true;
      C.saveDB(); renderTree(); if (song) renderCrumbs();
    });
  }

  // ---------------------------------------------------------
  // Abrir / criar músicas
  // ---------------------------------------------------------
  function createSong(folderId) {
    editMode = true;
    const s = C.newSong(folderId === undefined ? currentFolder : folderId);
    if (s.folderId) db.settings.openFolders[s.folderId] = true;
    openSong(s.id);
    setTimeout(() => { const t = $('#fTitle'); t.focus(); t.select(); }, 30);
    closeSidebarMobile();
  }

  function openSong(id) {
    C.stop();
    stopUI();
    if (typeof stopScroll === 'function') stopScroll();
    song = db.songs.find((s) => s.id === id) || null;
    db.settings.lastSong = song ? song.id : null;
    C.saveDB();
    $('#empty').classList.toggle('hidden', !!song);
    $('#songView').classList.toggle('hidden', !song);
    document.body.classList.toggle('has-song', !!song);
    renderTree();
    if (!song) return;
    if (song.folderId) currentFolder = song.folderId;
    stamp = null;
    $('#fTitle').value = song.title;
    $('#fArtist').value = song.artist;
    $('#fKey').value = song.key || '';
    $('#fInstrument').value = song.instrument;
    $('#fCapo').value = song.capo || 0;
    $('#fBpm').value = song.bpm;
    renderCrumbs();
    renderMeta();
    renderReadMeta();
    applyMode();
    renderChordStrip();
    renderRhythm();
    renderPalette();
    C.Editor.mount(song, editorHooks);
    $('#main').scrollTop = 0;
  }

  function renderCrumbs() {
    const p = C.folderPath(song.folderId);
    $('#crumbs').innerHTML = '📁 ' + (p.length ? p.map(esc).join(' <span style="opacity:.5">/</span> ') : 'Biblioteca') + ' · <a href="#" id="crumbMove" style="color:inherit">mover</a>';
    $('#crumbMove').onclick = (e) => { e.preventDefault(); moveSongDialog(song); };
  }

  function renderMeta() {
    const keys = isKeys();
    $('#capoField').style.display = keys ? 'none' : '';
    const info = $('#capoInfo');
    if (!keys && song.capo) {
      const k = song.key && C.parseChord(song.key) ? ` · formas de ${esc(song.key)}, soa em <b>${esc(C.transposeChord(song.key, song.capo))}</b>` : '';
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
    if (!list.length) { strip.appendChild(el('div', 'none', 'Os acordes que você colocar na letra aparecem aqui automaticamente, com o desenho de como tocar.')); return; }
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
        <div class="cbar">${!isKeys() && !custom && voicings.length > 1 ? `<button data-a="prev" title="Outra digitação">‹</button><span class="vi">${vi + 1}/${voicings.length}</span><button data-a="next" title="Outra digitação">›</button>` : ''}${!isKeys() ? '<button data-a="edit" title="Editar digitação manualmente">✎</button>' : ''}<button data-a="play" title="Ouvir">▶</button></div>`;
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
    document.querySelectorAll('.rcell.now').forEach((x) => x.classList.remove('now'));
    document.querySelectorAll('.ccard.playing').forEach((x) => x.classList.remove('playing'));
    $('#nowPlaying').textContent = '';
    if (playingTab) { playingTab.btn.textContent = '▶ Tocar'; C.Editor.highlightTabCol(playingTab.bid, null); playingTab = null; }
  }

  function togglePlay() {
    if (C.isPlaying()) { C.stop(); stopUI(); return; }
    const chords = progression().filter((c) => C.parseChord(c));
    if (!chords.length) { toast('Coloque acordes na letra (ou adicione no topo) para tocar'); return; }
    const r = song.rhythm;
    const { beats, sub } = meterInfo(r);
    $('#btnPlay').classList.add('on');
    $('#btnPlay .pi').textContent = '■';
    $('#nowPlaying').textContent = 'Progressão: ' + chords.join(' → ');
    let lastChord = -1;
    C.playProgression({
      chords, instrument: song.instrument, pattern: r.pattern, cellsPerBeat: sub, beatsPerBar: beats, bpm: song.bpm,
      metronome: $('#btnMetro').classList.contains('on'), transpose: soundTranspose(), loop: true, barsPerChord: r.barsPerChord || 1,
      voicingOf: (n) => song.voicingIdx[n] || 0,
      onStep: (ci, cell) => {
        document.querySelectorAll('.rcell.now').forEach((x) => x.classList.remove('now'));
        const c = $('#rGrid').children[cell]; c && c.classList.add('now');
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
  const printCtx = () => ({ chords: songChords().filter((c) => C.parseChord(c)), diagramFor: (n, w, color, accent, ink) => diagramFor(n, w, color, accent, ink) });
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

  function backup() {
    const d = new Date();
    const stampStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    C.Export.download(new Blob([JSON.stringify({ cifraStudioBackup: 1, date: d.toISOString(), folders: db.folders, songs: db.songs, settings: db.settings })], { type: 'application/json' }), `cifra-studio-backup-${stampStr}.json`);
    toast('Backup baixado. Guarde esse arquivo em local seguro.');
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
    $('#btnEmptyNew').onclick = () => createSong();
    $('#btnNewFolder').onclick = async () => { const n = await ask('Nome da nova pasta', '', 'ex: Louvor, Rock nacional, Show 12/12'); if (n) { const f = C.newFolder(n, null); currentFolder = f.id; renderTree(); toast('Pasta criada'); } };
    $('#search').oninput = (e) => { search = e.target.value.trim(); renderTree(); };
    $('#btnBackup').onclick = backup;
    $('#fileImport').onchange = (e) => { const f = e.target.files[0]; if (f) importFile(f); e.target.value = ''; };
    $('#openSidebar').onclick = () => $('#sidebar').classList.add('open');
    $('#closeSidebar').onclick = closeSidebarMobile;

    $('#fTitle').oninput = (e) => { song.title = e.target.value; change('title'); renderReadMeta(); };
    $('#fArtist').oninput = (e) => { song.artist = e.target.value; change('title'); renderReadMeta(); };
    $('#fKey').oninput = (e) => { song.key = e.target.value.trim(); change('key'); renderPalette(); renderMeta(); };
    $('#fInstrument').onchange = (e) => {
      const was = isKeys();
      song.instrument = e.target.value;
      if (was !== isKeys()) { const r = song.rhythm; r.pattern = r.pattern.map((s) => (isKeys() ? ({ D: 'BA', X: 'A' }[s] || s) : ({ BA: 'D' }[s] || s))); }
      C.stop(); stopUI();
      change('instrument'); renderMeta(); renderRhythm(); C.Editor.render();
      toast(`Diagramas para ${C.INSTRUMENTS[song.instrument].name}`);
    };
    $('#fCapo').onchange = (e) => { song.capo = +e.target.value; change('capo'); renderMeta(); restartIfPlaying(); };
    const transpose = (d) => {
      const flats = song.key ? ['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Dm', 'Gm', 'Cm', 'Fm', 'Bbm', 'Ebm'].includes(C.transposeChord(song.key, d)) : undefined;
      const tr = (n) => C.transposeChord(n, d, flats);
      song.blocks.forEach((b) => { if (b.type === 'lyrics') b.lines.forEach((l) => l.chords.forEach((c) => (c.name = tr(c.name)))); });
      song.extraChords = song.extraChords.map(tr);
      song.shapes = {}; // formas manuais não valem no novo tom
      song.voicingIdx = {};
      if (song.key && C.parseChord(song.key)) { song.key = tr(song.key); $('#fKey').value = song.key; }
      if (stamp) stamp = tr(stamp);
      C.Editor.render(); change('transpose'); renderMeta(); renderReadMeta();
      toast(`Transposto ${d > 0 ? '+' : '−'}½ tom${song.key ? ' · tom: ' + song.key : ''}`);
    };
    C._transpose = transpose;
    $('#trUp').onclick = () => transpose(1);
    $('#trDown').onclick = () => transpose(-1);

    $('#btnExport').onclick = (e) => { e.stopPropagation(); $('#exportMenu').classList.toggle('open'); };
    document.addEventListener('click', (e) => { if (!e.target.closest('.dropdown')) $('#exportMenu').classList.remove('open'); });
    $('#exportMenu').querySelectorAll('[data-exp]').forEach((b) => (b.onclick = () => doExport(b.dataset.exp)));
    $('#btnDeleteSong').onclick = async () => {
      if (await confirmBox(`Excluir "${song.title}"?`, 'A música será apagada permanentemente. Esta ação não pode ser desfeita.', 'Excluir música')) {
        const i = db.songs.findIndex((s) => s.id === song.id); if (i >= 0) db.songs.splice(i, 1); C.saveDB(true);
        song = null; openSong(null); toast('Música excluída');
      }
    };
    $('#btnDuplicate').onclick = () => {
      const copy = JSON.parse(JSON.stringify(song));
      copy.id = C.uid(); copy.title = song.title + ' (cópia)'; copy.createdAt = copy.updatedAt = Date.now();
      copy.blocks.forEach((b) => (b.id = C.uid()));
      db.songs.push(copy); C.saveDB(); openSong(copy.id); toast('Música duplicada');
    };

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
    const setBpm = (v) => { song.bpm = Math.max(30, Math.min(260, Math.round(v) || 90)); $('#fBpm').value = song.bpm; change('bpm'); renderReadMeta(); };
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
    openSong(last ? last.id : (db.songs[0] || {}).id);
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
    a.innerHTML = `<div class="avatar">${esc(name.charAt(0).toUpperCase())}</div><div class="who"><b>${esc(name)}</b><small class="sync" id="syncState"></small></div><button class="icon-btn" id="accMenu" title="Minha conta">⚙</button>`;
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
      <label class="field" style="margin-bottom:10px"><span>Nome</span><input class="full" id="accName" value="${esc(C.Cloud.displayName())}"></label>
      <p style="margin:0 0 10px">E-mail: <b style="color:var(--text)">${esc(u.email)}</b></p>
      <div style="display:flex;gap:10px;flex-wrap:wrap"><label class="field" style="flex:1;min-width:160px"><span>Senha atual</span><input class="full" id="accCur" type="password" placeholder="para trocar a senha" autocomplete="current-password"></label>
      <label class="field" style="flex:1;min-width:160px"><span>Nova senha</span><input class="full" id="accPass" type="password" placeholder="mínimo 6 caracteres" autocomplete="new-password"></label></div>
      <p style="margin-top:12px;font-size:12px">Suas músicas ficam salvas na nuvem e aparecem em qualquer aparelho em que você entrar com esta conta.</p>
      <div class="row"><button class="btn danger" id="accOut" style="margin-right:auto">Sair da conta</button><button class="btn" id="accCancel">Fechar</button><button class="btn primary" id="accSave">Salvar</button></div>`, (card) => {
      card.querySelector('#accCancel').onclick = closeModal;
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
    if (!song) return;
    if (ev.deleted && ev.type === 'song' && ev.id === song.id) { song = null; openSong((db.songs[0] || {}).id); toast('Esta música foi apagada em outro aparelho'); return; }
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

  function startLocal() {
    C.setStorageKey(C.LOCAL_KEY);
    db = C.loadDB();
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
      const cur = song && db.songs.find((x) => x.id === song.id);
      const last = db.settings.lastSong && db.songs.find((x) => x.id === db.settings.lastSong);
      openSong((cur || last || db.songs[0] || {}).id);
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
    const m = document.querySelector('meta[name="theme-color"]');
    if (m) m.content = t === 'light' ? '#ffffff' : '#0e1014';
  }
  applyTheme(lsGet('cifra-theme', mq.matches ? 'light' : 'dark'));
  document.documentElement.style.setProperty('--read-size', lsGet('cifra-read-size', '17') + 'px');
  document.body.classList.toggle('hide-chords', lsGet('cifra-hide-chords', '0') === '1');

  function isReading() { return document.body.classList.contains('reading'); }
  function applyMode() {
    const reading = mq.matches && !editMode && !!song;
    const was = isReading();
    document.body.classList.toggle('reading', reading);
    const b = $('#btnEditMode');
    if (b) { b.textContent = editMode ? '✓ Pronto' : '✏️ Editar'; b.classList.toggle('primary', editMode); b.style.display = song ? '' : 'none'; }
    if (reading !== was) {
      C.Editor.closePopover();
      if (stamp) { stamp = null; renderPalette(); }
      setTimeout(C.Editor.fixAllOverlaps, 30);
    }
    renderScrollBar();
  }
  function setEditMode(on) { editMode = on; applyMode(); $('#main').scrollTop = 0; if (on) toast('Modo edição: toque numa letra para colocar o acorde'); }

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
        <button data-x="edit"><span class="ic">✏️</span>Editar cifra</button>
        <button data-x="print"><span class="ic">🖨</span>Imprimir / salvar PDF</button>
        <button data-x="copy"><span class="ic">📋</span>Copiar como texto</button>
        <button data-x="doc"><span class="ic">📝</span>Baixar documento Word</button>
        <button data-x="move"><span class="ic">📁</span>Mover para pasta</button>
        <button data-x="dup"><span class="ic">⧉</span>Duplicar</button>
        <button data-x="del" class="danger"><span class="ic">🗑</span>Excluir música</button>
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

  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  boot();
})(window.Cifra);
