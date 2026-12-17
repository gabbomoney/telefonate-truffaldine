// Sfondo del desktop "SbraitOS": golfo di notte, vulcano fumante, luna-pizza, insegna al neon.
export function wallpaperSVG() {
  const stars = Array.from({ length: 70 }, (_, i) => {
    const x = (i * 137.5) % 1600;
    const y = (i * 71.3) % 430;
    const r = (i % 5 === 0 ? 2.2 : 1.2);
    return `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${r}" fill="#fff4e0" opacity="${0.35 + (i % 4) * 0.15}"/>`;
  }).join('');
  const waves = Array.from({ length: 14 }, (_, i) => {
    const y = 700 + i * 16;
    return `<path d="M0 ${y} Q 100 ${y - 6} 200 ${y} T 400 ${y} T 600 ${y} T 800 ${y} T 1000 ${y} T 1200 ${y} T 1400 ${y} T 1600 ${y}" fill="none" stroke="#3b2a6e" stroke-width="3" opacity="${0.5 - i * 0.025}"/>`;
  }).join('');
  return `
<svg class="wallpaper" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="wpSky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#140f2b"/><stop offset=".55" stop-color="#3a1f5c"/><stop offset=".8" stop-color="#b8325a"/><stop offset="1" stop-color="#f08a4b"/>
    </linearGradient>
    <linearGradient id="wpSea" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#2a1b52"/><stop offset="1" stop-color="#120c25"/>
    </linearGradient>
    <radialGradient id="wpGlow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffd166" stop-opacity=".55"/><stop offset="1" stop-color="#ffd166" stop-opacity="0"/></radialGradient>
    <pattern id="wpDots" width="10" height="10" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.2" fill="#fff" opacity=".07"/></pattern>
  </defs>
  <rect width="1600" height="1000" fill="url(#wpSky)"/>
  ${stars}
  <circle cx="1180" cy="250" r="230" fill="url(#wpGlow)"/>
  <g transform="translate(1180 250)">
    <circle r="120" fill="#f6c15a" stroke="#1e1a2b" stroke-width="8"/>
    <circle r="100" fill="#ffd98a"/>
    <circle cx="-40" cy="-30" r="17" fill="#e8412c" stroke="#1e1a2b" stroke-width="5"/>
    <circle cx="35" cy="-45" r="14" fill="#e8412c" stroke="#1e1a2b" stroke-width="5"/>
    <circle cx="10" cy="20" r="18" fill="#e8412c" stroke="#1e1a2b" stroke-width="5"/>
    <circle cx="-50" cy="40" r="13" fill="#e8412c" stroke="#1e1a2b" stroke-width="5"/>
    <circle cx="55" cy="35" r="12" fill="#e8412c" stroke="#1e1a2b" stroke-width="5"/>
    <path d="M-20 -70 q8 -10 18 -2 M60 -5 q8 6 4 16 M-70 0 q-6 10 4 16" stroke="#2f9e5b" stroke-width="7" fill="none" stroke-linecap="round"/>
  </g>
  <path d="M180 690 L470 330 Q500 300 530 330 L560 360 Q590 330 620 370 L900 690 Z" fill="#241640" stroke="#1e1a2b" stroke-width="6"/>
  <path d="M440 370 Q470 340 500 352 Q520 336 545 362 L560 380 Q530 368 505 380 Q480 366 440 390 Z" fill="#3a2563"/>
  <g fill="#6a5a8e" opacity=".55">
    <circle cx="505" cy="280" r="34"/><circle cx="540" cy="235" r="42"/><circle cx="590" cy="185" r="50"/><circle cx="660" cy="150" r="56"/>
  </g>
  <rect y="690" width="1600" height="310" fill="url(#wpSea)"/>
  ${waves}
  <path d="M1090 700 L1270 700 L1250 990 L1110 990 Z" fill="#ffd166" opacity=".08"/>
  <g transform="translate(0 0)">
    <path d="M0 640 L60 640 L60 600 L110 600 L110 560 L150 560 L150 610 L210 610 L210 650 L270 650 L270 690 L0 690 Z" fill="#170f2e" stroke="#1e1a2b" stroke-width="4"/>
    <path d="M1600 620 L1500 620 L1500 580 L1450 580 L1450 640 L1380 640 L1380 690 L1600 690 Z" fill="#170f2e" stroke="#1e1a2b" stroke-width="4"/>
    ${[[70, 615], [90, 615], [125, 580], [175, 625], [230, 665], [1470, 600], [1520, 640], [1560, 640], [1400, 660]].map(([x, y]) => `<rect x="${x}" y="${y}" width="9" height="12" fill="#ffd166" opacity=".9"/>`).join('')}
  </g>
  <g transform="translate(1250 560) rotate(-4)">
    <rect x="-8" y="-6" width="300" height="86" rx="16" fill="#120c25" stroke="#ff4fa3" stroke-width="5" opacity=".95"/>
    <text x="142" y="36" text-anchor="middle" font-family="Bowlby One, sans-serif" font-size="30" fill="#ff4fa3" style="filter:drop-shadow(0 0 8px #ff4fa3)">IL FORNO</text>
    <text x="142" y="70" text-anchor="middle" font-family="Bowlby One, sans-serif" font-size="30" fill="#3fe0d0" style="filter:drop-shadow(0 0 8px #3fe0d0)">RIBELLE</text>
  </g>
  <rect width="1600" height="1000" fill="url(#wpDots)"/>
  <text x="60" y="960" font-family="Bowlby One, sans-serif" font-size="44" fill="#fff4e0" opacity=".12">SbraitOS 3.1 — "Lavorare stanca, ma paga poco"</text>
</svg>`;
}
