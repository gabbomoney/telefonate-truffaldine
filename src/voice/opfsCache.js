// Cache dei modelli nel file system privato del browser (OPFS).
// La Cache API del browser rifiuta in silenzio i file molto grandi (es. la voce da 325 MB),
// che così verrebbero riscaricati a ogni avvio. OPFS invece regge file di centinaia di MB.
const BROWSER_CACHE = 'transformers-cache';

const safeName = (key) => encodeURIComponent(String(key)).slice(-220);

async function root() {
  const dir = await navigator.storage.getDirectory();
  return dir.getDirectoryHandle('modelli', { create: true });
}

async function readMarker(dir, name) {
  try {
    const f = await (await dir.getFileHandle(name + '.ok')).getFile();
    return Number(await f.text());
  } catch {
    return -1;
  }
}

const opfsCache = {
  async match(key) {
    try {
      const dir = await root();
      const name = safeName(key);
      const size = await readMarker(dir, name);
      if (size > 0) {
        const file = await (await dir.getFileHandle(name)).getFile();
        if (file.size === size) return new Response(file, { headers: { 'content-length': String(size) } });
      }
    } catch {}
    try {
      return (await (await caches.open(BROWSER_CACHE)).match(key)) || undefined;
    } catch {
      return undefined;
    }
  },

  async put(key, response) {
    const buf = new Uint8Array(await response.arrayBuffer());
    try {
      const dir = await root();
      const name = safeName(key);
      const fh = await dir.getFileHandle(name, { create: true });
      if (fh.createWritable) {
        const w = await fh.createWritable();
        await w.write(buf);
        await w.close();
      } else {
        // Safari: scrittura sincrona, disponibile nei worker
        const h = await fh.createSyncAccessHandle();
        h.truncate(0);
        h.write(buf, { at: 0 });
        h.flush();
        h.close();
      }
      // il segnalino "completo" si scrive solo alla fine: un file a metà non viene mai letto
      const mk = await dir.getFileHandle(name + '.ok', { create: true });
      if (mk.createWritable) {
        const w = await mk.createWritable();
        await w.write(String(buf.byteLength));
        await w.close();
      } else {
        const h = await mk.createSyncAccessHandle();
        h.truncate(0);
        h.write(new TextEncoder().encode(String(buf.byteLength)), { at: 0 });
        h.flush();
        h.close();
      }
      return;
    } catch (e) {
      console.warn('[cache] OPFS non disponibile, uso la cache del browser:', e?.message);
    }
    try {
      await (await caches.open(BROWSER_CACHE)).put(key, new Response(buf, { headers: { 'content-length': String(buf.byteLength) } }));
    } catch {}
  },
};

export function installModelCache(env) {
  if (!self.navigator?.storage?.getDirectory) return;
  env.useCustomCache = true;
  env.customCache = opfsCache;
  navigator.storage.persist?.().catch(() => {});
}
