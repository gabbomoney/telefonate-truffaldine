// Voce dei personaggi.
// Motore principale: neurale (Kokoro in un Worker). Riserva: voci di sistema, scegliendo le migliori.
// Ogni personaggio ha: mix di voci Kokoro, tono (pitch reale), velocità ed effetto audio (telefono, stanza...).
import { cleanForSpeech, splitSentences } from './italianText.js';
import { getSettings } from '../llm.js';

const SR = 24000;
let ctx;
export function audioCtx() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended' || ctx.state === 'interrupted') ctx.resume().catch(() => {});
  return ctx;
}

// ------------------------------------------------------------ motore neurale
const neural = {
  worker: null,
  status: 'off', // off | loading | ready | error
  error: '',
  progress: 0,
  listeners: new Set(),
  pending: new Map(), // id -> handlers
  nextId: 1,
  readyPromise: null,
};

function emit() {
  for (const f of neural.listeners) f({ status: neural.status, progress: neural.progress, error: neural.error });
}
export function onVoiceStatus(fn) {
  neural.listeners.add(fn);
  fn({ status: neural.status, progress: neural.progress, error: neural.error });
  return () => neural.listeners.delete(fn);
}

async function pickDevice() {
  const pref = getSettings().voiceDevice || 'auto';
  if (pref === 'cpu') return 'wasm';
  try {
    const a = navigator.gpu && (await navigator.gpu.requestAdapter());
    if (a) return 'webgpu';
  } catch {}
  return 'wasm';
}

export function preloadNeural() {
  if (neural.readyPromise) return neural.readyPromise;
  neural.status = 'loading';
  emit();
  neural.readyPromise = pickDevice().then((device) => startWorker(device)).catch((e) => {
    if (neural.device === 'webgpu') {
      console.warn('[voce] WebGPU non va, passo alla CPU:', e?.message);
      neural.worker?.terminate();
      neural.status = 'loading';
      neural.error = '';
      emit();
      return startWorker('wasm');
    }
    throw e;
  });
  neural.readyPromise.catch(() => {});
  return neural.readyPromise;
}

function startWorker(device) {
  neural.device = device;
  neural.worker = new Worker(new URL('./tts-worker.js', import.meta.url), { type: 'module' });
  return new Promise((resolve, reject) => {
    neural.worker.onmessage = ({ data }) => {
      if (data.type === 'progress') {
        neural.progress = data.total ? data.loaded / data.total : 0;
        emit();
      } else if (data.type === 'ready') {
        neural.status = 'ready';
        neural.progress = 1;
        emit();
        resolve();
      } else if (data.type === 'chunk' || data.type === 'error') {
        const h = neural.pending.get(data.id);
        if (data.type === 'error' && !h) {
          neural.status = 'error';
          neural.error = data.message;
          emit();
          reject(new Error(data.message));
        } else h?.(data);
      }
    };
    neural.worker.onerror = (e) => {
      neural.status = 'error';
      neural.error = e.message || 'worker';
      emit();
      reject(e);
    };
    // WebGPU: fp32 (325 MB, veloce). CPU: q8 (92 MB). fp16 su WebGPU dà audio vuoto: evitato.
    neural.worker.postMessage({ type: 'init', device, dtype: device === 'webgpu' ? 'fp32' : 'q8' });
  });
}
export function neuralInfo() {
  return { status: neural.status, device: neural.device, progress: neural.progress, error: neural.error };
}

// ------------------------------------------------------------ effetti audio
function makeImpulse(c, seconds, decay) {
  const len = Math.floor(c.sampleRate * seconds);
  const buf = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  return buf;
}
function softClip(c, amount) {
  const ws = c.createWaveShaper();
  const n = 1024;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * amount) / Math.tanh(amount);
  }
  ws.curve = curve;
  return ws;
}

/** Catena effetti. Restituisce {input, output}. */
function effectChain(c, effect) {
  const input = c.createGain();
  const output = c.createGain();
  if (effect === 'telefono' || effect === 'telefono_vecchio') {
    const hp = c.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = effect === 'telefono_vecchio' ? 450 : 280;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = effect === 'telefono_vecchio' ? 2800 : 3600;
    const pk = c.createBiquadFilter();
    pk.type = 'peaking';
    pk.frequency.value = 1700;
    pk.gain.value = 4;
    pk.Q.value = 0.9;
    const clip = softClip(c, effect === 'telefono_vecchio' ? 3 : 1.6);
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -24;
    comp.ratio.value = 4;
    input.connect(hp).connect(lp).connect(pk).connect(clip).connect(comp).connect(output);
    output.gain.value = 1.15;
  } else if (effect === 'naturale') {
    // telefono moderno e pulito: niente distorsione, solo un filo di banda e presenza
    const hp = c.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 110;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 8000;
    const pk = c.createBiquadFilter();
    pk.type = 'peaking';
    pk.frequency.value = 2500;
    pk.gain.value = 1.5;
    input.connect(hp).connect(lp).connect(pk).connect(output);
  } else if (effect === 'stanza' || effect === 'urlo') {
    const conv = c.createConvolver();
    conv.buffer = makeImpulse(c, effect === 'urlo' ? 0.9 : 0.6, 3);
    const wet = c.createGain();
    wet.gain.value = effect === 'urlo' ? 0.3 : 0.18;
    const drive = softClip(c, effect === 'urlo' ? 2.4 : 1.2);
    input.connect(drive);
    drive.connect(output);
    drive.connect(conv).connect(wet).connect(output);
  } else {
    input.connect(output);
  }
  return { input, output };
}

