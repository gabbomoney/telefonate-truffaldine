// Ponte di riserva per i dati di gioco quando il collegamento diretto (WebRTC) tra due reti non riesce
// (tipico con i dati mobili o certi router). Passa da un server MQTT pubblico e gratuito, via WebSocket
// sicuro: funziona ovunque funzioni il web. I messaggi sono cifrati con una chiave ricavata dal codice
// stanza, e anche il nome del canale è un'impronta del codice, quindi non si legge da fuori.
import mqtt from 'mqtt';

const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
const enc = new TextEncoder();
const dec = new TextDecoder();

async function sha(s) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)));
}
const hex = (b) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');

async function roomSecrets(room) {
  const topic = 'ttv1/' + hex(await sha('tt-stanza:' + room)).slice(0, 24);
  const key = await crypto.subtle.importKey('raw', await sha('tt-chiave:' + room), 'AES-GCM', false, ['encrypt', 'decrypt']);
  return { topic, key };
}
async function seal(key, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(obj))));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv);
  out.set(ct, 12);
  return out;
}
async function open(key, buf) {
  const b = new Uint8Array(buf);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, key, b.slice(12));
  return JSON.parse(dec.decode(pt));
}

function connectBroker(url, timeout = 7000) {
  return new Promise((resolve, reject) => {
    const c = mqtt.connect(url, { connectTimeout: timeout, reconnectPeriod: 2000, clean: true, keepalive: 30, clientId: 'tt_' + Math.random().toString(36).slice(2, 12) });
    const t = setTimeout(() => (c.end(true), reject(new Error('broker timeout'))), timeout + 500);
    c.once('connect', () => (clearTimeout(t), resolve(c)));
    c.once('error', (e) => (clearTimeout(t), c.end(true), reject(e)));
  });
}

/** Lato host: ascolta su tutti i ponti, risponde su quello usato da ciascun giocatore. */
export class RelayHost {
  constructor(room, onMessage) {
    this.onMessage = onMessage; // (fromId, msg)
    this.clients = new Map(); // id -> broker client
    this.brokers = [];
    this.ready = roomSecrets(room).then(async (sec) => {
      this.sec = sec;
      for (const url of BROKERS) {
        connectBroker(url)
          .then((c) => {
            this.brokers.push(c);
            c.subscribe(sec.topic + '/u', { qos: 1 });
            c.on('message', async (_t, buf) => {
              try {
                const { from, msg } = await open(sec.key, buf);
                if (!from) return;
                this.clients.set(from, c);
                this.onMessage(from, msg);
              } catch {}
            });
          })
          .catch((e) => console.warn('[ponte] host non collegato a', url, e.message));
      }
    });
  }
  sendTo(id, msg) {
    this._q = (this._q || Promise.resolve()).then(() => this._sendTo(id, msg)).catch(() => {});
    return this._q;
  }
  async _sendTo(id, msg) {
    const c = this.clients.get(id);
    if (c && this.sec) c.publish(this.sec.topic + '/d/' + id, await seal(this.sec.key, msg), { qos: 1 }); // consegna garantita
  }
  broadcast(msg, ids) {
    this._q = (this._q || Promise.resolve()).then(() => this._broadcast(msg, ids)).catch(() => {});
    return this._q;
  }
  async _broadcast(msg, ids) {
    if (!this.sec) return;
    const used = new Set(ids.map((id) => this.clients.get(id)).filter(Boolean));
    if (!used.size) return;
    const payload = await seal(this.sec.key, msg);
    for (const c of used) c.publish(this.sec.topic + '/all', payload, { qos: msg.t === 'state' ? 0 : 1 });
  }
  forget(id) {
    this.clients.delete(id);
  }
}

/** Lato giocatore: si collega al primo ponte che risponde e bussa all'host. */
export class RelayClient {
  constructor(id) {
    this.id = id;
    this.onMessage = () => {};
  }
  async connect(room) {
    this.sec = await roomSecrets(room);
    let lastErr;
    for (const url of BROKERS) {
      try {
        const c = await connectBroker(url);
        const knock = await this._knock(c);
        if (knock) {
          this.c = c;
          return;
        }
        c.end(true);
        lastErr = new Error('nessuna risposta dall\'host');
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error('ponte non disponibile');
  }
  _knock(c) {
    const { topic, key } = this.sec;
    return new Promise((resolve) => {
      let ok = false;
      c.subscribe([topic + '/d/' + this.id, topic + '/all'], { qos: 1 });
      c.on('message', async (_t, buf) => {
        try {
          const msg = await open(key, buf);
          if (msg.t === 'knockOk') {
            ok = true;
            return resolve(true);
          }
          if (ok) this.onMessage(msg);
        } catch {}
      });
      const send = async () => !ok && c.publish(topic + '/u', await seal(key, { from: this.id, msg: { t: 'knock' } }));
      send();
      setTimeout(send, 2500);
      setTimeout(() => resolve(ok), 8000);
    });
  }
  // in fila: i messaggi partono nell'ordine in cui li mandi (la cifratura è asincrona)
  send(msg) {
    this._q = (this._q || Promise.resolve()).then(() => this._send(msg)).catch(() => {});
    return this._q;
  }
  async _send(msg) {
    if (this.c) this.c.publish(this.sec.topic + '/u', await seal(this.sec.key, { from: this.id, msg }), { qos: msg.t === 'pos' || msg.t === 'ping' ? 0 : 1 });
  }
  close() {
    try { this.c?.end(true); } catch {}
  }
}
