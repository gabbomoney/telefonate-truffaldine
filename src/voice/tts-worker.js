// Worker della voce neurale: espeak-ng (fonemi italiani) + Kokoro-82M (Apache 2.0) via transformers.js.
// Tutto gira nel browser, gratis. I modelli si scaricano una volta e restano in cache.
import ESpeakNg from 'espeak-ng';
import espeakWasmUrl from 'espeak-ng/dist/espeak-ng.wasm?url';
import { installModelCache } from './opfsCache.js';
import { StyleTextToSpeech2Model, AutoTokenizer, Tensor, env } from '@huggingface/transformers';

const MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';
const VOICE_URL = (n) => `https://huggingface.co/${MODEL}/resolve/main/voices/${n}.bin`;
env.allowLocalModels = false;
installModelCache(env);
if (self.crossOriginIsolated) env.backends.onnx.wasm.numThreads = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) >> 1));

let model, tokenizer, espeakModule;
const voices = new Map();
const mixes = new Map();

async function loadEspeak() {
  if (!espeakModule) espeakModule = await WebAssembly.compileStreaming(fetch(espeakWasmUrl));
}

async function ipaChunk(chunk) {
  const m = await ESpeakNg({
    arguments: ['--phonout', 'out', '-q', '-b', '1', '--ipa=3', '-v', 'it', chunk],
    instantiateWasm(imports, done) {
      WebAssembly.instantiate(espeakModule, imports).then((inst) => done(inst, espeakModule));
      return {};
    },
    print() {},
    printErr() {},
  });
  return m.FS.readFile('out', { encoding: 'utf8' }).trim().replace(/\n+/g, ' ');
}

const PUNCT = /(\s*[;:,.!?¡¿—…"«»“”()]+\s*)+/g;
const FIX = [['t‍ʃ', 'ʧ'], ['d‍ʒ', 'ʤ'], ['t‍s', 'ʦ'], ['d‍z', 'ʣ'], ['‍', '']];

async function phonemize(text) {
  let out = '';
  let last = 0;
  for (const m of text.matchAll(PUNCT)) {
    if (m.index > last) out += await ipaChunk(text.slice(last, m.index));
    out += m[0];
    last = m.index + m[0].length;
  }
  if (last < text.length) out += await ipaChunk(text.slice(last));
  for (const [a, b] of FIX) out = out.split(a).join(b);
  return out.trim();
}

async function voiceData(name) {
  if (voices.has(name)) return voices.get(name);
  let buf;
  const url = VOICE_URL(name);
  try {
    const cache = await caches.open('tt-voci');
    const hit = await cache.match(url);
    if (hit) buf = await hit.arrayBuffer();
    else {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`voce ${name}: ${res.status}`);
      buf = await res.arrayBuffer();
      cache.put(url, new Response(buf.slice(0))).catch(() => {});
    }
  } catch (e) {
    const res = await fetch(url);
    buf = await res.arrayBuffer();
  }
  const arr = new Float32Array(buf);
  voices.set(name, arr);
  return arr;
}

/** mix: {if_sara: 0.6, pf_dora: 0.4} -> stile combinato */
async function mixVoice(mix) {
  const key = JSON.stringify(mix);
  if (mixes.has(key)) return mixes.get(key);
  const entries = Object.entries(mix);
  const tot = entries.reduce((a, [, w]) => a + w, 0) || 1;
  const out = new Float32Array(510 * 256);
  for (const [name, w] of entries) {
    const v = await voiceData(name);
    for (let i = 0; i < out.length; i++) out[i] += (v[i] * w) / tot;
  }
  mixes.set(key, out);
  return out;
}

async function init(device, dtype) {
  if (model) return;
  const progress = (p) => {
    if (p.status === 'progress' && p.file?.endsWith('.onnx')) postMessage({ type: 'progress', loaded: p.loaded, total: p.total });
  };
  const [m, t] = await Promise.all([
    StyleTextToSpeech2Model.from_pretrained(MODEL, { dtype: dtype || (device === 'webgpu' ? 'fp32' : 'q8'), device: device || 'wasm', progress_callback: progress }),
    AutoTokenizer.from_pretrained(MODEL),
    loadEspeak(),
  ]);
  model = m;
  tokenizer = t;
  // pre-carica le due voci italiane
  await Promise.all([voiceData('if_sara'), voiceData('im_nicola')]);
}

async function synth(sentence, mix, speed) {
  const ph = await phonemize(sentence);
  const { input_ids } = tokenizer(ph, { truncation: true });
  const n = input_ids.dims.at(-1);
  const style = await mixVoice(mix);
  const off = 256 * Math.min(Math.max(n - 2, 0), 509);
  const { waveform } = await model({
    input_ids,
    style: new Tensor('float32', style.slice(off, off + 256), [1, 256]),
    speed: new Tensor('float32', [Math.min(2, Math.max(0.5, speed))], [1]),
  });
  return waveform.data;
}

let current = 0;
onmessage = async ({ data }) => {
  try {
    if (data.type === 'init') {
      await init(data.device, data.dtype);
      postMessage({ type: 'ready', device: data.device || 'wasm' });
    } else if (data.type === 'bench') {
      const t0 = performance.now();
      const a = await synth(data.text, { im_nicola: 1 }, 1);
      let sum = 0, nan = 0;
      for (let i = 0; i < a.length; i++) { if (Number.isNaN(a[i])) nan++; else sum += a[i] * a[i]; }
      postMessage({ type: 'bench', genMs: performance.now() - t0, audioMs: (a.length / 24000) * 1000, rms: Math.sqrt(sum / a.length), nan });
    } else if (data.type === 'cancel') {
      current = data.id;
    } else if (data.type === 'speak') {
      await init(data.device);
      current = data.id;
      for (let i = 0; i < data.sentences.length; i++) {
        if (current !== data.id) return; // annullata
        const t0 = performance.now();
        const audio = await synth(data.sentences[i], data.mix, data.speed);
        if (current !== data.id) return;
        postMessage({ type: 'chunk', id: data.id, index: i, last: i === data.sentences.length - 1, audio, ms: performance.now() - t0 }, [audio.buffer]);
      }
    }
  } catch (e) {
    postMessage({ type: 'error', id: data.id, message: e?.message || String(e) });
  }
};
