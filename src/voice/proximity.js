// Chat vocale di prossimità: quando sei in piedi, gli amici vicini ti sentono (più forte se più vicini).
// Rete a maglia con le chiamate audio di PeerJS (WebRTC). Alla scrivania trasmetti silenzio.
import { audioCtx } from './tts.js';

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
    this.silent = audioCtx().createMediaStreamDestination().stream; // traccia muta di partenza
    this.net.peer.on('call', (call) => {
      call.answer(this.silent);
      this._track(call);
    });
  }

  _outTrack() {
    return (this.talking && this.mic?.getAudioTracks()[0]) || this.silent.getAudioTracks()[0];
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
      this._send(call);
    });
    call.on('close', () => this.calls.get(call.peer)?.call === call && this.calls.delete(call.peer));
    call.on('error', () => this.calls.delete(call.peer));
  }

  _send(call) {
    const t = this._outTrack();
    for (const s of call.peerConnection?.getSenders() || []) if (s.track?.kind === 'audio' || !s.track) s.replaceTrack(t).catch(() => {});
  }

  /** Apre le chiamate verso i giocatori che non sono ancora collegati (solo da un lato, per non doppiarle). */
  sync(playerIds) {
    if (!this.ready) return;
    const me = this.net.myId;
    for (const id of playerIds) {
      if (id === me || this.calls.has(id) || !(me < id)) continue;
      try {
        const call = this.net.peer.call(id, this.silent);
        if (call) this._track(call);
      } catch {}
    }
    for (const id of [...this.calls.keys()]) if (!playerIds.includes(id)) (this.calls.get(id).call.close(), this.calls.delete(id));
  }

  /** In piedi: microfono acceso verso gli altri. Alla scrivania: silenzio. */
  async setTalking(on) {
    try { this.init(); } catch {}
    if (!this.ready) return;
    this.talking = on;
    if (on && !this.mic) {
      try {
        this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      } catch {
        this.talking = false;
      }
    }
    if (!on && this.mic) {
      this.mic.getTracks().forEach((t) => t.stop());
      this.mic = null;
    }
    for (const { call } of this.calls.values()) this._send(call);
  }

  /** Volume in base alla distanza: forte entro 2 m, muto oltre 10 m. */
  updateVolumes(myPos, players) {
    for (const [id, { audio }] of this.calls) {
      const p = players[id];
      if (!p) continue;
      const d = Math.hypot(p.x - myPos.x, p.z - myPos.z);
      audio.volume = Math.max(0, Math.min(1, 1 - (d - 2) / 8));
    }
  }
}
