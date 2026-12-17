// Carica automaticamente tutti i personaggi da /characters/*.json.
// Per aggiungerne uno basta copiare un JSON, cambiare "id" e i testi. Nient'altro.
const mods = import.meta.glob('../characters/*.json', { eager: true, import: 'default' });

export const CHARACTERS = Object.values(mods).filter((c) => c && c.id && c.nome);
export const byId = (id) => CHARACTERS.find((c) => c.id === id);

const DIFF_ORDINE = { facile: 0, media: 1, difficile: 2, 'molto difficile': 3, impossibile: 4 };

/** Sceglie un chiamante: con il passare dei giorni crescono le probabilità dei più tosti. */
export function pickCharacter(day, rand = Math.random) {
  const weights = CHARACTERS.map((c) => {
    const d = DIFF_ORDINE[c.difficolta] ?? 1;
    const bonus = d === 0 ? Math.max(0.4, 1.4 - day * 0.25) : 1 + (day - 1) * 0.3 * d;
    return Math.max(0.05, (c.peso ?? 1) * bonus);
  });
  const tot = weights.reduce((a, b) => a + b, 0);
  let r = rand() * tot;
  for (let i = 0; i < CHARACTERS.length; i++) {
    r -= weights[i];
    if (r <= 0) return CHARACTERS[i];
  }
  return CHARACTERS[0];
}
