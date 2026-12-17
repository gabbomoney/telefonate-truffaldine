// Microfono: push-to-talk.
// Motori: "chrome" (Web Speech API, veloce, solo Chrome/Edge) e "whisper" (locale, qualunque browser).
// "auto" usa Chrome se c'è e passa a Whisper da solo se il servizio di Chrome fallisce.
import { getSettings } from '../llm.js';

const WebSR = window.SpeechRecognition || window.webkitSpeechRecognition;
export const hasWebSpeech = !!WebSR;
const WHISPER = { base: 'onnx-community/whisper-base', small: 'onnx-community/whisper-small' };

let chromeBroken = false;

// ------------------------------------------------------------ diagnostica
export async function diagnoseMic() {
  if (!window.isSecureContext)
    return {
      ok: false,
      reason: 'Pagina non sicura',
      help: `Il browser blocca il microfono su indirizzi "http://" diversi da localhost. Apri il gioco da http://localhost:5173 oppure dal sito https pubblicato.`,
    };
  if (!navigator.mediaDevices?.getUserMedia)
    return { ok: false, reason: 'Microfono non disponibile', help: 'Questo browser (o la finestra integrata in cui lo stai aprendo) non dà accesso al microfono. Apri il gioco in Chrome, Edge, Firefox o Safari.' };
  try {
    const st = await navigator.permissions?.query({ name: 'microphone' });
    if (st?.state === 'denied')
      return {
        ok: false,
        reason: 'Permesso negato',
        help: 'Il microfono è bloccato per questo sito. In Chrome: clicca l\'icona a sinistra dell\'indirizzo → Microfono → Consenti, poi ricarica. Se stai aprendo il gioco dentro un\'altra app (anteprime, finestre integrate), aprilo direttamente in Chrome.',
      };
  } catch {}
  return { ok: true };
}

let stream = null;
const BT = /airpods|bluetooth|buds|headset|hands-free|handsfree|bose|sony|jbl|beats|wh-|wf-|soundcore|jabra/i;
let preferredMic = null; // microfono non Bluetooth, se esiste

/** Spegne il microfono: le cuffie Bluetooth tornano subito in alta qualità. */
/** Chi vuole sapere quando il microfono della telefonata si accende (chat di prossimità). */
export const micListeners = new Set();

// Un solo microfono per tutto il gioco (telefonata + chat vocale): su iPhone due microfoni insieme
// si spengono a vicenda. Finché la chat vocale lo "tiene", non si spegne.
let held = false;
export function holdMic(on) {
  held = !!on;
}
export function releaseMic(force = false) {
  if (held && !force) return;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
}

export async function getMicStream() {
  if (stream && stream.getAudioTracks().some((t) => t.readyState === 'live')) return stream;
  const d = await diagnoseMic();
  if (!d.ok) throw Object.assign(new Error(d.help), { reason: d.reason });
  // niente cancellazione dell'eco: metterebbe anche l'uscita audio in "modalità chiamata" (voce metallica)
  const constraints = (deviceId) => ({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true, ...(deviceId ? { deviceId: { exact: deviceId } } : {}) } });
  try {
    stream = await navigator.mediaDevices.getUserMedia(constraints(preferredMic));
    // Le cuffie Bluetooth, quando il loro microfono è acceso, passano in "modalità telefonata"
    // (audio compresso, voce robotica). Se c'è un altro microfono (quello del computer), usiamo quello.
    const label = stream.getAudioTracks()[0]?.label || '';
    if (!preferredMic && BT.test(label)) {
      const devs = (await navigator.mediaDevices.enumerateDevices()).filter((x) => x.kind === 'audioinput' && x.deviceId && x.deviceId !== 'default' && x.deviceId !== 'communications');
      const alt = devs.find((x) => !BT.test(x.label));
      if (alt) {
        releaseMic(true);
        preferredMic = alt.deviceId;
        stream = await navigator.mediaDevices.getUserMedia(constraints(alt.deviceId));
      }
    }
    for (const f of micListeners) try { f(stream); } catch {}
    return stream;
  } catch (e) {
    const map = {
      NotAllowedError: 'Permesso al microfono negato. In Chrome: icona a sinistra dell\'indirizzo → Microfono → Consenti. Se il gioco è aperto dentro un\'altra app, aprilo direttamente in Chrome. Intanto puoi scrivere.',
      NotFoundError: 'Nessun microfono trovato. Collegane uno (o controlla le impostazioni audio del sistema).',
      NotReadableError: 'Il microfono è occupato da un\'altra app (Discord, Zoom...). Chiudila o cambia dispositivo.',
    };
    throw new Error(map[e.name] || `Microfono: ${e.message}`);
  }
}