// ------------------------------------------------------------ riproduzione
let active = null; // {id, sources, stop}
export const ttsStats = []; // tempi di generazione, per diagnostica

export function shutUp() {
  if (active) active.stop();
  active = null;
  if ('speechSynthesis' in window) speechSynthesis.cancel();
}

/**
 * Parla. voice = {mix, tono, velocita, effetto, sesso, voce_sistema}
 * hooks = {onLevel(0..1), onStart(), effect}
 * Promise risolta quando ha finito (o è stata interrotta).
 */
export async function speak(text, voice = {}, hooks = {}) {
  const s = getSettings();
  shutUp();
  const clean = cleanForSpeech(text);
  if (!clean || s.voiceEngine === 'off') return;
  const mobile = document.body.classList.contains('mobile');
  if (s.voiceEngine === 'neurale' && !mobile) {
    preloadNeural();
    // mentre la voce neurale si scarica parla una voce di sistema (meglio che il silenzio)
    if (neural.status === 'ready') {
      try {
        return await speakNeural(clean, voice, hooks);
      } catch (e) {
        console.warn('[voce] neurale fallita:', e?.message);
      }
    }
    // stato 'error': la voce neurale non può funzionare su questo dispositivo → voci di sistema
  }
  return speakSystem(clean, voice, hooks);
}

function speakNeural(text, voice, hooks) {
  const c = audioCtx();
  const id = neural.nextId++;
  const tono = voice.tono ?? 1;
  const vel = voice.velocita ?? 1;
  const mix = voice.mix ?? { im_nicola: 1 };
  const sentences = splitSentences(text);
  // primo pezzo corto = la voce parte prima
  if (sentences[0]?.length > 60) {
    const cut = sentences[0].search(/[,;:—](\s|$)/);
    if (cut > 8 && cut < sentences[0].length - 8) sentences.splice(0, 1, sentences[0].slice(0, cut + 1), sentences[0].slice(cut + 1).trim());
  }
  const chain = effectChain(c, hooks.effect ?? voice.effetto ?? 'telefono');
  const analyser = c.createAnalyser();
  analyser.fftSize = 1024;
  const master = c.createGain();
  master.gain.value = (getSettings().volume ?? 0.9) * (voice.volume ?? 1);
  chain.output.connect(analyser).connect(master).connect(c.destination);
  if (bleed) analyser.connect(callBus());

  return new Promise((resolve) => {
    let endAt = 0;
    let received = 0;
    let lastReceived = false;
    let started = false;
    let raf = 0;
    const sources = [];
    const buf = new Float32Array(analyser.fftSize);

    const tick = () => {
      analyser.getFloatTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
      const rms = Math.sqrt(sum / buf.length);
      hooks.onLevel?.(Math.min(1, rms * 6));
      raf = requestAnimationFrame(tick);
    };
    const finish = () => {
      cancelAnimationFrame(raf);
      hooks.onLevel?.(0);
      neural.pending.delete(id);
      setTimeout(() => {
        try { chain.output.disconnect(); master.disconnect(); } catch {}
      }, 600);
      if (active?.id === id) active = null;
      resolve();
    };
    active = {
      id,
      stop() {
        neural.worker?.postMessage({ type: 'cancel', id: -1 });
        for (const src of sources) try { src.stop(); } catch {}
        finish();
      },
    };

    neural.pending.set(id, (data) => {
      if (data.type === 'error') {
        console.warn('[voce]', data.message);
        return finish();
      }
      if (active?.id !== id) return;
      const ab = c.createBuffer(1, data.audio.length, SR);
      ttsStats.push({ genMs: Math.round(data.ms), audioMs: Math.round((data.audio.length / SR / tono) * 1000) });
      if (ttsStats.length > 30) ttsStats.shift();
      ab.copyToChannel(data.audio, 0);
      const src = c.createBufferSource();
      src.buffer = ab;
      src.playbackRate.value = tono;
      src.connect(chain.input);
      const at = Math.max(c.currentTime + 0.03, endAt + (received ? 0.12 : 0));
      src.start(at);
      endAt = at + ab.duration / tono;
      sources.push(src);
      received++;
      if (!started) {
        started = true;
        hooks.onStart?.();
        tick();
      }
      if (data.last) {
        lastReceived = true;
        src.onended = () => finish();
      }
    });
    neural.worker.postMessage({ type: 'speak', id, sentences, mix, speed: vel / tono });
  });
}

