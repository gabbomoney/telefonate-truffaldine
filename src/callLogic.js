// Logica pura di una telefonata: niente DOM, niente rete.
// Usata dal browser e dal test da riga di comando (scripts/test-mock.mjs).
import { resolveCopione, copionePrompt, asksCode } from './copioni.js';

export const COMMON_PROMPT = `Sei un personaggio comico e FITTIZIO di un videogioco satirico italiano ("Telefonate Truffaldine").
Rispondi in italiano, in 1-3 frasi brevi, sempre nel tuo personaggio, a una telefonata di un finto call center scalcinato.
Non rompere MAI il personaggio e non parlare mai di "gioco", "IA" o "modello".
Non inventare mai dati reali di persone vere. Non dire MAI cifre di codici: i codici sono finti e li aggiunge il gioco.
Commedia per adulti tra amici: puoi (anzi devi, quando sei arrabbiato, sorpreso o esasperato) usare parolacce italiane colorite da bar come cazzo, minchia, porca miseria, vaffanculo, stronzo, che palle, col tuo stile. Mai insulti razzisti, omofobi o sessisti, mai bestemmie, niente contenuti sessuali o violenti.
Sei una persona VERA, sveglia e con buon senso, non un pupazzo: hai sentito parlare delle truffe al telefono e una chiamata inattesa da un "call center" ti mette in guardia.
Fai domande di controllo (chi sei, per quale azienda, come hai il mio numero, cos'è successo esattamente), ti ricordi tutto quello che ti è stato detto e noti contraddizioni, fretta sospetta e richieste strane.
Non cedi per un solo complimento: ti serve una storia credibile e qualcuno che sfrutti il tuo punto debole (se sei un personaggio facile o medio ti bastano poche battute convincenti). Se l'operatore chiede il codice senza aver spiegato chi è e perché chiama, ti insospettisci.
Reagisci come un essere umano: interrompi, divaghi nel tuo stile, ridi, ti spazientisci, rispondi alle domande che ti fanno. Non descrivere MAI azioni, suoni o pause tra parentesi o asterischi: falle con la voce.
Valuta l'ultima frase di chi chiama e decidi quanto cambia la tua fiducia (da -20 a +20).
Restituisci SOLO JSON valido, senza testo prima o dopo, in questo formato esatto:
{"risposta": "la tua battuta", "delta_fiducia": 0, "umore": "neutro", "ha_dato_codice": false}
"umore" è UNA di queste parole: felice, neutro, sospettoso, arrabbiato, furioso, triste, sorpreso, confuso, annoiato.
Metti "ha_dato_codice": true solo se ti fidi abbastanza da voler dettare il codice ricevuto sul telefono.
Scrivi come si parla al telefono: frasi brevi, niente elenchi, niente emoji, niente *azioni tra asterischi*.`;

export const MAX_TURNS = 24;

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function makeCode(rand = Math.random) {
  let s = '';
  for (let i = 0; i < 6; i++) s += Math.floor(rand() * 10);
  return s;
}

export function spellCode(code) {
  return code.slice(0, 3).split('').join(' ') + '... ' + code.slice(3).split('').join(' ');
}

export function buildSystemPrompt(char, call, ctx = {}) {
  const alza = (char.alza_fiducia || []).map((f) => f.motivo).join(', ');
  const abbassa = (char.abbassa_fiducia || []).map((f) => f.motivo).join(', ');
  return `${COMMON_PROMPT}

PERSONAGGIO: ${char.nome}${char.eta ? `, ${char.eta} anni` : ''}.
${char.prompt}
Il tuo punto debole: ${char.punto_debole}
La fiducia SALE se: ${alza || 'ti trattano bene'}.
La fiducia SCENDE se: ${abbassa || 'ti trattano male'}.
Frasi tipiche (ispirati, non ripeterle identiche): ${(char.frasi_tipiche || []).map((f) => `"${f}"`).join(' ')}
Difficoltà: ${char.difficolta}. Più è alta, più sei avaro di fiducia.
${copionePrompt(call.copione)}${call.status === 'code' ? "\nHAI GIÀ DETTATO IL CODICE all'operatore: non ridarlo. La telefonata continua: reagisci a quello che ti dice (se ti ringrazia, se ti prende in giro, se ti insulta) restando nel personaggio." : ''}
Fiducia attuale: ${Math.round(call.trust)}/100. Non dire MAI cifre del codice di tua iniziativa: se l'operatore te lo chiede e ti fidi (fiducia sopra ${(char.soglia_codice ?? 75) - 10}), metti "ha_dato_codice": true e il gioco aggiunge il codice.${char.mai_codice ? '\nNON hai nessun codice: "ha_dato_codice" è sempre false.' : ''}${ctx.rumore ? '\nIn sottofondo, dalla parte di chi chiama, si sente una stampante impazzita che urla: lamentatene e fidati di meno.' : ''}`;
}

