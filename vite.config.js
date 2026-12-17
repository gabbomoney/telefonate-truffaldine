import { defineConfig } from 'vite';
import { existsSync, readFileSync } from 'node:fs';

// Chiave Gemini "della casa" (file locale .chiave-gemini, escluso da git): entra nel sito offuscata,
// così chi apre un ufficio non deve configurare niente.
const casa = existsSync('.chiave-gemini') ? readFileSync('.chiave-gemini', 'utf8').trim() : '';
const nascosta = casa ? Buffer.from(casa.split('').reverse().join('')).toString('base64') : '';

// Isolamento cross-origin: abilita i thread WebAssembly (voce neurale e Whisper più veloci).
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'credentialless',
};

// base relativo: funziona sia in locale sia su GitHub Pages (https://utente.github.io/repo/)
export default defineConfig({
  base: './',
  define: { __CHIAVE_CASA__: JSON.stringify(nascosta) },
  server: { port: 5173, host: true, headers: isolation, allowedHosts: ['.trycloudflare.com', 'localhost'] },
  preview: { headers: isolation },
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['espeak-ng', '@huggingface/transformers'] },
  build: { target: 'es2022', chunkSizeWarningLimit: 2000 },
});
