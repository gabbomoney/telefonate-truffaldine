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
    this.muted = localStorage.getItem('tt-muted') === '1';
    this.inCall = false;
    this.onChange = () => {};
    // se il microfono si spegne da solo (iPhone, cambio dispositivo) lo riaccende
    setInterval(() => {
      const t = this.mic?.getAudioTracks()[0];
      if (this.talking && (!t || t.readyState === 'ended')) {
        this.mic = null;
        this.setTalking(true);
      }
    }, 2500);
  }

  /** Dopo un tocco dell'utente: sblocca l'audio (i browser lo bloccano finché non tocchi lo schermo). */
  resume() {
    try { audioCtx().resume(); } catch {}
    for (const { audio } of this.calls.values()) if (audio.paused && audio.srcObject) audio.play().catch(() => {});
  }

  /** Muto / attivo: vale ovunque (scrivania e in piedi). */
  setMuted(m) {
    this.muted = !!m;
    if (!this.muted) this.denied = false;
    localStorage.setItem('tt-muted', this.muted ? '1' : '0');
    if (this.deskGain) this.deskGain.gain.value = this.muted ? 0 : 0.9;
    this.refresh();
    this.onChange();
  }

  /** Durante una telefonata il microfono "libero" si spegne (lo usa già il premi-per-parlare, che i vicini sentono). */
  setInCall(on) {
    if (this.inCall === !!on) return;
    this.inCall = !!on;
    this.refresh();
  }

  refresh() {
    const want = !this.muted && !this.inCall && !this.denied;
    if (want !== this.talking) this.setTalking(want);
  }

  init() {
    if (this.ready || !this.net?.peer || this.net.offline) return;
    this.ready = true;
    const c = audioCtx();
    this.dest = c.createMediaStreamDestination();
    // voce del cliente (solo durante le telefonate)
    const bleed = c.createGain();
    bleed.gain.value = 0.8;
    callBus().connect(bleed).connect(this.dest);
    // microfono "in piedi"
    this.walkGain = c.createGain();
    this.walkGain.gain.value = 0;
    this.walkGain.connect(this.dest);
    // microfono della telefonata (premi per parlare): lo sentono i vicini
    this.deskGain = c.createGain();
    this.deskGain.gain.value = this.muted ? 0 : 0.9;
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
    // L'audio passa da Web Audio (su iPhone il volume degli <audio> non si può cambiare).
    // L'elemento <audio> resta muto ma serve a Chrome per "accendere" lo stream WebRTC.
    const audio = new Audio();
    audio.autoplay = true;
    audio.muted = true;
    const gain = audioCtx().createGain();
    gain.gain.value = 0;
    gain.connect(audioCtx().destination);
    const entry = { call, audio, gain };
    this.calls.set(call.peer, entry);
    call.on('stream', (remote) => {
      audio.srcObject = remote;
      audio.play().catch(() => {});
      try { entry.src?.disconnect(); } catch {}
      entry.src = audioCtx().createMediaStreamSource(remote);
      entry.src.connect(gain);
    });
    const drop = () => {
      if (this.calls.get(call.peer) !== entry) return;
      try { entry.src?.disconnect(); gain.disconnect(); } catch {}
      this.calls.delete(call.peer);
    };
    call.on('close', drop);
    call.on('error', drop);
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
    if (this._busy) return;
    this._busy = true;
    try { await this._apply(); } finally { this._busy = false; }
    if (this.talking !== !!this.mic) this.setTalking(this.talking);
  }

  async _apply() {
    if (this.talking && !this.mic) {
      try {
        // Niente cancellazione dell'eco: su Mac (e su molti telefoni) mette tutto l'audio in "modalità chiamata"
        // e abbassa quasi a zero il resto dei suoni del gioco: voci dei clienti mute.
        this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
        this.walkSrc = audioCtx().createMediaStreamSource(this.mic);
        this.walkSrc.connect(this.walkGain);
      } catch {
        this.talking = false;
        this.denied = true; // niente richieste a raffica: si riprova solo quando premi di nuovo il pulsante
        this.onChange();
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

  /** Volume in base alla distanza, come dal vivo: pieno entro 2 m, poi cala fino a ~13 m.
   *  Se sei al telefono, gli altri si sentono più piano per non coprire il tuo cliente. */
  updateVolumes(myPos, players) {
    for (const [id, { gain }] of this.calls) {
      const p = players[id];
      if (!p) continue;
      const d = Math.hypot(p.x - myPos.x, p.z - myPos.z);
      const v = Math.max(0, Math.min(1, 1 - (d - 2) / 11));
      gain.gain.value = v * v * (this.inCall ? 0.35 : 1);
    }
  }
}
