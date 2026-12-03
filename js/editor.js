/* =========================================================
   Editor da cifra: letra com acordes posicionados por clique,
   carimbo, arrastar e soltar, edição de letra preservando
   acordes e editor de tablatura.
   ========================================================= */
window.Cifra = window.Cifra || {};
(function (C) {
  const E = (C.Editor = {});
  let song = null, H = null, sheetEl = null;
  const editing = new Set();
  const $ = (s) => document.querySelector(s);
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };

  E.mount = function (s, hooks) {
    song = s; H = hooks; sheetEl = $('#sheet');
    editing.clear();
    song.blocks.forEach((b) => { if (b.type === 'lyrics' && isEmptyBlock(b)) editing.add(b.id); });
    render();
  };
  E.render = () => render();
  E.startEditing = (id) => { editing.add(id); render(); setTimeout(() => { const t = sheetEl.querySelector(`[data-id="${id}"] textarea`); t && t.focus(); }, 0); };

  const isEmptyBlock = (b) => b.lines.every((l) => !l.text.trim() && !l.chords.length);
  const findBlock = (id) => song.blocks.find((b) => b.id === id);

  function render() {
    closePopover();
    sheetEl.innerHTML = '';
    song.blocks.forEach((b, i) => sheetEl.appendChild(b.type === 'tab' ? renderTab(b, i) : renderLyrics(b, i)));
    E.fixAllOverlaps();
  }

  // ---------------------------------------------------------
  // Blocos de letra
  // ---------------------------------------------------------
  function blockHead(b, i, extraBtns) {
    const head = el('div', 'block-head');
    const label = el('input', 'block-label');
    label.value = b.label || '';
    label.placeholder = b.type === 'tab' ? 'Nome (ex: Solo, Dedilhado da intro)' : 'Nome da seção (Intro, Refrão…)';
    label.spellcheck = false;
    const rl = el('div', 'read-label', b.label ? '[' + b.label + ']' : '');
    label.oninput = () => { b.label = label.value; rl.textContent = b.label ? '[' + b.label + ']' : ''; H.change('label'); };
    head.appendChild(label);
    head.appendChild(rl);
    const acts = el('div', 'block-acts');
    extraBtns.forEach((x) => acts.appendChild(x));
    const mk = (t, title, fn) => { const bt = el('button', ''); bt.innerHTML = t; bt.title = title; bt.onclick = fn; return bt; };
    acts.appendChild(mk('↑', 'Subir', () => moveBlock(i, -1)));
    acts.appendChild(mk('↓', 'Descer', () => moveBlock(i, 1)));
    acts.appendChild(mk(C.icon('copy'), 'Duplicar seção', () => dupBlock(i)));
    acts.appendChild(mk(C.icon('trash'), 'Excluir seção', () => delBlock(i)));
    head.appendChild(acts);
    return head;
  }

  function renderLyrics(b, i) {
    const wrap = el('div', 'block');
    wrap.dataset.id = b.id;
    const isEditing = editing.has(b.id);
    const btns = [];
    if (isEditing) {
      const done = el('button', 'primary', '✓ Concluir letra');
      done.onclick = () => applyEdit(b, wrap.querySelector('textarea').value);
      btns.push(done);
    } else {
      const ed = el('button', ''); ed.innerHTML = C.icon('pencil') + ' Editar letra';
      ed.onclick = () => E.startEditing(b.id);
      btns.push(ed);
    }
    wrap.appendChild(blockHead(b, i, btns));
    if (isEditing) {
      wrap.classList.add('editing');
      const ta = el('textarea', 'lyrics-edit');
      ta.value = b.lines.map((l) => l.text).join('\n');
      ta.placeholder = 'Cole ou digite a letra aqui…\n\nDica: se colar uma cifra pronta (acordes numa linha e letra embaixo), eu converto os acordes automaticamente.';
      ta.spellcheck = false;
      ta.rows = Math.max(8, b.lines.length + 2);
      ta.onkeydown = (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) applyEdit(b, ta.value); };
      wrap.appendChild(ta);
      wrap.appendChild(el('div', 'edit-hint', 'Os acordes já colocados são mantidos nas mesmas palavras. Ctrl+Enter para concluir.'));
    } else {
      const lines = el('div', 'lines');
      b.lines.forEach((ln, li) => lines.appendChild(renderLine(ln, b.id, li)));
      wrap.appendChild(lines);
    }
    return wrap;
  }

  function renderLine(ln, bid, li) {
    const div = el('div', 'line');
    div.dataset.b = bid; div.dataset.l = li;
    const text = ln.text;
    if (!text.trim()) div.classList.add('empty-line');
    const at = new Map(ln.chords.map((c) => [c.pos, c.name]));
    const maxPos = ln.chords.reduce((m, c) => Math.max(m, c.pos), -1);
    const pad = text.trim() ? 8 : 40;
    const total = Math.max(text.length, maxPos + 1) + pad;
    let txEl = null, prevType = null, hasTok = false;
    for (let i = 0; i < total; i++) {
      const isPad = i >= text.length;
      const chr = isPad ? ' ' : text[i];
      const type = chr === ' ' ? 's' : 'w';
      if (!hasTok || at.has(i) || type !== prevType || isPad) {
        const tok = el('span', isPad && i > maxPos ? 'tok tail' : 'tok');
        const cd = el('span', 'cd');
        if (at.has(i)) { cd.textContent = at.get(i); cd.dataset.p = i; }
        tok.appendChild(cd);
        txEl = el('span', 'tx');
        tok.appendChild(txEl);
        div.appendChild(tok);
        hasTok = true;
      }
      const ch = el('span', isPad ? 'ch pad' : 'ch', isPad ? ' ' : chr);
      ch.dataset.p = i;
      txEl.appendChild(ch);
      prevType = type;
    }
    return div;
  }

  function rerenderLine(bid, li) {
    const b = findBlock(bid);
    const old = sheetEl.querySelector(`.line[data-b="${bid}"][data-l="${li}"]`);
    if (!b || !old) return render();
    const nl = renderLine(b.lines[li], bid, li);
    old.replaceWith(nl);
    fixOverlaps(nl);
  }

  // acordes ficam por cima do texto sem abrir buracos na palavra;
  // só empurra quando dois acordes se encostam
  function fixOverlaps(line) {
    const toks = [...line.querySelectorAll('.tok')];
    toks.forEach((t) => (t.style.marginLeft = ''));
    let prev = null;
    toks.forEach((t) => {
      const cd = t.firstChild;
      if (!cd.textContent) return;
      if (prev) {
        const a = prev.getBoundingClientRect(), b = cd.getBoundingClientRect();
        if (Math.abs(a.top - b.top) < 4 && a.right + 4 > b.left) t.style.marginLeft = (a.right + 4 - b.left) + 'px';
      }
      prev = cd;
    });
  }
  E.fixAllOverlaps = () => sheetEl && sheetEl.querySelectorAll('.line').forEach(fixOverlaps);

  // ---------- operações de acorde ----------
  function setChord(bid, li, pos, name, silent) {
    const ln = findBlock(bid).lines[li];
    ln.chords = ln.chords.filter((c) => c.pos !== pos);
    if (name) ln.chords.push({ pos, name });
    ln.chords.sort((a, b) => a.pos - b.pos);
    rerenderLine(bid, li);
    if (!silent) H.change('chords');
  }
  function chordAt(bid, li, pos) {
    const c = findBlock(bid).lines[li].chords.find((x) => x.pos === pos);
    return c ? c.name : '';
  }

  function snapPos(bid, li, pos) {
    if (!H.snap()) return pos;
    const t = findBlock(bid).lines[li].text;
    if (pos >= t.length || t[pos] === ' ') return pos;
    while (pos > 0 && t[pos - 1] !== ' ') pos--;
    return pos;
  }

  // ---------- eventos do texto ----------
  let drag = null;
  const ghost = () => $('#ghost');

  function lineOf(node) { const l = node.closest('.line'); return l ? { bid: l.dataset.b, li: +l.dataset.l, el: l } : null; }

  E.bind = function () {
    sheetEl = $('#sheet');
    const reading = () => document.body.classList.contains('reading');
    sheetEl.addEventListener('pointerdown', (e) => {
      if (reading()) return;
      const cd = e.target.closest('.cd');
      if (cd && cd.textContent) {
        const L = lineOf(cd);
        drag = { bid: L.bid, li: L.li, pos: +cd.dataset.p, name: cd.textContent, x: e.clientX, y: e.clientY, active: false, cd };
        e.preventDefault();
      }
    });
    window.addEventListener('pointermove', (e) => {
      if (drag) {
        if (!drag.active && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 5) {
          drag.active = true;
          drag.cd.parentElement.classList.add('dragging');
          closePopover();
        }
        if (drag.active) {
          const g = ghost();
          g.textContent = drag.name; g.classList.remove('hidden');
          g.style.left = e.clientX + 'px'; g.style.top = e.clientY - 6 + 'px';
          sheetEl.querySelectorAll('.ch.target').forEach((x) => x.classList.remove('target'));
          const t = document.elementFromPoint(e.clientX, e.clientY);
          const ch = t && t.closest && t.closest('.ch');
          if (ch) ch.classList.add('target');
        }
        return;
      }
      // pré-visualização do carimbo
      const stamp = H.getStamp();
      const ch = e.target.closest && e.target.closest('#sheet .ch');
      const g = ghost();
      if (stamp && ch) {
        const r = ch.getBoundingClientRect();
        g.textContent = stamp; g.classList.remove('hidden');
        g.style.left = r.left + 'px'; g.style.top = r.top - 2 + 'px';
      } else if (!drag) g.classList.add('hidden');
    });
    window.addEventListener('pointerup', (e) => {
      if (!drag) return;
      const d = drag; drag = null;
      ghost().classList.add('hidden');
      sheetEl.querySelectorAll('.ch.target').forEach((x) => x.classList.remove('target'));
      if (d.active) {
        d.cd.parentElement && d.cd.parentElement.classList.remove('dragging');
        const t = document.elementFromPoint(e.clientX, e.clientY);
        const ch = t && t.closest && t.closest('#sheet .ch');
        if (ch) {
          const L = lineOf(ch);
          const pos = +ch.dataset.p;
          if (L.bid === d.bid && L.li === d.li && pos === d.pos) return;
          setChord(d.bid, d.li, d.pos, '', true);
          setChord(L.bid, L.li, pos, d.name);
        }
        return;
      }
      // clique simples num acorde
      const stamp = H.getStamp();
      if (stamp) { setChord(d.bid, d.li, d.pos, stamp); return; }
      E.openPopover(d.bid, d.li, d.pos);
    });
    sheetEl.addEventListener('click', (e) => {
      if (reading()) return;
      const ch = e.target.closest('.ch');
      if (!ch) return;
      const L = lineOf(ch);
      if (!L) return;
      let pos = snapPos(L.bid, L.li, +ch.dataset.p);
      const stamp = H.getStamp();
      if (stamp) { setChord(L.bid, L.li, pos, stamp); return; }
      E.openPopover(L.bid, L.li, pos);
    });
    sheetEl.addEventListener('contextmenu', (e) => {
      if (reading()) return;
      const cd = e.target.closest('.cd');
      if (cd && cd.textContent) { e.preventDefault(); const L = lineOf(cd); setChord(L.bid, L.li, +cd.dataset.p, ''); H.toast('Acorde removido'); }
    });
    sheetEl.addEventListener('mouseleave', () => { if (!drag) ghost().classList.add('hidden'); });
    bindPopover();
  };

  // ---------------------------------------------------------
  // Popover para digitar o acorde
  // ---------------------------------------------------------
  let pop = null; // { bid, li, pos }
  const popEl = () => $('#popover');

  E.openPopover = function (bid, li, pos) {
    pop = { bid, li, pos };
    const p = popEl();
    const input = $('#popInput');
    const cur = chordAt(bid, li, pos);
    input.value = cur;
    $('#popDel').style.display = cur ? '' : 'none';
    // sugestões
    const sugs = $('#popSugs');
    sugs.innerHTML = '';
    const list = [...new Set([...H.songChords(), ...H.keyChords()])].slice(0, 18);
    list.forEach((n) => {
      const c = el('button', 'chip', n);
      c.onmousedown = (e) => { e.preventDefault(); input.value = n; commit('close'); };
      sugs.appendChild(c);
    });
    updatePreview();
    p.classList.remove('hidden');
    positionPopover();
    markTarget();
    setTimeout(() => { input.focus(); input.select(); }, 0);
  };

  function markTarget() {
    sheetEl.querySelectorAll('.ch.target').forEach((x) => x.classList.remove('target'));
    if (!pop) return;
    const ch = sheetEl.querySelector(`.line[data-b="${pop.bid}"][data-l="${pop.li}"] .ch[data-p="${pop.pos}"]`);
    if (ch) { ch.classList.add('target'); ch.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  }

  function positionPopover() {
    if (!pop) return;
    const ch = sheetEl.querySelector(`.line[data-b="${pop.bid}"][data-l="${pop.li}"] .ch[data-p="${pop.pos}"]`);
    if (!ch) return;
    const r = ch.getBoundingClientRect();
    const p = popEl();
    const pw = p.offsetWidth, ph = p.offsetHeight;
    let left = Math.min(window.innerWidth - pw - 8, Math.max(8, r.left - 20));
    let top = r.bottom + 8;
    if (top + ph > window.innerHeight - 8) top = Math.max(8, r.top - ph - 34);
    p.style.left = left + 'px'; p.style.top = top + 'px';
  }

  function updatePreview() {
    const v = $('#popInput').value.trim();
    const pv = $('#popPreview');
    if (!v) { pv.innerHTML = ''; return; }
    if (!C.parseChord(v)) { pv.innerHTML = '<div class="bad">Acorde não reconhecido (ex: G, Am7, F#m7(11), D/F#)</div>'; return; }
    pv.innerHTML = H.diagramFor(v, 84);
  }

  function closePopover() {
    pop = null;
    const p = popEl();
    if (p) p.classList.add('hidden');
    if (sheetEl) sheetEl.querySelectorAll('.ch.target').forEach((x) => x.classList.remove('target'));
  }
  E.closePopover = closePopover;

  function normalizeChord(s) {
    s = s.trim().replace(/\s+/g, '');
    if (!s) return '';
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function commit(mode, back) {
    if (!pop) return;
    const name = normalizeChord($('#popInput').value);
    if (name && !C.parseChord(name)) { H.toast('Acorde não reconhecido'); return; }
    const { bid, li, pos } = pop;
    setChord(bid, li, pos, name);
    if (name) H.playChord(name, true);
    if (mode === 'next') {
      const nxt = back ? prevWord(bid, li, pos) : nextWord(bid, li, pos);
      if (nxt) return E.openPopover(nxt.bid, nxt.li, nxt.pos);
    }
    closePopover();
  }

  function lyricLines() {
    const arr = [];
    song.blocks.forEach((b) => { if (b.type === 'lyrics' && !editing.has(b.id)) b.lines.forEach((l, li) => arr.push({ bid: b.id, li, text: l.text })); });
    return arr;
  }
  function wordStarts(t) { const r = []; for (let i = 0; i < t.length; i++) if (t[i] !== ' ' && (i === 0 || t[i - 1] === ' ')) r.push(i); return r; }
  function nextWord(bid, li, pos) {
    const all = lyricLines();
    let idx = all.findIndex((x) => x.bid === bid && x.li === li);
    const ws = wordStarts(all[idx].text).filter((p) => p > pos);
    if (ws.length) return { bid, li, pos: ws[0] };
    for (idx++; idx < all.length; idx++) {
      const w = wordStarts(all[idx].text);
      if (w.length) return { bid: all[idx].bid, li: all[idx].li, pos: w[0] };
    }
    return null;
  }
  function prevWord(bid, li, pos) {
    const all = lyricLines();
    let idx = all.findIndex((x) => x.bid === bid && x.li === li);
    const ws = wordStarts(all[idx].text).filter((p) => p < pos);
    if (ws.length) return { bid, li, pos: ws[ws.length - 1] };
    for (idx--; idx >= 0; idx--) {
      const w = wordStarts(all[idx].text);
      if (w.length) return { bid: all[idx].bid, li: all[idx].li, pos: w[w.length - 1] };
    }
    return null;
  }

  function nudge(dir) {
    if (!pop) return;
    const { bid, li, pos } = pop;
    const np = Math.max(0, pos + dir);
    const name = chordAt(bid, li, pos) || normalizeChord($('#popInput').value);
    if (!name) { pop.pos = np; markTarget(); positionPopover(); return; }
    setChord(bid, li, pos, '', true);
    setChord(bid, li, np, name);
    E.openPopover(bid, li, np);
  }

  function bindPopover() {
    const input = $('#popInput');
    input.addEventListener('input', updatePreview);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); commit('close'); }
      else if (e.key === 'Tab') { e.preventDefault(); commit('next', e.shiftKey); }
      else if (e.key === 'Escape') { e.preventDefault(); closePopover(); }
      else if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); nudge(-1); }
      else if (e.altKey && e.key === 'ArrowRight') { e.preventDefault(); nudge(1); }
    });
    $('#popOk').onclick = () => commit('close');
    $('#popDel').onclick = () => { if (!pop) return; setChord(pop.bid, pop.li, pop.pos, ''); closePopover(); };
    $('#popLeft').onclick = () => nudge(-1);
    $('#popRight').onclick = () => nudge(1);
    document.addEventListener('pointerdown', (e) => {
      if (!pop) return;
      if (e.target.closest('#popover') || e.target.closest('#sheet .ch') || e.target.closest('#sheet .cd')) return;
      closePopover();
    });
    let rT = null;
    window.addEventListener('resize', () => { positionPopover(); clearTimeout(rT); rT = setTimeout(E.fixAllOverlaps, 120); });
    $('#main').addEventListener('scroll', positionPopover);
  }

  // ---------------------------------------------------------
  // Edição da letra mantendo acordes + importação de cifra em texto
  // ---------------------------------------------------------
  const EXTRA_TOK = /^(\||\|\||-+|\/|%|\.+|x\d+|\d+x|\(\d*x\d*\)|\(|\))$/i;
  function isChordLine(line) {
    const toks = line.trim().split(/\s+/).filter(Boolean);
    if (!toks.length) return false;
    let chords = 0;
    for (const t of toks) {
      const clean = t.replace(/^\(|\)$/g, '');
      if (C.isChord(t) || C.isChord(clean)) chords++;
      else if (!EXTRA_TOK.test(t)) return false;
    }
    return chords > 0;
  }
  function chordsFromLine(line) {
    const out = [];
    const re = /\S+/g; let m;
    while ((m = re.exec(line))) {
      const t = m[0];
      const clean = t.replace(/^\(|\)$/g, '');
      const name = C.isChord(t) ? t : C.isChord(clean) ? clean : null;
      if (name) out.push({ pos: m.index + (name === clean && t.startsWith('(') ? 1 : 0), name });
    }
    return out;
  }
  E.isChordLine = isChordLine;

  // converte texto (com ou sem linhas de acordes) em linhas estruturadas
  E.parseText = function (raw) {
    const rows = raw.replace(/\r/g, '').replace(/\t/g, '    ').split('\n');
    const out = [];
    let imported = 0;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i].replace(/\s+$/, '');
      if (isChordLine(r)) {
        const chords = chordsFromLine(r);
        const next = rows[i + 1];
        imported++;
        if (next !== undefined && next.trim() && !isChordLine(next)) {
          out.push({ text: next.replace(/\s+$/, ''), chords, imported: true });
          i++;
        } else out.push({ text: '', chords, imported: true });
      } else out.push({ text: r, chords: null });
    }
    return { lines: out, imported };
  };

  function applyEdit(b, raw) {
    const parsed = E.parseText(raw);
    const old = b.lines;
    const neu = parsed.lines;
    // LCS por linha (texto igual) para preservar acordes
    const A = old.map((l) => l.text), B = neu.map((l) => l.text);
    const n = A.length, m = B.length;
    const dp = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = A[i] === B[j] && neu[j].chords === null ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    const pairs = [];
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (A[i] === B[j] && neu[j].chords === null) { pairs.push([i, j]); i++; j++; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++;
    }
    const result = neu.map((l) => ({ text: l.text, chords: l.chords ? l.chords : null }));
    pairs.forEach(([oi, nj]) => { result[nj].chords = old[oi].chords.map((c) => ({ ...c })); });
    // linhas alteradas entre pares: tenta transferir acordes ajustando posição
    const anchors = [[-1, -1], ...pairs, [n, m]];
    for (let k = 0; k < anchors.length - 1; k++) {
      const [oa, na] = anchors[k], [ob, nb] = anchors[k + 1];
      const oldGap = []; for (let x = oa + 1; x < ob; x++) oldGap.push(x);
      const newGap = []; for (let y = na + 1; y < nb; y++) if (result[y].chords === null) newGap.push(y);
      const len = Math.min(oldGap.length, newGap.length);
      for (let t = 0; t < len; t++) result[newGap[t]].chords = shiftChords(old[oldGap[t]], result[newGap[t]].text);
    }
    result.forEach((r) => { if (!r.chords) r.chords = []; });
    while (result.length > 1 && !result[result.length - 1].text.trim() && !result[result.length - 1].chords.length) result.pop();
    b.lines = result.length ? result : [{ text: '', chords: [] }];
    editing.delete(b.id);
    render();
    H.change('lyrics');
    if (parsed.imported) H.toast(`${parsed.imported} linha(s) de acordes convertida(s) automaticamente ✓`);
  }

  function shiftChords(oldLine, newText) {
    const a = oldLine.text, b = newText;
    let p = 0; while (p < a.length && p < b.length && a[p] === b[p]) p++;
    let q = 0; while (q < a.length - p && q < b.length - p && a[a.length - 1 - q] === b[b.length - 1 - q]) q++;
    const delta = b.length - a.length;
    const used = new Set();
    return oldLine.chords.map((c) => {
      let pos = c.pos;
      if (pos >= a.length - q && pos >= p) pos += delta;
      else if (pos >= p) pos = Math.min(pos, Math.max(p, b.length - q - 1));
      pos = Math.max(0, pos);
      while (used.has(pos)) pos++;
      used.add(pos);
      return { pos, name: c.name };
    });
  }

  // ---------------------------------------------------------
  // Operações de bloco
  // ---------------------------------------------------------
  function moveBlock(i, d) {
    const j = i + d;
    if (j < 0 || j >= song.blocks.length) return;
    const [b] = song.blocks.splice(i, 1);
    song.blocks.splice(j, 0, b);
    render(); H.change('blocks');
  }
  function dupBlock(i) {
    const copy = JSON.parse(JSON.stringify(song.blocks[i]));
    copy.id = C.uid();
    if (copy.cols) copy.cols.forEach((c) => (c.id = C.uid()));
    song.blocks.splice(i + 1, 0, copy);
    render(); H.change('blocks');
  }
  async function delBlock(i) {
    const b = song.blocks[i];
    const hasContent = b.type === 'tab' ? b.cols.some((c) => c.cells.some((x) => x)) : !isEmptyBlock(b);
    if (hasContent && !(await H.confirm('Excluir esta seção?', 'Esta ação não pode ser desfeita.'))) return;
    song.blocks.splice(i, 1);
    if (!song.blocks.length) song.blocks.push({ id: C.uid(), type: 'lyrics', label: '', lines: [{ text: '', chords: [] }] });
    render(); H.change('blocks');
  }
  E.addLyricsBlock = function () {
    const b = { id: C.uid(), type: 'lyrics', label: '', lines: [{ text: '', chords: [] }] };
    song.blocks.push(b);
    editing.add(b.id);
    render(); H.change('blocks');
    setTimeout(() => { const t = sheetEl.querySelector(`[data-id="${b.id}"] textarea`); if (t) { t.focus(); t.scrollIntoView({ block: 'center', behavior: 'smooth' }); } }, 0);
  };
  E.addTabBlock = function () {
    const inst = C.INSTRUMENTS[song.instrument];
    const n = inst.tuning ? inst.tuning.length : 6;
    const b = { id: C.uid(), type: 'tab', label: '', strings: n, cols: [] };
    for (let k = 0; k < 16; k++) { b.cols.push(newCol(n)); if (k % 8 === 7 && k < 15) b.cols.push({ id: C.uid(), bar: true, cells: new Array(n).fill('') }); }
    song.blocks.push(b);
    render(); H.change('blocks');
    setTimeout(() => { const t = sheetEl.querySelector(`[data-id="${b.id}"] input.tcell`); if (t) { t.focus(); t.scrollIntoView({ block: 'center', behavior: 'smooth' }); } }, 0);
  };
  const newCol = (n) => ({ id: C.uid(), cells: new Array(n).fill('') });

  // ---------------------------------------------------------
  // Tablatura
  // ---------------------------------------------------------
  let tabSel = null; // { bid, ci }
  function tabLabels(n) {
    const inst = C.INSTRUMENTS[song.instrument];
    const labels = inst.labels && inst.labels.length === n ? inst.labels : n === 6 ? C.INSTRUMENTS.violao.labels : n === 4 ? C.INSTRUMENTS.ukulele.labels : new Array(n).fill('');
    return labels.slice().reverse();
  }

  function renderTab(b, i) {
    const wrap = el('div', 'block tab-block');
    wrap.dataset.id = b.id;
    const play = el('button', '', '▶ Tocar');
    play.onclick = () => H.playTab(b, play);
    wrap.appendChild(blockHead(b, i, [play]));
    const sc = el('div', 'tab-wrap');
    const grid = el('div', 'tabgrid');
    const n = b.strings;
    const labels = el('div', 'tab-labels');
    tabLabels(n).forEach((l) => labels.appendChild(el('div', '', l)));
    grid.appendChild(labels);
    b.cols.forEach((col, ci) => grid.appendChild(renderTabCol(b, col, ci)));
    grid.appendChild(el('div', 'tab-end'));
    grid.lastChild.style.height = n * 24 + 'px';
    sc.appendChild(grid);
    wrap.appendChild(sc);

    const tools = el('div', 'tab-tools');
    const mk = (t, title, fn) => { const bt = el('button', 'btn small', t); bt.title = title; bt.onclick = fn; return bt; };
    tools.appendChild(mk('＋ 8 tempos', 'Adicionar 8 colunas no fim', () => { b.cols.push({ id: C.uid(), bar: true, cells: new Array(n).fill('') }); for (let k = 0; k < 8; k++) b.cols.push(newCol(n)); rerenderBlock(b); H.change('tab'); }));
    tools.appendChild(mk('Inserir coluna', 'Insere uma coluna antes da selecionada', () => { const ci = selIndex(b); b.cols.splice(ci < 0 ? b.cols.length : ci, 0, newCol(n)); rerenderBlock(b, ci); H.change('tab'); }));
    tools.appendChild(mk('Apagar coluna', 'Apaga a coluna selecionada', () => { const ci = selIndex(b); if (ci < 0) return H.toast('Clique numa coluna primeiro'); b.cols.splice(ci, 1); rerenderBlock(b, Math.min(ci, b.cols.length - 1)); H.change('tab'); }));
    tools.appendChild(mk('| Compasso', 'Insere barra de compasso antes da coluna selecionada', () => { const ci = selIndex(b); b.cols.splice(ci < 0 ? b.cols.length : ci, 0, { id: C.uid(), bar: true, cells: new Array(n).fill('') }); rerenderBlock(b); H.change('tab'); }));
    tools.appendChild(mk('Limpar', 'Apaga todas as notas', async () => { if (await H.confirm('Limpar tablatura?', 'Todas as notas serão apagadas.')) { b.cols.forEach((c) => c.cells = c.cells.map(() => '')); rerenderBlock(b); H.change('tab'); } }));
    tools.appendChild(el('span', 'hint', 'Digite o número da casa · h (ligado) p (puxado) / \\ (slide) b (bend) ~ (vibrato) x (abafado) · setas para navegar'));
    wrap.appendChild(tools);
    return wrap;
  }

  function selIndex(b) { return tabSel && tabSel.bid === b.id ? b.cols.findIndex((c) => c.id === tabSel.cid) : -1; }

  function renderTabCol(b, col, ci) {
    const c = el('div', 'tcol' + (col.bar ? ' bar' : ''));
    c.dataset.cid = col.id;
    if (col.bar) {
      for (let s = 0; s < b.strings; s++) c.appendChild(el('div'));
      c.title = 'Barra de compasso (clique para remover)';
      c.style.cursor = 'pointer';
      c.onclick = () => { b.cols = b.cols.filter((x) => x !== col); rerenderBlock(b); H.change('tab'); };
      return c;
    }
    for (let s = 0; s < b.strings; s++) {
      const inp = el('input', 'tcell');
      inp.value = col.cells[s] || '';
      inp.placeholder = ' ';
      inp.maxLength = 6;
      inp.dataset.s = s;
      fitCell(inp);
      inp.addEventListener('focus', () => {
        tabSel = { bid: b.id, cid: col.id };
        sheetEl.querySelectorAll('.tcol.sel').forEach((x) => x.classList.remove('sel'));
        c.classList.add('sel');
      });
      inp.addEventListener('input', () => {
        inp.value = inp.value.replace(/[^0-9hpbrx~\/\\()^.]/gi, '');
        col.cells[s] = inp.value;
        fitCell(inp);
        H.change('tab');
        if (/^\d$/.test(inp.value) && C.audioCtx) H.previewTabNote(b, s, +inp.value);
        if (/^\d\d$/.test(inp.value)) H.previewTabNote(b, s, +inp.value);
      });
      inp.addEventListener('keydown', (e) => tabKey(e, b, col, s));
      c.appendChild(inp);
    }
    return c;
  }
  function fitCell(inp) { inp.style.width = Math.max(30, inp.value.length * 9 + 12) + 'px'; }

  function focusCell(b, ci, s) {
    const col = b.cols[ci];
    if (!col) return;
    const inp = sheetEl.querySelector(`[data-id="${b.id}"] .tcol[data-cid="${col.id}"] input[data-s="${s}"]`);
    if (inp) { inp.focus(); inp.select(); }
  }
  function tabKey(e, b, col, s) {
    const ci = b.cols.indexOf(col);
    const move = (dir) => {
      let k = ci + dir;
      while (b.cols[k] && b.cols[k].bar) k += dir;
      if (k >= b.cols.length && dir > 0) { b.cols.push(newCol(b.strings)); rerenderBlock(b); H.change('tab'); }
      if (k >= 0) focusCell(b, k, s);
    };
    const inp = e.target;
    if (e.key === 'ArrowRight' && inp.selectionStart === inp.value.length) { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowLeft' && inp.selectionStart === 0) { e.preventDefault(); move(-1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (s > 0) focusCell(b, ci, s - 1); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); if (s < b.strings - 1) focusCell(b, ci, s + 1); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); move(1); }
    else if (e.key === 'Backspace' && !inp.value) { e.preventDefault(); move(-1); }
  }
  function rerenderBlock(b, focusCi) {
    const old = sheetEl.querySelector(`.block[data-id="${b.id}"]`);
    const i = song.blocks.indexOf(b);
    const nw = renderTab(b, i);
    old.replaceWith(nw);
    if (focusCi !== undefined && focusCi >= 0) focusCell(b, focusCi, 0);
  }
  E.highlightTabCol = function (bid, cid) {
    sheetEl.querySelectorAll('.tcol.now').forEach((x) => x.classList.remove('now'));
    if (!cid) return;
    const c = sheetEl.querySelector(`[data-id="${bid}"] .tcol[data-cid="${cid}"]`);
    if (c) { c.classList.add('now'); c.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  };
})(window.Cifra);
