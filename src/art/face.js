// Ritratti illustrati dei chiamanti, generati in SVG dai parametri "aspetto" del JSON.
// Espressioni (umore) + bocca animata sull'audio + battito di ciglia.

const INK = '#1e1a2b';
const SW = 4; // spessore contorno
const NS = 'http://www.w3.org/2000/svg';

export const EXPRESSIONS = ['neutro', 'felice', 'sospettoso', 'arrabbiato', 'furioso', 'triste', 'sorpreso', 'confuso', 'annoiato'];

/** Converte l'umore libero dell'LLM in un'espressione disegnabile. */
export function moodToExpression(umore = '', trust = 50) {
  const u = umore.toLowerCase();
  const map = [
    [/furios|infuriat|ira|livid/, 'furioso'],
    [/arrabb|irritat|seccat|nervos|incazz|indignat|offes/, 'arrabbiato'],
    [/sospett|diffident|dubbios|scettic|guardin|cauto|perples/, 'sospettoso'],
    [/sorpres|stupit|scioccat|sbalordit|meravigli/, 'sorpreso'],
    [/trist|malincon|deprès|depress|abbattut|commoss/, 'triste'],
    [/confus|spaesat|ansios|agitat|preoccup|indecis/, 'confuso'],
    [/annoiat|apatic|indifferent|stanc|assonnat/, 'annoiato'],
    [/felic|content|allegr|entusiast|divertit|gasat|fiducios|soddisfatt|affettuos|dolce|lusingat/, 'felice'],
  ];
  for (const [re, e] of map) if (re.test(u)) return e;
  if (trust >= 70) return 'felice';
  if (trust <= 15) return 'arrabbiato';
  return 'neutro';
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const f = (c) => Math.max(0, Math.min(255, Math.round(c + amt * 255)));
  return '#' + [f(n >> 16), f((n >> 8) & 255), f(n & 255)].map((v) => v.toString(16).padStart(2, '0')).join('');
}

