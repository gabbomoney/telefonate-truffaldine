// Prepara il testo italiano per la sintesi: abbreviazioni, simboli, didascalie *tra asterischi*.

const ABBR = [
  [/\bProf\.ssa\b/gi, 'professoressa'],
  [/\bProf\./gi, 'professor'],
  [/\bIng\./gi, 'ingegner'],
  [/\bDott\.ssa\b/gi, 'dottoressa'],
  [/\bDott\./gi, 'dottor'],
  [/\bAvv\./gi, 'avvocato'],
  [/\bSig\.ra\b/gi, 'signora'],
  [/\bSig\./gi, 'signor'],
  [/\bComm\./gi, 'commendator'],
  [/\bCol\./gi, 'colonnello'],
  [/\becc\./gi, 'eccetera'],
  [/\bn\.\s?(\d)/gi, 'numero $1'],
];

export function cleanForSpeech(text) {
  let t = String(text);
  t = t.replace(/\*[^*]*\*/g, ' '); // *azioni sceniche*
  t = t.replace(/\[[^\]]*\]/g, ' ');
  for (const [re, rep] of ABBR) t = t.replace(re, rep);
  t = t.replace(/€\s?(\d[\d.]*)/g, '$1 euro').replace(/(\d)\s?€/g, '$1 euro').replace(/€/g, 'euro');
  t = t.replace(/%/g, ' per cento');
  t = t.replace(/&/g, ' e ');
  t = t.replace(/\.\.\./g, '…');
  // parole urlate in MAIUSCOLO: espeak le sillaberebbe come sigle
  t = t.replace(/\b[A-ZÀÈÉÌÒÙ]{3,}\b/g, (w) => w.toLowerCase());
  // via emoji e simboli strani
  t = t.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, '');
  t = t.replace(/[_#~^|<>{}]/g, ' ');
  return t.replace(/\s+/g, ' ').trim();
}

/** Spezza in frasi brevi: si sintetizza la prima mentre si prepara la seconda. */
export function splitSentences(text, max = 220) {
  const parts = text.match(/[^.!?…]+[.!?…]*["»”]?\s*/g) || [text];
  const out = [];
  for (let p of parts) {
    p = p.trim();
    if (!p) continue;
    while (p.length > max) {
      let cut = p.lastIndexOf(',', max);
      if (cut < 40) cut = p.lastIndexOf(' ', max);
      if (cut < 20) cut = max;
      out.push(p.slice(0, cut + 1).trim());
      p = p.slice(cut + 1).trim();
    }
    if (p) {
      // frasi cortissime ("Sì.") si attaccano alla precedente
      if (out.length && p.length < 12 && out[out.length - 1].length < 120) out[out.length - 1] += ' ' + p;
      else out.push(p);
    }
  }
  return out;
}