// ------------------------------------------------------------ Whisper locale
const whisper = { worker: null, ready: null, status: 'off', progress: 0, pending: new Map(), nextId: 1, listeners: new Set() };
function wemit() {
  for (const f of whisper.listeners) f({ status: whisper.status, progress: whisper.progress });
}
export function onWhisperStatus(f) {
  whisper.listeners.add(f);
  f({ status: whisper.status, progress: whisper.progress });
  return () => whisper.listeners.delete(f);
}
async function whisperDevice() {
  try {
    if (getSettings().voiceDevice !== 'cpu' && navigator.gpu && (await navigator.gpu.requestAdapter())) return 'webgpu';
  } catch {}
  return 'wasm';
}

export function preloadWhisper() {
  if (whisper.ready) return whisper.ready;
  whisper.status = 'loading';
  wemit();
  whisper.worker = new Worker(new URL('./stt-worker.js', import.meta.url), { type: 'module' });
  const files = {};
  whisper.ready = new Promise((resolve, reject) => {
    whisper.worker.onmessage = ({ data }) => {
      if (data.type === 'progress') {
        files[data.file] = [data.loaded, data.total];
        const v = Object.values(files);
        whisper.progress = v.reduce((a, [l]) => a + l, 0) / Math.max(1, v.reduce((a, [, t]) => a + t, 0));
        wemit();
      } else if (data.type === 'ready') {
        whisper.status = 'ready';
        wemit();
        resolve();
      } else if (data.type === 'text' || data.type === 'error') {
        const h = whisper.pending.get(data.id);
        if (h) h(data);
        else if (data.type === 'error') {
          whisper.status = 'error';
          wemit();
          reject(new Error(data.message));
        }
      }
    };
    whisperDevice().then((device) => {
      whisper.device = device;
      whisper.worker.postMessage({ type: 'init', model: WHISPER[getSettings().whisperModel] || WHISPER.base, device });
    });
  });
  whisper.ready.catch(() => {});
  return whisper.ready;
}
async function whisperTranscribe(audio16k) {
  await preloadWhisper();
  const id = whisper.nextId++;
  return new Promise((resolve, reject) => {
    whisper.pending.set(id, (d) => {
      whisper.pending.delete(id);
      d.type === 'text' ? resolve(cleanWhisper(d.text)) : reject(new Error(d.message));
    });
    whisper.worker.postMessage({ type: 'transcribe', id, audio: audio16k, model: WHISPER[getSettings().whisperModel] || WHISPER.base, device: whisper.device }, [audio16k.buffer]);
  });
}
// Whisper sul silenzio "allucina" frasi tipiche dei sottotitoli: le scartiamo.
function cleanWhisper(t) {
  const s = t.trim();
  if (/^(\[.*\]|\(.*\)|sottotitoli.*|grazie per la visione.*|amara\.org.*|\.+)$/i.test(s)) return '';
  return s;
}

function resample(chunks, fromRate) {
  const total = chunks.reduce((a, c) => a + c.length, 0);
  const input = new Float32Array(total);
  let o = 0;
  for (const c of chunks) {
    input.set(c, o);
    o += c.length;
  }
  const ratio = fromRate / 16000;
  const out = new Float32Array(Math.floor(total / ratio));
  for (let i = 0; i < out.length; i++) {
    const x = i * ratio;
    const i0 = Math.floor(x);
    const f = x - i0;
    out[i] = input[i0] * (1 - f) + (input[i0 + 1] ?? input[i0]) * f;
  }
  return out;
}

// ------------------------------------------------------------ push-to-talk
/**
 * const ptt = new PushToTalk({onLevel, onPartial, onStatus})
 * await ptt.start(); ... const text = await ptt.stop();
 */
