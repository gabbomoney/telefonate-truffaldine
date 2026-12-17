// Gemini Live: conversazione voce-a-voce in tempo reale.
// Il microfono va direttamente a Google, la risposta torna già parlata (24 kHz).
// Funziona su qualunque browser e telefono: il lavoro pesante lo fa il servizio, non il dispositivo.
import { GoogleGenAI, Modality } from '@google/genai';
import { createVoiceOutput } from './tts.js';
import { getMicStream, releaseMic } from './stt.js';

export const DEFAULT_LIVE_MODEL = 'gemini-4-live';

/** Errori di Google in italiano comprensibile. */
export function friendlyError(e) {
  const m = String(e?.message || e || '');
  if (/API_KEY_INVALID|API key not valid/i.test(m)) return 'la chiave Gemini di chi ha aperto la stanza non è valida';
  if (/PERMISSION_DENIED|403/.test(m)) return 'la chiave Gemini non ha accesso a questo modello';
  if (/RESOURCE_EXHAUSTED|429|quota/i.test(m)) return 'limite gratuito di Gemini raggiunto per ora, riprova tra un minuto';
  if (/not found|NOT_FOUND|404|is not supported/i.test(m)) return 'modello vocale non disponibile (controlla il nome nelle Impostazioni)';
  if (/Failed to fetch|NetworkError|network/i.test(m)) return 'nessuna connessione a internet';
  return m.length > 120 ? m.slice(0, 120) + '…' : m;
}

