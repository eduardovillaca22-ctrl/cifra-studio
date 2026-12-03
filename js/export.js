/* Exportação: PDF (impressão), Word, texto, ChordPro e JSON; importação de texto/ChordPro */
window.Cifra = window.Cifra || {};
(function (C) {
  const X = (C.Export = {});
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const STROKE_TXT = { D: '↓', U: '↑', X: 'x', B: 'B', A: 'A', BA: '↓', '-': '·' };

  // ---------- texto clássico (acordes em cima, com espaços) ----------
  function chordLineText(chords) {
    let out = '';
    chords.slice().sort((a, b) => a.pos - b.pos).forEach((c) => {
      const at = Math.max(c.pos, out.length ? out.length + 1 : 0);
      out = out.padEnd(at, ' ') + c.name;
    });
    return out;
  }
  function tabText(b, labels) {
    const rows = labels.map((l) => l.padEnd(2, ' ') + '|');
    b.cols.forEach((col) => {
      if (col.bar) { rows.forEach((_, s) => (rows[s] += '|')); return; }
      const w = Math.max(1, ...col.cells.map((x) => (x || '').length));
      rows.forEach((_, s) => (rows[s] += (col.cells[s] || '').padEnd(w, '-') + '-'));
    });
    return rows.map((r) => r + '|').join('\n');
  }
  function labelsFor(song, n) {
    const inst = C.INSTRUMENTS[song.instrument];
    const l = inst.labels && inst.labels.length === n ? inst.labels : n === 6 ? C.INSTRUMENTS.violao.labels : C.INSTRUMENTS.ukulele.labels;
    return l.slice().reverse();
  }
  function rhythmText(song) {
    const r = song.rhythm;
    return r.pattern.map((s) => STROKE_TXT[s] || s).join(' ');
  }
  function metaLines(song) {
    const parts = [];
    if (song.key) parts.push('Tom: ' + song.key);
    if (song.capo) parts.push('Capotraste na ' + song.capo + 'ª casa');
    parts.push(song.bpm + ' BPM');
    parts.push('Instrumento: ' + C.INSTRUMENTS[song.instrument].name);
    return parts;
  }

  X.toText = function (song) {
    const out = [];
    out.push(song.title || 'Sem título');
    if (song.artist) out.push(song.artist);
    out.push('');
    out.push(metaLines(song).join('  |  '));
    out.push('Ritmo: ' + rhythmText(song));
    out.push('');
    song.blocks.forEach((b) => {
      if (b.label) out.push('[' + b.label + ']');
      if (b.type === 'tab') { out.push(tabText(b, labelsFor(song, b.strings))); out.push(''); return; }
      b.lines.forEach((l) => {
        if (l.chords.length) out.push(chordLineText(l.chords));
        if (l.text || !l.chords.length) out.push(l.text);
      });
      out.push('');
    });
    return out.join('\n').replace(/\n{3,}/g, '\n\n');
  };

  X.toChordPro = function (song) {
    const out = [`{title: ${song.title}}`];
    if (song.artist) out.push(`{artist: ${song.artist}}`);
    if (song.key) out.push(`{key: ${song.key}}`);
    if (song.capo) out.push(`{capo: ${song.capo}}`);
    out.push(`{tempo: ${song.bpm}}`);
    Object.entries(song.shapes || {}).forEach(([n, fr]) => out.push(`{define: ${n} base-fret 1 frets ${fr.map((f) => (f < 0 ? 'x' : f)).join(' ')}}`));
    out.push('');
    song.blocks.forEach((b) => {
      if (b.type === 'tab') {
        out.push('{start_of_tab' + (b.label ? ': ' + b.label : '') + '}');
        out.push(tabText(b, labelsFor(song, b.strings)));
        out.push('{end_of_tab}', '');
        return;
      }
      if (b.label) out.push(`{comment: ${b.label}}`);
      b.lines.forEach((l) => {
        let t = l.text;
        const maxPos = l.chords.reduce((m, c) => Math.max(m, c.pos), -1);
        t = t.padEnd(maxPos + 1, ' ');
        let s = '';
        for (let i = 0; i < t.length; i++) {
          l.chords.filter((c) => c.pos === i).forEach((c) => (s += `[${c.name}]`));
          s += t[i];
        }
        out.push(s.replace(/\s+$/, ''));
      });
      out.push('');
    });
    return out.join('\n');
  };

  // ---------- leitura de ChordPro ----------
  X.fromChordPro = function (text) {
    const song = { title: 'Importada', artist: '', key: '', blocks: [], shapes: {} };
    let cur = null, tab = null;
    const pushLyrics = () => { if (!cur) { cur = { id: C.uid(), type: 'lyrics', label: '', lines: [] }; song.blocks.push(cur); } return cur; };
    text.replace(/\r/g, '').split('\n').forEach((line) => {
      const d = /^\{\s*([a-z_]+)\s*(?::\s*(.*?))?\s*\}$/i.exec(line.trim());
      if (tab && !(d && /end_of_tab|eot/i.test(d[1]))) { tab.push(line); return; }
      if (d) {
        const k = d[1].toLowerCase(), v = d[2] || '';
        if (k === 'title' || k === 't') song.title = v;
        else if (k === 'artist' || k === 'subtitle' || k === 'st') song.artist = v;
        else if (k === 'key') song.key = v;
        else if (k === 'capo') song.capo = +v || 0;
        else if (k === 'tempo') song.bpm = +v || 90;
        else if (k === 'comment' || k === 'c' || k === 'start_of_chorus' || k === 'soc' || k === 'start_of_verse' || k === 'sov') { cur = { id: C.uid(), type: 'lyrics', label: v || (k.includes('chorus') || k === 'soc' ? 'Refrão' : ''), lines: [] }; song.blocks.push(cur); }
        else if (k === 'start_of_tab' || k === 'sot') { tab = []; tab.label = v; }
        else if (k === 'end_of_tab' || k === 'eot') { song.blocks.push(tabFromText(tab, tab.label)); tab = null; cur = null; }
        return;
      }
      const chords = [];
      let txt = '';
      line.replace(/\[([^\]]+)\]|([^\[]+)/g, (_, ch, t) => { if (ch) chords.push({ pos: txt.length, name: ch.trim() }); else txt += t; return ''; });
      const used = new Set();
      chords.forEach((c) => { while (used.has(c.pos)) c.pos++; used.add(c.pos); });
      pushLyrics().lines.push({ text: txt.replace(/\s+$/, ''), chords });
    });
    song.blocks = song.blocks.filter((b) => b.type === 'tab' || b.lines.length);
    return song;
  };
  function tabFromText(lines, label) {
    const rows = lines.filter((l) => /\|/.test(l) && /-/.test(l)).map((l) => l.replace(/^\s*[A-Ga-g#b]?\s*\|?/, ''));
    const n = rows.length || 6;
    const cols = [];
    const len = Math.max(0, ...rows.map((r) => r.length));
    let i = 0;
    while (i < len) {
      const chars = rows.map((r) => r[i] || '-');
      if (chars.every((c) => c === '|')) { cols.push({ id: C.uid(), bar: true, cells: new Array(n).fill('') }); i++; continue; }
      if (chars.every((c) => c === '-')) { i++; continue; }
      // pega tokens que começam nesta coluna
      const cells = rows.map((r) => { const m = /^[0-9hpbrx~\/\\]+/.exec(r.slice(i)); return m && /[0-9x]/.test(r[i]) ? m[0] : ''; });
      const w = Math.max(1, ...cells.map((c) => c.length));
      cols.push({ id: C.uid(), cells });
      i += w;
    }
    return { id: C.uid(), type: 'tab', label: label || '', strings: n, cols };
  }
  X.tabFromText = tabFromText;

  // ---------- HTML da cifra (PDF/impressão) ----------
  function sheetLineHTML(l) {
    const at = new Map(l.chords.map((c) => [c.pos, c.name]));
    const maxPos = l.chords.reduce((m, c) => Math.max(m, c.pos), -1);
    const total = Math.max(l.text.length, maxPos + 1);
    let html = '<div class="line">';
    let open = false, prevType = null;
    for (let i = 0; i < total; i++) {
      const isPad = i >= l.text.length;
      const chr = isPad ? ' ' : l.text[i];
      const type = chr === ' ' ? 's' : 'w';
      if (!open || at.has(i) || type !== prevType || isPad) {
        if (open) html += '</span></span>';
        html += `<span class="tok"><span class="cd">${at.has(i) ? esc(at.get(i)) : ''}</span><span class="tx">`;
        open = true;
      }
      html += isPad ? '<span class="ch pad">&nbsp;</span>' : esc(chr);
      prevType = type;
    }
    if (open) html += '</span></span>';
    if (!total) html += '&nbsp;';
    return html + '</div>';
  }

  X.printHTML = function (song, ctx, o = {}) {
    o = Object.assign({ color: 'color', cols: 1, size: 13, diagrams: true, diagSize: 'm', rhythm: false, tabs: true, meta: false, cover: true, compact: false }, o);
    const bw = o.color === 'bw';
    const cls = ['pr', bw ? 'bw' : '', o.cols === 2 ? 'cols2' : '', o.compact ? 'compact' : ''].join(' ');
    let h = `<div class="${cls}" style="--pr-size:${o.size}px"><div class="pr-head">`;
    const cover = o.cover && song.cover ? `<img class="pr-cover" src="${song.cover}" alt="">` : '';
    h += `<div class="pr-titlebox"><div class="pr-titletxt"><h1 class="pr-title">${esc(song.title || 'Sem título')}</h1>${song.artist ? `<div class="pr-artist">${esc(song.artist)}</div>` : ''}</div>${cover}</div>`;
    if (o.meta) h += `<div class="pr-meta">${metaLines(song).map((m) => `<span>${esc(m)}</span>`).join('')}</div>`;
    const chords = ctx.chords;
    const piano = song.instrument === 'piano';
    const dw = { p: piano ? 90 : 50, m: piano ? 120 : 66, g: piano ? 150 : 84 }[o.diagSize] || 66;
    const accent = bw ? (piano ? '#b5b5b5' : '#111') : '#e8a020';
    const ink = bw && !piano ? '#fff' : '#1a1408';
    if (o.diagrams && chords.length) {
      h += '<div class="pr-chords">' + chords.map((n) => `<div class="pr-chord"><b>${esc(n)}</b>${ctx.diagramFor(n, dw, '#222', accent, ink)}</div>`).join('') + '</div>';
    }
    if (o.rhythm) h += `<div class="pr-rhythm"><b style="font-family:Inter,Arial">Ritmo:</b> ${song.rhythm.pattern.map((s) => `<span>${esc(STROKE_TXT[s] || s)}</span>`).join('')}</div>`;
    h += '</div><div class="pr-sheet">';
    song.blocks.forEach((b) => {
      if (b.type === 'tab' && !o.tabs) return;
      h += '<div class="pr-block">';
      if (b.label) h += `<div class="pr-label">${esc(b.label)}</div>`;
      if (b.type === 'tab') h += `<pre class="pr-tab">${esc(tabText(b, labelsFor(song, b.strings)))}</pre>`;
      else h += b.lines.map(sheetLineHTML).join('');
      h += '</div>';
    });
    h += '</div></div>';
    return h;
  };

  X.print = function (song, ctx, o = {}) {
    const root = document.getElementById('print-root');
    // margem 0 na página = o navegador não imprime data/hora/título/endereço nos cantos.
    // As margens de verdade vêm do cabeçalho/rodapé vazios da tabela, que se repetem em cada folha.
    root.innerHTML = `<table class="print-frame"><thead><tr><td><div class="pf-space"></div></td></tr></thead><tbody><tr><td class="pf-body">${X.printHTML(song, ctx, o)}</td></tr></tbody><tfoot><tr><td><div class="pf-space"></div></td></tr></tfoot></table>`;
    let st = document.getElementById('pageStyle');
    if (!st) { st = document.createElement('style'); st.id = 'pageStyle'; document.head.appendChild(st); }
    st.textContent = `@page { size: A4 ${o.orientation === 'landscape' ? 'landscape' : 'portrait'}; margin: 0; }`;
    const prevTitle = document.title;
    document.title = (song.title || 'cifra') + (song.artist ? ' - ' + song.artist : '');
    setTimeout(() => { window.print(); document.title = prevTitle; }, 80);
  };

  // ---------- Word (.doc com HTML) ----------
  X.toDoc = async function (song, ctx) {
    let imgs = '';
    for (const n of ctx.chords) {
      const png = await C.svgToPng(ctx.diagramFor(n, song.instrument === 'piano' ? 120 : 70, '#222'));
      if (png) imgs += `<td style="text-align:center;padding:2px 6px;font-family:Arial;font-weight:bold;font-size:10pt;vertical-align:top">${esc(n)}<br><img src="${png.data}" width="${png.w}" height="${png.h}"></td>`;
    }
    let body = `<h1 style="font-family:Arial;margin:0">${esc(song.title || 'Sem título')}</h1>`;
    if (song.artist) body += `<p style="font-family:Arial;font-size:13pt;color:#8a5a00;margin:2pt 0 6pt"><b>${esc(song.artist)}</b></p>`;
    body += `<p style="font-family:Arial;font-size:9pt;color:#444">${esc(metaLines(song).join('   |   '))}<br>Ritmo: ${esc(rhythmText(song))}</p>`;
    if (imgs) body += `<table><tr>${imgs}</tr></table>`;
    body += '<pre style="font-family:\'Courier New\',monospace;font-size:10.5pt;line-height:1.25">';
    song.blocks.forEach((b) => {
      if (b.label) body += `<b style="color:#1d5fa0">[${esc(b.label)}]</b>\n`;
      if (b.type === 'tab') { body += esc(tabText(b, labelsFor(song, b.strings))) + '\n\n'; return; }
      b.lines.forEach((l) => {
        if (l.chords.length) body += `<b style="color:#b06a00">${esc(chordLineText(l.chords))}</b>\n`;
        if (l.text || !l.chords.length) body += esc(l.text) + '\n';
      });
      body += '\n';
    });
    body += '</pre>';
    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>${esc(song.title)}</title></head><body>${body}</body></html>`;
    X.download(new Blob(['﻿' + html], { type: 'application/msword' }), fileName(song, 'doc'));
  };

  function fileName(song, ext) {
    const base = ((song.title || 'cifra') + (song.artist ? ' - ' + song.artist : '')).replace(/[\\/:*?"<>|]+/g, '').trim() || 'cifra';
    return base + '.' + ext;
  }
  X.fileName = fileName;
  X.download = function (blob, name) {
    // .json/.cho baixam como arquivo (no celular não abrem uma tela de código)
    if (/\.(json|cho)$/i.test(name)) blob = new Blob([blob], { type: 'application/octet-stream' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  };
})(window.Cifra);
