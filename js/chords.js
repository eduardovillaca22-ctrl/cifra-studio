/* =========================================================
   Motor de acordes: interpreta nomes (notação brasileira e
   americana), calcula notas, gera digitações para instrumentos
   de corda e voicings para piano. Também transpõe e sugere
   campo harmônico.
   ========================================================= */
window.Cifra = window.Cifra || {};
(function (C) {
  const NOTE_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const NOTE_PT = ['Dó', 'Dó#', 'Ré', 'Ré#', 'Mi', 'Fá', 'Fá#', 'Sol', 'Sol#', 'Lá', 'Lá#', 'Si'];

  // ---------- Instrumentos ----------
  C.INSTRUMENTS = {
    violao:   { name: 'Violão',     kind: 'strings', tuning: [40, 45, 50, 55, 59, 64], labels: ['E', 'A', 'D', 'G', 'B', 'e'], bassLowest: true },
    guitarra: { name: 'Guitarra',   kind: 'strings', tuning: [40, 45, 50, 55, 59, 64], labels: ['E', 'A', 'D', 'G', 'B', 'e'], bassLowest: true },
    ukulele:  { name: 'Ukulele',    kind: 'strings', tuning: [67, 60, 64, 69], labels: ['G', 'C', 'E', 'A'], bassLowest: false },
    cavaco:   { name: 'Cavaquinho', kind: 'strings', tuning: [62, 67, 71, 74], labels: ['D', 'G', 'B', 'D'], bassLowest: false },
    piano:    { name: 'Piano / Teclado', kind: 'keys' },
  };

  function pcOf(letter, acc) {
    let pc = NOTE_PC[letter];
    if (acc === '#') pc += 1;
    if (acc === 'b') pc -= 1;
    return (pc + 12) % 12;
  }

  // ---------- Parser ----------
  const cache = new Map();
  C.parseChord = function (raw) {
    if (!raw) return null;
    const name = String(raw).trim();
    if (cache.has(name)) return cache.get(name);
    const res = parse(name);
    cache.set(name, res);
    return res;
  };

  function parse(name) {
    const m = /^([A-G])([#b]?)(.*)$/.exec(name);
    if (!m) return null;
    const root = pcOf(m[1], m[2]);
    let rest = m[3].replace(/\s+/g, '');
    let bass = null;
    const bm = /\/([A-G])([#b]?)$/.exec(rest);
    if (bm) { bass = pcOf(bm[1], bm[2]); rest = rest.slice(0, bm.index); }

    // alterações entre parênteses ou após barra numérica: (9), (b5,#9), 7/9, 6/9
    const alts = [];
    rest = rest.replace(/\(([^)]*)\)/g, (_, inside) => { alts.push(...inside.split(/[,\/]/).filter(Boolean)); return ''; });
    rest = rest.replace(/\/([#b+\-]?\d+)/g, (_, x) => { alts.push(x); return ''; });

    let third = 4, fifth = 7, sev = null, power = false;
    const ext = new Set();
    let s = rest;

    s = s.replace(/^m7b5|^m7\-5/, 'ø');
    if (/^ø/.test(s)) { third = 3; fifth = 6; sev = 10; s = s.slice(1); }
    else if (/^(dim|°|º)/.test(s)) { third = 3; fifth = 6; sev = 9; s = s.replace(/^(dim|°|º)7?/, ''); }
    else if (/^(aug|\+)/.test(s)) { fifth = 8; s = s.replace(/^(aug|\+)/, ''); }
    else if (/^(min|mi|m)(?!aj)/.test(s)) { third = 3; s = s.replace(/^(min|mi|m)/, ''); }

    // sétima maior: 7M, M7, maj7, Maj7, Δ
    if (/(7M|M7|[Mm]aj7?|Δ7?|7\+)/.test(s)) { sev = 11; s = s.replace(/(7M|M7|[Mm]aj7?|Δ7?|7\+)/, ''); }
    if (/sus2/.test(s)) { third = 2; s = s.replace('sus2', ''); }
    if (/sus4?/.test(s)) { third = 5; s = s.replace(/sus4?/, ''); }

    const nums = [];
    s.replace(/(add)?([#b+\-]?)(\d+)/g, (_, add, acc, n) => { nums.push({ add: !!add, acc, n: +n }); return ''; });
    alts.forEach((a) => { const mm = /^(add)?([#b+\-]?)(\d+)$/.exec(a.trim()); if (mm) nums.push({ add: !!mm[1], acc: mm[2], n: +mm[3], alt: true }); });

    const onlyFive = nums.length === 1 && nums[0].n === 5 && !nums[0].acc && third === 4 && fifth === 7 && !sev;
    if (onlyFive) power = true;

    for (const t of nums) {
      const flat = t.acc === 'b' || t.acc === '-';
      const sharp = t.acc === '#' || t.acc === '+';
      switch (t.n) {
        case 2: if (t.add) ext.add(2); else third = 2; break;
        case 4: if (t.add) ext.add(5); else third = 5; break;
        case 5: if (flat) fifth = 6; else if (sharp) fifth = 8; break;
        case 6: ext.add(flat ? 8 : 9); break;
        case 7: if (sev === null) sev = 10; break;
        case 9: ext.add(flat ? 1 : sharp ? 3 : 2); break;
        case 11: ext.add(sharp ? 6 : 5); break;
        case 13: ext.add(flat ? 8 : 9); if (sev === null && !t.add) sev = 10; break;
      }
    }

    const intervals = [0];
    if (!power && third !== null) intervals.push(third);
    if (fifth !== null) intervals.push(fifth);
    if (sev !== null) intervals.push(sev);
    ext.forEach((e) => intervals.push(e));
    const uniq = [...new Set(intervals.map((i) => i % 12))];
    const pcs = uniq.map((i) => (root + i) % 12);
    if (bass !== null && !pcs.includes(bass)) pcs.push(bass);

    // notas obrigatórias para a digitação (5ª justa é opcional)
    const required = new Set([root]);
    if (!power && third !== null) required.add((root + third) % 12);
    if (fifth !== 7 || power) required.add((root + fifth) % 12);
    if (sev !== null) required.add((root + sev) % 12);
    ext.forEach((e) => required.add((root + e) % 12));

    return {
      name, root, bass: bass === null ? root : bass, slash: bass !== null,
      intervals: uniq, pcs, required: [...required], fifthPc: (root + 7) % 12,
      useFlats: m[2] === 'b' || (bm && bm[2] === 'b'),
    };
  }

  C.isChord = function (tok) {
    if (!tok) return false;
    if (!/^[A-G]/.test(tok)) return false;
    if (!/^[A-G][#b]?(m|min|mi|maj|M|dim|°|º|ø|aug|\+|sus|add|\d|\(|\)|[#b]|\/|7M|Δ|-)*$/.test(tok.replace(/\/[A-G][#b]?$/, ''))) return false;
    return !!C.parseChord(tok);
  };

  C.noteName = (pc, flats) => (flats ? FLATS : SHARPS)[((pc % 12) + 12) % 12];
  C.notePt = (pc) => NOTE_PT[((pc % 12) + 12) % 12];

  // ---------- Transposição ----------
  C.transposeChord = function (name, semis, preferFlats) {
    const m = /^([A-G])([#b]?)(.*)$/.exec(name);
    if (!m) return name;
    const flats = preferFlats === undefined ? m[2] === 'b' : preferFlats;
    let rest = m[3];
    const bm = /\/([A-G])([#b]?)$/.exec(rest);
    let bassStr = '';
    if (bm) {
      bassStr = '/' + C.noteName(pcOf(bm[1], bm[2]) + semis + 12, flats);
      rest = rest.slice(0, bm.index);
    }
    return C.noteName(pcOf(m[1], m[2]) + semis + 12, flats) + rest + bassStr;
  };

  // ---------- Campo harmônico ----------
  const FLAT_KEYS = ['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Dm', 'Gm', 'Cm', 'Fm', 'Bbm', 'Ebm'];
  C.keyChords = function (key) {
    const p = C.parseChord(key);
    if (!p) return [];
    const minor = p.intervals.includes(3);
    const flats = FLAT_KEYS.includes(key) || p.useFlats;
    const n = (i) => C.noteName(p.root + i, flats);
    if (!minor) return [n(0), n(2) + 'm', n(4) + 'm', n(5), n(7), n(9) + 'm', n(11) + '°', n(7) + '7', n(0) + '7M', n(5) + '7M'];
    return [n(0) + 'm', n(2) + 'ø', n(3), n(5) + 'm', n(7) + '7', n(8), n(10), n(7) + 'm', n(0) + 'm7', n(5) + 'm7'];
  };

  // ---------- Digitações conhecidas (violão/guitarra) ----------
  // ordem: E A D G B e  (-1 = abafada)
  const KNOWN = {
    'C': [-1, 3, 2, 0, 1, 0], 'D': [-1, -1, 0, 2, 3, 2], 'E': [0, 2, 2, 1, 0, 0], 'F': [1, 3, 3, 2, 1, 1],
    'G': [3, 2, 0, 0, 0, 3], 'A': [-1, 0, 2, 2, 2, 0], 'B': [-1, 2, 4, 4, 4, 2],
    'Cm': [-1, 3, 5, 5, 4, 3], 'Dm': [-1, -1, 0, 2, 3, 1], 'Em': [0, 2, 2, 0, 0, 0], 'Fm': [1, 3, 3, 1, 1, 1],
    'Gm': [3, 5, 5, 3, 3, 3], 'Am': [-1, 0, 2, 2, 1, 0], 'Bm': [-1, 2, 4, 4, 3, 2],
    'C7': [-1, 3, 2, 3, 1, 0], 'D7': [-1, -1, 0, 2, 1, 2], 'E7': [0, 2, 0, 1, 0, 0], 'G7': [3, 2, 0, 0, 0, 1],
    'A7': [-1, 0, 2, 0, 2, 0], 'B7': [-1, 2, 1, 2, 0, 2], 'F7': [1, 3, 1, 2, 1, 1],
    'Am7': [-1, 0, 2, 0, 1, 0], 'Em7': [0, 2, 0, 0, 0, 0], 'Dm7': [-1, -1, 0, 2, 1, 1], 'Bm7': [-1, 2, 0, 2, 0, 2],
    'C7M': [-1, 3, 2, 0, 0, 0], 'F7M': [-1, -1, 3, 2, 1, 0], 'G7M': [3, -1, 4, 4, 3, -1], 'D7M': [-1, -1, 0, 2, 2, 2],
    'A7M': [-1, 0, 2, 1, 2, 0], 'E7M': [0, 2, 1, 1, 0, 0],
    'Dsus4': [-1, -1, 0, 2, 3, 3], 'Asus4': [-1, 0, 2, 2, 3, 0], 'Esus4': [0, 2, 2, 2, 0, 0],
    'Dsus2': [-1, -1, 0, 2, 3, 0], 'Asus2': [-1, 0, 2, 2, 0, 0],
    'Cadd9': [-1, 3, 2, 0, 3, 0], 'Gadd9': [3, 0, 0, 2, 0, 3], 'Dadd9': [-1, -1, 0, 2, 3, 0], 'Eadd9': [0, 2, 2, 1, 0, 2],
    'Aadd9': [-1, 0, 2, 4, 2, 0],
    'C/E': [0, 3, 2, 0, 1, 0], 'D/F#': [2, -1, 0, 2, 3, 2], 'G/B': [-1, 2, 0, 0, 0, 3], 'C/G': [3, 3, 2, 0, 1, 0],
    'A/C#': [-1, 4, 2, 2, 2, 0], 'Am/G': [3, 0, 2, 2, 1, 0], 'F/C': [-1, 3, 3, 2, 1, 1],
  };
  // chave canônica: raiz + intervalos + baixo, para reconhecer "Am7" == "Am7" e "A4" == "Asus4"
  const canon = (p) => p.root + ':' + [...p.intervals].sort((a, b) => a - b).join(',') + ':' + p.bass;
  const KNOWN_CANON = {};
  Object.keys(KNOWN).forEach((k) => { const p = C.parseChord(k); if (p) KNOWN_CANON[canon(p)] = KNOWN[k]; });

  // ---------- Gerador de digitações ----------
  const vCache = new Map();
  C.stringVoicings = function (chordName, instKey) {
    const key = instKey + '|' + chordName;
    if (vCache.has(key)) return vCache.get(key);
    const inst = C.INSTRUMENTS[instKey];
    const p = C.parseChord(chordName);
    let list = [];
    if (p && inst && inst.kind === 'strings') {
      list = generate(p, inst, true, true);
      if (!list.length) list = generate(p, inst, false, true);
      if (!list.length) list = generate(p, inst, false, false);
      if (inst.tuning.length === 6) {
        const k = KNOWN_CANON[canon(p)];
        if (k) {
          const ks = k.join(',');
          list = [makeVoicing(k)].concat(list.filter((v) => v.frets.join(',') !== ks));
        }
      }
    }
    list = list.slice(0, 8);
    vCache.set(key, list);
    return list;
  };

  function makeVoicing(frets) {
    return { frets: frets.slice(), fingers: assignFingers(frets) };
  }

  function generate(p, inst, strictBass, strictRequired) {
    const tuning = inst.tuning;
    const n = tuning.length;
    const pcs = new Set(p.pcs);
    let required = p.required.slice();
    if (n === 4 && required.length > 4) required = required.filter((x) => x !== p.root);
    const results = [];
    const seen = new Set();

    for (let base = 1; base <= 12; base++) {
      const opts = [];
      for (let s = 0; s < n; s++) {
        const o = [-1];
        if (base <= 4 && pcs.has(tuning[s] % 12)) o.push(0);
        for (let f = base; f <= base + 3; f++) if (pcs.has((tuning[s] + f) % 12)) o.push(f);
        opts.push(o);
      }
      const cur = new Array(n);
      const rec = (s) => {
        if (s === n) { evaluate(cur.slice()); return; }
        for (const f of opts[s]) { cur[s] = f; rec(s + 1); }
      };
      const evaluate = (fr) => {
        const fretted = fr.filter((f) => f > 0);
        if (!fretted.length) return;
        if (Math.min(...fretted) !== base) return;
        const sounding = fr.filter((f) => f >= 0).length;
        if (n === 6 && sounding < 4) return;
        if (n === 4 && sounding < 3) return;
        // abafadas: no grave pode; no meio é penalizado
        let firstSound = fr.findIndex((f) => f >= 0);
        let lastSound = n - 1 - [...fr].reverse().findIndex((f) => f >= 0);
        let internal = 0;
        for (let s = firstSound; s <= lastSound; s++) if (fr[s] < 0) internal++;
        if (internal > 1) return;
        const trebleMutes = n - 1 - lastSound;
        if (n === 6 && trebleMutes > 1) return;
        // baixo
        const notes = fr.map((f, s) => (f >= 0 ? tuning[s] + f : null));
        const sNotes = notes.filter((x) => x !== null);
        if (strictBass && inst.bassLowest) {
          const low = Math.min(...sNotes);
          if (low % 12 !== p.bass) return;
        }
        const present = new Set(sNotes.map((x) => x % 12));
        const req = strictRequired ? required : [p.root];
        for (const r of req) if (!present.has(r)) return;
        if (p.slash && !present.has(p.bass)) return;
        const fingers = fingerCount(fr);
        if (fingers > 4) return;
        const span = Math.max(...fretted) - base;
        const mutes = n - sounding;
        const opens = fr.filter((f) => f === 0).length;
        let score = base * 2.2 + mutes * 1.6 + internal * 8 + trebleMutes * 4 + span * 0.8 + fingers * 0.6 - opens * (base <= 3 ? 0.6 : 0);
        if (!present.has(p.fifthPc) && p.pcs.includes(p.fifthPc)) score += 1;
        if (n === 4 && sounding < 4) score += 5;
        // duplicação da raiz no agudo soa bem
        const key = fr.join(',');
        if (seen.has(key)) return;
        seen.add(key);
        results.push({ frets: fr, score });
      };
      rec(0);
    }
    results.sort((a, b) => a.score - b.score);
    // variedade: evita várias digitações quase iguais na mesma região
    const out = [];
    for (const r of results) {
      const minF = Math.min(...r.frets.filter((f) => f > 0));
      const similar = out.filter((o) => Math.abs(Math.min(...o.frets.filter((f) => f > 0)) - minF) <= 1).length;
      if (similar >= 2) continue;
      out.push(makeVoicing(r.frets));
      if (out.length >= 8) break;
    }
    return out;
  }

  function barreInfo(fr) {
    const fretted = fr.map((f, s) => ({ f, s })).filter((x) => x.f > 0);
    if (fretted.length < 2) return null;
    const minF = Math.min(...fretted.map((x) => x.f));
    const atMin = fretted.filter((x) => x.f === minF);
    if (atMin.length < 2) return null;
    const from = atMin[0].s;
    const to = atMin[atMin.length - 1].s;
    for (let s = from; s <= to; s++) if (fr[s] <= 0) return null; // corda solta/abafada no meio da pestana
    return { fret: minF, from, to };
  }

  function fingerCount(fr) {
    const n = fr.filter((f) => f > 0).length;
    if (n <= 4) return n;
    const b = barreInfo(fr);
    if (b) return 1 + fr.filter((f) => f > b.fret).length;
    return n;
  }

  function displayBarre(fr) {
    if (fr.filter((f) => f > 0).length <= 4) return null;
    return barreInfo(fr);
  }

  function assignFingers(fr) {
    const fingers = fr.map(() => 0);
    const b = displayBarre(fr);
    const items = fr.map((f, s) => ({ f, s })).filter((x) => x.f > 0);
    if (!items.length) return fingers;
    const minF = Math.min(...items.map((x) => x.f));
    let next = 1;
    if (b) {
      for (let s = b.from; s <= b.to; s++) if (fr[s] === b.fret) fingers[s] = 1;
      next = 2;
    }
    const rest = items.filter((x) => fingers[x.s] === 0).sort((a, c) => a.f - c.f || a.s - c.s);
    for (const it of rest) {
      const f = Math.min(4, Math.max(next, it.f - minF + 1));
      fingers[it.s] = f;
      next = Math.min(4, f + 1);
    }
    return fingers;
  }
  C.barreInfo = displayBarre;

  C.makeVoicing = makeVoicing;

  // notas MIDI que soam numa digitação
  C.voicingMidi = function (voicing, instKey) {
    const t = C.INSTRUMENTS[instKey].tuning;
    return voicing.frets.map((f, s) => (f >= 0 ? t[s] + f : null));
  };

  // ---------- Piano ----------
  C.pianoVoicing = function (chordName) {
    const p = C.parseChord(chordName);
    if (!p) return null;
    const ivs = [...p.intervals].sort((a, b) => a - b);
    const rhBase = 55 + ((p.root - 7 + 12) % 12); // raiz entre Sol3 e Fá#4
    const right = ivs.map((i) => rhBase + i);
    const left = 36 + p.bass; // baixo na região de Dó2
    // diagrama: 2 oitavas a partir de Dó
    const diagram = ivs.map((i) => p.root + i);
    return { right, left, diagram, bassPc: p.bass, p };
  };
})(window.Cifra);