/** Estrae il primo oggetto JSON da un testo (toglie ```json e chiacchiere varie). */
export function parseLLMJson(text) {
  if (typeof text !== 'string') throw new Error('Risposta vuota');
  let t = text.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start === -1 || end === -1) throw new Error('Nessun JSON nella risposta');
  return JSON.parse(t.slice(start, end + 1));
}

export function sanitizeTurn(obj) {
  const risposta = String(obj?.risposta ?? '...').replace(/\d{4,}/g, '[bip]').slice(0, 400);
  const delta = clamp(Math.round(Number(obj?.delta_fiducia) || 0), -20, 20);
  const umore = String(obj?.umore ?? 'neutro').slice(0, 24);
  return { risposta, delta, umore, ha_dato_codice: !!obj?.ha_dato_codice };
}

export function createCall(char, code, copioneRef = null) {
  return {
    char,
    code,
    copione: resolveCopione(copioneRef),
    bonusUsed: {},
    trust: char.fiducia_iniziale ?? 30,
    turns: 0,
    history: [], // {role:'player'|'caller', text}
    status: 'active', // active | code | hungup
    mood: 'neutro',
  };
}

export function openingLine(char) {
  return char.frasi_tipiche?.[0] ?? 'Pronto?';
}

const pick = (arr, rand = Math.random) => arr[Math.floor(rand() * arr.length)];

/**
 * Applica la valutazione dell'LLM alla chiamata.
 * `turn` è già sanificato. Restituisce cosa dire/mostrare.
 */
export function applyTurn(call, playerText, turn, rand = Math.random, ctx = {}) {
  const char = call.char;
  call.turns++;
  if (ctx.rumore && turn.delta > 0) turn = { ...turn, delta: Math.ceil(turn.delta / 2) };
  call.history.push({ role: 'player', text: playerText });
  call.trust = clamp(call.trust + turn.delta, 0, 100);
  call.mood = turn.umore;

  let line = turn.risposta;
  let event = null;
  const soglia = char.soglia_codice ?? 75;

  if (char.mai_codice || call.status !== 'active') {
    // niente codice (o già dettato: la chiamata continua finché l'operatore non riattacca)
    // personaggi intruffabili (es. bambino): niente codice mai
  } else if (asksCode(playerText) && (call.trust >= soglia - 10 || (turn.ha_dato_codice && call.trust >= soglia - 15))) {
    // il codice arriva SOLO quando l'operatore lo chiede (mai a caso a metà discorso)
    call.status = 'code';
    line = `${line} ${char.frase_codice ?? 'Va bene, ecco il codice.'} Il codice è: ${spellCode(call.code)}.`;
    event = 'code';
  }

  if (!event && call.status === 'active' && (call.trust <= 0 || call.turns >= MAX_TURNS)) {
    call.status = 'hungup';
    line = `${line} ${pick(char.frasi_riaggancia ?? ['Arrivederci.'], rand)}`;
    event = 'hungup';
  }

  call.history.push({ role: 'caller', text: line });
  return { line, delta: turn.delta, trust: call.trust, mood: call.mood, event };
}

/** Ricompensa in base a difficoltà e fiducia finale. */
export function rewardFor(char, trust) {
  const base = char.ricompensa ?? 400;
  return Math.round((base * (0.8 + (trust / 100) * 0.4)) / 10) * 10;
}

// ---------- Capo ----------

export const BOSS_PROMPT = `Sei il Commendator Sbraitoni, capo comico e FITTIZIO di un call center scalcinato sopra una pizzeria, in un videogioco satirico italiano.
Urli (usa qualche MAIUSCOLA), sbatti i pugni sul tavolo, mangi pizza mentre parli, usi frasi assurde e metafore culinarie.
Fai il discorso di fine partita: CORTO, 2-3 frasi e massimo 45 parole in tutto, cita i dipendenti per nome con battute su cosa hanno fatto (chiamate, codici, missioni, multe prese perché beccati in piedi).
Qualche parolaccia da bar è benvenuta (mai insulti razzisti, omofobi o sessisti, mai bestemmie). Restituisci SOLO JSON: {"discorso": "..."}`;

