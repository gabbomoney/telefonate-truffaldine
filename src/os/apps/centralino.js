// App "Centralino": coda delle chiamate in arrivo e telefonata attiva.
// Due modalità:
//  - "live": voce in tempo reale con Gemini Live (parli, il personaggio risponde a voce);
//  - "text": scrivi o detti, l'host fa rispondere il personaggio, la voce è sintetizzata qui.
import { buildLivePrompt, liveCue } from '../../callLogic.js';
import { resolveCopione } from '../../copioni.js';
import { byId } from '../../characters.js';
import { Face, moodToExpression } from '../../art/face.js';
import { GLYPH } from '../../art/icons.js';
import { speak, shutUp, setLineNoise, neuralInfo, setBleed } from '../../voice/tts.js';
import { PushToTalk } from '../../voice/stt.js';
import { LiveCall, friendlyError, performText } from '../../voice/live.js';
import { getSettings } from '../../llm.js';
import { sfx } from '../../sfx.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function trustLook(t, soglia) {
  if (t >= soglia) return ['CONQUISTATO', '#7ef0b0'];
  if (t >= 55) return ['FIDUCIOSO', '#b9f0a0'];
  if (t >= 35) return ['TIEPIDO', '#f2b33d'];
  if (t >= 15) return ['DIFFIDENTE', '#ff9a5b'];
  return ['FURIOSO', '#e8412c'];
}

export class Centralino {
  /** ctx: {net, getState, myId(), onCode(code, who), notify(), isBlocked(), requestToken()} */
  constructor(body, ctx) {
    this.body = body;
    this.ctx = ctx;
    this.call = null;
    this.levels = new Array(90).fill(0);
    this.speaking = 0;
    this.micLevel = 0;
    this.ptt = new PushToTalk({
      onLevel: (v) => this.setMic(v),
      onPartial: (t) => this.setPartial(t),
      onStatus: (t) => this.setStatus(t, true),
    });
    this.renderQueue();
    this._waveLoop();
  }

  get active() {
    return !!this.call;
  }

  // ------------------------------------------------------------ coda
  renderQueue() {
    this.body.innerHTML = `
      <div class="queue">
        <h4>Chiamate in arrivo</h4>
        <div class="qlist" style="display:flex;flex-direction:column;gap:10px"></div>
        <div class="empty">Linea libera.<br/>Il telefono squillerà a breve…</div>
        <p class="hint qmode" style="margin:0"></p>
      </div>`;
    this.qlist = this.body.querySelector('.qlist');
    this.qempty = this.body.querySelector('.empty');
    this.lastQueueKey = '';
    const s = this.ctx.getState();
    if (s) this.onState(s);
  }

  onState(s) {
    if (this.call) {
      this.body.querySelector('.noise')?.classList.toggle('hidden', !s.ev?.printer);
      return;
    }
    if (!this.qlist) return;
    const live = s.ai?.mode === 'live';
    this.body.querySelector('.qmode').textContent = live
      ? 'Voce in tempo reale attiva: tieni premuto il tasto verde (o Spazio) e parla al personaggio.'
      : 'Modalità testo: scrivi (o detta) cosa dici. Per parlare a voce serve che chi ha aperto la stanza usi Gemini.';
    const q = s.queue || [];
    const key = q.map((c) => c.id).join(',') + (this.ctx.isBlocked() ? 'B' : '');
    this.qempty.classList.toggle('hidden', q.length > 0);
    if (key !== this.lastQueueKey) {
      this.lastQueueKey = key;
      this.qlist.innerHTML = q
        .map(
          (c) => `<div class="incoming" data-id="${c.id}">
            <div class="ring">${GLYPH.hang.replace('currentColor', '#fff4e0')}</div>
            <div><div class="num">${esc(c.num)}</div><div class="sub">Numero sconosciuto · squilla</div></div>
            <button class="btn green small" ${this.ctx.isBlocked() ? 'disabled' : ''}>Rispondi</button>
            <div class="timer"><i></i></div>
          </div>`
        )
        .join('');
      this.qlist.querySelectorAll('.incoming').forEach((el) => {
        el.querySelector('button').onclick = () => {
          sfx.unlock();
          this.ctx.net.toHost({ t: 'answer', callId: el.dataset.id });
        };
      });
    }
    for (const c of q) {
      const bar = this.qlist.querySelector(`.incoming[data-id="${c.id}"] .timer i`);
      if (bar) bar.style.width = Math.max(0, 100 - (c.t / 26) * 100) + '%';
    }
  }

