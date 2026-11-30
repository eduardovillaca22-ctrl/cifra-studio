/* Desenho dos diagramas de acordes (SVG): braço para cordas, teclado para piano */
window.Cifra = window.Cifra || {};
(function (C) {
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

  C.stringDiagramSVG = function (voicing, instKey, opts = {}) {
    const inst = C.INSTRUMENTS[instKey];
    const n = inst.tuning.length;
    const W = 96, H = 118;
    const padX = 16, top = 26, rows = 5;
    const gapX = (W - padX * 2) / (n - 1);
    const gapY = 16;
    const color = opts.color || 'currentColor';
    const accent = opts.accent || '#f5b942';
    if (!voicing) {
      return `<svg viewBox="0 0 ${W} ${H}" width="${opts.width || W}" class="chord-svg"><text x="${W / 2}" y="${H / 2}" text-anchor="middle" fill="${color}" font-size="12" opacity=".6">sem digitação</text></svg>`;
    }
    const fr = voicing.frets;
    const fretted = fr.filter((f) => f > 0);
    const maxF = fretted.length ? Math.max(...fretted) : 0;
    const minF = fretted.length ? Math.min(...fretted) : 0;
    const start = maxF <= rows ? 1 : minF;
    let svg = `<svg viewBox="0 0 ${W} ${H}" width="${opts.width || W}" class="chord-svg" xmlns="http://www.w3.org/2000/svg">`;
    // pestana do braço (nut)
    if (start === 1) svg += `<rect x="${padX - 1}" y="${top - 4}" width="${W - padX * 2 + 2}" height="4" rx="1" fill="${color}"/>`;
    else svg += `<text x="${padX - 5}" y="${top + gapY * 0.7}" text-anchor="end" font-size="10" font-weight="600" fill="${color}">${start}ª</text>`;
    for (let r = 0; r <= rows; r++) svg += `<line x1="${padX}" y1="${top + r * gapY}" x2="${W - padX}" y2="${top + r * gapY}" stroke="${color}" stroke-opacity=".45" stroke-width="1"/>`;
    for (let s = 0; s < n; s++) svg += `<line x1="${padX + s * gapX}" y1="${top}" x2="${padX + s * gapX}" y2="${top + rows * gapY}" stroke="${color}" stroke-opacity=".7" stroke-width="${1 + (n - 1 - s) * 0.12}"/>`;
    // X / O
    fr.forEach((f, s) => {
      const x = padX + s * gapX;
      if (f < 0) svg += `<text x="${x}" y="${top - 9}" text-anchor="middle" font-size="10" fill="${color}" opacity=".75">✕</text>`;
      else if (f === 0) svg += `<circle cx="${x}" cy="${top - 12}" r="3.3" fill="none" stroke="${color}" stroke-width="1.2"/>`;
    });
    // pestana
    const b = C.barreInfo(fr);
    if (b) {
      const y = top + (b.fret - start + 0.5) * gapY;
      svg += `<rect x="${padX + b.from * gapX - 6}" y="${y - 6}" width="${(b.to - b.from) * gapX + 12}" height="12" rx="6" fill="${accent}"/>`;
    }
    fr.forEach((f, s) => {
      if (f <= 0) return;
      if (b && f === b.fret && s >= b.from && s <= b.to && s !== b.from && s !== b.to) return;
      const x = padX + s * gapX;
      const y = top + (f - start + 0.5) * gapY;
      svg += `<circle cx="${x}" cy="${y}" r="6" fill="${accent}"/>`;
      const fg = voicing.fingers && voicing.fingers[s];
      if (fg) svg += `<text x="${x}" y="${y + 3.3}" text-anchor="middle" font-size="8.5" font-weight="700" fill="${opts.ink || '#1a1408'}">${fg}</text>`;
    });
    // nomes das cordas
    inst.labels.forEach((l, s) => { svg += `<text x="${padX + s * gapX}" y="${H - 3}" text-anchor="middle" font-size="7.5" fill="${color}" opacity=".5">${esc(l)}</text>`; });
    svg += '</svg>';
    return svg;
  };

  C.pianoDiagramSVG = function (pv, opts = {}) {
    const W = 168, H = 74;
    const whites = 14; // 2 oitavas
    const ww = W / whites;
    const color = opts.color || 'currentColor';
    const accent = opts.accent || '#f5b942';
    const bassColor = opts.bassColor || '#5fb3f9';
    if (!pv) return `<svg viewBox="0 0 ${W} ${H}" width="${opts.width || W}"></svg>`;
    const on = new Set(pv.diagram.map((x) => ((x % 24) + 24) % 24));
    const bassPc = pv.bassPc;
    const whitePcs = [0, 2, 4, 5, 7, 9, 11];
    const blackMap = { 1: 0, 3: 1, 6: 3, 8: 4, 10: 5 };
    let svg = `<svg viewBox="0 0 ${W} ${H + 12}" width="${opts.width || W}" class="chord-svg" xmlns="http://www.w3.org/2000/svg">`;
    for (let o = 0; o < 2; o++) {
      whitePcs.forEach((pc, i) => {
        const idx = o * 7 + i;
        const n = o * 12 + pc;
        const active = on.has(n);
        const isBass = !active && o === 0 && pc === bassPc && pv.p.slash;
        svg += `<rect x="${idx * ww + 0.5}" y="0.5" width="${ww - 1}" height="${H - 1}" rx="2" fill="${active ? accent : isBass ? bassColor : '#f4f1ea'}" stroke="#222" stroke-width="1"/>`;
        if (active) svg += `<text x="${idx * ww + ww / 2}" y="${H - 6}" text-anchor="middle" font-size="7" font-weight="700" fill="${opts.ink || '#1a1408'}">${C.noteName(pc, pv.p.useFlats)}</text>`;
      });
    }
    for (let o = 0; o < 2; o++) {
      Object.entries(blackMap).forEach(([pcS, wi]) => {
        const pc = +pcS;
        const n = o * 12 + pc;
        const x = (o * 7 + wi + 1) * ww - ww * 0.32;
        const active = on.has(n);
        const isBass = !active && o === 0 && pc === bassPc && pv.p.slash;
        svg += `<rect x="${x}" y="0.5" width="${ww * 0.64}" height="${H * 0.6}" rx="1.5" fill="${active ? accent : isBass ? bassColor : '#1b1b1f'}" stroke="#111" stroke-width="1"/>`;
        if (active) svg += `<text x="${x + ww * 0.32}" y="${H * 0.6 - 4}" text-anchor="middle" font-size="6" font-weight="700" fill="${opts.ink || '#1a1408'}">${C.noteName(pc, pv.p.useFlats)}</text>`;
      });
    }
    const bassName = C.noteName(bassPc, pv.p.useFlats);
    svg += `<text x="0" y="${H + 10}" font-size="8" fill="${color}" opacity=".75">Mão esq.: ${esc(bassName)}</text>`;
    svg += '</svg>';
    return svg;
  };

  // SVG -> PNG (para exportar em Word)
  C.svgToPng = function (svgString, scale = 2) {
    return new Promise((resolve) => {
      const img = new Image();
      const svg = svgString.includes('xmlns=') ? svgString : svgString.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = img.width * scale; c.height = img.height * scale;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, 0, 0, c.width, c.height);
        resolve({ data: c.toDataURL('image/png'), w: img.width, h: img.height });
      };
      img.onerror = () => resolve(null);
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    });
  };
})(window.Cifra);