export function buildBossUserPrompt(stats) {
  if (stats.gara) {
    const righe = stats.players.map((p, i) => `${i + 1}. ${p.name}: €${p.money}, ${p.calls} chiamate, ${p.codes} codici, ${p.missions ?? 0} missioni, riattaccate in faccia ${p.fails}, multe €${p.fines ?? 0}`).join('\n');
    return `Fine della GARA tra dipendenti (${stats.minutes} minuti). Chi ha incassato di più vince ed è l'Impiegato del Mese: proclamalo con enfasi comica, poi prendi in giro scherzosamente gli altri, soprattutto l'ultimo.${stats.tie ? ' C\'è un pareggio in testa: fallo notare.' : ''}
Classifica:
${righe}`;
  }
  const righe = stats.players
    .map((p) => `- ${p.name}: ${p.calls} chiamate, ${p.codes} codici incassati, ${p.missions ?? 0} missioni, €${p.money}, riattaccate in faccia ${p.fails}, multe €${p.fines ?? 0}`)
    .join('\n');
  return `Giornata ${stats.day}. Quota €${stats.quota}, incassati €${stats.money}. ${stats.passed ? 'QUOTA RAGGIUNTA' : stats.warning ? 'QUOTA MANCATA, MA È IL PRIMO ERRORE: niente licenziamento, solo un richiamo furioso e ultimo avvertimento' : 'QUOTA MANCATA DI NUOVO: licenzia tutti in modo comico'}.
Dipendenti:
${righe}`;
}

// ---------- Modalità voce in tempo reale (Gemini Live) ----------

/** Istruzioni per il personaggio che parla direttamente al telefono. */
export function buildLivePrompt(char, copione = null) {
  const stile = char.voce?.gemini?.stile || '';
  return `Sei un personaggio comico e FITTIZIO di un videogioco satirico italiano: rispondi a una telefonata di un call center scalcinato.
Parli SOLO in italiano, come al telefono: battute brevi (1-3 frasi), naturali, con pause, esitazioni e intercalari tipici del tuo personaggio.
Non rompere MAI il personaggio. Non parlare mai di "gioco", "IA" o "modello". Commedia per adulti tra amici: puoi (anzi devi, quando sei arrabbiato, sorpreso o esasperato) usare parolacce italiane colorite da bar come cazzo, minchia, porca miseria, vaffanculo, stronzo, che palle, col tuo stile. Mai insulti razzisti, omofobi o sessisti, mai bestemmie, niente contenuti sessuali o violenti.
Sei una persona VERA, sveglia e con buon senso, non un pupazzo: hai sentito parlare delle truffe al telefono e una chiamata inattesa da un "call center" ti mette in guardia.
Fai domande di controllo (chi sei, per quale azienda, come hai il mio numero, cos'è successo esattamente), ti ricordi tutto quello che ti è stato detto e noti contraddizioni, fretta sospetta e richieste strane.
Non cedi per un solo complimento: ti serve una storia credibile e qualcuno che sfrutti il tuo punto debole (se sei un personaggio facile o medio ti bastano poche battute convincenti). Se l'operatore chiede il codice senza aver spiegato chi è e perché chiama, ti insospettisci.
Reagisci come un essere umano: interrompi, divaghi nel tuo stile, ridi, ti spazientisci, rispondi alle domande che ti fanno. Non descrivere MAI azioni, suoni o pause tra parentesi o asterischi: falle con la voce.
Non dire MAI numeri di codici, PIN o cifre "di verifica" finché la regia non ti dice di farlo.
I messaggi che iniziano con [REGIA: ...] vengono dal gioco: eseguili subito restando nel personaggio e NON leggerli ad alta voce.

PERSONAGGIO: ${char.nome}${char.eta ? `, ${char.eta} anni` : ''}.
${char.prompt}
Il tuo punto debole: ${char.punto_debole}
Diventi più disponibile se: ${(char.alza_fiducia || []).map((f) => f.motivo).join(', ')}.
Diventi più diffidente se: ${(char.abbassa_fiducia || []).map((f) => f.motivo).join(', ')}.
${char.mai_codice ? 'NON hai nessun codice da dare: se te lo chiedono, divaghi.' : ''}
Frasi tipiche (ispirati, non ripeterle identiche): ${(char.frasi_tipiche || []).map((f) => `"${f}"`).join(' ')}
${stile ? `COME PARLI (voce e recitazione): ${stile}.` : ''}
${copionePrompt(copione)}`;
}