  answerFirst() {
    const s = this.ctx.getState();
    if (this.call || !s?.queue?.length || this.ctx.isBlocked()) return false;
    this.ctx.net.toHost({ t: 'answer', callId: s.queue[0].id });
    return true;
  }

  // ------------------------------------------------------------ inizio chiamata
  start({ callId, charId, code, num, mode, liveModel, copione }) {
    const char = byId(charId);
    if (!char) return;
    const cp = resolveCopione(copione);
    this.call = { id: callId, char, code, cp, trust: char.fiducia_iniziale ?? 30, mood: 'neutro', status: 'active', mode: mode === 'live' ? 'live' : 'text', liveModel };
    const soglia = char.soglia_codice ?? 75;
    this.body.innerHTML = `
      <div class="phone">
        <div class="trustbar">
          <span class="lbl">FIDUCIA</span><span class="pct">0%</span><span class="state">…</span>
          <div class="bar"><i></i><b style="left:${Math.min(98, soglia)}%"></b></div>
        </div>
        <div class="portrait" style="--pc:${char.colore || '#e8412c'}">
          <div class="face"></div>
          <div class="plate"><b>${esc(char.nome)}${char.eta ? `, ${char.eta}` : ''}</b><span class="chip ${char.difficolta.replace(' ', '-')}">${esc(char.difficolta)}</span></div>
          <div class="live">${this.call.mode === 'live' ? 'VOCE LIVE' : 'IN LINEA'}</div>
          <div class="thinking hidden"><i>.</i><i>.</i><i>.</i></div>
        </div>
        ${cp ? `<details class="copione"><summary>🗂 Cosa sai di questa persona (tocca per aprire)</summary><ul>${cp.dettagli.map((d) => `<li>${esc(d)}</li>`).join('')}</ul></details>` : ''}
        <canvas class="wave" width="600" height="68"></canvas>
        <div class="log"></div>
        <div class="noise status hidden" style="margin:6px 12px 0">La stampante urla: il chiamante si fida la metà!</div>
        <p class="partial"></p>
        <p class="status callstatus"></p>
        <div class="controls">
          <button class="mic" title="Tieni premuto per parlare (o tieni premuto Spazio)">${GLYPH.mic}</button>
          <input class="input say" placeholder="Tieni premuto il microfono, o scrivi e premi Invio" autocomplete="off" enterkeyhint="send" />
          <button class="btn green sendb" title="Invia">${GLYPH.send}</button>
        </div>
        <div class="bottom">
          <button class="btn red hangb">${GLYPH.hang} Riattacca</button>
          <span class="hint" style="align-self:center">${esc(num || '')}</span>
        </div>
      </div>`;
    const $ = (sel) => this.body.querySelector(sel);
    this.el = { trust: $('.trustbar'), pct: $('.pct'), state: $('.state'), fill: $('.trustbar .bar i'), log: $('.log'), input: $('.say'), mic: $('.mic'), thinking: $('.thinking'), wave: $('.wave'), status: $('.callstatus'), partial: $('.partial') };
    this.face = new Face($('.face'), char.aspetto);
    this.renderTrust(0);
    $('.sendb').onclick = () => this.sayTyped();
    $('.hangb').onclick = () => this.hangup();
    this.el.input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') this.sayTyped();
      if (e.key === 'Escape') e.target.blur();
    });
    const mic = this.el.mic;
    mic.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      mic.setPointerCapture?.(e.pointerId);
      this.pttDown();
    });
    mic.addEventListener('pointerup', () => this.pttUp());
    mic.addEventListener('pointercancel', () => this.pttUp());
    mic.addEventListener('contextmenu', (e) => e.preventDefault());

    sfx.pickup();
    setBleed(true); // i colleghi vicini sentono piano la telefonata
    if (this.call.mode !== 'live') setLineNoise(true); // in voce live niente fruscio: la voce deve essere pulita
    if (this.call.mode === 'live') this.startLive();
    else this.startText();
  }

  startText() {
    const first = this.call.char.frasi_tipiche?.[0] ?? 'Pronto?';
    this.addMsg('caller', first, this.call.char.nome);
    this.talk(first);
  }

  async startLive(resumeCue) {
    const c = this.call;
    this.el.thinking.classList.remove('hidden');
    this.setStatus('Collego la voce in tempo reale…', true);
    try {
      const token = await this.ctx.requestToken();
      if (this.call !== c) return;
      this.live = new LiveCall({
        token,
        model: c.liveModel,
        system: buildLivePrompt(c.char, c.cp),
        voiceName: c.char.voce?.gemini?.nome,
        effect: c.char.voce?.effetto || 'telefono',
        hooks: {
          onLevel: (v) => {
            this.face?.setMouth(v);
            this.speaking = v;
            if (v > 0.05) this.el?.thinking.classList.add('hidden');
          },
          onMicLevel: (v) => this.setMic(v),
          onUserText: (t) => this.setPartial(t),
          onCallerText: (t) => this.liveBubble(t),
          onTurn: (turn) => this.onLiveTurn(turn),
          onError: (m) => this.setStatus('Voce: ' + friendlyError(m)),
          onClose: (reason) => {
            if (this.call !== c || c.status === 'hungup') return;
            console.warn('[live] linea chiusa', reason);
            this.live = null;
            if (!c.reconnected) {
              // riaggancia da solo, con un riassunto per non perdere il filo
              c.reconnected = true;
              this.setStatus('La linea vocale è caduta: la riaggancio…', true);
              const recap = [...(this.el?.log.querySelectorAll('.msg') || [])].slice(-6).map((m) => m.innerText.replace(/\n/g, ': ')).join(' | ');
              this.startLive(`[REGIA: la linea è caduta un attimo e si è ristabilita. Non ripresentarti: continua la conversazione da dove eravate. Ultime battute: ${recap}]`);
            } else {
              this.setStatus('La linea vocale si è chiusa' + (reason ? `: ${friendlyError(reason)}` : '') + '. Continui a testo.');
              c.mode = 'text';
            }
          },
        },
      });
      await this.live.connect();
      if (this.call !== c) return this.live?.close();
      this.setStatus('');
      this.pendingTyped = null;
      this.live.sayText(resumeCue || liveCue('apertura', c.char));
    } catch (e) {
      console.warn('[live]', e);
      if (this.call !== c) return;
      this.live = null;
      c.mode = 'text';
      this.el.thinking.classList.add('hidden');
      this.setStatus(`Voce in tempo reale non disponibile: ${friendlyError(e)}. Continui a testo.`);
      if (!resumeCue) this.startText();
    }
  }

  // ------------------------------------------------------------ interfaccia
  renderTrust(delta) {
    const c = this.call;
    const soglia = c.char.soglia_codice ?? 75;
    const [label, col] = trustLook(c.trust, soglia);
    this.el.pct.textContent = Math.round(c.trust) + '%';
    this.el.state.textContent = label;
    this.el.state.style.color = col;
    this.el.fill.style.width = c.trust + '%';
    this.el.trust.style.setProperty('--trust-col', col);
    this.el.trust.classList.remove('up', 'down');
    void this.el.trust.offsetWidth;
    if (delta > 0) this.el.trust.classList.add('up');
    if (delta < 0) this.el.trust.classList.add('down');
    this.face?.setExpression(moodToExpression(c.mood, c.trust));
  }

  addMsg(kind, text, who, delta) {
    const d = document.createElement('div');
    d.className = 'msg ' + kind;
    d.innerHTML = `${who ? `<span class="who">${esc(who)}</span>` : ''}<span class="tx">${esc(text)}</span>`;
    if (delta) this.addDelta(d, delta);
    this.el.log.appendChild(d);
    this.el.log.scrollTop = 1e9;
    return d;
  }
  addDelta(el, delta) {
    el.insertAdjacentHTML('beforeend', `<span class="delta ${delta > 0 ? 'pos' : 'neg'}">${delta > 0 ? '+' : ''}${delta}</span>`);
  }
  liveBubble(text) {
    if (!this.el) return;
    if (!this.curCaller) this.curCaller = this.addMsg('caller', '', this.call.char.nome);
    this.curCaller.querySelector('.tx').textContent = text;
    this.el.log.scrollTop = 1e9;
  }
  setStatus(t, ok) {
    if (!this.el) return;
    this.el.status.textContent = t || '';
    this.el.status.classList.toggle('ok', !!ok);
  }
  setPartial(t) {
    if (this.el) this.el.partial.textContent = t ? `“${t}”` : '';
  }
  setMic(v) {
    this.micLevel = v;
    this.body.querySelector('.mic')?.style.setProperty('--lvl', 1 + v * 0.5);
  }

  /** Voce sintetizzata qui (modalità testo). */
  async talk(text) {
    this.speaking = 0.3;
    const st = this.ctx.getState();
    const g = this.call?.char.voce?.gemini;
    // Se la stanza ha Gemini, anche in modalità testo parla la voce vera del personaggio (mai quella robotica)
    if (st?.ai?.mode === 'live' && g) {
      try {
        const token = await this.ctx.requestToken();
        await performText(token, {
          model: st.ai.liveModel,
          voiceName: g.nome,
          style: g.stile,
          text,
          effect: 'naturale',
          onLevel: (v) => {
            this.face?.setMouth(v);
            this.speaking = v;
          },
        });
        this.speaking = 0;
        this.face?.setMouth(0);
        return;
      } catch (e) {
        console.warn('[voce] Gemini non disponibile per questa battuta:', e.message);
      }
    }
    const info = neuralInfo();
    if (getSettings().voiceEngine === 'neurale' && info.status === 'loading' && !document.body.classList.contains('mobile'))
      this.setStatus(`Voce provvisoria: quella vera si sta scaricando (${Math.round(info.progress * 100)}%). Con la chiave Gemini le voci sono subito umane.`, true);
    await speak(text, this.call?.char.voce, {
      onLevel: (v) => {
        this.face?.setMouth(v);
        this.speaking = v;
      },
    });
    this.speaking = 0;
    this.face?.setMouth(0);
  }

  // ------------------------------------------------------------ push-to-talk
  async pttDown() {
    if (!this.call || this.pttOn || this.call.status === 'hungup') return; // dopo il codice si continua a parlare
    this.pttOn = true;
    dispatchEvent(new CustomEvent('tt-ptt', { detail: true }));
    this.el.mic.classList.add('on');
    this.setStatus('');
    this.setPartial('');
    try {
      if (this.live) {
        this.live._flushTurn(); // chiude prima la risposta precedente, con la sua battuta
        this.curCaller = null;
        await this.live.startTalking();
      } else {
        if (this.waiting) return (this.pttOn = false), this.el.mic.classList.remove('on');
        shutUp();
        await this.ptt.start();
      }
    } catch (e) {
      this.pttOn = false;
      dispatchEvent(new CustomEvent('tt-ptt', { detail: false }));
      this.el?.mic.classList.remove('on');
      this.setStatus(e.message);
      this.ctx.notify?.({ kind: 'bad', icon: 'centralino', title: 'Microfono', text: e.message });
    }
  }
  async pttUp() {
    if (!this.pttOn) return;
    this.pttOn = false;
    dispatchEvent(new CustomEvent('tt-ptt', { detail: false }));
    this.el?.mic.classList.remove('on');
    if (this.live) {
      this.el?.thinking.classList.remove('hidden');
      await this.live.stopTalking();
      return;
    }
    this.el?.mic.classList.add('busy');
    try {
      const text = await this.ptt.stop();
      this.setPartial('');
      if (text) this.sendText(text);
      else this.setStatus('Non ho sentito niente: tieni premuto mentre parli.');
    } catch (e) {
      this.setStatus('Trascrizione fallita: ' + e.message);
    } finally {
      this.el?.mic.classList.remove('busy');
    }
  }

  sayTyped() {
    const text = this.el?.input.value.trim();
    if (!text || !this.call || this.call.status === 'hungup') return;
    this.el.input.value = '';
    if (this.live) {
      this.live._flushTurn();
      this.curCaller = null;
      this.pendingTyped = text;
      this.addMsg('player', text, this.me());
      this.el.thinking.classList.remove('hidden');
      this.live.sayText(text);
    } else this.sendText(text);
  }

  me() {
    return this.ctx.getState()?.players?.[this.ctx.myId()]?.name || 'Tu';
  }

  // ------------------------------------------------------------ turni
  /** Modalità testo: la battuta va all'host, che fa rispondere il personaggio. */
  sendText(text) {
    if (this.waiting || !this.call) return;
    shutUp();
    this.waiting = true;
    this.lastPlayerMsg = this.addMsg('player', text, this.me());
    this.el.thinking.classList.remove('hidden');
    this.setStatus('');
    this.ctx.net.toHost({ t: 'say', text });
  }

  /** Modalità voce: fine di un turno parlato. */
  onLiveTurn({ userText, callerText }) {
    if (!this.call || !this.el) return;
    this.el.thinking.classList.add('hidden');
    this.setPartial('');
    const said = userText || this.pendingTyped || '';
    if (userText && !this.pendingTyped) this.lastPlayerMsg = this.insertBefore(this.curCaller, 'player', userText, this.me());
    else if (this.pendingTyped) this.lastPlayerMsg = [...this.el.log.querySelectorAll('.msg.player')].pop();
    this.pendingTyped = null;
    if (callerText && !this.curCaller) this.addMsg('caller', callerText, this.call.char.nome);
    this.curCaller = null;
    setTimeout(() => this._tryCue(), 300);
    if (this.call.status === 'code') return; // codice già dettato: si chiacchiera finché riattacchi tu
    if (this.call.status !== 'active') {
      // il personaggio ha riattaccato: si chiude
      const end = () => setTimeout(() => this.end(true), 1200);
      if (this.live?.speaking) this.live.out.onIdle = end;
      else end();
      return;
    }
    if (said) this.ctx.net.toHost({ t: 'judge', userText: said, callerText });
  }
  deliverCue(cue) {
    this.pendingCue = cue;
    this._tryCue();
  }
  _tryCue() {
    const live = this.live;
    if (!this.pendingCue || !live || !this.call) return;
    if (this.pttOn) return; // riprova quando il personaggio ha risposto alla tua battuta
    if (live.speaking) return void (live.out.onIdle = () => setTimeout(() => this._tryCue(), 350));
    const cue = this.pendingCue;
    this.pendingCue = null;
    live.sayText(cue, { interrupt: false });
  }
  insertBefore(ref, kind, text, who) {
    const el = this.addMsg(kind, text, who);
    if (ref) this.el.log.insertBefore(el, ref);
    return el;
  }

  /** Risposta dell'host: fiducia aggiornata (e, in modalità testo, la battuta del personaggio). */
  onTurn(msg) {
    if (!this.call || msg.callId !== this.call.id) return;
    const c = this.call;
    this.waiting = false;
    c.trust = msg.trust;
    c.mood = msg.mood;
    if (msg.delta && this.lastPlayerMsg) this.addDelta(this.lastPlayerMsg, msg.delta);
    if (msg.delta) msg.delta > 0 ? sfx.trustUp() : sfx.trustDown();
    this.renderTrust(msg.delta);
    if (msg.event && c.status === 'active') c.status = msg.event === 'code' ? 'code' : 'hungup';
    if (msg.event === 'code' && msg.code) this.showCode(msg.code);

    if (c.mode === 'live' && this.live) {
      if (msg.event) {
        // la regia aspetta che tu abbia finito di parlare e che il personaggio abbia finito la sua frase
        this.deliverCue(liveCue(msg.event === 'code' ? 'codice' : 'riaggancia', c.char, msg.code || c.code));
      }
      return;
    }
    // modalità testo
    this.el.thinking.classList.add('hidden');
    if (msg.line) {
      this.addMsg('caller', msg.line, c.char.nome);
      this.talk(msg.line).then(() => {
        if (msg.event === 'hungup') setTimeout(() => this.end(true), 700);
      });
    }
  }

  onCallStatus(msg) {
    if (!this.call) return;
    this.setStatus(msg.text);
    if (msg.failed) {
      this.waiting = false;
      this.el.thinking.classList.add('hidden');
      this.lastPlayerMsg?.classList.add('failed');
      if (msg.retry) this.el.input.value = msg.retry;
    }
  }

  showCode(code) {
    const box = document.createElement('div');
    box.className = 'codebox small';
    box.textContent = 'Codice in arrivo: è anche sul post-it giallo. Puoi continuare a parlare o riattaccare.';
    this.el.log.after(box);
    this.ctx.onCode(code, this.call.char.nome);
    sfx.cash();
  }

  hangup() {
    if (!this.call) return;
    sfx.hangup();
    this.end(true);
  }

  /** notify=true: avvisa l'host che la linea è libera */
  end(notify) {
    if (!this.call) return;
    shutUp();
    setLineNoise(false);
    setBleed(false);
    this.live?.close();
    this.live = null;
    if (this.pttOn) this.ptt.stop().catch(() => {});
    this.pttOn = false;
    this.waiting = false;
    this.face?.destroy();
    this.face = null;
    this.call = null;
    this.el = null;
    this.curCaller = null;
    if (notify) this.ctx.net.toHost({ t: 'hangup' });
    this.renderQueue();
  }

  // ------------------------------------------------------------ forma d'onda
  _waveLoop() {
    const draw = () => {
      requestAnimationFrame(draw);
      const cv = this.el?.wave;
      if (!cv) return;
      const v = Math.max(this.speaking, 0);
      const m = this.pttOn ? this.micLevel : 0;
      this.levels.push(m > v ? -m : v);
      this.levels.shift();
      const g = cv.getContext('2d');
      const W = cv.width, H = cv.height;
      g.clearRect(0, 0, W, H);
      const bw = W / this.levels.length;
      for (let i = 0; i < this.levels.length; i++) {
        const l = this.levels[i];
        const h = Math.max(3, Math.abs(l) * H * 0.9);
        g.fillStyle = l < 0 ? '#7ef0b0' : l > 0.02 ? '#ff6b5b' : '#3a3352';
        g.fillRect(i * bw + 1, (H - h) / 2, bw - 2, h);
      }
    };
    draw();
  }
}
