// Rete P2P con PeerJS (WebRTC). L'host è autoritativo: i client gli mandano
// intenzioni, lui risponde con lo stato. Se PeerJS non è raggiungibile l'host
// gioca comunque in modalità "solo offline".
import Peer from 'peerjs';

const PREFIX = 'telefonate-truffaldine-v1-';
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
// Più server per "bucare" le reti difficili (dati mobili, wifi aziendali): se il collegamento
// diretto non riesce, il traffico passa da un relay TURN gratuito.
const ICE = {
  iceServers: [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
    { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' },
    { urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turn:openrelay.metered.ca:443?transport=tcp'], username: 'openrelayproject', credential: 'openrelayproject' },
  ],
};

export function randomRoom() {
  let s = '';
  for (let i = 0; i < 4; i++) s += LETTERS[Math.floor(Math.random() * LETTERS.length)];
  return s;
}

export class Net {
  constructor() {
    this.isHost = false;
    this.myId = null;
    this.room = null;
    this.offline = false;
    this.peer = null;
    this.conns = new Map(); // host: peerId -> conn
    this.hostConn = null; // client
    // callback impostati da main.js
    this.onHostMessage = () => {}; // (fromId, msg)  [solo host]
    this.onMessage = () => {}; // (msg)
    this.onPeerLeave = () => {}; // (peerId)        [solo host]
    this.onDisconnect = () => {}; // ()             [solo client]
  }

  _newPeer(id) {
    return new Promise((resolve, reject) => {
      const opts = { debug: 1, config: ICE };
      const peer = id ? new Peer(id, opts) : new Peer(opts);
      const t = setTimeout(() => {
        peer.destroy();
        reject(new Error('timeout'));
      }, 15000);
      peer.on('open', (pid) => {
        clearTimeout(t);
        resolve(peer);
      });
      peer.on('error', (e) => {
        clearTimeout(t);
        reject(e);
      });
    });
  }

  async host() {
    this.isHost = true;
    for (let attempt = 0; attempt < 4; attempt++) {
      const room = randomRoom();
      try {
        this.peer = await this._newPeer(PREFIX + room);
        this.room = room;
        this.myId = this.peer.id;
        this.peer.on('connection', (conn) => this._acceptConn(conn));
        this.peer.on('error', (e) => console.warn('[rete] errore peer', e.type || e));
        // Se il telefono dell'host va in un'altra app (es. per mandare il codice su WhatsApp) il collegamento
        // al "centralino" di PeerJS cade: chi è già dentro continua a giocare, ma i nuovi NON trovano la stanza.
        // Quindi ci si ricollega subito e di continuo.
        const recon = () => {
          if (this.peer && !this.peer.destroyed && this.peer.disconnected) {
            try { this.peer.reconnect(); } catch {}
          }
        };
        this.peer.on('disconnected', () => setTimeout(recon, 500));
        setInterval(recon, 3000);
        document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && recon());
        return { room, offline: false };
      } catch (e) {
        if (e?.type === 'unavailable-id') continue; // stanza già usata: un'altra
        console.warn('[rete] PeerJS non raggiungibile, gioco offline', e?.type || e?.message);
        break;
      }
    }
    this.offline = true;
    this.room = 'SOLO';
    this.myId = 'host-local';
    return { room: this.room, offline: true };
  }

  _acceptConn(conn) {
    conn.on('open', () => {
      this.conns.set(conn.peer, conn);
    });
    conn.on('data', (msg) => this.onHostMessage(conn.peer, msg));
    const gone = () => {
      if (this.conns.delete(conn.peer)) this.onPeerLeave(conn.peer);
    };
    conn.on('close', gone);
    conn.on('error', gone);
  }

  async join(room, onTry = () => {}) {
    if (this._joining) return this._joining; // doppio tocco su "Entra": un solo ingresso
    this._joining = this._join(room, onTry).finally(() => (this._joining = null));
    return this._joining;
  }

  async _join(room, onTry) {
    this.isHost = false;
    this.room = room.toUpperCase().trim();
    let lastErr;
    // fino a 3 tentativi: sulle reti lente il primo collegamento a volte non va
    for (let attempt = 1; attempt <= 3; attempt++) {
      onTry(attempt);
      try {
        if (!this.peer || this.peer.destroyed || this.peer.disconnected) {
          try { this.peer?.destroy(); } catch {}
          this.peer = await this._newPeer();
        }
        this.myId = this.peer.id;
        await this._connectHost();
        return;
      } catch (e) {
        lastErr = e;
        try { this.peer?.destroy(); } catch {}
        this.peer = null;
        // anche "stanza non trovata" si riprova: l'host potrebbe essersi appena ricollegato
        if (attempt < 3) await new Promise((r) => setTimeout(r, e.fatal ? 2500 : 500));
      }
    }
    throw lastErr;
  }

  _connectHost() {
    return new Promise((resolve, reject) => {
      const conn = this.peer.connect(PREFIX + this.room, { reliable: true });
      const t = setTimeout(() => (conn.close(), reject(new Error('Host irraggiungibile (rete lenta o bloccata).'))), 20000);
      this.peer.on('error', (e) => {
        clearTimeout(t);
        const err = new Error(e.type === 'peer-unavailable' ? `La stanza ${this.room} non esiste (controlla il codice, o chi l'ha aperta ha chiuso il gioco o spento lo schermo).` : `Errore di rete: ${e.type}`);
        err.fatal = e.type === 'peer-unavailable';
        reject(err);
      });
      conn.on('open', () => {
        clearTimeout(t);
        this.hostConn = conn;
        resolve();
      });
      conn.on('data', (msg) => this.onMessage(msg));
      conn.on('close', () => this.hostConn === conn && this.onDisconnect());
    });
  }

  /** Manda un'intenzione all'host (anche se sono io l'host). */
  toHost(msg) {
    if (this.isHost) queueMicrotask(() => this.onHostMessage(this.myId, structuredClone(msg)));
    else if (this.hostConn?.open) this.hostConn.send(msg);
  }

  /** Solo host: a tutti, me compreso. */
  broadcast(msg) {
    for (const c of this.conns.values()) if (c.open) c.send(msg);
    // copia: l'host locale non deve condividere oggetti con lo stato autoritativo
    this.onMessage(structuredClone(msg));
  }

  /** Solo host: a un giocatore. */
  sendTo(id, msg) {
    if (id === this.myId) return this.onMessage(structuredClone(msg));
    const c = this.conns.get(id);
    if (c?.open) c.send(msg);
  }

  kick(id) {
    this.conns.get(id)?.close();
  }

  destroy() {
    try { this.peer?.destroy(); } catch {}
  }
}