/** Precarica Whisper solo se servirà davvero (niente riconoscimento di Chrome, o scelto a mano). */
export function maybePreloadWhisper() {
  const pref = getSettings().sttEngine || 'auto';
  if (pref === 'whisper' || (pref !== 'chrome' && !hasWebSpeech)) preloadWhisper();
}

export class PushToTalk {
  constructor(hooks = {}) {
    this.hooks = hooks;
    this.active = false;
  }

  engine() {
    const pref = getSettings().sttEngine || 'auto';
    if (pref === 'whisper') return 'whisper';
    if (pref === 'chrome') return hasWebSpeech ? 'chrome' : 'whisper';
    return hasWebSpeech && !chromeBroken ? 'chrome' : 'whisper';
  }

  async start() {
    if (this.active) return;
    this.active = true;
    const s = await getMicStream(); // chiede il permesso e verifica il microfono
    if (!this.active) return; // rilasciato prima del permesso
    this._meter(s);
    this.mode = this.engine();
    if (this.mode === 'chrome') this._startChrome();
    else this._startRecording(s);
  }

  _meter(s) {
    const ctx = (this.ctx ??= new AudioContext());
    if (ctx.state === 'suspended') ctx.resume();
    this.src = ctx.createMediaStreamSource(s);
    const an = ctx.createAnalyser();
    an.fftSize = 512;
    this.src.connect(an);
    const buf = new Float32Array(an.fftSize);
    const loop = () => {
      if (!this.active) return this.hooks.onLevel?.(0);
      an.getFloatTimeDomainData(buf);
      let m = 0;
      for (const v of buf) m = Math.max(m, Math.abs(v));
      this.hooks.onLevel?.(Math.min(1, m * 2.2));
      requestAnimationFrame(loop);
    };
    loop();
  }

  _startRecording(s) {
    const ctx = this.ctx;
    this.chunks = [];
    this.rate = ctx.sampleRate;
    this.proc = ctx.createScriptProcessor(4096, 1, 1);
    this.proc.onaudioprocess = (e) => this.chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
    this.src.connect(this.proc);
    this.proc.connect(ctx.destination); // necessario perché lo ScriptProcessor giri; non produce suono
    if (whisper.status === 'off') preloadWhisper();
  }

  _startChrome() {
    this.finalText = '';
    this.interim = '';
    this.chromeError = null;
    const rec = (this.rec = new WebSR());
    rec.lang = 'it-IT';
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) this.finalText += e.results[i][0].transcript + ' ';
        else interim += e.results[i][0].transcript;
      }
      this.interim = interim;
      this.hooks.onPartial?.((this.finalText + interim).trim());
    };
    rec.onerror = (e) => {
      this.chromeError = e.error;
      if (e.error === 'network' || e.error === 'service-not-allowed' || e.error === 'language-not-supported') {
        chromeBroken = true; // il servizio di Chrome non va: da ora Whisper locale
        this.hooks.onStatus?.('Riconoscimento di Chrome non disponibile: passo a Whisper locale.');
        if (this.active && stream) this._startRecording(stream), (this.mode = 'whisper');
      }
    };
    this.chromeEnded = new Promise((r) => (rec.onend = r));
    rec.start();
  }

  /** Rilascio del tasto: restituisce il testo riconosciuto ('' se niente). */
  async stop() {
    if (!this.active) return '';
    this.active = false;
    setTimeout(releaseMic, 400);
    try { this.src?.disconnect(); } catch {}
    if (this.mode === 'chrome' && this.rec) {
      await new Promise((r) => setTimeout(r, 250)); // l'ultima sillaba
      this.rec.stop();
      await Promise.race([this.chromeEnded, new Promise((r) => setTimeout(r, 1500))]);
      return (this.finalText + (this.interim || '')).trim();
    }
    try { this.proc?.disconnect(); } catch {}
    const chunks = this.chunks || [];
    const secs = chunks.reduce((a, c) => a + c.length, 0) / (this.rate || 48000);
    if (secs < 0.35) return '';
    this.hooks.onStatus?.(whisper.status === 'ready' ? 'Trascrivo...' : 'Preparo Whisper (solo la prima volta)...');
    return whisperTranscribe(resample(chunks, this.rate));
  }
}
