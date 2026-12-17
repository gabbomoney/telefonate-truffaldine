// Icone delle app disegnate in SVG, stesso stile dei ritratti (contorno spesso, colori piatti).
const INK = '#1e1a2b';
const wrap = (bg, inner, size = 48) =>
  `<svg viewBox="0 0 48 48" width="${size}" height="${size}" aria-hidden="true"><rect x="3" y="4" width="42" height="42" rx="11" fill="${INK}"/><rect x="2" y="2" width="42" height="42" rx="11" fill="${bg}" stroke="${INK}" stroke-width="3"/>${inner}</svg>`;

const S = `stroke="${INK}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"`;

export const ICONS = {
  centralino: (s) => wrap('#e8412c', `<path d="M14 15c2-3 6-3 8 0l1 4c0 2-2 3-3 4 2 4 4 6 8 8 1-1 2-3 4-3l4 1c3 2 3 6 0 8-3 3-9 2-15-4s-9-13-7-18z" fill="#fff4e0" ${S}/><path d="M30 10c4 1 7 4 8 8M29 16c2 1 3 2 3 4" fill="none" ${S} stroke="#fff4e0"/>`, s),
  superconnect: (s) => wrap('#2f9e5b', `<path d="M23 9v6M17 12l3 5M29 12l-3 5" ${S} stroke="#fff4e0"/><rect x="13" y="19" width="20" height="13" rx="4" fill="#fff4e0" ${S}/><path d="M18 32v6M28 32v6" ${S}/><circle cx="23" cy="25.5" r="3" fill="#2f9e5b" ${S} stroke-width="2"/>`, s),
  posta: (s) => wrap('#f2b33d', `<rect x="9" y="13" width="28" height="20" rx="3" fill="#fff4e0" ${S}/><path d="M9 15l14 11 14-11" fill="none" ${S}/><circle cx="35" cy="13" r="5" fill="#e8412c" ${S} stroke-width="2.5"/>`, s),
  telecamera: (s) => wrap('#3fb8c9', `<rect x="9" y="16" width="20" height="16" rx="4" fill="#fff4e0" ${S}/><path d="M29 21l9-5v16l-9-5z" fill="#fff4e0" ${S}/><circle cx="16" cy="22" r="2.5" fill="#e8412c"/>`, s),
  chat: (s) => wrap('#ff4fa3', `<path d="M10 12h20a4 4 0 014 4v8a4 4 0 01-4 4h-9l-6 5v-5h-5a4 4 0 01-4-4v-8a4 4 0 014-4z" fill="#fff4e0" ${S}/><path d="M16 20h8M16 24h5" ${S}/>`, s),
  impostazioni: (s) => wrap('#9aa4b5', `<circle cx="23" cy="23" r="10" fill="#fff4e0" ${S}/><circle cx="23" cy="23" r="4" fill="#9aa4b5" ${S}/><path d="M23 8v4M23 34v4M8 23h4M34 23h4M12.5 12.5l3 3M30.5 30.5l3 3M33.5 12.5l-3 3M15.5 30.5l-3 3" ${S}/>`, s),
  cestino: (s) => wrap('#6c7a89', `<path d="M14 16h18l-2 20H16z" fill="#fff4e0" ${S}/><path d="M12 16h22M19 12h8" ${S}/><path d="M20 21v10M26 21v10" ${S} stroke-width="2"/>`, s),
  radio: (s) => wrap('#a05fbf', `<rect x="9" y="17" width="28" height="18" rx="4" fill="#fff4e0" ${S}/><circle cx="18" cy="26" r="5" fill="#a05fbf" ${S} stroke-width="2.5"/><path d="M27 23h6M27 28h6M14 17l16-7" ${S}/>`, s),
  note: (s) => wrap('#ffe066', `<path d="M12 10h22v20l-8 8H12z" fill="#fff9c4" ${S}/><path d="M26 38v-8h8" fill="none" ${S}/><path d="M17 18h12M17 23h10" ${S} stroke-width="2.5"/>`, s),
  alzati: (s) => wrap('#fff4e0', `<circle cx="24" cy="12" r="4" fill="${INK}"/><path d="M24 17v10l-5 9M24 27l5 9M17 21l7-3 7 3" fill="none" ${S}/>`, s),
};

export function icon(name, size) {
  return (ICONS[name] || ICONS.note)(size);
}

/** Piccoli glifi per i pulsanti (24px, solo tratto). */
export const GLYPH = {
  mic: `<svg viewBox="0 0 24 24" width="22" height="22"><rect x="8" y="3" width="8" height="12" rx="4" fill="currentColor"/><path d="M5 11a7 7 0 0014 0M12 18v3M8 21h8" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>`,
  send: `<svg viewBox="0 0 24 24" width="20" height="20"><path d="M3 11l18-8-7 18-2-8z" fill="currentColor"/></svg>`,
  hang: `<svg viewBox="0 0 24 24" width="22" height="22"><path d="M2 14c5-5 15-5 20 0l-2 3-4-1v-3c-3-1-5-1-8 0v3l-4 1z" fill="currentColor"/></svg>`,
  speaker: `<svg viewBox="0 0 24 24" width="20" height="20"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 8c2 2 2 6 0 8M19 5c4 4 4 10 0 14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`,
  close: `<svg viewBox="0 0 12 12" width="11" height="11"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>`,
  min: `<svg viewBox="0 0 12 12" width="11" height="11"><path d="M2 9h8" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>`,
  folder: `<svg viewBox="0 0 24 24" width="18" height="18"><path d="M2 6a2 2 0 012-2h5l2 2h9a2 2 0 012 2v10a2 2 0 01-2 2H4a2 2 0 01-2-2z" fill="#f2b33d" stroke="#1e1a2b" stroke-width="1.8"/></svg>`,
  file: `<svg viewBox="0 0 24 24" width="18" height="18"><path d="M5 2h10l5 5v15H5z" fill="#fff" stroke="#1e1a2b" stroke-width="1.8" stroke-linejoin="round"/><path d="M15 2v5h5" fill="none" stroke="#1e1a2b" stroke-width="1.8"/></svg>`,
  image: `<svg viewBox="0 0 24 24" width="18" height="18"><rect x="3" y="4" width="18" height="16" rx="2" fill="#bfe3ff" stroke="#1e1a2b" stroke-width="1.8"/><path d="M5 18l5-6 4 4 2-2 4 4" fill="none" stroke="#1e1a2b" stroke-width="1.8"/><circle cx="16" cy="9" r="2" fill="#f2b33d"/></svg>`,
  pizza: `<svg viewBox="0 0 32 32" width="22" height="22"><path d="M16 3L3 27c8 4 18 4 26 0z" fill="#f2b33d" stroke="#1e1a2b" stroke-width="2.4" stroke-linejoin="round"/><path d="M5 23c7 3 15 3 22 0" fill="none" stroke="#c98d1b" stroke-width="3"/><circle cx="14" cy="16" r="2.4" fill="#e8412c"/><circle cx="18" cy="21" r="2.4" fill="#e8412c"/><circle cx="12" cy="22" r="2" fill="#e8412c"/></svg>`,
};