// ------------------------------------------------------------ voci di sistema (riserva)
function rankVoice(v, sesso) {
  const n = v.name.toLowerCase();
  let s = 0;
  if (/natural|neural|online|premium|enhanced|siri|google/.test(n)) s += 50;
  if (/compact|eloquence|espeak/.test(n)) s -= 30;
  if (sesso === 'f' && /alice|federica|elsa|isabella|paola|emma|fiamma|palmira|pierina|imelda|irma|fabiola|female|donna/.test(n)) s += 20;
  if (sesso === 'm' && /luca|diego|giuseppe|benigno|calimero|cataldo|gianni|lisandro|rinaldo|male|uomo/.test(n)) s += 20;
  return s;
}
export function bestSystemVoices() {
  if (!('speechSynthesis' in window)) return [];
  return speechSynthesis
    .getVoices()
    .filter((v) => v.lang?.toLowerCase().startsWith('it'))
    .sort((a, b) => rankVoice(b, '') - rankVoice(a, ''));
}

function speakSystem(text, voice, hooks) {
  if (!('speechSynthesis' in window)) return Promise.resolve();
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'it-IT';
    const list = speechSynthesis.getVoices().filter((v) => v.lang?.toLowerCase().startsWith('it'));
    list.sort((a, b) => rankVoice(b, voice.sesso) - rankVoice(a, voice.sesso));
    if (list.length) u.voice = list[(voice.voce_sistema ?? 0) % Math.min(list.length, 3)];
    u.pitch = Math.min(2, Math.max(0, voice.tono ?? 1));
    u.rate = voice.velocita ?? 1;
    let timer;
    u.onstart = () => {
      hooks.onStart?.();
      timer = setInterval(() => hooks.onLevel?.(0.25 + Math.random() * 0.6), 90);
    };
    u.onend = u.onerror = () => {
      clearInterval(timer);
      hooks.onLevel?.(0);
      resolve();
    };
    speechSynthesis.speak(u);
  });
}

// ------------------------------------------------------------ rumore di linea
let lineNoise = null;
export function setLineNoise(on) {
  const c = audioCtx();
  if (on && !lineNoise) {
    const len = c.sampleRate * 2;
    const b = c.createBuffer(1, len, c.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * 0.5;
    const src = c.createBufferSource();
    src.buffer = b;
    src.loop = true;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1400;
    bp.Q.value = 0.6;
    const g = c.createGain();
    g.gain.value = 0.012;
    src.connect(bp).connect(g).connect(c.destination);
    src.start();
    lineNoise = { src, g };
  } else if (!on && lineNoise) {
    lineNoise.g.gain.setTargetAtTime(0, c.currentTime, 0.05);
    const n = lineNoise;
    setTimeout(() => n.src.stop(), 300);
    lineNoise = null;
  }
}

// ------------------------------------------------------------ uscita audio in streaming (Gemini Live)
/**
 * Riproduce pezzi di audio PCM in coda, con l'effetto del personaggio e il livello per il labiale.
 * out.push(float32, sampleRate) · out.stop() · out.level() · out.onIdle = fn
 */
// "Bus" delle chiamate: la voce del cliente finisce anche qui, così i colleghi vicini la sentono piano.
let bus = null;
let bleed = false;
export function callBus() {
  if (!bus) bus = audioCtx().createGain();
  return bus;
}
export function setBleed(on) {
  bleed = !!on;
}

export function createVoiceOutput(effect = 'telefono', volume = 1) {
  const c = audioCtx();
  const chain = effectChain(c, effect);
  const analyser = c.createAnalyser();
  analyser.fftSize = 1024;
  const master = c.createGain();
  master.gain.value = (getSettings().volume ?? 0.9) * volume;
  chain.output.connect(analyser).connect(master).connect(c.destination);
  if (bleed) analyser.connect(callBus());
  const buf = new Float32Array(analyser.fftSize);
  let endAt = 0;
  let sources = [];
  const out = {
    onIdle: null,
    push(samples, rate) {
      const ab = c.createBuffer(1, samples.length, rate);
      ab.copyToChannel(samples, 0);
      const src = c.createBufferSource();
      src.buffer = ab;
      src.connect(chain.input);
      // margine iniziale (e dopo un vuoto) per assorbire i ritardi di rete: niente voce a scatti
      const at = endAt > c.currentTime + 0.02 ? endAt : c.currentTime + (sources.length ? 0.35 : 0.5);
      src.start(at);
      endAt = at + ab.duration;
      sources.push(src);
      src.onended = () => {
        sources = sources.filter((s) => s !== src);
        if (!sources.length) out.onIdle?.();
      };
    },
    get playing() {
      return sources.length > 0;
    },
    stop() {
      for (const s of sources) try { s.stop(); } catch {}
      sources = [];
      endAt = 0;
    },
    level() {
      analyser.getFloatTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i += 2) sum += buf[i] * buf[i];
      return Math.min(1, Math.sqrt(sum / (buf.length / 2)) * 6);
    },
    close() {
      out.stop();
      setTimeout(() => {
        try { master.disconnect(); } catch {}
      }, 300);
    },
  };
  return out;
}
