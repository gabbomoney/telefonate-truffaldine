// Schede cliente: informazioni personali (inventate e assurde) sul chiamante.
// Il giocatore NON riceve un copione: la storia e le parole se le inventa lui.
export const COPIONI = [
  {
    id: 'pizza-oro',
    fatto: "Ha partecipato al Concorso Pizza d'Oro della pizzeria sotto casa",
    titolo: "Concorso Pizza d'Oro",
    ruolo: "Sei dell'ufficio premi del Concorso Pizza d'Oro.",
    obiettivo: 'Ha vinto una pizza gigante a domicilio! Per spedirla ti serve il CODICE PREMIO che gli è arrivato per SMS.',
    codice: 'codice premio',
    contesto: "Tre settimane fa hai compilato la cartolina del concorso \"Pizza d'Oro\" della pizzeria sotto casa. Stamattina ti è arrivato un SMS: \"Pizza d'Oro: il tuo codice premio è pronto, ti chiameremo noi\". Aspetti proprio quella chiamata e speri di aver vinto.",
    parole: ['pizza d oro', 'concorso', 'premio', 'vinto', 'cartolina'],
    soffiate: [
      { testo: 'ha imbucato la cartolina al tavolo 7', parole: ['tavolo 7', 'tavolo sette'] },
      { testo: 'quel giorno aveva ordinato una diavola con doppia cipolla', parole: ['diavola', 'cipolla'] },
      { testo: "sulla cartolina ha scritto \"W la mozzarella\"", parole: ['w la mozzarella', 'viva la mozzarella', 'mozzarella'] },
    ],
  },
  {
    id: 'tombola',
    fatto: 'Ha comprato un biglietto della Tombolata del Condominio Girasole',
    titolo: 'Tombolata del Condominio Girasole',
    ruolo: "Sei l'amministrazione del Condominio Girasole.",
    obiettivo: 'Il suo biglietto ha vinto alla Grande Tombolata! Per consegnare il premio ti serve il CODICE DEL BIGLIETTO arrivato per SMS.',
    codice: 'codice del biglietto',
    contesto: 'Hai comprato un biglietto della Grande Tombolata del Condominio Girasole e ti è arrivato un SMS col codice del biglietto. L\'estrazione era ieri sera e non sai ancora chi ha vinto: aspetti notizie.',
    parole: ['tombola', 'condominio', 'girasole', 'biglietto', 'estrazione', 'amministra'],
    soffiate: [
      { testo: 'il biglietto glielo ha venduto la signora del terzo piano', parole: ['terzo piano'] },
      { testo: 'il primo premio è un prosciutto intero', parole: ['prosciutto'] },
      { testo: "l'estrazione l'ha fatta il gatto dell'amministratore", parole: ['gatto'] },
    ],
  },
  {
    id: 'bocce',
    fatto: "Gioca al Club Bocce Arzille: domenica c'è il torneo",
    titolo: 'Club Bocce Arzille',
    ruolo: 'Sei la segreteria del Club Bocce Arzille.',
    obiettivo: 'La sua tessera va rinnovata per il torneo di domenica. Per attivarla ti serve il CODICE TESSERA arrivato per SMS.',
    codice: 'codice tessera',
    contesto: 'Sei iscritto (o lo è un tuo parente e ti occupi tu delle sue cose) al Club Bocce Arzille. Ti è arrivato un SMS: "Rinnovo tessera: conservi il codice, la segreteria la contatterà". Domenica c\'è il torneo e senza tessera non si gioca.',
    parole: ['bocce', 'arzille', 'tessera', 'torneo', 'rinnovo', 'segreteria'],
    soffiate: [
      { testo: 'la tessera vecchia è scaduta a marzo', parole: ['marzo'] },
      { testo: 'nella foto della tessera ha gli occhiali da sole', parole: ['occhiali'] },
      { testo: "l'anno scorso ha perso la finale contro il signor Gino", parole: ['gino'] },
    ],
  },
  {
    id: 'lavanderia',
    fatto: 'Ha lasciato un cappotto alla Lavanderia Bolle Blu',
    titolo: 'Lavanderia Bolle Blu',
    ruolo: 'Sei la Lavanderia Bolle Blu.',
    obiettivo: 'Avete scambiato il suo cappotto con quello di un altro! Per ritrovare quello giusto ti serve il CODICE SCONTRINO arrivato per SMS.',
    codice: 'codice scontrino',
    contesto: 'Hai lasciato un cappotto alla Lavanderia Bolle Blu e ti è arrivato un SMS col codice dello scontrino digitale. Sei un po\' preoccupato perché il ritiro era previsto ieri e nessuno ti ha avvisato.',
    parole: ['lavanderia', 'bolle blu', 'cappotto', 'scontrino', 'scambiato'],
    soffiate: [
      { testo: 'il cappotto è color senape', parole: ['senape'] },
      { testo: 'in tasca c\'era lo scontrino di una pizzeria', parole: ['tasca'] },
      { testo: 'al cappotto manca un bottone', parole: ['bottone'] },
    ],
  },
  {
    id: 'radio',
    fatto: 'Stamattina ha chiamato in diretta il quiz di Radio Pizza FM',
    titolo: 'Quiz di Radio Pizza FM',
    ruolo: 'Sei la redazione di Radio Pizza FM.',
    obiettivo: 'Ha vinto il quiz del mattino! Per andare in diretta e ritirare il premio ti serve il CODICE PARTECIPANTE arrivato per SMS.',
    codice: 'codice partecipante',
    contesto: 'Stamattina hai chiamato in diretta Radio Pizza FM per il quiz delle 7. Ti hanno mandato per SMS un codice partecipante e ti hanno detto che ti richiamano se hai vinto. Sei emozionato.',
    parole: ['radio', 'pizza fm', 'quiz', 'diretta', 'partecipante', 'redazione'],
    soffiate: [
      { testo: 'alla domanda finale ha risposto "Garibaldi"', parole: ['garibaldi'] },
      { testo: 'in diretta ha salutato la mamma', parole: ['mamma'] },
      { testo: 'il conduttore si chiama Dj Peperoncino', parole: ['peperoncino'] },
    ],
  },
  {
    id: 'gita',
    fatto: 'Ha prenotato la gita in pullman al Lago del Cacio',
    titolo: 'Gita in pullman al Lago del Cacio',
    ruolo: "Sei l'agenzia Viaggi Torpedone Felice.",
    obiettivo: 'Il pullman per la gita al Lago del Cacio è cambiato! Per confermare il suo posto ti serve il CODICE PRENOTAZIONE arrivato per SMS.',
    codice: 'codice prenotazione',
    contesto: 'Ti sei iscritto alla gita in pullman al Lago del Cacio con l\'agenzia Torpedone Felice e ti è arrivato un SMS col codice prenotazione. Ci tieni tantissimo a quella gita.',
    parole: ['gita', 'pullman', 'lago', 'cacio', 'torpedone', 'prenotazione', 'agenzia'],
    soffiate: [
      { testo: 'ha chiesto il posto vicino al finestrino', parole: ['finestrino'] },
      { testo: 'porterà la frittata di maccheroni per tutti', parole: ['frittata'] },
      { testo: 'la partenza è alle 6 dalla piazza', parole: ['piazza', 'alle 6', 'alle sei'] },
    ],
  },
];

