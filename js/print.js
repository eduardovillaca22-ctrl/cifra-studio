/* Tela de impressão com opções e pré-visualização */
window.Cifra = window.Cifra || {};
(function (C) {
  const KEY = 'cifra-print-opts-v2';
  // por padrão, só o necessário para tocar: título, capa (opcional), acordes com desenho e a letra
  const DEF = { color: 'color', cols: 1, size: 13, diagrams: true, diagSize: 'm', rhythm: false, tabs: true, meta: false, cover: true, compact: false, orientation: 'portrait' };
  const load = () => { try { return Object.assign({}, DEF, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { return Object.assign({}, DEF); } };
  const save = (o) => { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { /* sem armazenamento */ } };

  const seg = (name, items, cur) => `<div class="seg-choice" data-opt="${name}">${items.map(([v, l]) => `<button type="button" data-v="${v}" class="${String(cur) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const chk = (name, label, cur) => `<label class="chk"><input type="checkbox" data-opt="${name}" ${cur ? 'checked' : ''}> ${label}</label>`;

  C.openPrintDialog = function (song, ctx, modal) {
    const o = load();
    const body = () => `
      <h3>Imprimir cifra</h3>
      <div class="print-layout">
        <div class="print-opts">
          <div class="opt-group"><span>Cor</span>${seg('color', [['color', '🎨 Colorida'], ['bw', '⚫ Preto e branco']], o.color)}</div>
          <div class="opt-group"><span>Colunas por página</span>${seg('cols', [[1, '1 coluna'], [2, '2 colunas']], o.cols)}</div>
          <div class="opt-group"><span>Tamanho da letra</span>${seg('size', [[11, 'P'], [13, 'M'], [15, 'G'], [18, 'GG']], o.size)}</div>
          <div class="opt-group"><span>Folha</span>${seg('orientation', [['portrait', '▯ Em pé'], ['landscape', '▭ Deitada']], o.orientation)}</div>
          <div class="opt-group"><span>Incluir</span>
            <div class="pr-cover-opt">${chk('cover', 'Foto da música (pequena)', o.cover)}${ctx.pickCover ? `<button type="button" class="btn small" id="prPickCover">${song.cover ? 'Trocar foto' : 'Escolher foto'}</button>` : ''}</div>
            ${chk('diagrams', 'Desenhos dos acordes', o.diagrams)}
            ${chk('tabs', 'Tablaturas (dedilhados e solos)', o.tabs)}
            ${chk('meta', 'Tom, capotraste e BPM', o.meta)}
            ${chk('rhythm', 'Ritmo (setas)', o.rhythm)}
            ${chk('compact', 'Espaçamento compacto (cabe mais na página)', o.compact)}
          </div>
          <div class="opt-group"><span>Tamanho dos desenhos</span>${seg('diagSize', [['p', 'P'], ['m', 'M'], ['g', 'G']], o.diagSize)}</div>
        </div>
        <div class="print-preview"><div class="paper" id="paper"></div></div>
      </div>
      <div class="row">
        <span style="margin-right:auto;color:var(--muted);font-size:12px;align-self:center">Para PDF: escolha “Salvar como PDF” na janela de impressão.</span>
        <button class="btn" id="prCancel">Cancelar</button>
        <button class="btn primary" id="prGo">🖨 Imprimir / Salvar PDF</button>
      </div>`;

    modal.open(body(), (card) => {
      card.classList.add('print-dialog');
      const paper = card.querySelector('#paper');
      const refresh = () => {
        paper.classList.toggle('landscape', o.orientation === 'landscape');
        paper.innerHTML = C.Export.printHTML(song, ctx, o);
      };
      card.querySelectorAll('.seg-choice').forEach((g) => g.addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return;
        const name = g.dataset.opt;
        o[name] = isNaN(+b.dataset.v) ? b.dataset.v : +b.dataset.v;
        g.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
        save(o); refresh();
      }));
      card.querySelectorAll('input[type=checkbox]').forEach((c) => c.addEventListener('change', () => { o[c.dataset.opt] = c.checked; save(o); refresh(); }));
      const pc = card.querySelector('#prPickCover');
      if (pc) pc.onclick = async () => {
        const ok = await ctx.pickCover();
        if (!ok) return;
        o.cover = true; save(o);
        const cb = card.querySelector('input[data-opt="cover"]'); if (cb) cb.checked = true;
        pc.textContent = 'Trocar foto';
        refresh();
      };
      card.querySelector('#prCancel').onclick = () => { card.classList.remove('print-dialog'); modal.close(); };
      card.querySelector('#prGo').onclick = () => { card.classList.remove('print-dialog'); modal.close(); C.Export.print(song, ctx, o); };
      refresh();
    });
  };
})(window.Cifra);
