/* Isolamento cross-origin su hosting statico (GitHub Pages non permette di impostare header).
   Il service worker aggiunge COOP/COEP alle risposte del sito, così WebAssembly può usare i thread
   (voce neurale e Whisper più veloci). Ispirato a coi-serviceworker di Guido Zuidhof (MIT). */
if (typeof window === 'undefined') {
  self.addEventListener('install', () => self.skipWaiting());
  self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
  self.addEventListener('fetch', (e) => {
    const r = e.request;
    if (new URL(r.url).origin !== self.location.origin) return; // risorse esterne: invariate
    if (r.cache === 'only-if-cached' && r.mode !== 'same-origin') return;
    e.respondWith(
      fetch(r).then((res) => {
        if (res.status === 0) return res;
        const h = new Headers(res.headers);
        h.set('Cross-Origin-Embedder-Policy', 'credentialless');
        h.set('Cross-Origin-Opener-Policy', 'same-origin');
        return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
      })
    );
  });
} else {
  (() => {
    if (window.crossOriginIsolated || !window.isSecureContext || !('serviceWorker' in navigator)) return;
    if (sessionStorage.getItem('coi-ricaricato')) return; // al massimo un tentativo
    navigator.serviceWorker.register(document.currentScript.src).then(() =>
      navigator.serviceWorker.ready.then(() => {
        if (!navigator.serviceWorker.controller) {
          sessionStorage.setItem('coi-ricaricato', '1');
          location.reload();
        }
      })
    );
  })();
}
