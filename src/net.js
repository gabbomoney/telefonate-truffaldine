// Rete P2P con PeerJS (WebRTC). L'host è autoritativo: i client gli mandano
// intenzioni, lui risponde con lo stato. Se PeerJS non è raggiungibile l'host
// gioca comunque in modalità "solo offline".
import Peer from 'peerjs';

const PREFIX = 'telefonate-truffaldine-v1-';
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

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
      const peer = id ? new Peer(id, { debug: 1 }) : new Peer({ debug: 1 });
      const t = setTimeout(() => {
        peer.destroy();
        reject(new Error('timeout'));
      }, 9000);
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

  async join(room) {
    this.isHost = false;
    this.room = room.toUpperCase().trim();
    this.peer = await this._newPeer();
    this.myId = this.peer.id;
    await new Promise((resolve, reject) => {
      const conn = this.peer.connect(PREFIX + this.room, { reliable: true });
      const t = setTimeout(() => reject(new Error('Stanza non trovata o host irraggiungibile.')), 9000);
      this.peer.on('error', (e) => {
        clearTimeout(t);
        reject(new Error(e.type === 'peer-unavailable' ? `La stanza ${this.room} non esiste.` : `Errore di rete: ${e.type}`));
      });
      conn.on('open', () => {
        clearTimeout(t);
        this.hostConn = conn;
        resolve();
      });
      conn.on('data', (msg) => this.onMessage(msg));
      conn.on('close', () => this.onDisconnect());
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
