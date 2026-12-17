# Telefonate Truffaldine

Gioco cooperativo multiplayer nel browser, in italiano, gratuito. Siete operatori di un call center sgangherato nello scantinato della pizzeria "Il Forno Ribelle". Seduti alla scrivania usate **SbraitOS**, il PC dell'ufficio: rispondete al Centralino, conquistate la fiducia di chiamanti comici guidati dall'AI, vi fate dettare un codice (finto), entrate nel loro PC con SuperConnect Pro e frugate nei file per le missioni del capo. Intanto la stampante impazzisce, qualcuno rovescia il caffè, salta la corrente e il **Commendator Sbraitoni** esce dal suo ufficio a controllare chi è in piedi. A fine giornata vi valuta… o vi licenzia tutti.

> Satira e dark comedy. Vittime, dati, app e codici sono **inventati**. Il gioco non contiene istruzioni reali di nessun tipo.

## Avvio in locale (3 comandi)

```bash
cd telefonate-truffaldine
npm install
npm run dev
```

Apri http://localhost:5173 **in Chrome** (o Edge). Per provare il multiplayer da soli apri una seconda scheda e premi "Entra" con il codice stanza.

- `npm test`: simula chiamate, missioni e valutazione del capo con l'AI finta (nessuna chiave)
- `npm run build`: build di produzione in `dist/`

## Come si gioca

**Alla scrivania (SbraitOS)**

| App | A cosa serve |
|---|---|
| Centralino | Coda delle chiamate in arrivo; in chiamata: ritratto del chiamante, barra fiducia, trascrizione |
| SuperConnect Pro | Inserisci il codice dettato: incassi ed entri nel PC (finto) del chiamante |
| Posta | Email del capo: annunci, ispezioni |
| Telecamera | L'ufficio 3D in diretta |
| Chat squadra | Per chi non è in vocale |

- <kbd>Spazio</kbd> **tenuto premuto** = parli al chiamante (push-to-talk). Se nessuno è in linea, risponde alla prima chiamata.
- Oppure scrivi nel campo e premi Invio.
- Quando la fiducia supera la tacca bianca, il chiamante detta il codice: finisce sul post-it giallo e in SuperConnect.
- Ogni chiamante ha nei suoi file la risposta a una **missione del capo** (es. "l'ingrediente segreto del ragù"): bonus extra.
- Qualunque giocatore può usare qualunque codice: chi è al telefono può dettarlo a chi è libero.

**In piedi (pulsante "Alzati")**: <kbd>WASD</kbd> per camminare, <kbd>Shift</kbd> per correre, <kbd>E</kbd> per interagire, <kbd>F</kbd> per tirare una pallina di carta a un collega.

**Eventi caotici**

| Evento | Effetto | Soluzione |
|---|---|---|
| Stampante impazzita | I chiamanti si fidano la metà | In piedi, vai alla stampante (in fondo a destra), premi E 6 volte |
| Caffè sulla tastiera | Il PC di quel giocatore non accetta codici | Chiunque va alla sua scrivania e preme E 4 volte |
| Blackout (dal giorno 2) | Tutti i PC spenti, niente nuove chiamate | Quadro elettrico in fondo a sinistra, E |
| Ispezione del capo | Chi è in piedi senza motivo vicino a lui: multa di €80. Chi è al telefono: +€40 | Restate seduti a lavorare |
| Piccione | Corrigli addosso: +€100 | |

Ogni giornata la quota cresce del 55%, le chiamate arrivano più spesso e i chiamanti difficili diventano più frequenti. Se la quota non viene raggiunta, licenziamento collettivo e si riparte dal giorno 1.

## Voce in tempo reale (consigliata, anche da telefono)

Con **Gemini Live** parli al personaggio tenendo premuto il microfono e lui ti risponde **a voce**, con una voce umana e recitata, in meno di un secondo. Funziona su qualunque telefono e browser (anche Safari su iPhone), perché il lavoro lo fa il servizio di Google e non il dispositivo.

