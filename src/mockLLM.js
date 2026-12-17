// LLM finto a regole: permette di giocare e testare senza nessuna chiave API.
// Usa le liste "alza_fiducia" / "abbassa_fiducia" del JSON del personaggio.

import { clamp } from './callLogic.js';

const REAZIONI_SU = [
  'Ah, ecco, così sì che ci intendiamo!',
  'Mh, questa mi piace.',
  'Vedi che quando vuoi sei una persona a modo?',
  'Ah! Finalmente qualcuno che capisce.',
];
const REAZIONI_GIU = [
  'Eh no, eh. Così non mi piace per niente.',
  'Ma che sta dicendo? Mi sta già antipatico.',
  'Mmh... qui qualcosa non mi torna.',
  'Guardi che io riattacco, eh!',
];
const REAZIONI_NEUTRE = ['E quindi?', 'Mh. Vada avanti.', 'Non ho capito bene, ripeta.', 'Sì sì... e poi?'];

function norm(s) {
  return ' ' + s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '') + ' ';
}

export function scoreText(char, text) {
  const t = norm(text);
  let delta = 0;
  const motivi = [];
  const scan = (list) => {
    for (const f of list || []) {
      if (f.parole.some((w) => t.includes(norm(w).trim()))) {
        delta += f.delta;
        motivi.push(f.motivo);
      }
    }
  };
  scan(char.alza_fiducia);
  scan(char.abbassa_fiducia);
  // frasi lunghe e articolate = un pochino meglio; monosillabi = peggio
  const words = text.trim().split(/\s+/).length;
  if (words >= 8) delta += 3;
  if (words <= 2) delta -= 3;
  return { delta: clamp(delta, -20, 20), motivi };
}

export async function mockCallerTurn(char, call, userText, rand = Math.random) {
  await new Promise((r) => setTimeout(r, 250 + rand() * 350));
  const { delta, motivi } = scoreText(char, userText);
  const pool = delta > 3 ? REAZIONI_SU : delta < -3 ? REAZIONI_GIU : REAZIONI_NEUTRE;
  const reaz = pool[Math.floor(rand() * pool.length)];
  const tipica = char.frasi_tipiche[1 + Math.floor(rand() * (char.frasi_tipiche.length - 1))];
  let risposta = rand() < 0.5 ? `${reaz} ${tipica}` : reaz;
  if (char.aspetto?.tipo === 'piccione' || char.id === 'signor-nessuno') risposta = char.frasi_tipiche[Math.floor(rand() * char.frasi_tipiche.length)];
  if (char.mai_codice) risposta = char.frasi_tipiche[1 + Math.floor(rand() * (char.frasi_tipiche.length - 1))];
  const nuovaFiducia = call.trust + delta;
  return JSON.stringify({
    risposta,
    delta_fiducia: delta,
    umore: delta > 3 ? 'felice' : delta < -10 ? 'arrabbiato' : delta < -3 ? 'sospettoso' : rand() < 0.5 ? 'neutro' : 'confuso',
    ha_dato_codice: nuovaFiducia >= (char.soglia_codice ?? 75),
    _debug: motivi,
  });
}

const BOSS_APERTURE = [
  'SILENZIO! *sbatte il pugno, una fetta di margherita vola via*',
  'Sedetevi. No, in piedi! *addenta una capricciosa*',
  'Allora, ragazzi miei... *mastica rumorosamente*',
];

export async function mockBossSpeech(stats, rand = Math.random) {
  await new Promise((r) => setTimeout(r, 300));
  const p = (a) => a[Math.floor(rand() * a.length)];
  const best = [...stats.players].sort((a, b) => b.money - a.money)[0];
  const worst = [...stats.players].sort((a, b) => a.money - b.money)[0];
  let s = p(BOSS_APERTURE) + ' ';
  if (stats.gara) {
    if (best && best.money > 0) s += `${best.name.toUpperCase()}! Con ${best.money} euro sei l'IMPIEGATO DEL MESE! La tua foto va sopra il forno, accanto a quella di mia madre! `;
    else s += `Nessuno ha incassato un euro! NEMMENO UNO! Vi pago in croste! `;
    if (worst && worst !== best) s += `${worst.name}, ultimo con ${worst.money} euro: tu da domani pieghi i cartoni delle pizze. `;
    const fined = stats.players.find((x) => x.fines > 0);
    if (fined) s += `E ${fined.name}, le multe te le scalo dallo stipendio con gli interessi! `;
    s += 'Ora fuori dal mio ufficio, che si fredda la margherita!';
  } else if (stats.passed) {
    s += `Avete fatto ${stats.money} euro su ${stats.quota}! Per una volta non mi fate venire l'ulcera! `;
    if (best) s += `${best.name}, sei la mozzarella di bufala di questo ufficio: FILANTE e preziosa! `;
    if (worst && worst !== best) s += `${worst.name}, tu invece sei una pizza all'ananas: ti tollero ma non ti capisco. `;
    s += 'Domani si alza la quota, e chi si lamenta pulisce il forno!';
  } else {
    s += `${stats.money} euro?! Su ${stats.quota}?! Con questi soldi non ci compro nemmeno l'origano! `;
    if (worst) s += `${worst.name}, ti ho visto fissare il telefono come una vongola fissa il mare! `;
    const fined = stats.players.find((p) => p.fines > 0);
    if (fined) s += `E ${fined.name} che passeggia per l'ufficio come fosse il lungomare! `;
    s += stats.warning ? 'Questo è un RICHIAMO! Domani rifate la giornata e se sbagliate ancora vi licenzio tutti!' : 'SIETE TUTTI LICENZIATI! Fuori! E restituite le sedie!';
  }
  return JSON.stringify({ discorso: s });
}
