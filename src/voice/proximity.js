// Chat vocale di prossimità: quando sei in piedi, gli amici vicini ti sentono (più forte se più vicini).
// Alla scrivania, durante una telefonata, chi ti passa accanto sente PIANO te e il cliente.
// Rete a maglia con le chiamate audio di PeerJS (WebRTC). Si invia sempre UNA traccia mixata.
import { audioCtx, callBus } from './tts.js';
import { micListeners } from './stt.js';

export class Proximity {
  constructor(net) {
    this.net = net;
    this.calls = new Map(); // peerId -> {call, audio}
    this.mic = null;
    this.talking = false;
    this.ready = false;
  }

  init() {
    if (this.ready || !this.net?.peer || this.net.offline) return;
    this.ready = true;
    const c = audioCtx();
    this.dest = c.createMediaStreamDestination();
    // voce del cliente (solo durante le telefonate)
    const bleed = c.createGain();
    bleed.gain.value = 0.55;
    callBus().connect(bleed).connect(this.dest);
    // microfono "in piedi"
    this.walkGain = c.createGain();
    this.walkGain.gain.value = 0;
    this.walkGain.connect(this.dest);
    // microfono della telefonata (premi per parlare): lo sentono i vicini
    this.deskGain = c.createGain();
    this.deskGain.gain.value = 0.8;
    this.deskGain.connect(this.dest);
    micListeners.add((stream) => {
      if (this.deskSrcStream === stream) return;
      try { this.deskSrc?.disconnect(); } catch {}
      this.deskSrcStream = stream;
      this.deskSrc = c.createMediaStreamSource(stream);
      this.deskSrc.connect(this.deskGain);
    });
    this.net.peer.on('call', (call) => {
      call.answer(this.dest.stream);
      this._track(call);
    });
  }

  _track(call) {
    const old = this.calls.get(call.peer);
    if (old && old.call !== call) try { old.call.close(); } catch {}
    const audio = new Audio();
    audio.autoplay = true;
    audio.volume = 0;
    this.calls.set(call.peer, { call, audio });
    call.on('stream', (remote) => {
      audio.srcObject = remote;
      audio.play().catch(() => {});
    });
    call.on('close', () => this.calls.get(call.peer)?.call === call && this.calls.delete(call.peer));
    call.on('error', () => this.calls.delete(call.peer));
  }

  /** Apre le chiamate verso i giocatori che non sono ancora collegati (solo da un lato, per non doppiarle). */
  sync(playerIds) {
    if (!this.ready) return;
    const me = this.net.myId;
    for (const id of playerIds) {
      if (id === me || this.calls.has(id) || !(me < id)) continue;
      try {
        const call = this.net.peer.call(id, this.dest.stream);
        if (call) this._track(call);
      } catch {}
    }
    for (const id of [...this.calls.keys()]) if (!playerIds.includes(id)) (this.calls.get(id).call.close(), this.calls.delete(id));
  }

  /** In piedi: microfono acceso verso gli altri. Alla scrivania: solo quando parli al cliente. */
  async setTalking(on) {
    try { this.init(); } catch {}
    if (!this.ready) return;
    this.talking = on;
    if (on && !this.mic) {
      try {
        this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        if (!this.talking) return this.setTalking(false);
        this.walkSrc = audioCtx().createMediaStreamSource(this.mic);
        this.walkSrc.connect(this.walkGain);
      } catch {
        this.talking = false;
      }
    }
    if (!this.talking && this.mic) {
      try { this.walkSrc?.disconnect(); } catch {}
      this.mic.getTracks().forEach((t) => t.stop());
      this.mic = null;
      this.walkSrc = null;
    }
    this.walkGain.gain.value = this.talking ? 1 : 0;
  }

  /** Volume in base alla distanza. Chi è in piedi: forte entro 2 m, muto oltre 10 m.
   *  Chi è alla scrivania in telefonata: si sente piano e solo da vicino (entro ~4 m). */
  updateVolumes(myPos, players) {
    for (const [id, { audio }] of this.calls) {
      const p = players[id];
      if (!p) continue;
      const d = Math.hypot(p.x - myPos.x, p.z - myPos.z);
      audio.volume = p.mode === 'walk' ? Math.max(0, Math.min(1, 1 - (d - 2) / 8)) : Math.max(0, Math.min(1, 1 - (d - 1) / 3)) * 0.45;
    }
  }
}
