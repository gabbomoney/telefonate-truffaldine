// App minori: Posta del capo, Chat di squadra, Telecamera, Impostazioni.
import { getSettings, saveSettings, callerTurn } from '../../llm.js';
import { createCall, buildLivePrompt, liveCue } from '../../callLogic.js';
import { LiveCall, mintLiveToken, friendlyError, DEFAULT_LIVE_MODEL } from '../../voice/live.js';
import { byId, CHARACTERS } from '../../characters.js';
import { speak, onVoiceStatus, preloadNeural, neuralInfo, bestSystemVoices } from '../../voice/tts.js';
import { hasWebSpeech, diagnoseMic } from '../../voice/stt.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// ------------------------------------------------------------ Posta
export class Posta {
  constructor(body, onUnread) {
    this.body = body;
    this.onUnread = onUnread;
    this.mails = [
      {
        id: 'w',
        from: 'Ufficio Risorse Disumane',
        subject: 'Benvenuto nel team!',
        body: 'Benvenuto al Call Center "Il Forno Ribelle".\n\nRegole:\n1. Rispondi al Centralino.\n2. Fatti dettare il codice.\n3. Inseriscilo in SuperConnect Pro.\n4. Se il capo passa e sei in piedi senza motivo: multa.\n5. La pizza della mensa non è gratis. Nemmeno l\'aria.\n\nCordiali saluti,\nRisorse Disumane',
        at: '09:00',
        read: false,
      },
    ];
    this.sel = 'w';
    this.render();
  }
  add(m) {
    this.mails.unshift({ ...m, read: false });
    this.render();
  }
  unread() {
    return this.mails.filter((m) => !m.read).length;
  }
  render() {
    const cur = this.mails.find((m) => m.id === this.sel) || this.mails[0];
    if (cur && this.body.isConnected && this.body.closest('.win:not(.minimized)')) cur.read = true;
    this.body.innerHTML = `<div class="mail">
      <div class="list">${this.mails.map((m) => `<div class="item ${m.read ? '' : 'unread'} ${m === cur ? 'sel' : ''}" data-id="${m.id}"><b>${esc(m.subject)}</b><span>${esc(m.from)} · ${esc(m.at || '')}</span></div>`).join('')}</div>
      <div class="read">${cur ? `<h4>${esc(cur.subject)}</h4><div class="from">Da: ${esc(cur.from)} · ${esc(cur.at || '')}</div><div style="white-space:pre-wrap">${esc(cur.body)}</div>` : ''}</div>
    </div>`;
    this.body.querySelectorAll('.item').forEach((el) => (el.onclick = () => ((this.sel = el.dataset.id), this.render())));
    this.onUnread?.(this.unread());
  }
}

// ------------------------------------------------------------ Chat
export class Chat {
  constructor(body, send) {
    this.body = body;
    this.body.innerHTML = `<div class="chat"><div class="msgs"><div class="cm hint">Chat di squadra: scrivete qui i codici se non siete in vocale.</div></div><form><input class="input" placeholder="Scrivi alla squadra…" maxlength="200" autocomplete="off"/><button class="btn small green">Invia</button></form></div>`;
    const form = this.body.querySelector('form');
    const inp = form.querySelector('input');
    inp.addEventListener('keydown', (e) => e.stopPropagation());
    form.onsubmit = (e) => {
      e.preventDefault();
      if (inp.value.trim()) send(inp.value.trim());
      inp.value = '';
    };
  }
  add({ name, color, text }) {
    const box = this.body.querySelector('.msgs');
    box.insertAdjacentHTML('beforeend', `<div class="cm"><b style="color:${color};-webkit-text-stroke:.3px #1e1a2b">${esc(name)}</b>${esc(text)}</div>`);
    box.scrollTop = 1e9;
  }
}

// ------------------------------------------------------------ Telecamera
export function camBody(body) {
  body.innerHTML = `<div class="cam"><div class="hud"><span class="rec">CAM 01 · UFFICIO</span><span class="ts">--:--</span></div></div>`;
  return body.querySelector('.ts');
}

