/* Armazenamento local: pastas (infinitas, aninhadas) e músicas */
window.Cifra = window.Cifra || {};
(function (C) {
  const LOCAL_KEY = 'cifras-app-v1';
  let KEY = LOCAL_KEY;
  C.LOCAL_KEY = LOCAL_KEY;
  C.setStorageKey = (k) => { KEY = k; };
  C.peekLocal = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  C.uid = uid;

  const empty = () => ({ folders: [], songs: [], settings: { lastSong: null, openFolders: {} } });
  let db = empty();

  C.loadDB = function (opts = {}) {
    db = empty();
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) db = Object.assign(empty(), JSON.parse(raw));
    } catch (e) { console.warn('Falha ao ler dados', e); }
    db.songs.forEach(migrate);
    return db;
  };
  let saveTimer = null;
  C.saveDB = function (now) {
    clearTimeout(saveTimer);
    const doSave = () => {
      try { localStorage.setItem(KEY, JSON.stringify(db)); C.onSaved && C.onSaved(); } catch (e) { alert('Não foi possível salvar (armazenamento cheio?). Faça um backup.'); }
      if (C.Cloud && C.Cloud.user()) C.Cloud.schedulePush();
    };
    if (now) doSave(); else saveTimer = setTimeout(doSave, 300);
  };
  C.saveLocalOnly = function () { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { /* cheio */ } };
  C.seedExample = () => seed();
  C.db = () => db;
  C.replaceDB = function (data) { db = Object.assign(empty(), data); db.songs.forEach(migrate); C.saveDB(true); };

  C.migrateSong = (s) => { migrate(s); return s; };
  function migrate(s) {
    s.blocks = s.blocks || [];
    s.rhythm = s.rhythm || { pattern: ['D', '-', 'D', 'U', '-', 'U', 'D', 'U'], cellsPerBeat: 2, beatsPerBar: 4 };
    s.shapes = s.shapes || {};       // digitações manuais { "G/B": [-1,2,0,0,0,3] }
    s.voicingIdx = s.voicingIdx || {}; // digitação escolhida entre as sugeridas
    s.extraChords = s.extraChords || []; // acordes adicionados manualmente ao topo
    if (s.capo === undefined) s.capo = 0;
    if (!s.bpm) s.bpm = 90;
    if (!s.instrument) s.instrument = 'violao';
    return s;
  }

  C.newSong = function (folderId) {
    const s = {
      id: uid(), folderId: folderId || null, title: 'Nova música', artist: '', key: '', bpm: 90, capo: 0,
      instrument: 'violao', blocks: [{ id: uid(), type: 'lyrics', label: '', lines: [{ text: '', chords: [] }] }],
      createdAt: Date.now(), updatedAt: Date.now(),
    };
    migrate(s);
    db.songs.push(s);
    C.saveDB();
    return s;
  };
  C.newFolder = function (name, parentId) {
    const f = { id: uid(), name: name || 'Nova pasta', parentId: parentId || null, createdAt: Date.now() };
    db.folders.push(f);
    C.saveDB();
    return f;
  };
  C.deleteFolder = function (id) {
    // apaga subpastas; músicas vão para a pasta-mãe
    const target = db.folders.find((f) => f.id === id);
    if (!target) return;
    const ids = new Set([id]);
    let changed = true;
    while (changed) { changed = false; db.folders.forEach((f) => { if (f.parentId && ids.has(f.parentId) && !ids.has(f.id)) { ids.add(f.id); changed = true; } }); }
    db.songs.forEach((s) => {
      if (ids.has(s.folderId)) { s.folderId = target.parentId; s.updatedAt = Date.now(); }
      if (s.lists && s.lists.some((x) => ids.has(x))) { s.lists = s.lists.filter((x) => !ids.has(x)); s.updatedAt = Date.now(); }
    });
    db.folders = db.folders.filter((f) => !ids.has(f.id));
    C.saveDB();
  };
  C.isDescendant = function (folderId, ancestorId) {
    let f = db.folders.find((x) => x.id === folderId);
    while (f) { if (f.parentId === ancestorId) return true; f = db.folders.find((x) => x.id === f.parentId); }
    return false;
  };
  C.folderPath = function (folderId) {
    const parts = [];
    let f = db.folders.find((x) => x.id === folderId);
    while (f) { parts.unshift(f.name); f = db.folders.find((x) => x.id === f.parentId); }
    return parts;
  };

  function seed() {
    const f1 = C.newFolder('Louvor');
    C.newFolder('MPB');
    C.newFolder('Ensaios');
    const s = C.newSong(f1.id);
    s.title = 'Exemplo — Minha Canção';
    s.artist = 'Autor Exemplo';
    s.key = 'G';
    s.bpm = 84;
    s.blocks = [
      { id: uid(), type: 'lyrics', label: 'Intro', lines: [{ text: '', chords: [{ pos: 0, name: 'G' }, { pos: 6, name: 'D/F#' }, { pos: 13, name: 'Em' }, { pos: 19, name: 'C' }] }] },
      { id: uid(), type: 'tab', label: 'Dedilhado da intro', strings: 6, cols: makeTabSeed() },
      { id: uid(), type: 'lyrics', label: 'Primeira parte', lines: [
        { text: 'Clique numa letra para colocar o acorde', chords: [{ pos: 0, name: 'G' }, { pos: 23, name: 'D/F#' }] },
        { text: 'Arraste o acorde para mudar de lugar', chords: [{ pos: 0, name: 'Em' }, { pos: 22, name: 'C' }] },
      ] },
      { id: uid(), type: 'lyrics', label: 'Refrão', lines: [
        { text: 'Escolha um acorde na paleta e vá carimbando', chords: [{ pos: 0, name: 'C' }, { pos: 18, name: 'G' }] },
        { text: 'Rápido, simples e sem contar espaços', chords: [{ pos: 0, name: 'Am7' }, { pos: 15, name: 'D4' }, { pos: 27, name: 'D' }] },
      ] },
    ];
    s.rhythm = { pattern: ['D', '-', 'D', 'U', '-', 'U', 'D', 'U'], cellsPerBeat: 2, beatsPerBar: 4 };
  }
  function makeTabSeed() {
    // linha 0 = corda e (aguda) ... linha 5 = E (grave)
    const notes = [[5, '3'], [3, '0'], [2, '0'], [1, '0'], [0, '3'], [1, '0'], [2, '0'], [3, '0'], null,
      [5, '2'], [3, '0'], [2, '2'], [1, '3'], [0, '2'], [1, '3'], [2, '2'], [3, '0']];
    return notes.map((n) => {
      const cells = ['', '', '', '', '', ''];
      if (!n) return { id: uid(), bar: true, cells };
      cells[n[0]] = n[1];
      return { id: uid(), cells };
    });
  }
})(window.Cifra);
