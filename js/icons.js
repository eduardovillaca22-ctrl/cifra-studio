/* Ícones desenhados (SVG), no mesmo traço em todo o app. Uso: C.icon('folder') */
window.Cifra = window.Cifra || {};
(function (C) {
  const P = {
    plus: '<path d="M12 5v14M5 12h14"/>',
    folder: '<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2.2h7.5A2.5 2.5 0 0 1 21 9.7v7.8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/>',
    'folder-plus': '<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2.2h7.5A2.5 2.5 0 0 1 21 9.7v7.8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/><path d="M12 10.5v6M9 13.5h6"/>',
    'folder-move': '<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2.2h7.5A2.5 2.5 0 0 1 21 9.7v7.8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/><path d="M9 13.5h6M13 11.5l2 2-2 2"/>',
    music: '<path d="M9 18V5.5l11-2v12.5"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M20.5 20.5l-4.6-4.6"/>',
    star: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',
    more: '<circle cx="5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="19" cy="12" r="1.4" fill="currentColor"/>',
    pencil: '<path d="M4 20h4.2L19.5 8.7a2 2 0 0 0 0-2.8l-1.4-1.4a2 2 0 0 0-2.8 0L4 15.8z"/><path d="M13.5 6.5l4 4"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12.5A1.5 1.5 0 0 0 8.5 21h7a1.5 1.5 0 0 0 1.5-1.5L18 7M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7"/>',
    copy: '<rect x="8.5" y="8.5" width="12" height="12" rx="2"/><path d="M5.5 15.5H5a1.5 1.5 0 0 1-1.5-1.5V5A1.5 1.5 0 0 1 5 3.5h9A1.5 1.5 0 0 1 15.5 5v.5"/>',
    print: '<path d="M7 9V3.5h10V9M7 17.5H5a1.5 1.5 0 0 1-1.5-1.5v-5A2 2 0 0 1 5.5 9h13a2 2 0 0 1 2 2v5a1.5 1.5 0 0 1-1.5 1.5h-2"/><rect x="7" y="14" width="10" height="6.5" rx="1"/>',
    download: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 20h14"/>',
    upload: '<path d="M12 20V9M7.5 13.5L12 9l4.5 4.5M5 4h14"/>',
    share: '<path d="M4 13v5.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V13M16 7.5L12 3.5 8 7.5M12 3.5v12"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>',
    stage: '<path d="M4 4h16v10H4zM8 20h8M12 14v6"/>',
    play: '<path d="M7.5 4.5v15l12-7.5z" fill="currentColor" stroke="none"/>',
    'chev-left': '<path d="M15 18l-6-6 6-6"/>',
    'chev-right': '<path d="M9 18l6-6-6-6"/>',
    'chev-down': '<path d="M6 9l6 6 6-6"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v2.5M12 19v2.5M4.6 4.6l1.8 1.8M17.6 17.6l1.8 1.8M2.5 12H5M19 12h2.5M4.6 19.4l1.8-1.8M17.6 6.4l1.8-1.8"/>',
    paste: '<rect x="5.5" y="4.5" width="13" height="16.5" rx="2"/><path d="M9 4.5V3.5h6v1M9 10h6M9 13.5h6M9 17h4"/>',
    sort: '<path d="M7 4v16M4 17l3 3 3-3M13 6h8M13 12h6M13 18h4"/>',
    home: '<path d="M3.5 11L12 4l8.5 7v8.5a1 1 0 0 1-1 1H15v-6H9v6H4.5a1 1 0 0 1-1-1z"/>',
    text: '<path d="M4 7V5h16v2M12 5v14M9 19h6"/>',
    scroll: '<path d="M12 4v13M7.5 12.5L12 17l4.5-4.5M6 20.5h12"/>',
    sliders: '<path d="M4 8h9M17 8h3M4 16h3M11 16h9"/><circle cx="15" cy="8" r="2"/><circle cx="9" cy="16" r="2"/>',
    grid: '<rect x="5" y="3.5" width="14" height="17" rx="1.5"/><path d="M5 8.5h14M5 13h14M9.7 3.5v17M14.3 3.5v17"/>',
    cloud: '<path d="M7 18.5a4.5 4.5 0 0 1-.6-9 6 6 0 0 1 11.5 1.5A3.8 3.8 0 0 1 17.5 18.5z"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/>',
    open: '<path d="M14 4h6v6M20 4l-9 9M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    'more-v': '<circle cx="12" cy="5" r="1.5" fill="currentColor"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><circle cx="12" cy="19" r="1.5" fill="currentColor"/>',
    'arrow-left': '<path d="M19 12H5M11 18l-6-6 6-6"/>',
    'pm-box': '<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><path d="M12 7.5v5M9.5 10h5M9.5 16h5"/>',
    'down-box': '<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><path d="M8.5 8.5L12 12l3.5-3.5M8.5 12.5L12 16l3.5-3.5"/>',
    'play-circle': '<circle cx="12" cy="12" r="8.5"/><path d="M10.2 8.6v6.8l5.3-3.4z" fill="currentColor"/>',
    'stop-circle': '<circle cx="12" cy="12" r="8.5"/><rect x="9" y="9" width="6" height="6" rx="1" fill="currentColor"/>',
    'text-box': '<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><path d="M8 9V8h8v1M12 8v8.5M10 16.5h4"/>',
    'opts': '<circle cx="7.5" cy="7.5" r="3"/><circle cx="16.5" cy="7.5" r="3"/><circle cx="7.5" cy="16.5" r="3"/><path d="M16.5 13.5v6M13.5 16.5h6"/>',
    'music-box': '<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><path d="M10 15.5V8.5l5-1v6.5"/><circle cx="8.8" cy="15.6" r="1.4"/><circle cx="13.8" cy="14.1" r="1.4"/>',
    'heart-file': '<path d="M14 20.5H8.5a3 3 0 0 1-3-3v-11a3 3 0 0 1 3-3h7a3 3 0 0 1 3 3V10"/><path d="M17.2 20.6s-3.7-2.2-3.7-4.6a1.9 1.9 0 0 1 3.7-.6 1.9 1.9 0 0 1 3.7.6c0 2.4-3.7 4.6-3.7 4.6z"/>',
    'history': '<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1M3.5 4.5v4h4"/><path d="M12 7.5V12l3 2"/>',
    thumb: '<path d="M7.5 10.5v9.5H4.5a1 1 0 0 1-1-1v-7.5a1 1 0 0 1 1-1zM7.5 10.5l3.6-6.6a1.8 1.8 0 0 1 3.3 1.3l-.8 3.8h5.2a2 2 0 0 1 2 2.4l-1.3 6.6a2 2 0 0 1-2 1.6H7.5"/>',
    target: '<circle cx="11" cy="13" r="7.5"/><circle cx="11" cy="13" r="3.5"/><path d="M11 13l8-8M15.5 4.5v4h4"/>',
    image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="M20.5 16l-5-5L6 19.5"/>',
    file: '<path d="M14 3.5H7A1.5 1.5 0 0 0 5.5 5v14A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5V8z"/><path d="M14 3.5V8h4.5M9 13h6M9 16.5h4"/>',
  };
  C.icon = (name, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const sprite = '<svg xmlns="http://www.w3.org/2000/svg" style="display:none">' + Object.entries(P).map(([k, v]) => `<symbol id="i-${k}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${v}</symbol>`).join('') + '</svg>';
  document.body.insertAdjacentHTML('afterbegin', sprite);
  // substitui <i data-ic="nome"></i> do HTML pelos ícones
  C.hydrateIcons = (root = document) => root.querySelectorAll('i[data-ic]').forEach((i) => { i.outerHTML = C.icon(i.dataset.ic, i.className); });
  C.hydrateIcons();
})(window.Cifra);
