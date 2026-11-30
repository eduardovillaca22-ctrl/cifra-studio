/* =========================================================
   Áudio: síntese de violão/guitarra/ukulele/cavaco (Karplus-
   Strong) e piano (aditiva), batidas com setas e tocador de
   tablatura, com agendamento preciso via Web Audio.
   ========================================================= */
window.Cifra = window.Cifra || {};
(function (C) {
  let ctx = null, master = null, comp = null;
  const bufCache = new Map();

  function ensure() {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 4;
      master = ctx.createGain();
      master.gain.value = 0.8;
      master.connect(comp); comp.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  C.audioCtx = () => ensure();
  C.setVolume = (v) => { ensure(); master.gain.value = v; };

  const TONE = {
    violao:   { decay: 0.9965, bright: 0.35, len: 3.2, body: true, gain: 0.55 },
    guitarra: { decay: 0.9985, bright: 0.75, len: 4.0, body: false, gain: 0.42 },
    ukulele:  { decay: 0.993,  bright: 0.55, len: 1.8, body: true, gain: 0.55 },
    cavaco:   { decay: 0.994,  bright: 0.7,  len: 1.8, body: true, gain: 0.5 },
  };

  function midiFreq(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  function pluckBuffer(midi, inst) {
    const key = inst + ':' + midi;
    if (bufCache.has(key)) return bufCache.get(key);
    const t = TONE[inst] || TONE.violao;
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * t.len);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    const f = midiFreq(midi);
    const N = Math.max(2, Math.round(sr / f));
    // ruído inicial filtrado (mais escuro = nylon)
    const ring = new Float32Array(N);
    let prev = 0;
    for (let i = 0; i < N; i++) {
      const w = Math.random() * 2 - 1;
      prev = prev + t.bright * (w - prev);
      ring[i] = prev;
    }
    // decaimento ajustado pela frequência (graves soam mais)
    const decay = Math.pow(t.decay, Math.max(0.6, f / 220) * 0.9);
    let idx = 0, last = 0;
    for (let i = 0; i < len; i++) {
      const cur = ring[idx];
      const nxt = ring[(idx + 1) % N];
      const v = decay * (0.5 * (cur + nxt));
      ring[idx] = v;
      d[i] = cur;
      idx = (idx + 1) % N;
    }
    // suaviza início e corpo
    for (let i = 0; i < Math.min(len, 64); i++) d[i] *= i / 64;
    if (t.body) { // leve passa-baixa de corpo
      for (let i = 1; i < len; i++) { last = last + 0.6 * (d[i] - last); d[i] = last; }
    }
    bufCache.set(key, buf);
    return buf;
  }

  function pianoBuffer(midi) {
    const key = 'piano:' + midi;
    if (bufCache.has(key)) return bufCache.get(key);
    const sr = ctx.sampleRate;
    const dur = 3.2;
    const len = Math.floor(sr * dur);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    const f = midiFreq(midi);
    const partials = [1, 0.55, 0.32, 0.22, 0.14, 0.09, 0.06, 0.04];
    const B = 0.0004;
    const lowBoost = midi < 50 ? 1.3 : 1;
    for (let k = 0; k < partials.length; k++) {
      const n = k + 1;
      const fk = f * n * Math.sqrt(1 + B * n * n);
      if (fk > sr / 2.2) break;
      const amp = partials[k] * lowBoost;
      const dec = (1.2 + n * 0.9) * (0.7 + f / 600);
      const w = 2 * Math.PI * fk / sr;
      const det = 1 + (Math.random() - 0.5) * 0.0008;
      for (let i = 0; i < len; i++) {
        const tt = i / sr;
        d[i] += amp * Math.exp(-dec * tt) * (Math.sin(w * i) + 0.4 * Math.sin(w * det * i));
      }
    }
    // ataque com "martelo"
    const att = Math.floor(sr * 0.004);
    for (let i = 0; i < len; i++) {
      const a = i < att ? i / att : 1;
      d[i] *= a * 0.22;
    }
    bufCache.set(key, buf);
    return buf;
  }

  // vozes ativas por "corda" para abafar quando outra nota entra
  const voices = new Map();
  function playBuffer(buf, when, gain, voiceKey, dur) {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, when);
    src.connect(g); g.connect(master);
    src.start(when);
    if (dur) { g.gain.setTargetAtTime(0, when + dur, 0.03); src.stop(when + dur + 0.3); }
    if (voiceKey) {
      const old = voices.get(voiceKey);
      if (old && old.when < when) {
        try { old.g.gain.cancelScheduledValues(when); old.g.gain.setTargetAtTime(0, when, 0.025); old.src.stop(when + 0.25); } catch (e) { /* já parou */ }
      }
      voices.set(voiceKey, { src, g, when });
    }
    return src;
  }

  function noiseChuck(when, gain) {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * 0.06);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sr * 0.012));
    const src = ctx.createBufferSource(); src.buffer = buf;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 0.8;
    const g = ctx.createGain(); g.gain.value = gain;
    src.connect(bp); bp.connect(g); g.connect(master);
    src.start(when);
  }

  // ---------- API de alto nível ----------
  // stroke: 'D' (para baixo), 'U' (para cima), 'X' (abafado), 'B' baixo, 'A' acorde, 'BA'
  C.playStroke = function (chordName, instKey, stroke, when, opts = {}) {
    ensure();
    const t = when === undefined ? ctx.currentTime + 0.02 : when;
    const transpose = opts.transpose || 0;
    const vol = opts.volume === undefined ? 1 : opts.volume;
    const inst = C.INSTRUMENTS[instKey];
    if (!inst) return;
    if (inst.kind === 'keys') {
      const pv = C.pianoVoicing(chordName);
      if (!pv) return;
      const dur = opts.dur || 1.5;
      if (stroke === 'B' || stroke === 'BA' || stroke === 'D') playBuffer(pianoBuffer(pv.left + transpose), t, 0.9 * vol, 'pL', dur);
      if (stroke === 'A' || stroke === 'BA' || stroke === 'D') pv.right.forEach((m, i) => playBuffer(pianoBuffer(m + transpose), t + i * 0.004, 0.55 * vol, 'pR' + i, dur));
      if (stroke === 'U') pv.right.forEach((m, i) => playBuffer(pianoBuffer(m + 12 + transpose), t + i * 0.06, 0.35 * vol, 'pR' + i, dur));
      return;
    }
    const vs = C.stringVoicings(chordName, instKey);
    const v = vs[opts.voicingIndex || 0] || vs[0];
    if (!v) return;
    const midi = C.voicingMidi(v, instKey);
    const tone = TONE[instKey] || TONE.violao;
    if (stroke === 'X') {
      noiseChuck(t, 0.5 * vol);
      midi.forEach((m, s) => { if (m !== null) playBuffer(pluckBuffer(m + transpose, instKey), t + s * 0.004, tone.gain * 0.25 * vol, 's' + s, 0.05); });
      return;
    }
    const strings = midi.map((m, s) => ({ m, s })).filter((x) => x.m !== null);
    let order = strings;
    let spread = opts.spread || 0.012;
    let g = tone.gain;
    if (stroke === 'U') { order = strings.slice().reverse().slice(0, Math.max(3, Math.ceil(strings.length * 0.66))); g *= 0.7; spread *= 0.8; }
    if (stroke === 'B') { order = strings.slice(0, 1); g *= 1.1; }
    if (stroke === 'A') { order = strings.slice(1); }
    order.forEach((x, i) => {
      const acc = 1 - i * 0.04;
      playBuffer(pluckBuffer(x.m + transpose, instKey), t + i * spread, g * acc * vol, 's' + x.s);
    });
  };

  C.playChord = function (chordName, instKey, opts = {}) {
    const inst = C.INSTRUMENTS[instKey];
    C.playStroke(chordName, instKey, inst.kind === 'keys' ? 'BA' : 'D', undefined, Object.assign({ spread: 0.03, dur: 2 }, opts));
  };

  C.playNote = function (midi, instKey, when, opts = {}) {
    ensure();
    const t = when === undefined ? ctx.currentTime + 0.02 : when;
    const inst = C.INSTRUMENTS[instKey];
    if (inst.kind === 'keys') playBuffer(pianoBuffer(midi), t, 0.6, opts.voice, opts.dur || 1);
    else playBuffer(pluckBuffer(midi, instKey), t, (TONE[instKey] || TONE.violao).gain, opts.voice, opts.dur);
  };

  function click(when, accent) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = accent ? 1600 : 1000;
    g.gain.setValueAtTime(accent ? 0.35 : 0.2, when);
    g.gain.exponentialRampToValueAtTime(0.001, when + 0.05);
    o.connect(g); g.connect(master);
    o.start(when); o.stop(when + 0.06);
  }

  // ---------- Sequenciador ----------
  // steps: [{ at: segundos relativos, fn(when) , ui(stepInfo) }]
  let seq = null;
  C.isPlaying = () => !!seq;
  C.stop = function () {
    if (seq) { clearInterval(seq.timer); const cb = seq.onStop; seq = null; cb && cb(); }
    voices.forEach((v) => { try { v.g.gain.cancelScheduledValues(ctx.currentTime); v.g.gain.setTargetAtTime(0, ctx.currentTime, 0.05); } catch (e) { /* */ } });
    voices.clear();
  };

  /* Toca a progressão em loop com a batida.
     cfg: { chords:[nomes], instrument, pattern:[...], cellsPerBeat, beatsPerBar, bpm, metronome, transpose, voicingOf(name), onStep(barIdx, cellIdx), onStop } */
  C.playProgression = function (cfg) {
    ensure();
    C.stop();
    const cells = cfg.pattern.length;
    const secPerCell = 60 / cfg.bpm / cfg.cellsPerBeat;
    const chords = cfg.chords.length ? cfg.chords : ['C'];
    const barsPerChord = cfg.barsPerChord || 1;
    let n = 0;
    let nextTime = ctx.currentTime + 0.08;
    const uiQueue = [];
    seq = {
      onStop: cfg.onStop,
      timer: setInterval(() => {
        while (nextTime < ctx.currentTime + 0.15) {
          const cell = n % cells;
          const bar = Math.floor(n / cells);
          const chordIdx = Math.floor(bar / barsPerChord) % chords.length;
          if (!cfg.loop && bar >= chords.length * barsPerChord) { C.stop(); return; }
          const name = chords[chordIdx];
          const st = cfg.pattern[cell];
          if (st && st !== '-') {
            C.playStroke(name, cfg.instrument, st, nextTime, { transpose: cfg.transpose || 0, voicingIndex: cfg.voicingOf ? cfg.voicingOf(name) : 0, dur: secPerCell * 2.5, volume: (cell % cfg.cellsPerBeat === 0) ? 1 : 0.8 });
          }
          if (cfg.metronome && cell % cfg.cellsPerBeat === 0) click(nextTime, cell === 0);
          uiQueue.push({ t: nextTime, chordIdx, cell });
          nextTime += secPerCell;
          n++;
        }
        while (uiQueue.length && uiQueue[0].t <= ctx.currentTime) {
          const u = uiQueue.shift();
          cfg.onStep && cfg.onStep(u.chordIdx, u.cell);
        }
      }, 20),
    };
  };

  /* Toca uma tablatura: cols = [{cells:[...], bar}] ; cada coluna = 1 colcheia */
  C.playTab = function (cfg) {
    ensure();
    C.stop();
    const inst = C.INSTRUMENTS[cfg.instrument];
    const tuning = inst.tuning || C.INSTRUMENTS.violao.tuning;
    const n = tuning.length;
    const cols = cfg.cols.filter((c) => !c.bar);
    const secPerCol = 60 / cfg.bpm / 2;
    let i = 0;
    let nextTime = ctx.currentTime + 0.08;
    const uiQueue = [];
    seq = {
      onStop: cfg.onStop,
      timer: setInterval(() => {
        while (nextTime < ctx.currentTime + 0.15) {
          if (i >= cols.length) {
            if (!uiQueue.length) { C.stop(); return; }
            break;
          }
          const col = cols[i];
          for (let s = 0; s < n; s++) {
            const raw = (col.cells[s] || '').trim();
            const m = /(\d+)/.exec(raw);
            if (!m) { if (/x/i.test(raw)) noiseChuck(nextTime, 0.3); continue; }
            const fret = +m[1];
            // tablatura: linha 0 = corda mais aguda
            const stringIdx = n - 1 - s;
            playBuffer(pluckBuffer(tuning[stringIdx] + fret + (cfg.transpose || 0), cfg.instrument === 'piano' ? 'violao' : cfg.instrument), nextTime, 0.6, 't' + stringIdx);
          }
          uiQueue.push({ t: nextTime, col: col.id });
          nextTime += secPerCol;
          i++;
        }
        while (uiQueue.length && uiQueue[0].t <= ctx.currentTime) {
          const u = uiQueue.shift();
          cfg.onStep && cfg.onStep(u.col);
        }
      }, 20),
    };
  };
})(window.Cifra);