export const copioneById = (id) => COPIONI.find((c) => c.id === id);

export function pickCopione(rand = Math.random) {
  const c = COPIONI[Math.floor(rand() * COPIONI.length)];
  const a = Math.floor(rand() * c.soffiate.length);
  const b = (a + 1 + Math.floor(rand() * (c.soffiate.length - 1))) % c.soffiate.length;
  return { id: c.id, a, b };
}

/** La "scheda cliente": solo informazioni personali. La storia e le parole le inventa il giocatore. */
export function resolveCopione(ref) {
  const c = ref && copioneById(ref.id);
  if (!c) return null;
  const d = [c.soffiate[ref.a ?? ref.s ?? 0], c.soffiate[ref.b ?? 1]].filter(Boolean).map((x) => x.testo);
  return { ...c, dettagli: [c.fatto, ...d.map((t) => t[0].toUpperCase() + t.slice(1)), 'Ha ricevuto da poco un codice di 6 cifre per SMS'] };
}

/** Paragrafo per i prompt del personaggio e del giudice. */
export function copionePrompt(cp) {
  if (!cp) return '';
  return `COSE VERE DELLA TUA VITA (il gioco le ha inventate, ma per te sono reali): ${cp.contesto}
Dettagli veri: ${cp.dettagli.join('; ')}. Il codice a 6 cifre lo hai ricevuto per SMS e per te è il "${cp.codice}".
Non sai chi ti chiama né perché: lo deve dire l'operatore. Se conosce dettagli veri della tua vita ti sembra più credibile, ma giudica TU se la sua storia regge: se è confusa, incoerente o troppo sbrigativa non ti basta conoscere un dettaglio.
Se parla di banche, conti o password ti insospettisci molto.`;
}

const norm = (s) => ' ' + String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ') + ' ';

export const asksCode = (text) => /codic|cifr|numerin|numer\w* (che|arrivat|del messaggio)|sms|messaggino|\bpin\b/i.test(String(text));