- Serve **solo a chi apre la stanza**: una chiave Gemini gratuita (https://aistudio.google.com/apikey) da incollare in Impostazioni → Gemini, con "Voce in tempo reale" attivo. Il pulsante **Prova voce in tempo reale** fa parlare subito la Nonna Rosetta.
- Gli amici **non configurano niente**: il dispositivo dell'host genera per ognuno un pass temporaneo monouso (30 minuti). La chiave non esce mai dal suo dispositivo. L'host può essere anche un telefono.
- L'host calcola la fiducia per tutti con un secondo modello che "giudica" ogni battuta (`gemini-flash-lite-latest`), così le regole sono uguali per tutti.
- Modello vocale predefinito: `gemini-4-live` (piano gratuito senza limite giornaliero di richieste, 65.000 token al minuto). `gemini-live-1` è più nuovo ma sul piano gratuito ha solo 20 richieste al giorno.
- Ogni personaggio ha una voce Gemini e una direzione di recitazione nel JSON (`voce.gemini.nome`, `voce.gemini.stile`).
- Se la voce in tempo reale non è disponibile (chiave sbagliata, limite raggiunto), la chiamata continua da sola in modalità testo.

Senza chiave Gemini si gioca in **modalità testo**: scrivi o detti, risponde l'host (mock, Gemini o Ollama). Sul PC la voce è Kokoro (sotto); sul telefono, in modalità testo, restano le voci del sistema.

## Giocare con gli amici da telefono

Il microfono sui telefoni funziona solo su un indirizzo `https`. Due strade:

- **Indirizzo fisso (GitHub Pages)**: vedi "Deploy su GitHub Pages" sotto. Gli amici aprono il link, scrivono il codice stanza e giocano.
- **Link temporaneo dal tuo Mac** (gratis, senza account), valido finché il Mac ha il gioco acceso:

```bash
brew install cloudflared
```
```bash
cloudflared tunnel --url http://localhost:5173
```

  Il comando stampa un indirizzo `https://….trycloudflare.com` da mandare agli amici.

## Le voci locali sul PC (Kokoro, modalità testo)

Le voci sono **neurali e locali**: [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache 2.0) eseguito nel browser con [transformers.js](https://github.com/huggingface/transformers.js), con i fonemi italiani generati da [espeak-ng](https://github.com/espeak-ng/espeak-ng). Nessuna API, nessun credito.

- **Prima volta**: il modello si scarica da Hugging Face (circa 45 secondi con una buona connessione) e viene salvato nel file system privato del browser: dalla volta dopo è pronto in pochi secondi. Con scheda video (WebGPU) sono 325 MB e genera il parlato due volte più veloce del tempo reale; senza scheda video 92 MB sulla CPU, più lento. Nelle Impostazioni puoi forzare la CPU.
- Mentre scarica, il gioco usa le voci del sistema operativo.
- Ogni personaggio mescola due voci (es. l'italiana `if_sara` con la portoghese `pf_dora` per la nonna) e ha il suo tono, la sua velocità e un effetto audio: telefono, telefono vecchio, stanza con eco per il capo.
- La comprensibilità è verificata ritrascrivendo l'audio con Whisper: le frasi tornano indietro quasi identiche.

## Il microfono

Il push-to-talk prova due motori:

1. **Riconoscimento di Chrome/Edge** (veloce, usa i server di Google).
2. **Whisper locale** (qualunque browser, offline dopo il primo scaricamento), usato automaticamente se il primo non c'è o non funziona. Con scheda video trascrive 4 secondi di parlato in meno di un secondo.

Se il microfono non va, la schermata della stanza ha un pulsante **Prova** che spiega il motivo:

- **Pagina non sicura**: il browser blocca il microfono su `http://` diverso da localhost. Usa `localhost` o il sito `https` pubblicato. Un amico che entra dal tuo IP di rete locale (es. `http://192.168.1.10:5173`) non può usare il microfono: meglio pubblicare su GitHub Pages.
- **Permesso negato**: icona a sinistra dell'indirizzo → Microfono → Consenti. Le anteprime integrate in altre app spesso non danno il microfono: apri il gioco direttamente in Chrome.
- In ogni caso si può sempre scrivere.

## Il cervello dei chiamanti (Impostazioni)

Ogni giocatore sceglie il proprio provider. La chiamata viene elaborata sul PC di chi risponde; in rete passa solo lo stato del gioco.

- **Mock** (predefinito): nessuna AI, motore a regole sulle parole chiave del JSON. Per provare subito.
- **Gemini** (gratis): chiave da https://aistudio.google.com/apikey → ⚙️ Impostazioni → Gemini → incolla → **Prova AI** → Salva. La chiave resta solo nel localStorage del tuo browser. Modello predefinito `gemini-flash-latest`, modificabile. Se superi il limite gratuito il gioco lo dice e riprova da solo.
- **Ollama** (locale): installa da https://ollama.com, poi `ollama pull llama3.2` e scegli Ollama nelle Impostazioni. Dal sito pubblicato serve autorizzare l'origine:

```bash
OLLAMA_ORIGINS="https://TUO-UTENTE.github.io" ollama serve
```

## Deploy su GitHub Pages

1. Crea un repo su GitHub e fai push di questa cartella sul branch `main`.
2. Su GitHub: **Settings → Pages → Source: GitHub Actions**.
3. Il workflow `.github/workflows/deploy.yml` esegue test e build e pubblica a ogni push: `https://TUO-UTENTE.github.io/NOME-REPO/`.

Il file `public/coi-serviceworker.js` attiva l'isolamento cross-origin anche su GitHub Pages (che non permette header personalizzati), così voce e Whisper possono usare più thread. Il multiplayer usa il server di segnalazione gratuito di PeerJS, poi i giocatori si collegano direttamente (WebRTC). Nessun backend.

## Aggiungere un personaggio (modding)

1. Copia un file in `characters/` (es. `nonna-rosetta.json` → `zio-tonino.json`) e cambia `id` e testi. Viene caricato in automatico.
2. Guarda il ritratto in http://localhost:5173/dev/galleria.html (tutti i chiamanti e tutte le espressioni).
3. `npm test` controlla che lo schema sia completo.

| Campo | Significato |
|---|---|
| `id`, `nome`, `eta`, `colore` | identità; `colore` è lo sfondo del ritratto |
| `difficolta` | `facile` · `media` · `difficile` · `molto difficile` · `impossibile` |
| `peso` | quanto spesso chiama |
| `fiducia_iniziale`, `soglia_codice`, `ricompensa` | barra, soglia del codice, euro incassati |
| `mai_codice` | `true` per chi non si può convincere (es. Tommy, 8 anni) |
| `aspetto` | ritratto: `pelle`, `forma` (ovale, tondo, squadrato, lungo, piccolo), `capelli.stile` (corti, brizzolati, crocchia, riporto, gel, ricci, cotonati, caschetto, lunghi, cresta, bambino, nessuno), `capelli.colore`, `occhiali` (tondi, tondi_grandi, quadrati, sole, mezzaluna), `cappello` (turbante, basco, fedora, cappellino, bigodini), `peli` (baffi, baffoni, pizzetto, barbetta, barba_lunga), `occhi` (grandi, puntini), `naso` (patata), `rossetto`, `vestito.stile` (camicia, giacca, tweed, felpa, cardigan, scialle, giacca_pelle, tunica, vestaglia, divisa), `extra` (cravatta, papillon, catena_oro, collana_perle, orecchini_perla, cuffie, rughe, lentiggini, neo, brufolo, occhiaie, sudore, gessetto, penna_rossa, penna, catenella). `"tipo": "piccione"` per l'easter egg |
| `voce` | `mix` di voci Kokoro (es. `{"if_sara": 0.6, "pf_dora": 0.4}`), `tono`, `velocita`, `effetto` (telefono, telefono_vecchio, stanza, urlo), `sesso` (per le voci di sistema) |
| `prompt`, `punto_debole` | carattere, passato all'AI |
| `alza_fiducia` / `abbassa_fiducia` | `{parole, delta, motivo}`: parole per il mock, motivi per l'AI |
| `frasi_tipiche` | la prima è quella con cui risponde |
| `frase_codice`, `frasi_riaggancia` | quando cede e quando chiude |
| `dossier` | `file` (percorso + contenuto) e `missioni` (domanda, risposte accettate, premio) nel PC della vittima |

Voci Kokoro utilizzabili nel mix: italiane `if_sara`, `im_nicola`; per variare il timbro funzionano bene le spagnole e portoghesi (`ef_dora`, `em_alex`, `em_santa`, `pf_dora`, `pm_alex`, `pm_santa`) e, in piccola dose, le inglesi (`af_heart`, `am_puck`, `am_onyx`, `bm_george`, `bf_emma`…). Tieni l'italiana sopra il 50%.

## Struttura

```
characters/              15 personaggi JSON
src/main.js              menu, stanza, modalità scrivania/in piedi, eventi, capo
src/hostGame.js          regole autoritative: coda chiamate, codici, missioni, eventi, ispezioni
src/layout.js            pianta dell'ufficio condivisa
src/scene/office.js      ufficio 3D (Three.js): toon shading, contorni, bloom, personaggi animati
src/os/wm.js             finestre di SbraitOS
src/os/apps/             Centralino, SuperConnect Pro, Posta, Chat, Telecamera, Impostazioni
src/art/                 ritratti SVG con espressioni, icone, sfondo del desktop
src/voice/               voce neurale (worker), Whisper (worker), push-to-talk, testo per la sintesi
src/callLogic.js, llm.js, mockLLM.js   logica delle chiamate e provider AI
src/styles/main.css      sistema visivo
dev/galleria.html        galleria dei ritratti
scripts/test-mock.mjs    test senza chiave
```

## Crediti e licenze

Three.js (MIT), PeerJS (MIT), transformers.js (Apache 2.0), ONNX Runtime Web (MIT), Kokoro-82M (Apache 2.0), Whisper (MIT), font Rubik, Bowlby One, JetBrains Mono, Caveat (SIL OFL). **espeak-ng è GPL-3.0**: se pubblichi il gioco, tieni il codice sorgente pubblico (il repo GitHub va benissimo) e usa una licenza compatibile con la GPL-3.0.

## Roadmap

- [x] **Milestone 1**: stanza PeerJS, ufficio, chiamate, fiducia, codice, timer e quota, capo, mock
- [x] **Voce in tempo reale e telefono**: Gemini Live con pass temporanei generati dall'host, host come cervello unico, interfaccia mobile con joystick
- [x] **Milestone 2**: 15 chiamanti con ritratti e voci, desktop SbraitOS, coda e chiamate in parallelo, missioni nei file, eventi caotici, ispezioni, giornate progressive, Ollama, voce neurale, Whisper locale
- [ ] **Milestone 3**: modelli 3D più ricchi e animazioni, musica e ambienti sonori, cartella mod esterna caricabile dal browser, deploy pubblicato