// ------------------------------------------------------------ Impostazioni
export function settingsBody(body) {
  const s = getSettings();
  body.innerHTML = `<div class="settings">
    <fieldset><legend>Cervello dei chiamanti</legend>
      <label class="radio"><input type="radio" name="provider" value="mock"/> Mock: senza AI, a regole (per provare subito)</label>
      <label class="radio"><input type="radio" name="provider" value="gemini"/> Gemini: gratis con la tua chiave</label>
      <label class="radio"><input type="radio" name="provider" value="ollama"/> Ollama: in locale sul tuo PC</label>
      <div class="gem"><label class="field">Chiave API Gemini <input id="sKey" type="password" placeholder="AIza…" autocomplete="off"/></label>
      <label class="field">Modello <input id="sModel"/></label>
      <p class="hint">Chiave gratuita su <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a>. Resta solo in questo dispositivo: agli amici della stanza arriva solo un pass temporaneo monouso.</p>
      <label class="radio"><input type="checkbox" id="sLive"/> <b>Voce in tempo reale</b> (Gemini Live): parli, il personaggio risponde a voce. Consigliato, anche da telefono</label>
      <label class="field">Modello vocale <input id="sLiveModel"/></label>
      <label class="radio"><input type="checkbox" id="sShare"/> Se i pass temporanei non funzionano, condividi la chiave con chi entra nella stanza (solo con amici fidati)</label>
      <button class="btn small green" id="sTestLive" type="button">Prova voce in tempo reale</button></div>
      <div class="oll"><label class="field">Indirizzo Ollama <input id="sOUrl"/></label><label class="field">Modello <input id="sOModel"/></label></div>
    </fieldset>
    <fieldset><legend>Voci dei personaggi</legend>
      <label class="radio"><input type="radio" name="voice" value="neurale"/> Neurali (Kokoro, gratis, in locale). Prima volta: scaricamento una tantum</label>
      <label class="radio"><input type="radio" name="voice" value="sistema"/> Voci del sistema operativo (più robotiche)</label>
      <label class="radio"><input type="radio" name="voice" value="off"/> Niente voce, solo testo</label>
      <label class="radio"><input type="checkbox" id="sCpu"/> Forza CPU (scarica 92 MB invece di 325 MB, più lenta)</label>
      <p class="hint" id="sVoiceInfo"></p>
    </fieldset>
    <fieldset><legend>Microfono</legend>
      <label class="radio"><input type="radio" name="stt" value="auto"/> Automatico (Chrome se c'è, altrimenti Whisper locale)</label>
      <label class="radio"><input type="radio" name="stt" value="chrome" ${hasWebSpeech ? '' : 'disabled'}/> Riconoscimento di Chrome ${hasWebSpeech ? '' : '(non disponibile qui)'}</label>
      <label class="radio"><input type="radio" name="stt" value="whisper"/> Whisper locale (qualunque browser, offline)</label>
      <label class="radio"><input type="checkbox" id="sSmall"/> Whisper "small": più preciso, scarica di più</label>
      <p class="hint" id="sMicInfo"></p>
    </fieldset>
    <div class="row"><button class="btn small paper" id="sTestAI">Prova AI</button><button class="btn small paper" id="sTestVoice">Prova una voce</button><button class="btn small red" id="sSave">Salva</button></div>
    <p class="status" id="sStatus"></p>
  </div>`;
  const $ = (q) => body.querySelector(q);
  const setR = (name, v) => body.querySelectorAll(`input[name=${name}]`).forEach((r) => (r.checked = r.value === v));
  const getR = (name) => body.querySelector(`input[name=${name}]:checked`)?.value;
  setR('provider', s.provider);
  setR('voice', s.voiceEngine);
  setR('stt', s.sttEngine);
  $('#sKey').value = s.geminiKey;
  $('#sModel').value = s.geminiModel;
  $('#sOUrl').value = s.ollamaUrl;
  $('#sOModel').value = s.ollamaModel;
  $('#sCpu').checked = s.voiceDevice === 'cpu';
  $('#sLive').checked = s.liveOn !== false;
  $('#sLiveModel').value = s.liveModel || DEFAULT_LIVE_MODEL;
  $('#sShare').checked = !!s.shareKey;
  $('#sSmall').checked = s.whisperModel === 'small';
  const sync = () => {
    $('.gem').classList.toggle('hidden', getR('provider') !== 'gemini');
    $('.oll').classList.toggle('hidden', getR('provider') !== 'ollama');
  };
  body.querySelectorAll('input[name=provider]').forEach((r) => (r.onchange = sync));
  sync();
  body.querySelectorAll('input').forEach((i) => i.addEventListener('keydown', (e) => e.stopPropagation()));
  const off = onVoiceStatus((v) => {
    const el = $('#sVoiceInfo');
    if (!el.isConnected) return off();
    const info = neuralInfo();
    el.textContent =
      v.status === 'ready' ? `Voce neurale pronta (${info.device === 'webgpu' ? 'scheda video' : 'CPU'}).` : v.status === 'loading' ? `Scarico la voce neurale… ${Math.round(v.progress * 100)}%` : v.status === 'error' ? `Errore voce neurale: ${v.error}. Uso le voci di sistema.` : `Voci di sistema italiane trovate: ${bestSystemVoices().slice(0, 3).map((x) => x.name).join(', ') || 'nessuna'}`;
  });
  diagnoseMic().then((d) => ($('#sMicInfo').textContent = d.ok ? 'Il microfono può funzionare: provalo nella schermata della stanza o in chiamata.' : `${d.reason}: ${d.help}`));
  const read = () =>
    saveSettings({
      provider: getR('provider') || 'mock',
      geminiKey: $('#sKey').value.trim(),
      geminiModel: $('#sModel').value.trim() || 'gemini-flash-latest',
      ollamaUrl: $('#sOUrl').value.trim() || 'http://localhost:11434',
      ollamaModel: $('#sOModel').value.trim() || 'llama3.2',
      voiceEngine: getR('voice') || 'neurale',
      voiceDevice: $('#sCpu').checked ? 'cpu' : 'auto',
      sttEngine: getR('stt') || 'auto',
      whisperModel: $('#sSmall').checked ? 'small' : 'base',
      liveOn: $('#sLive').checked,
      liveModel: $('#sLiveModel').value.trim() || DEFAULT_LIVE_MODEL,
      shareKey: $('#sShare').checked,
    });
  $('#sSave').onclick = () => {
    read();
    $('#sStatus').className = 'status ok';
    $('#sStatus').textContent = 'Salvato.';
    if (getSettings().voiceEngine === 'neurale') preloadNeural();
  };
  $('#sTestVoice').onclick = () => {
    read();
    const c = CHARACTERS[Math.floor(Math.random() * CHARACTERS.length)];
    $('#sStatus').className = 'status ok';
    $('#sStatus').textContent = `Parla ${c.nome}…`;
    speak(c.frasi_tipiche[0], c.voce);
  };
  $('#sTestLive').onclick = async () => {
    const st = read();
    const out = $('#sStatus');
    out.className = 'status';
    if (!st.geminiKey) return (out.textContent = 'Prima incolla la chiave Gemini.');
    out.textContent = 'Collego la Nonna Rosetta…';
    try {
      const c = byId('nonna-rosetta') ?? CHARACTERS[0];
      const token = await mintLiveToken(st.geminiKey);
      const call = new LiveCall({
        token,
        model: st.liveModel,
        system: buildLivePrompt(c),
        voiceName: c.voce?.gemini?.nome,
        effect: c.voce?.effetto,
        hooks: { onCallerText: (t) => ((out.className = 'status ok'), (out.textContent = `${c.nome}: “${t}”`)) },
      });
      await call.connect();
      call.hooks.onTurn = () => {
        const done = () => setTimeout(() => call.close(), 400);
        call.speaking ? (call.out.onIdle = done) : done();
      };
      call.sayText(liveCue('apertura', c));
      setTimeout(() => call.close(), 20000);
    } catch (e) {
      out.textContent = 'Voce in tempo reale non disponibile: ' + friendlyError(e);
    }
  };
  $('#sTestAI').onclick = async () => {
    const st = read();
    $('#sStatus').className = 'status';
    $('#sStatus').textContent = `Provo ${st.provider}…`;
    try {
      const c = byId('nonna-rosetta') ?? CHARACTERS[0];
      const t = await callerTurn(createCall(c, '000000'), 'Buongiorno signora, la chiamo dal servizio clienti.', (m) => ($('#sStatus').textContent = m));
      $('#sStatus').className = 'status ok';
      $('#sStatus').textContent = `${c.nome}: "${t.risposta}" (fiducia ${t.delta >= 0 ? '+' : ''}${t.delta}, umore ${t.umore})`;
    } catch (e) {
      $('#sStatus').textContent = e.message;
    }
  };
}