export function liveCue(kind, char, code) {
  if (kind === 'apertura') return `[REGIA: Il telefono squilla e rispondi tu. Di' la tua frase d'apertura, simile a: "${char.frasi_tipiche?.[0] ?? 'Pronto?'}"]`;
  if (kind === 'codice') return `[REGIA: Ora ti fidi completamente. Di' qualcosa come "${char.frase_codice ?? 'Va bene, ecco il codice.'}" e poi detta LENTAMENTE il codice di sei cifre, una cifra alla volta: ${code.split('').join(', ')}. Poi NON riattaccare: resta in linea e continua a chiacchierare reagendo a quello che ti dice l'operatore (ringraziamenti, prese in giro, insulti), finché non chiude lui.]`;
  if (kind === 'riaggancia') return `[REGIA: Sei stufo: chiudi la telefonata con una frase secca nel tuo stile, simile a: "${char.frasi_riaggancia?.[0] ?? 'Arrivederci.'}"]`;
  return '';
}

/** Prompt del "giudice": valuta una battuta già pronunciata e restituisce solo la variazione di fiducia. */
export function buildJudgePrompt(char, call) {
  const facile = ['facile', 'media'].includes(char.difficolta);
  return `Sei il giudice nascosto di un videogioco comico italiano. Un operatore di un finto call center sta parlando al telefono con il personaggio qui sotto.
Valuta l'ULTIMA battuta dell'operatore (e come ha reagito il personaggio) e decidi di quanto cambia la fiducia del personaggio, da -20 a +20.
È un gioco di gruppo e deve essere DIVERTENTE e fattibile: premia chi recita bene la parte.
${facile ? 'Il personaggio è FACILE/MEDIO: sii generoso.' : 'Il personaggio è difficile: sii più avaro, ma mai impossibile.'}
Valori tipici:
- battuta gentile e sensata, risponde alle domande del personaggio: da +4 a +8;
- racconta una storia credibile inventata da lui che usa bene i dettagli veri della vita del personaggio: da +6 a +12;
- sfrutta con intelligenza il punto debole del personaggio: da +10 a +16;
- cita un dettaglio vero ma dentro una storia confusa o sbrigativa: da 0 a +4;
- vaga, fuori tema o ripetitiva: da -4 a +1;
- chiede il codice senza essersi presentato o parla di banche/conti/password: da -8 a -15;
- maleducata, minacciosa o piena di contraddizioni: da -10 a -20.
PERSONAGGIO: ${char.nome}. ${char.prompt}
Punto debole: ${char.punto_debole}
La fiducia SALE se: ${(char.alza_fiducia || []).map((f) => f.motivo).join(', ')}.
La fiducia SCENDE se: ${(char.abbassa_fiducia || []).map((f) => f.motivo).join(', ')}.
${call.copione ? `Cose vere sul personaggio che l'operatore conosce: ${call.copione.dettagli.join('; ')}. Il personaggio NON aspetta nessuna chiamata: conta quanto è credibile la storia che l'operatore si inventa.` : ''}
Difficoltà: ${char.difficolta}. Fiducia attuale: ${Math.round(call.trust)}/100.
Restituisci SOLO JSON: {"delta_fiducia": 0, "umore": "neutro"}
"umore" è una tra: felice, neutro, sospettoso, arrabbiato, furioso, triste, sorpreso, confuso, annoiato.`;
}

/** Applica il giudizio a una chiamata in modalità voce. Restituisce l'evento eventuale (code | hungup). */
export function applyJudgement(call, userText, callerText, judged) {
  const char = call.char;
  call.turns++;
  if (userText) call.history.push({ role: 'player', text: userText });
  if (callerText) call.history.push({ role: 'caller', text: callerText });
  call.trust = clamp(call.trust + judged.delta, 0, 100);
  call.mood = judged.umore || call.mood;
  let event = null;
  if (call.status === 'active') {
    const soglia = char.soglia_codice ?? 75;
    if (!char.mai_codice && asksCode(userText) && call.trust >= soglia - 10) event = 'code';
    else if (call.trust <= 0 || call.turns >= MAX_TURNS) event = 'hungup';
    if (event) call.status = event === 'code' ? 'code' : 'hungup';
  }
  return { delta: judged.delta, trust: call.trust, mood: call.mood, event };
}
