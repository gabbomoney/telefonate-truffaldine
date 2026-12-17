// Worker del riconoscimento vocale locale: Whisper (MIT) via transformers.js. Gratis, offline dopo il primo scaricamento.
import { installModelCache } from './opfsCache.js';
import { pipeline, env } from '@huggingface/transformers';

env.allowLocalModels = false;
installModelCache(env);
if (self.crossOriginIsolated) env.backends.onnx.wasm.numThreads = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) >> 1));

let asr = null;
let loadingModel = null;

async function load(model, device = 'wasm') {
  if (asr && loadingModel === model) return asr;
  loadingModel = model;
  asr = await pipeline('automatic-speech-recognition', model, {
    // su scheda video: encoder fp32 + decoder q4 (configurazione consigliata da transformers.js)
    dtype: device === 'webgpu' ? { encoder_model: 'fp32', decoder_model_merged: 'q4' } : 'q8',
    device,
    progress_callback: (p) => {
      if (p.status === 'progress' && p.file?.endsWith('.onnx')) postMessage({ type: 'progress', file: p.file, loaded: p.loaded, total: p.total });
    },
  });
  return asr;
}

onmessage = async ({ data }) => {
  try {
    if (data.type === 'init') {
      try {
        await load(data.model, data.device);
      } catch (e) {
        if (data.device !== 'webgpu') throw e;
        asr = null;
        await load(data.model, 'wasm'); // WebGPU non va: CPU
      }
      // riscaldamento: la prima inferenza è lenta, meglio farla adesso che in chiamata
      await asr(new Float32Array(16000), { language: 'italian', task: 'transcribe' }).catch(() => {});
      postMessage({ type: 'ready' });
    } else if (data.type === 'transcribe') {
      const t0 = performance.now();
      const p = asr || (await load(data.model, data.device));
      const out = await p(data.audio, { language: 'italian', task: 'transcribe', chunk_length_s: 30 });
      postMessage({ type: 'text', id: data.id, text: (out.text || '').trim(), ms: performance.now() - t0 });
    }
  } catch (e) {
    postMessage({ type: 'error', id: data.id, message: e?.message || String(e) });
  }
};
