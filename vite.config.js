import { defineConfig } from 'vite';

// Isolamento cross-origin: abilita i thread WebAssembly (voce neurale e Whisper più veloci).
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'credentialless',
};

// base relativo: funziona sia in locale sia su GitHub Pages (https://utente.github.io/repo/)
export default defineConfig({
  base: './',
  server: { port: 5173, host: true, headers: isolation, allowedHosts: ['.trycloudflare.com', 'localhost'] },
  preview: { headers: isolation },
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['espeak-ng', '@huggingface/transformers'] },
  build: { target: 'es2022', chunkSizeWarningLimit: 2000 },
});