const P = (d, fill = 'none', extra = '') => `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="${SW}" stroke-linejoin="round" stroke-linecap="round" ${extra}/>`;
const PN = (d, fill, extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`;

// ------------------------------------------------------------------ vestiti
function clothes(a) {
  const c = a.vestito?.colore || '#5b6c8f';
  const st = a.vestito?.stile || 'camicia';
  const dark = shade(c, -0.12);
  let s = P('M14 224 C18 186 52 168 100 168 C148 168 182 186 186 224 Z', c);
  s += PN('M100 168 C148 168 182 186 186 224 L140 224 C150 200 135 178 100 176 Z', dark, 'opacity=".55"');
  if (st === 'camicia' || st === 'giacca' || st === 'tweed' || st === 'divisa') {
    // colletto
    s += P('M78 170 L100 196 L92 202 L70 178 Z', st === 'divisa' ? shade(c, 0.1) : '#f4f1ea');
    s += P('M122 170 L100 196 L108 202 L130 178 Z', st === 'divisa' ? shade(c, 0.1) : '#f4f1ea');
  }
  if (st === 'giacca' || st === 'tweed') {
    const g = a.vestito?.giacca || shade(c, -0.25);
    s += P('M14 224 C18 190 46 172 76 169 L96 224 Z', g);
    s += P('M186 224 C182 190 154 172 124 169 L104 224 Z', g);
    if (st === 'tweed') {
      for (let i = 0; i < 7; i++) s += `<path d="M${24 + i * 10} ${200 + (i % 3) * 6} l6 -4 M${120 + i * 9} ${196 + (i % 3) * 7} l6 -4" stroke="${shade(g, -0.15)}" stroke-width="2"/>`;
      s += P('M30 214 q10 -8 20 0', shade(g, -0.18)); // toppa
    }
  }
  if (st === 'felpa') {
    s += P('M70 172 C70 196 130 196 130 172', shade(c, -0.1));
    s += `<path d="M88 190 l-3 22 M112 190 l3 22" stroke="#f4f1ea" stroke-width="3" stroke-linecap="round"/>`;
  }
  if (st === 'cardigan') {
    s += P('M100 176 L100 224', 'none');
    for (const y of [190, 204, 218]) s += `<circle cx="106" cy="${y}" r="3" fill="#f4e9c8" stroke="${INK}" stroke-width="2"/>`;
  }
  if (st === 'scialle') {
    const sc = a.vestito?.scialle || '#c9a0dc';
    s += P('M20 222 C30 182 70 168 100 184 C130 168 170 182 180 222 C150 204 120 206 100 214 C80 206 50 204 20 222 Z', sc);
    for (let i = 0; i < 6; i++) s += `<path d="M${40 + i * 24} ${212 - (i % 2) * 4} l-3 10" stroke="${INK}" stroke-width="2.5" stroke-linecap="round"/>`;
  }
  if (st === 'giacca_pelle') {
    s += P('M14 224 C18 190 46 172 78 169 L92 224 Z', '#2a2430');
    s += P('M186 224 C182 190 154 172 122 169 L108 224 Z', '#2a2430');
    s += `<path d="M40 190 q10 -6 22 -4 M150 186 q10 6 16 16" stroke="#6d6778" stroke-width="3" fill="none" stroke-linecap="round"/>`;
  }
  if (st === 'tunica') {
    for (const [x, y] of [[40, 200], [70, 214], [140, 206], [162, 196], [118, 220]])
      s += `<path d="M${x} ${y - 6} l2 4 4 1 -4 2 -2 5 -2 -5 -4 -2 4 -1 z" fill="#ffd166"/>`;
  }
  if (st === 'vestaglia') {
    for (const [x, y] of [[36, 204], [62, 192], [136, 200], [160, 212], [110, 216]])
      s += `<circle cx="${x}" cy="${y}" r="5" fill="${shade(c, 0.18)}" stroke="${INK}" stroke-width="2"/>`;
  }
  if (st === 'divisa') {
    s += `<rect x="128" y="186" width="30" height="10" rx="2" fill="#e8412c" stroke="${INK}" stroke-width="2.5"/><rect x="128" y="196" width="30" height="8" rx="2" fill="#2f9e5b" stroke="${INK}" stroke-width="2.5"/>`;
    s += `<circle cx="136" cy="214" r="6" fill="#f2b33d" stroke="${INK}" stroke-width="2.5"/><circle cx="152" cy="214" r="6" fill="#f2b33d" stroke="${INK}" stroke-width="2.5"/>`;
  }
  return s;
}

function neckAndTie(a, skin) {
  let s = P('M84 140 L84 176 Q100 186 116 176 L116 140 Z', skin);
  s += PN('M84 150 Q100 166 116 150 L116 160 Q100 172 84 160 Z', shade(skin, -0.12));
  const ex = a.extra || [];
  if (ex.includes('cravatta')) s += P('M94 178 L106 178 L110 188 L104 222 L96 222 L90 188 Z', a.cravatta || '#8f2d3a');
  if (ex.includes('papillon')) s += P('M100 182 L84 174 L84 190 Z M100 182 L116 174 L116 190 Z', a.cravatta || '#e8412c') + `<circle cx="100" cy="182" r="4" fill="${a.cravatta || '#e8412c'}" stroke="${INK}" stroke-width="3"/>`;
  if (ex.includes('catena_oro')) {
    s += `<path d="M76 172 Q100 204 124 172" fill="none" stroke="#c98d1b" stroke-width="9" stroke-linecap="round"/>`;
    s += `<path d="M76 172 Q100 204 124 172" fill="none" stroke="#ffd34d" stroke-width="5" stroke-dasharray="5 3" stroke-linecap="round"/>`;
    s += `<circle cx="100" cy="196" r="8" fill="#ffd34d" stroke="${INK}" stroke-width="3"/><text x="100" y="200" font-size="10" font-weight="900" text-anchor="middle" fill="${INK}">P</text>`;
  }
  if (ex.includes('collana_perle')) for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    const x = 78 + t * 44;
    const y = 174 + Math.sin(t * Math.PI) * 18;
    s += `<circle cx="${x}" cy="${y}" r="4" fill="#fffaf0" stroke="${INK}" stroke-width="2"/>`;
  }
  return s;
}

// ------------------------------------------------------------------ testa
function headShape(forma) {
  switch (forma) {
    case 'lungo': return 'M100 36 C136 36 148 66 148 100 C148 140 128 160 100 160 C72 160 52 140 52 100 C52 66 64 36 100 36 Z';
    case 'squadrato': return 'M60 52 C74 40 126 40 140 52 C152 64 152 120 146 138 C138 156 122 160 100 160 C78 160 62 156 54 138 C48 120 48 64 60 52 Z';
    case 'tondo': return 'M100 42 C138 42 156 70 156 102 C156 136 132 158 100 158 C68 158 44 136 44 102 C44 70 62 42 100 42 Z';
    case 'piccolo': return 'M100 54 C134 54 150 78 150 106 C150 136 128 156 100 156 C72 156 50 136 50 106 C50 78 66 54 100 54 Z';
    default: return 'M100 40 C136 40 152 68 152 100 C152 136 130 160 100 160 C70 160 48 136 48 100 C48 68 64 40 100 40 Z';
  }
}

function hairBack(h, col) {
  switch (h) {
    case 'crocchia': return `<circle cx="100" cy="34" r="20" fill="${col}" stroke="${INK}" stroke-width="${SW}"/>` + `<path d="M88 30 q12 -10 24 0" stroke="${shade(col, -0.2)}" stroke-width="3" fill="none"/>`;
    case 'lunghi': return P('M46 96 C40 150 44 190 60 200 L140 200 C156 190 160 150 154 96 Z', col);
    case 'caschetto': return P('M44 92 C40 130 44 150 58 158 L142 158 C156 150 160 130 156 92 Z', col);
    case 'cotonati': return P('M34 108 C20 70 46 22 100 20 C154 22 180 70 166 108 C176 128 160 146 150 140 L50 140 C40 146 24 128 34 108 Z', col);
    default: return '';
  }
}

function hairFront(h, col, a) {
  const d = shade(col, -0.18);
  switch (h) {
    case 'corti':
    case 'brizzolati':
      return P('M48 98 C44 56 70 34 102 34 C134 34 158 56 152 98 C146 80 136 66 118 62 C100 72 76 66 62 64 C54 74 50 86 48 98 Z', col) +
        (h === 'brizzolati' ? `<path d="M70 48 q14 -6 26 -4 M112 46 q14 2 22 10" stroke="#f4f1ea" stroke-width="3" fill="none" stroke-linecap="round"/>` : '');
    case 'crocchia':
      return P('M50 96 C46 58 72 40 100 40 C128 40 154 58 150 96 C142 70 124 58 100 60 C76 58 58 70 50 96 Z', col) + `<path d="M74 52 q26 -10 52 0" stroke="${d}" stroke-width="3" fill="none"/>`;
    case 'riporto':
      return `<path d="M52 92 C52 70 60 60 72 58" fill="none" stroke="${INK}" stroke-width="${SW}"/>` +
        P('M60 64 C80 50 120 46 146 66 C128 60 106 60 92 64 C82 66 70 68 60 64 Z', col) + P('M150 92 C152 74 148 66 140 62', 'none');
    case 'gel':
      return P('M48 94 C42 52 70 30 104 30 C140 30 160 52 152 94 C148 74 140 60 128 56 C112 50 86 50 68 58 C58 66 52 78 48 94 Z', col) +
        `<path d="M70 44 C90 36 116 36 136 46 M66 54 C88 44 118 44 140 56" stroke="${shade(col, 0.35)}" stroke-width="3" fill="none" stroke-linecap="round"/>`;
    case 'ricci':
    case 'cotonati': {
      let s = '';
      const pts = h === 'ricci' ? [[56, 70], [70, 50], [90, 40], [112, 40], [132, 50], [146, 70], [152, 90], [48, 90]] : [[52, 78], [62, 54], [84, 38], [110, 34], [134, 42], [150, 62], [154, 84], [46, 92]];
      for (const [x, y] of pts) s += `<circle cx="${x}" cy="${y}" r="${h === 'ricci' ? 14 : 18}" fill="${col}" stroke="${INK}" stroke-width="${SW}"/>`;
      s += PN(h === 'ricci' ? 'M56 74 C70 52 130 52 146 74 L146 84 C120 64 80 64 56 84 Z' : 'M50 82 C70 50 130 50 152 82 L152 92 C120 66 80 66 50 92 Z', col);
      return s;
    }
    case 'caschetto':
      return P('M46 104 C42 56 72 38 100 38 C128 38 158 56 154 104 C150 92 146 80 140 74 C120 82 80 82 60 74 C54 80 50 92 46 104 Z', col);
    case 'lunghi':
      return P('M46 110 C40 56 70 36 100 36 C130 36 160 56 154 110 C148 84 136 66 116 60 C108 72 86 76 66 70 C56 82 50 96 46 110 Z', col);
    case 'cresta':
      return P('M54 86 C50 60 66 44 84 40 L80 22 L96 36 L100 16 L110 36 L126 22 L122 42 C140 48 150 64 146 86 C134 70 110 62 96 64 C80 64 64 72 54 86 Z', col);
    case 'bambino':
      return P('M50 100 C46 64 72 50 100 50 C130 50 154 66 150 100 C140 84 126 76 112 76 L104 66 L96 78 C80 78 60 84 50 100 Z', col);
    default:
      return '';
  }
}

function hat(a) {
  const c = a.cappello;
  if (!c) return '';
  if (c === 'turbante') {
    return P('M44 82 C40 40 70 20 100 20 C130 20 160 40 156 82 C140 70 120 66 100 66 C80 66 60 70 44 82 Z', '#7a3cc2') +
      `<path d="M52 66 C80 44 124 44 150 64 M50 52 C80 30 124 30 152 50" stroke="#a974e8" stroke-width="5" fill="none" stroke-linecap="round"/>` +
      `<path d="M100 60 l10 -14 -10 -14 -10 14 z" fill="#ff4fa3" stroke="${INK}" stroke-width="3"/>` + P('M100 32 C106 18 116 14 122 18', 'none');
  }
  if (c === 'basco') {
    return P('M40 74 C36 48 70 34 104 36 C140 38 166 52 160 70 C140 64 100 62 40 74 Z', '#556b2f') +
      `<circle cx="70" cy="60" r="8" fill="#f2b33d" stroke="${INK}" stroke-width="3"/>` + P('M48 76 L156 72', 'none');
  }
  if (c === 'fedora') {
    return P('M30 78 C60 66 140 66 170 78 C160 86 40 86 30 78 Z', '#4a4552') + P('M58 74 C56 44 70 30 100 30 C130 30 144 44 142 74 Z', '#5a5563') +
      `<path d="M58 66 L142 66" stroke="#2a2430" stroke-width="8"/>`;
  }
  if (c === 'cappellino') {
    return P('M50 80 C48 50 72 36 100 36 C128 36 152 50 150 80 Z', a.cappelloColore || '#e8412c') + P('M140 76 C160 72 178 76 186 84 C170 86 150 86 140 82 Z', shade(a.cappelloColore || '#e8412c', -0.15));
  }
  if (c === 'bigodini') {
    let s = '';
    for (const [x, y, col] of [[66, 50, '#ff8fb8'], [86, 38, '#7fd1ff'], [110, 36, '#ffd166'], [132, 46, '#ff8fb8'], [146, 66, '#7fd1ff'], [54, 70, '#ffd166']])
      s += `<rect x="${x - 10}" y="${y - 7}" width="20" height="14" rx="6" fill="${col}" stroke="${INK}" stroke-width="3" transform="rotate(${(x - 100) / 3} ${x} ${y})"/>`;
    return s;
  }
  return '';
}

function facialHair(a, col) {
  const f = a.peli;
  const d = shade(col, -0.1);
  if (!f) return '';
  if (f === 'baffi') return P('M78 124 C86 116 96 118 100 122 C104 118 114 116 122 124 C114 128 106 128 100 126 C94 128 86 128 78 124 Z', col);
  if (f === 'baffoni') return P('M66 118 C74 128 86 116 100 120 C114 116 126 128 134 118 C138 126 132 136 120 132 C110 130 104 126 100 126 C96 126 90 130 80 132 C68 136 62 126 66 118 Z', col);
  if (f === 'barba_lunga') return P('M54 112 C56 150 76 196 100 206 C124 196 144 150 146 112 C138 130 120 140 100 140 C80 140 62 130 54 112 Z', col) +
    `<path d="M84 160 q6 16 2 30 M100 160 q2 20 0 38 M116 160 q-6 16 -2 30" stroke="${d}" stroke-width="3" fill="none" stroke-linecap="round"/>` +
    P('M76 122 C86 114 96 118 100 122 C104 118 114 114 124 122 C114 128 86 128 76 122 Z', col);
  if (f === 'pizzetto') return P('M92 146 C94 158 106 158 108 146 C104 150 96 150 92 146 Z', col) + P('M84 124 C92 118 108 118 116 124 C108 126 92 126 84 124 Z', col);
  if (f === 'barbetta') return PN('M56 112 C58 150 80 160 100 160 C120 160 142 150 144 112 C136 140 120 146 100 146 C80 146 64 140 56 112 Z', d, 'opacity=".55"');
  return '';
}

function glasses(a) {
  const g = a.occhiali;
  if (!g) return '';
  if (g === 'sole') return P('M62 92 L94 92 L92 110 C90 116 66 116 64 110 Z', '#141019') + P('M106 92 L138 92 L136 110 C134 116 110 116 108 110 Z', '#141019') + P('M94 96 L106 96', 'none') +
    `<path d="M70 98 l10 0 M114 98 l10 0" stroke="#ff4fa3" stroke-width="3" stroke-linecap="round" opacity=".8"/>` + P('M62 94 L48 98 M138 94 L152 98', 'none');
  const y = g === 'mezzaluna' ? 112 : 102;
  const lens = g === 'quadrati'
    ? `<rect x="64" y="${y - 12}" width="28" height="22" rx="4" fill="#cfe8ff" fill-opacity=".25" stroke="${INK}" stroke-width="${SW}"/><rect x="108" y="${y - 12}" width="28" height="22" rx="4" fill="#cfe8ff" fill-opacity=".25" stroke="${INK}" stroke-width="${SW}"/>`
    : g === 'mezzaluna'
      ? P(`M64 ${y} L92 ${y} C92 ${y + 12} 64 ${y + 12} 64 ${y} Z`, '#cfe8ff', 'fill-opacity=".3"') + P(`M108 ${y} L136 ${y} C136 ${y + 12} 108 ${y + 12} 108 ${y} Z`, '#cfe8ff', 'fill-opacity=".3"')
      : `<circle cx="80" cy="${y}" r="${g === 'tondi_grandi' ? 19 : 15}" fill="#cfe8ff" fill-opacity=".25" stroke="${INK}" stroke-width="${SW}"/><circle cx="120" cy="${y}" r="${g === 'tondi_grandi' ? 19 : 15}" fill="#cfe8ff" fill-opacity=".25" stroke="${INK}" stroke-width="${SW}"/>`;
  let s = lens + P(`M${g === 'quadrati' ? 92 : 95} ${y - 2} Q100 ${y - 6} ${g === 'quadrati' ? 108 : 105} ${y - 2}`, 'none');
  s += P(`M${g === 'tondi_grandi' ? 61 : 64} ${y - 2} L48 ${y - 4} M${g === 'tondi_grandi' ? 139 : 136} ${y - 2} L152 ${y - 4}`, 'none');
  if (a.extra?.includes('catenella')) s += `<path d="M48 ${y - 2} C40 150 70 176 100 178 C130 176 160 150 152 ${y - 2}" stroke="#c98d1b" stroke-width="2.5" fill="none" stroke-dasharray="3 3"/>`;
  return s;
}

function extrasOnFace(a, skin) {
  const ex = a.extra || [];
  let s = '';
  if (ex.includes('rughe')) s += `<path d="M58 106 l-6 -2 M58 112 l-6 1 M142 106 l6 -2 M142 112 l6 1 M86 70 q14 -4 28 0 M84 76 q16 -4 32 0" stroke="${shade(skin, -0.3)}" stroke-width="2.5" fill="none" stroke-linecap="round"/>`;
  if (ex.includes('lentiggini')) for (const [x, y] of [[70, 118], [76, 122], [66, 124], [130, 118], [124, 122], [134, 124]]) s += `<circle cx="${x}" cy="${y}" r="1.8" fill="${shade(skin, -0.35)}"/>`;
  if (ex.includes('neo')) s += `<circle cx="126" cy="132" r="3" fill="${INK}"/>`;
  if (ex.includes('brufolo')) s += `<circle cx="132" cy="80" r="4" fill="#ff6b6b" stroke="${INK}" stroke-width="2"/>`;
  if (ex.includes('occhiaie')) s += `<path d="M70 114 q10 6 20 0 M110 114 q10 6 20 0" stroke="#8a6fa8" stroke-width="3" fill="none" stroke-linecap="round" opacity=".7"/>`;
  return s;
}

function sideExtras(a) {
  const ex = a.extra || [];
  let s = '';
  if (ex.includes('orecchini_perla')) s += `<circle cx="46" cy="122" r="6" fill="#fffaf0" stroke="${INK}" stroke-width="3"/><circle cx="154" cy="122" r="6" fill="#fffaf0" stroke="${INK}" stroke-width="3"/>`;
  if (ex.includes('gessetto')) s += `<rect x="146" y="72" width="26" height="8" rx="3" fill="#fbfbf6" stroke="${INK}" stroke-width="3" transform="rotate(-30 159 76)"/>`;
  if (ex.includes('penna_rossa')) s += `<rect x="146" y="70" width="34" height="6" rx="2" fill="#e8412c" stroke="${INK}" stroke-width="3" transform="rotate(-35 163 73)"/>`;
  if (ex.includes('penna')) s += `<rect x="140" y="190" width="6" height="26" rx="2" fill="#2b3a67" stroke="${INK}" stroke-width="2.5"/>`;
  if (ex.includes('cuffie')) {
    s += P('M40 100 C30 4 170 4 160 100', 'none', 'stroke-width="10"') + `<path d="M40 100 C30 4 170 4 160 100" fill="none" stroke="#38d39f" stroke-width="4.5"/>`;
    s += `<rect x="30" y="90" width="22" height="34" rx="9" fill="#2a2430" stroke="${INK}" stroke-width="${SW}"/><rect x="148" y="90" width="22" height="34" rx="9" fill="#2a2430" stroke="${INK}" stroke-width="${SW}"/>`;
    s += `<rect x="34" y="98" width="6" height="18" rx="3" fill="#38d39f"/><rect x="160" y="98" width="6" height="18" rx="3" fill="#38d39f"/>`;
    s += P('M40 122 C44 142 60 148 78 144', 'none') + `<circle cx="80" cy="144" r="5" fill="#2a2430" stroke="${INK}" stroke-width="3"/>`;
  }
  if (ex.includes('sudore')) s += `<path d="M150 70 C144 80 146 88 152 88 C158 88 158 80 150 70 Z" fill="#8fd3ff" stroke="${INK}" stroke-width="2.5"/>`;
  return s;
}

// ------------------------------------------------------------------ parti dinamiche
function eyes(exp, a) {
  const big = a.occhi === 'grandi';
  const rx = big ? 13.5 : 11;
  const ry = big ? 14.5 : exp === 'sorpreso' ? 14 : 12;
  const py = { sospettoso: 2, annoiato: 3, triste: 2 }[exp] || 0;
  const px = { sospettoso: 3, confuso: -2 }[exp] || 0;
  const pr = exp === 'sorpreso' ? 4 : big ? 7 : 5.8;
  let s = '';
  for (const cx of [80, 120]) {
    s += `<g class="eye" style="transform-origin:${cx}px 102px">`;
    if (a.occhi === 'puntini') s += `<ellipse cx="${cx}" cy="102" rx="5" ry="6" fill="${INK}"/>`;
    else {
      s += `<ellipse cx="${cx}" cy="102" rx="${rx}" ry="${ry}" fill="#fff" stroke="${INK}" stroke-width="3.2"/>`;
      s += `<circle cx="${cx + px}" cy="${102 + py}" r="${pr}" fill="${a.iride || INK}"/>`;
      if (a.iride) s += `<circle cx="${cx + px}" cy="${102 + py}" r="${pr * 0.5}" fill="${INK}"/>`;
      s += `<circle cx="${cx + px + 1.8}" cy="${102 + py - 2}" r="1.6" fill="#fff"/>`;
    }
    s += `</g>`;
  }
  // palpebre per espressioni socchiuse
  const lid = { sospettoso: 7, annoiato: 9, felice: 0, furioso: 5 }[exp];
  if (lid) for (const cx of [80, 120]) s += P(`M${cx - rx - 1} ${102 - ry + lid} L${cx + rx + 1} ${102 - ry + lid} L${cx + rx + 1} ${102 - ry - 3} L${cx - rx - 1} ${102 - ry - 3} Z`, a.pelle, 'stroke-width="3"');
  if (exp === 'felice') for (const cx of [80, 120]) s += PN(`M${cx - rx - 2} ${108} Q${cx} ${100} ${cx + rx + 2} ${108} L${cx + rx + 2} ${116} L${cx - rx - 2} ${116} Z`, a.pelle) + P(`M${cx - rx} ${108} Q${cx} ${102} ${cx + rx} ${108}`, 'none', 'stroke-width="3"');
  return s;
}

function brows(exp, col) {
  const B = {
    neutro: [[66, 84, 92, 82], [108, 82, 134, 84]],
    felice: [[66, 82, 92, 78], [108, 78, 134, 82]],
    sospettoso: [[66, 86, 92, 86], [108, 80, 134, 76]],
    arrabbiato: [[66, 80, 94, 90], [106, 90, 134, 80]],
    furioso: [[64, 78, 96, 94], [104, 94, 136, 78]],
    triste: [[66, 86, 92, 78], [108, 78, 134, 86]],
    sorpreso: [[66, 74, 92, 70], [108, 70, 134, 74]],
    confuso: [[66, 78, 92, 84], [108, 76, 134, 72]],
    annoiato: [[66, 88, 92, 88], [108, 88, 134, 88]],
  }[exp] || [[66, 84, 92, 82], [108, 82, 134, 84]];
  return B.map(([x1, y1, x2, y2]) => `<path d="M${x1} ${y1} Q${(x1 + x2) / 2} ${Math.min(y1, y2) - 4} ${x2} ${y2}" fill="none" stroke="${col}" stroke-width="7" stroke-linecap="round"/>`).join('');
}

function mouth(exp, open, a) {
  const lip = a.rossetto ? '#c2304a' : INK;
  const w = { felice: 22, furioso: 18, sorpreso: 10, triste: 16 }[exp] || 16;
  const curve = { felice: 10, arrabbiato: -6, furioso: -8, triste: -9, sospettoso: -2, annoiato: 0, confuso: 3, sorpreso: 0, neutro: 3 }[exp] ?? 2;
  const y = 136;
  const o = Math.max(0, Math.min(1, open));
  if (o < 0.12 && exp !== 'sorpreso') {
    if (exp === 'confuso') return `<path d="M${100 - w} ${y + 2} q8 -6 14 0 t14 0 t14 0" fill="none" stroke="${lip}" stroke-width="4.5" stroke-linecap="round"/>`;
    if (exp === 'sospettoso') return `<path d="M${100 - w} ${y} L${100 + w} ${y - 4}" fill="none" stroke="${lip}" stroke-width="4.5" stroke-linecap="round"/>`;
    return `<path d="M${100 - w} ${y - curve * 0.2} Q100 ${y + curve} ${100 + w} ${y - curve * 0.2}" fill="none" stroke="${lip}" stroke-width="4.5" stroke-linecap="round"/>`;
  }
  const h = exp === 'sorpreso' ? 10 + o * 8 : 4 + o * 18;
  const ww = exp === 'sorpreso' ? 9 + o * 3 : w * (0.75 + o * 0.25);
  const top = y - h * 0.35 - curve * 0.25;
  const bot = y + h * 0.65 + curve * 0.4;
  const d = `M${100 - ww} ${y - curve * 0.2} Q100 ${top - 4} ${100 + ww} ${y - curve * 0.2} Q100 ${bot + 6} ${100 - ww} ${y - curve * 0.2} Z`;
  let s = `<path d="${d}" fill="#5a1f2b" stroke="${lip}" stroke-width="4" stroke-linejoin="round"/>`;
  if (o > 0.3) s += `<ellipse cx="100" cy="${bot - 3}" rx="${ww * 0.5}" ry="${h * 0.22}" fill="#e46a86"/>`;
  if (o > 0.2 && !a.sdentato) s += `<path d="M${100 - ww * 0.7} ${y - curve * 0.2 - 1} Q100 ${top} ${100 + ww * 0.7} ${y - curve * 0.2 - 1} L${100 + ww * 0.6} ${y - curve * 0.2 + 4} L${100 - ww * 0.6} ${y - curve * 0.2 + 4} Z" fill="#fff"/>`;
  if (a.dente_oro && o > 0.2) s += `<rect x="104" y="${y - curve * 0.2 - 1}" width="6" height="5" fill="#ffd34d"/>`;
  return s;
}

function moodMarks(exp) {
  if (exp === 'furioso' || exp === 'arrabbiato')
    return `<g transform="translate(140 56) scale(${exp === 'furioso' ? 1.2 : 0.9})"><path d="M-8 -2 q4 -2 6 -8 M2 -10 q2 6 8 6 M8 4 q-6 0 -8 8 M-2 10 q-2 -6 -8 -6" stroke="#e8412c" stroke-width="4" fill="none" stroke-linecap="round"/></g>`;
  if (exp === 'confuso') return `<text x="148" y="62" font-family="Bowlby One, sans-serif" font-size="26" fill="${INK}">?</text>`;
  if (exp === 'felice') return `<ellipse cx="68" cy="124" rx="10" ry="6" fill="#ff7a8a" opacity=".45"/><ellipse cx="132" cy="124" rx="10" ry="6" fill="#ff7a8a" opacity=".45"/>`;
  if (exp === 'sorpreso') return `<path d="M150 46 l4 10 M160 52 l-8 6 M140 44 l2 10" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`;
  if (exp === 'triste') return `<path d="M128 112 C124 120 126 126 130 126 C134 126 134 120 128 112 Z" fill="#8fd3ff" stroke="${INK}" stroke-width="2"/>`;
  return '';
}

// ------------------------------------------------------------------ piccione (easter egg)
function pigeon(exp, open) {
  const o = Math.max(0, Math.min(1, open));
  return `
  ${P('M14 224 C24 176 60 160 100 160 C140 160 176 176 186 224 Z', '#8d97a8')}
  ${PN('M60 176 C80 168 120 168 140 176 C130 196 70 196 60 176 Z', '#5fa58c', 'opacity=".9"')}
  ${PN('M70 172 C90 166 110 166 130 172 C120 184 80 184 70 172 Z', '#a05fbf', 'opacity=".8"')}
  ${P('M100 40 C140 40 156 74 152 106 C148 140 126 166 100 166 C74 166 52 140 48 106 C44 74 60 40 100 40 Z', '#9aa4b5')}
  <g class="eye" style="transform-origin:76px 92px"><circle cx="76" cy="92" r="12" fill="#ff8a3d" stroke="${INK}" stroke-width="3.2"/><circle cx="76" cy="92" r="5" fill="${INK}"/></g>
  <g class="eye" style="transform-origin:124px 92px"><circle cx="124" cy="92" r="12" fill="#ff8a3d" stroke="${INK}" stroke-width="3.2"/><circle cx="124" cy="92" r="5" fill="${INK}"/></g>
  ${exp === 'arrabbiato' || exp === 'furioso' ? P('M62 76 L90 84 M138 76 L110 84', 'none', 'stroke-width="5"') : ''}
  ${P(`M86 112 L114 112 L100 ${126} Z`, '#f2b33d')}
  ${P(`M88 ${118 + o * 4} L112 ${118 + o * 4} L100 ${132 + o * 12} Z`, '#e09a1f')}
  <ellipse cx="100" cy="110" rx="9" ry="4" fill="#fff" stroke="${INK}" stroke-width="2"/>`;
}

// ------------------------------------------------------------------ API
export class Face {
  constructor(container, look) {
    this.look = look || {};
    this.exp = 'neutro';
    this.open = 0;
    this.el = document.createElementNS(NS, 'svg');
    this.el.setAttribute('viewBox', '0 0 200 224');
    this.el.setAttribute('class', 'face-svg');
    this.el.setAttribute('role', 'img');
    this.el.setAttribute('aria-label', look?.nome || 'chiamante');
    container.innerHTML = '';
    container.appendChild(this.el);
    this.render(true);
    this._blink();
  }

  render() {
    const a = this.look;
    if (a.tipo === 'piccione') {
      this.el.innerHTML = pigeon(this.exp, this.open);
      return;
    }
    const skin = a.pelle || '#f1c7a1';
    const hairCol = a.capelli?.colore || '#3b2a20';
    const hairStyle = a.capelli?.stile || 'corti';
    const head = headShape(a.forma);
    this.el.innerHTML = `
      <g class="body">${clothes(a)}${neckAndTie(a, skin)}</g>
      <g class="head">
        ${hairBack(hairStyle, hairCol)}
        <circle cx="48" cy="106" r="11" fill="${skin}" stroke="${INK}" stroke-width="${SW}"/>
        <circle cx="152" cy="106" r="11" fill="${skin}" stroke="${INK}" stroke-width="${SW}"/>
        ${P(head, skin)}
        ${PN('M128 52 C150 70 156 110 140 140 C130 154 116 158 104 158 C130 140 140 100 128 52 Z', shade(skin, -0.1), 'opacity=".6"')}
        ${extrasOnFace(a, skin)}
        ${a.peli === 'barbetta' || a.peli === 'barba_lunga' ? facialHair(a, a.colorePeli || hairCol) : ''}
        <g class="mouth">${mouth(this.exp, this.open, a)}</g>
        ${a.naso === 'patata'
          ? `<ellipse cx="100" cy="118" rx="10" ry="8" fill="${shade(skin, -0.05)}" stroke="${INK}" stroke-width="3.2"/>`
          : P('M98 102 C94 112 92 118 98 121 C102 123 106 121 106 119', 'none', 'stroke-width="3.2"')}
        ${['baffi', 'baffoni', 'pizzetto'].includes(a.peli) ? facialHair(a, a.colorePeli || hairCol) : ''}
        <g class="eyes">${eyes(this.exp, { ...a, pelle: skin })}</g>
        ${hairFront(hairStyle, hairCol, a)}
        <g class="brows">${brows(this.exp, a.colorePeli || shade(hairCol, -0.1))}</g>
        ${glasses(a)}
        ${hat(a)}
        ${sideExtras(a)}
        ${moodMarks(this.exp)}
      </g>`;
  }

  setExpression(exp) {
    if (exp === this.exp) return;
    this.exp = EXPRESSIONS.includes(exp) ? exp : 'neutro';
    this.render();
  }

  /** 0..1, chiamato a ogni frame dal livello audio */
  setMouth(v) {
    const q = Math.round(Math.min(1, v) * 4) / 4; // 5 posizioni: evita di ridisegnare a ogni frame
    if (q === this.open) return;
    this.open = q;
    const a = this.look;
    if (a.tipo === 'piccione') return this.render();
    const m = this.el.querySelector('.mouth');
    if (m) m.innerHTML = mouth(this.exp, q, a);
    const head = this.el.querySelector('.head');
    if (head) head.style.transform = `translateY(${q * 1.5}px) rotate(${(q - 0.3) * 1.2}deg)`;
  }

  _blink() {
    clearTimeout(this._bt);
    this._bt = setTimeout(() => {
      if (!this.el.isConnected) return;
      this.el.classList.add('blink');
      setTimeout(() => this.el.classList.remove('blink'), 130);
      this._blink();
    }, 1800 + Math.random() * 3200);
  }

  destroy() {
    clearTimeout(this._bt);
    this.el.remove();
  }
}

/** SVG statico (per anteprime, lista chiamate, schede). */
export function faceMarkup(look, exp = 'neutro') {
  const div = document.createElement('div');
  const f = new Face(div, look);
  f.setExpression(exp);
  clearTimeout(f._bt);
  return div.innerHTML;
}