/** L'host genera un pass monouso (30 min) per un giocatore: la chiave non lascia mai il suo dispositivo. */
export async function mintLiveToken(apiKey) {
  const now = Date.now();
  const config = {
    uses: 3, // margine per i modelli di riserva
    expireTime: new Date(now + 30 * 60e3).toISOString(),
    newSessionExpireTime: new Date(now + 3 * 60e3).toISOString(),
  };
  let lastErr;
  for (const apiVersion of ['v1beta', 'v1alpha']) {
    try {
      const ai = new GoogleGenAI({ apiKey, httpOptions: { apiVersion } });
      const t = await ai.authTokens.create({ config: { ...config, httpOptions: { apiVersion } } });
      if (t?.name) return t.name;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('Impossibile creare il pass temporaneo');
}

// ------------------------------------------------------------ audio
function b64ToFloat32(b64) {
  const bin = atob(b64);
  const n = bin.length >> 1;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let v = bin.charCodeAt(i * 2) | (bin.charCodeAt(i * 2 + 1) << 8);
    if (v >= 0x8000) v -= 0x10000;
    out[i] = v / 0x8000;
  }
  return out;
}
function int16ToB64(int16) {
  const bytes = new Uint8Array(int16.buffer, int16.byteOffset, int16.byteLength);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function downsampleTo16k(input, rate) {
  const ratio = rate / 16000;
  const out = new Int16Array(Math.floor(input.length / ratio));
  for (let i = 0; i < out.length; i++) {
    // media semplice sulla finestra: filtro anti-aliasing povero ma sufficiente per la voce
    const a = Math.floor(i * ratio);
    const b = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let k = a; k < b; k++) sum += input[k];
    const v = Math.max(-1, Math.min(1, sum / Math.max(1, b - a)));
    out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  return out;
}

// ------------------------------------------------------------ chiamata
/**
 * hooks: onOpen, onUserText(testo parziale), onCallerText(testo parziale), onTurn({userText, callerText}),
 *        onLevel(0..1 voce del chiamante), onMicLevel(0..1), onError(msg), onClose(reason)
 */
export class LiveCall {
  constructor({ token, model, system, voiceName, effect, hooks }) {
    Object.assign(this, { token, model: model || DEFAULT_LIVE_MODEL, system, voiceName, effect, hooks: hooks || {} });
    this.userBuf = '';
    this.callerBuf = '';
    this.closed = false;
    this.talking = false;
  }

  /** Prova il modello scelto e, se non esiste per questa chiave, quelli di riserva. */
  async connect() {
    const models = [...new Set([this.model, 'gemini-4-live', 'gemini-live-1', 'gemini-2.5-flash-native-audio-preview-12-2025'])];
    let last;
    for (const m of models) {
      try {
        this.model = m;
        return await this._connectOnce(m, this.voiceName);
      } catch (e) {
        last = e;
        const msg = String(e?.message || e);
        // voce non riconosciuta: stesso modello senza voce scelta
        if (/voice/i.test(msg) && this.voiceName) {
          try {
            return await this._connectOnce(m, null);
          } catch (e2) {
            last = e2;
          }
        }
        if (!/not found|NOT_FOUND|404|not supported|unsupported|invalid.*model|model/i.test(msg)) throw e; // chiave, quota, rete: inutile cambiare modello
        console.warn('[live] modello non disponibile, provo il prossimo:', m, msg);
      }
    }
    throw last;
  }

  async _connectOnce(model, voiceName) {
    const ai = new GoogleGenAI({ apiKey: this.token, httpOptions: { apiVersion: 'v1beta' } });
    this.out?.close();
    this.out = createVoiceOutput('naturale');
    const config = {
      responseModalities: [Modality.AUDIO],
      systemInstruction: this.system,
      speechConfig: { languageCode: 'it', ...(voiceName ? { voiceConfig: { prebuiltVoiceConfig: { voiceName } } } : {}) },
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      realtimeInputConfig: { automaticActivityDetection: { disabled: true } }, // push-to-talk
    };
    let opened = false;
    let openOk, openErr;
    const openP = new Promise((res, rej) => ((openOk = res), (openErr = rej)));
    openP.catch(() => {});
    this.session = await ai.live.connect({
      model,
      config,
      callbacks: {
        onopen: () => {
          opened = true;
          openOk();
        },
        onmessage: (m) => this._onMessage(m),
        onerror: (e) => {
          const msg = e?.message || 'errore di connessione';
          if (!opened) openErr(new Error(msg));
          else this.hooks.onError?.(msg);
        },
        onclose: (e) => {
          const reason = e?.reason || '';
          if (!opened) openErr(new Error(reason || 'connessione chiusa'));
          if (!this.closed) this.hooks.onClose?.(reason);
          this.closed = true;
        },
      },
    });
    // la sessione esiste solo quando connect() ha restituito l'oggetto: solo allora si può parlare
    await Promise.race([openP, new Promise((r) => setTimeout(r, 1500))]);
    if (this.closed) throw new Error('connessione chiusa');
    this._levelLoop();
    this.hooks.onOpen?.();
  }

  _onMessage(m) {
    const sc = m.serverContent;
    if (!sc) return;
    for (const p of sc.modelTurn?.parts ?? []) {
      if (p.inlineData?.data) {
        const rate = Number(/rate=(\d+)/.exec(p.inlineData.mimeType || '')?.[1]) || 24000;
        this.out.push(b64ToFloat32(p.inlineData.data), rate);
      }
    }
    if (sc.inputTranscription?.text) {
      this.userBuf += sc.inputTranscription.text;
      this.hooks.onUserText?.(this.userBuf.trim());
    }
    if (sc.outputTranscription?.text) {
      this.callerBuf += sc.outputTranscription.text;
      this.hooks.onCallerText?.(this.callerBuf.trim());
    }
    if (sc.interrupted) this.out.stop();
    if (sc.turnComplete || sc.generationComplete) this._flushTurn();
  }

  /** Chiude il turno una sola volta: a fine generazione, a fine turno, o quando il giocatore riparla. */
  _flushTurn() {
    if (!this.userBuf && !this.callerBuf && !this.turnPending) return;
    const turn = { userText: this.userBuf.trim(), callerText: this.callerBuf.trim() };
    this.userBuf = '';
    this.callerBuf = '';
    this.turnPending = false;
    this.hooks.onTurn?.(turn);
  }

  _levelLoop() {
    const tick = () => {
      if (this.closed) return this.hooks.onLevel?.(0);
      this.hooks.onLevel?.(this.out.level());
      requestAnimationFrame(tick);
    };
    tick();
  }

  /** Tasto premuto: si parla. */
  async startTalking() {
    if (this.talking || this.closed) return;
    this._flushTurn();
    this.talking = true;
    this.turnPending = true;
    this.out.stop(); // se il chiamante stava parlando, lo interrompi
    const stream = await getMicStream();
    if (!this.talking) return;
    const ctx = (this.micCtx ??= new (window.AudioContext || window.webkitAudioContext)());
    if (ctx.state === 'suspended') await ctx.resume();
    this.session.sendRealtimeInput({ activityStart: {} });
    this.src = ctx.createMediaStreamSource(stream);
    this.proc = ctx.createScriptProcessor(2048, 1, 1);
    this.proc.onaudioprocess = (e) => {
      if (!this.talking) return;
      const data = e.inputBuffer.getChannelData(0);
      let peak = 0;
      for (let i = 0; i < data.length; i += 8) peak = Math.max(peak, Math.abs(data[i]));
      this.hooks.onMicLevel?.(Math.min(1, peak * 2.2));
      const pcm = downsampleTo16k(data, ctx.sampleRate);
      try {
        this.session.sendRealtimeInput({ audio: { data: int16ToB64(pcm), mimeType: 'audio/pcm;rate=16000' } });
      } catch {}
    };
    this.src.connect(this.proc);
    this.proc.connect(ctx.destination);
  }

  /** Tasto rilasciato: fine del turno, il personaggio risponde. */
  async stopTalking() {
    if (!this.talking) return;
    await new Promise((r) => setTimeout(r, 250)); // l'ultima sillaba
    this.talking = false;
    try { this.src?.disconnect(); this.proc?.disconnect(); } catch {}
    releaseMic(); // le cuffie Bluetooth tornano in alta qualità mentre il personaggio risponde
    this.hooks.onMicLevel?.(0);
    try {
      this.session.sendRealtimeInput({ activityEnd: {} });
    } catch {}
  }

  /** Testo scritto o indicazioni di regia (che il personaggio non legge ad alta voce). */
  sayText(text, { interrupt = true } = {}) {
    if (this.closed) return;
    this._flushTurn();
    this.turnPending = true;
    if (interrupt) this.out.stop();
    this.session.sendClientContent({ turns: [{ role: 'user', parts: [{ text }] }], turnComplete: true });
  }

  get speaking() {
    return this.out?.playing;
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.talking = false;
    try { this.src?.disconnect(); this.proc?.disconnect(); } catch {}
    releaseMic();
    try { this.session?.close(); } catch {}
    this.out?.close();
  }
}

/** Fa recitare un testo già scritto (es. il discorso del capo) con una voce Gemini. */
const performances = new Map(); // call -> {tag, stop}
/** Zittisce subito le recite in corso con quell'etichetta (es. il capo). */
export function stopPerformances(tag) {
  for (const [call, p] of performances) if (!tag || p.tag === tag) p.stop();
}

export async function performText(token, { model, voiceName, style, text, effect = 'urlo', onLevel, tag = '' }) {
  const call = new LiveCall({
    token,
    model,
    voiceName,
    effect,
    system: `Sei un attore italiano. Quando ricevi un testo, lo reciti ad alta voce PAROLA PER PAROLA, senza aggiungere né togliere nulla, in italiano. Le parti tra asterischi sono azioni: non leggerle. Stile: ${style}`,
    hooks: { onLevel },
  });
  let stopped = false;
  let finish = () => {};
  performances.set(call, { tag, stop: () => ((stopped = true), call.out?.stop?.(), call.close(), finish()) });
  try {
    await call.connect();
  } catch (e) {
    performances.delete(call);
    throw e;
  }
  if (stopped) return;
  await new Promise((resolve) => {
    finish = resolve;
    call.hooks.onTurn = () => {
      const done = () => setTimeout(resolve, 300);
      if (call.speaking) call.out.onIdle = done;
      else done();
    };
    call.sayText(`Recita questo testo: «${text}»`);
    setTimeout(resolve, 60000);
  });
  performances.delete(call);
  call.close();
}
