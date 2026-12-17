import './styles/main.css';
import { createOffice } from './scene/office.js';
import { Net } from './net.js';
import { HostGame } from './hostGame.js';
import { byId, CHARACTERS } from './characters.js';
import { getSettings, saveSettings, bossSpeech, callerTurn, judgeTurn } from './llm.js';
import { speak, shutUp, onVoiceStatus, preloadNeural, neuralInfo } from './voice/tts.js';
import { PushToTalk, diagnoseMic, maybePreloadWhisper } from './voice/stt.js';
import { mintLiveToken, performText, stopPerformances, friendlyError, DEFAULT_LIVE_MODEL } from './voice/live.js';
import { applyDeviceClass, isMobile } from './device.js';
import { Proximity } from './voice/proximity.js';
import { sfx } from './sfx.js';
import { Face } from './art/face.js';
import { icon, GLYPH } from './art/icons.js';
import { wallpaperSVG } from './art/wallpaper.js';
import { initWM, openWin, minimize, getWin, isVisible, isFocused, onLayout, alertTask, shakeWin, setTitle } from './os/wm.js';
import { Centralino } from './os/apps/centralino.js';
import { SuperConnect } from './os/apps/superconnect.js';
import { Posta, Chat, camBody, settingsBody } from './os/apps/other.js';

const $ = (id) => document.getElementById(id);
const show = (id, v = true) => $(id).classList.toggle('hidden', !v);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

applyDeviceClass();
addEventListener('resize', applyDeviceClass);
const office = createOffice($('world'), { mobile: isMobile() });
const net = new Net();
const prox = new Proximity(net);
let host = null;
let state = null;
let myId = null;
let mode = 'menu'; // menu | lobby | desk | walk | boss
const postit = []; // {code, who, used}

const BOSS_LOOK = { pelle: '#e39a7a', forma: 'squadrato', capelli: { stile: 'gel', colore: '#2a2430' }, peli: 'baffoni', colorePeli: '#2a2430', naso: 'patata', vestito: { stile: 'giacca', colore: '#f4f1ea', giacca: '#3a3f4a' }, extra: ['cravatta', 'rughe'], cravatta: '#e8412c' };
const BOSS_VOICE = { mix: { im_nicola: 0.5, pm_santa: 0.5 }, tono: 0.84, velocita: 1.1, effetto: 'urlo', gemini: { nome: 'Algenib', stile: 'capo burbero sui 60 anni che URLA, sbatte i pugni, mastica pizza mentre parla, teatrale e comico' } };

// ---------------------------------------------------------------- cervello della stanza
/** Modalità decisa da chi apre la stanza: 'live' (Gemini Live, voce in tempo reale) o 'text'. */
function roomAI() {
  const s = getSettings();
  const live = s.provider === 'gemini' && !!s.geminiKey && s.liveOn !== false;
  return { mode: live ? 'live' : 'text', provider: s.provider, liveModel: s.liveModel || DEFAULT_LIVE_MODEL };
}
async function hostMintToken() {
  const s = getSettings();
  if (!s.geminiKey) throw new Error('chi ha aperto la stanza non ha una chiave Gemini');
  try {
    return await mintLiveToken(s.geminiKey);
  } catch (e) {
    if (s.shareKey) return s.geminiKey; // ripiego scelto dall'host nelle Impostazioni
    throw e;
  }
}
const tokenWaits = new Map();
let tokenReq = 0;
function requestToken() {
  if (net.isHost) return hostMintToken();
  const req = ++tokenReq;
  return new Promise((resolve, reject) => {
    tokenWaits.set(req, { resolve, reject });
    net.toHost({ t: 'liveToken', req });
    setTimeout(() => tokenWaits.has(req) && (tokenWaits.delete(req), reject(new Error('l\'host non risponde'))), 15000);
  });
}
/** Voce del capo: Gemini Live se la stanza è in modalità voce, altrimenti sintesi locale. */
// Il capo parla UNA voce alla volta: una nuova battuta zittisce la precedente.
let bossGen = 0;
function bossQuiet() {
  bossGen++;
  stopPerformances('boss');
}
async function bossSay(text, hooks = {}) {
  bossQuiet();
  const gen = bossGen;
  if (state?.ai?.mode === 'live') {
    try {
      const token = await requestToken();
      if (gen !== bossGen) return;
      return await performText(token, { model: state.ai.liveModel, voiceName: BOSS_VOICE.gemini.nome, style: BOSS_VOICE.gemini.stile, text, effect: 'urlo', onLevel: hooks.onLevel, tag: 'boss' });
    } catch (e) {
      console.warn('[capo] voce live non disponibile', e.message);
    }
  }
  if (gen !== bossGen) return;
  return speak(text, BOSS_VOICE, hooks);
}

$('wallpaper').innerHTML = wallpaperSVG();
$('startGlyph').innerHTML = GLYPH.pizza;
console.info(`[gioco] ${CHARACTERS.length} personaggi:`, CHARACTERS.map((c) => c.nome).join(', '));

// ================================================================ MENU
$('nameInput').value = getSettings().playerName || '';
function playerName() {
  const n = $('nameInput').value.trim() || 'Operatore ' + Math.floor(Math.random() * 90 + 10);
  saveSettings({ playerName: n });
  return n;
}
office.setView('walk');

$('btnHost').onclick = async () => {
  sfx.unlock();
  $('menuStatus').textContent = "Apro l'ufficio…";
  const name = playerName();
  const { room, offline } = await net.host();
  myId = net.myId;
  office.setMyId(myId);
  host = new HostGame(net, { bossSpeech, callerTurn, judgeTurn, mintToken: hostMintToken, ai: roomAI });
  net.onHostMessage = (from, msg) => host.handle(from, msg);
  net.onPeerLeave = (id) => host.removePlayer(id);
  let last = performance.now();
  setInterval(() => {
    const now = performance.now();
    host.tick((now - last) / 1000);
    last = now;
  }, 50);
  net.toHost({ t: 'hello', name, key: clientKey });
  enterLobby(room, offline);
};

// identificativo fisso di questo dispositivo: se rientri (o tocchi due volte) non nasce un tuo "clone"
const clientKey = sessionStorage.getItem('tt-key') || Math.random().toString(36).slice(2) + Date.now().toString(36);
sessionStorage.setItem('tt-key', clientKey);
$('btnJoin').onclick = async () => {
  if ($('btnJoin').disabled) return;
  sfx.unlock();
  const code = $('roomInput').value.trim().toUpperCase();
  if (code.length !== 4) return ($('menuStatus').textContent = 'Il codice stanza ha 4 lettere.');
  $('menuStatus').textContent = `Busso alla stanza ${code}…`;
  $('btnJoin').disabled = true;
  try {
    await net.join(code, (n) => n > 1 && ($('menuStatus').textContent = `Collegamento diretto non riuscito: passo dal ponte di riserva…`));
    myId = net.myId;
    office.setMyId(myId);
    net.onDisconnect = () => {
      bigText('HOST DISCONNESSO', 'bad');
      setTimeout(() => location.reload(), 2500);
    };
    net.toHost({ t: 'hello', name: playerName(), key: clientKey });
    enterLobby(code, false);
  } catch (e) {
    $('menuStatus').textContent = e.message;
  } finally {
    $('btnJoin').disabled = false;
  }
};
$('roomInput').addEventListener('keydown', (e) => e.key === 'Enter' && $('btnJoin').click());
$('nameInput').addEventListener('keydown', (e) => e.key === 'Enter' && $('btnHost').click());

// impostazioni fuori dal desktop: finestra modale
function openSettingsModal() {
  $('settingsModal')?.remove();
  const m = document.createElement('section');
  m.id = 'settingsModal';
  m.className = 'screen dim';
  m.style.zIndex = 70;
  m.innerHTML = `<div class="sticker" style="width:min(560px,96vw);max-height:92vh;overflow:auto;position:relative"><button class="btn small red" style="position:absolute;right:12px;top:12px" id="closeSettings">Chiudi</button><h2 style="font:400 24px var(--display);margin:16px 16px 0">Impostazioni</h2><div id="settingsHost"></div></div>`;
  document.body.appendChild(m);
  const close = () => {
    m.remove();
    refreshLobbyChecks();
  };
  m.addEventListener('click', (e) => e.target === m && close());
  settingsBody($('settingsHost'));
  $('closeSettings').onclick = close;
}
$('btnSettings').onclick = openSettingsModal;
$('lobbyKey').addEventListener('keydown', (e) => e.key === 'Enter' && $('btnKeySave').click());
$('btnKeySave').onclick = async () => {
  const key = $('lobbyKey').value.trim();
  const st = $('keyStatus');
  st.className = 'status';
  if (key.length < 20 || /\s/.test(key)) return (st.textContent = 'La chiave sembra incompleta: ricopiala tutta da AI Studio, senza spazi.');
  st.textContent = 'Controllo la chiave…';
  try {
    await mintLiveToken(key);
    saveSettings({ provider: 'gemini', geminiKey: key, liveOn: true });
    if (host) host.state.ai = roomAI();
    st.className = 'status ok';
    st.textContent = 'Chiave valida! Voce in tempo reale attiva per tutta la stanza.';
    $('lobbyKey').value = '';
    setTimeout(refreshLobbyChecks, 1200);
  } catch (e) {
    st.textContent = 'Chiave non accettata: ' + friendlyError(e);
  }
};
$('btnSettingsLobby').onclick = openSettingsModal;

// ================================================================ LOBBY
function enterLobby(room, offline) {
  mode = 'lobby';
  show('screen-menu', false);
  show('screen-lobby');
  $('lobbyCode').textContent = room;
  $('lobbyNote').textContent = offline
    ? 'Server PeerJS non raggiungibile: si gioca da soli, offline.'
    : net.isHost
      ? 'Dai questo codice agli amici: lo scrivono in "Entra".'
      : 'Sei dentro! Aspetta che si cominci.';
  show('hostControls', net.isHost);
  show('waitHost', !net.isHost);
  refreshLobbyChecks();
}
let preloaded = false;
function preloadForRoom(ai) {
  if (preloaded || !ai) return;
  preloaded = true;
  if (ai.mode === 'live' || isMobile()) return; // in modalità voce o su telefono non serve scaricare niente
  if (getSettings().voiceEngine === 'neurale') preloadNeural();
  maybePreloadWhisper();
}
$('btnStart').onclick = () => {
  sfx.unlock();
  net.toHost({ t: 'start', dayLength: +$('dayLength').value });
};

let lastVoice = { status: 'off', progress: 0 };
function renderVoiceCheck(v = lastVoice) {
  lastVoice = v;
  const dot = $('chkVoiceDot');
  const s = getSettings();
  if ((state?.ai || (net.isHost ? roomAI() : null))?.mode === 'live') {
    dot.className = 'dot-state ok';
    $('chkVoiceTxt').textContent = 'Gemini Live: voci umane in tempo reale, niente da scaricare. Parli tenendo premuto il microfono.';
    $('chkVoiceBar').style.width = '100%';
    return;
  }
  if (isMobile()) {
    dot.className = 'dot-state wait';
    $('chkVoiceTxt').textContent = 'Sul telefono le voci belle arrivano con Gemini Live: chi apre la stanza deve usare Gemini.';
    $('chkVoiceBar').style.width = '0%';
    return;
  }
  if (s.voiceEngine !== 'neurale') {
    dot.className = 'dot-state ok';
    $('chkVoiceTxt').textContent = s.voiceEngine === 'off' ? 'Voce disattivata' : 'Voci del sistema operativo';
    $('chkVoiceBar').style.width = '100%';
    return;
  }
  dot.className = 'dot-state ' + (v.status === 'ready' ? 'ok' : v.status === 'error' ? 'err' : 'wait');
  const gpu = neuralInfo().device === 'webgpu';
  $('chkVoiceTxt').textContent =
    v.status === 'ready'
      ? `Pronte (${gpu ? 'scheda video' : 'CPU'})`
      : v.status === 'error'
        ? 'Non disponibili: uso le voci di sistema'
        : v.status === 'loading'
          ? `Scaricamento una tantum (${gpu ? '325 MB' : '92 MB'})… ${Math.round(v.progress * 100)}%. Intanto si gioca con le voci di sistema.`
          : 'In attesa';
  $('chkVoiceBar').style.width = Math.round(v.progress * 100) + '%';
}
onVoiceStatus(renderVoiceCheck);

function refreshLobbyChecks() {
  const s = getSettings();
  if (net.isHost && host) {
    host.state.ai = roomAI();
  }
  renderVoiceCheck();
  const ai = state?.ai || (net.isHost ? roomAI() : null);
  if (!net.isHost) {
    $('chkAiTxt').textContent = ai ? (ai.mode === 'live' ? 'Ci pensa chi ha aperto la stanza: Gemini con voce in tempo reale. Tu non devi configurare niente.' : `Ci pensa chi ha aperto la stanza (${ai.provider}). Tu non devi configurare niente.`) : 'Ci pensa chi ha aperto la stanza.';
    $('chkAiDot').className = 'dot-state ok';
    $('btnSettingsLobby').classList.add('hidden');
  } else {
    const names = {
      mock: 'Mock (senza AI): risposte a parole chiave, solo per provare. Inserisci una chiave Gemini gratuita per personaggi veri e voci in tempo reale.',
      gemini: s.geminiKey ? (s.liveOn !== false ? `Gemini con voce in tempo reale (${s.liveModel || DEFAULT_LIVE_MODEL}). Vale per tutti i giocatori.` : `Gemini a testo (${s.geminiModel}).`) : 'Gemini: manca la chiave!',
      ollama: `Ollama (${s.ollamaModel}), a testo.`,
    };
    $('chkAiTxt').textContent = names[s.provider];
    $('chkAiDot').className = 'dot-state ' + (s.provider === 'mock' ? 'wait' : s.provider === 'gemini' && !s.geminiKey ? 'err' : 'ok');
  }
  show('keyBox', net.isHost && !(s.provider === 'gemini' && s.geminiKey));
  diagnoseMic().then((d) => {
    if (!d.ok) {
      $('chkMicDot').className = 'dot-state err';
      $('chkMicTxt').textContent = `${d.reason}. ${d.help}`;
    }
  });
}

let micTest = null;
$('btnMicTest').onclick = async () => {
  if (micTest) return;
  sfx.unlock();
  let peak = 0;
  micTest = new PushToTalk({
    onLevel: (v) => {
      peak = Math.max(peak, v);
      $('chkMicBar').style.width = Math.round(v * 100) + '%';
    },
    onPartial: (t) => ($('chkMicTxt').textContent = `Sento: “${t}”`),
    onStatus: (t) => ($('chkMicTxt').textContent = t),
  });
  $('chkMicDot').className = 'dot-state wait';
  $('chkMicTxt').textContent = 'Parla per 3 secondi… (es. "Pronto, buongiorno signora")';
  try {
    await micTest.start();
    await new Promise((r) => setTimeout(r, 3200));
    const text = await micTest.stop();
    const ok = peak > 0.05;
    $('chkMicDot').className = 'dot-state ' + (ok ? 'ok' : 'err');
    $('chkMicTxt').textContent = ok
      ? text
        ? `Funziona! Ho capito: “${text}”`
        : 'Ti sento, ma non ho capito le parole: riprova parlando più vicino.'
      : 'Silenzio totale: controlla quale microfono è scelto nel sistema.';
  } catch (e) {
    $('chkMicDot').className = 'dot-state err';
    $('chkMicTxt').textContent = e.message;
  }
  $('chkMicBar').style.width = '0%';
  micTest = null;
};

// ================================================================ DESKTOP
initWM($('windows'), $('tasks'));
let centralino = null;
let superconnect = null;
let posta = null;
let chat = null;
let camTs = null;

const DESKTOP_ICONS = [
  ['centralino', 'Centralino', () => openCentralino()],
  ['superconnect', 'SuperConnect Pro', () => openSuperConnect()],
  ['posta', 'Posta', () => openPosta()],
  ['telecamera', 'Telecamera', () => openCam()],
  ['chat', 'Chat squadra', () => openChat()],
  ['impostazioni', 'Impostazioni', () => openWin({ id: 'settings', title: 'Impostazioni', icon: 'impostazioni', color: '#6c7a89', w: 520, h: 560, content: (b) => settingsBody(b) })],
  [
    'cestino',
    'Cestino',
    () =>
      openWin({
        id: 'trash', title: 'Cestino', icon: 'cestino', color: '#6c7a89', w: 380, h: 230,
        content: (b) => (b.innerHTML = `<div style="padding:16px;font-size:14px;line-height:1.6"><b>scuse_per_il_capo_v14.txt</b><br/>"Commendatore, il ritardo è colpa del piccione."<br/><br/><b>curriculum_per_scappare.doc</b><br/>Ultima modifica: ogni lunedì.</div>`),
      }),
  ],
];
$('desktopIcons').innerHTML = DESKTOP_ICONS.map(([ic, lbl], i) => `<div class="dicon" data-i="${i}">${icon(ic, 52)}<span>${lbl}</span></div>`).join('');
$('desktopIcons').querySelectorAll('.dicon').forEach((el) => (el.onclick = () => DESKTOP_ICONS[+el.dataset.i][2]()));

const isBlocked = () => !!state?.ev?.blackout || mode !== 'desk';

function openCentralino() {
  return openWin({
    id: 'phone', title: 'Centralino', icon: 'centralino', color: 'var(--tomato)', className: 'phone-win', x: -16, y: 14, w: 410, h: Math.min(780, innerHeight - 90), minW: 340, minH: 420, closable: false,
    content: (b) => {
      centralino = new Centralino(b, {
        net,
        getState: () => state,
        myId: () => myId,
        isBlocked,
        notify,
        requestToken,
        onCode: (code, who) => {
          // il codice finisce sul post-it (se ti distrai non lo perdi), ma in SuperConnect lo scrivi tu
          postit.push({ code, who, used: false });
          renderPostit();
          notify({ kind: 'good', icon: 'superconnect', title: 'Ti detta il codice!', text: `${who} ti detta il codice: l'hai sul post-it giallo. Scrivilo tu in SuperConnect Pro.` });
        },
      });
    },
  });
}
function openSuperConnect() {
  return openWin({
    id: 'sc', title: 'SuperConnect Pro', icon: 'superconnect', color: 'var(--basil)', x: 128, y: 310, w: 560, h: 430, minW: 420, minH: 320,
    content: (b) => (superconnect = new SuperConnect(b, { net, notify, shake: () => shakeWin('sc') })),
    onClose: () => (superconnect = null),
  });
}
function openPosta() {
  const w = openWin({
    id: 'mail', title: 'Posta', icon: 'posta', color: 'var(--crust)', x: 300, y: 60, w: 560, h: 340,
    content: (b) => (posta = new Posta(b, (n) => alertTask('mail', n > 0, n))),
    onClose: () => (posta = null),
  });
  posta?.render();
  return w;
}
function openCam() {
  return openWin({ id: 'cam', title: 'Telecamera ufficio', icon: 'telecamera', color: 'var(--sky)', className: 'cam-win', x: 128, y: 14, w: 500, h: 285, minW: 280, minH: 180, content: (b) => (camTs = camBody(b)) });
}
function openChat() {
  return openWin({
    id: 'chat', title: 'Chat squadra', icon: 'chat', color: 'var(--neon-pink)', x: 700, y: 390, w: 360, h: 300,
    content: (b) => (chat = new Chat(b, (text) => net.toHost({ t: 'chat', text }))),
    onClose: () => (chat = null),
  });
}

function enterDesk(first) {
  mode = 'desk';
  show('screen-lobby', false);
  show('screen-boss', false);
  show('walk-hud', false);
  show('wallpaper');
  show('desktop');
  office.setMode('desk');
  if (first) {
    openCam();
    openSuperConnect();
    openPosta();
    minimize('mail');
    openChat();
    minimize('chat');
    openCentralino();
  }
  updateCamView();
}

function enterWalk() {
  if (centralino?.active) {
    // prima non si poteva alzarsi né riattaccare (es. durante il blackout): ora si chiede e si riattacca
    if (!confirm('Sei al telefono. Riattacchi e ti alzi?')) return;
    centralino.hangup();
  }
  mode = 'walk';
  show('desktop', false);
  show('wallpaper', false);
  show('walk-hud');
  office.setMode('walk');
  office.setView('walk');
  sfx.pickup();
}
$('btnStart2').onclick = () => enterWalk();
// chat vocale: muto / attivo (vale ovunque, anche alla scrivania)
function renderMute() {
  const m = prox.muted || prox.denied;
  for (const id of ['btnMute', 'mMute', 'walkMute']) {
    $(id).textContent = id === 'btnMute' ? (m ? '🔇 Muto' : '🎙 Voce') : m ? '🔇' : '🎙';
    $(id).classList.toggle('off', m);
    $(id).title = prox.denied ? 'Microfono non consentito: tocca per riprovare' : m ? 'Sei muto: tocca per parlare con i colleghi' : 'I colleghi vicini ti sentono: tocca per mutarti';
  }
}
prox.onChange = renderMute;
addEventListener('pointerdown', () => prox.resume(), { passive: true, capture: true });
const toggleMute = () => {
  prox.init();
  prox.setMuted(!(prox.muted || prox.denied));
  notify({ kind: prox.muted ? 'warn' : 'good', icon: 'chat', title: prox.muted ? 'Microfono muto' : 'Voce attiva', text: prox.muted ? 'I colleghi non ti sentono.' : 'I colleghi ti sentono: più sono vicini, più forte.' });
};
for (const id of ['btnMute', 'mMute', 'walkMute']) $(id).addEventListener('pointerdown', (e) => (e.preventDefault(), e.stopPropagation(), toggleMute()));
addEventListener('keydown', (e) => e.code === 'KeyM' && !e.target.closest?.('input, textarea, select') && state?.phase === 'day' && toggleMute());
renderMute();
// indicatore voce: il pulsante si illumina quando parli, e mostra chi stai sentendo
setInterval(() => {
  if (!state || state.phase === 'lobby' || !prox.ready) return;
  const L = prox.levels();
  const who = Object.entries(L.others).filter(([, v]) => v > 0.01).map(([id]) => state.players[id]?.name).filter(Boolean);
  for (const id of ['btnMute', 'mMute', 'walkMute']) {
    const el = $(id);
    el.classList.toggle('speaking', L.me > 0.02);
    const base = prox.muted || prox.denied ? '🔇' : '🎙';
    el.textContent = (id === 'btnMute' ? base + (prox.muted || prox.denied ? ' Muto' : ' Voce') : base) + (who.length ? ' 🔊 ' + who.join(', ') : '');
  }
}, 200);
$('ovHang').onclick = () => {
  centralino?.hangup();
  enterWalk();
};

function updateCamView() {
  if (mode !== 'desk') return;
  const w = getWin('cam');
  if (!w || !isVisible('cam') || (isMobile() && !isFocused('cam'))) return office.setView('off');
  const r = w.body.getBoundingClientRect();
  office.setView('cam', { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) });
}
onLayout(updateCamView);

// ---------------------------------------------------------------- notifiche e post-it
function notify({ kind = '', title, text, icon: ic = 'posta' }) {
  const n = document.createElement('div');
  n.className = 'notif ' + kind;
  n.innerHTML = `${icon(ic, 34)}<div><b>${esc(title)}</b><span>${esc(text)}</span></div>`;
  $('notifs').prepend(n);
  sfx.notif();
  n.onclick = () => n.remove();
  setTimeout(() => {
    n.classList.add('out');
    setTimeout(() => n.remove(), 300);
  }, document.body.classList.contains('mobile') ? 4000 : 6500);
  while ($('notifs').children.length > 4) $('notifs').lastChild.remove();
}
function renderPostit() {
  show('postit', postit.length > 0);
  $('postitList').innerHTML = postit
    .slice(-5)
    .map((p) => `<li class="${p.used ? 'used' : ''}">${p.code.slice(0, 3)} ${p.code.slice(3)} <small>${esc(p.who.split(' ').pop())}</small></li>`)
    .join('');
}
$('postit').onclick = () => openSuperConnect(); // apre SuperConnect, ma il codice lo digiti tu

let bigT;
function bigText(text, kind = '') {
  const b = $('bigtext');
  b.textContent = text;
  b.className = kind;
  void b.offsetWidth;
  b.classList.add('show');
  clearTimeout(bigT);
  bigT = setTimeout(() => (b.className = ''), 1900);
}

// ================================================================ MESSAGGI DALL'HOST
net.onMessage = (msg) => {
  switch (msg.t) {
    case 'state':
      onState(msg.s);
      break;
    case 'full':
      alert('Ufficio pieno (massimo 6).');
      break;
    case 'ring':
      if (mode === 'desk' && !centralino?.active) sfx.ring();
      break;
    case 'callStart':
      if (!centralino) openCentralino();
      openWin({ id: 'phone' });
      centralino.start(msg);
      setTitle('phone', `Centralino · ${byId(msg.charId)?.nome ?? ''}`);
      break;
    case 'turn':
      centralino?.onTurn(msg);
      break;
    case 'callStatus':
      centralino?.onCallStatus(msg);
      break;
    case 'liveToken': {
      const w = tokenWaits.get(msg.req);
      if (w) {
        tokenWaits.delete(msg.req);
        msg.token ? w.resolve(msg.token) : w.reject(new Error(msg.error || 'pass non disponibile'));
      }
      break;
    }
    case 'callEnded':
      if (msg.by === myId) setTitle('phone', 'Centralino');
      break;
    case 'forceHangup':
      centralino?.end(false);
      break;
    case 'codeResult':
      superconnect?.onCodeResult(msg);
      if (msg.ok) {
        const p = postit.find((x) => x.code === msg.code);
        if (p) p.used = true;
        renderPostit();
      }
      break;
    case 'missionResult':
      superconnect?.onMissionResult(msg);
      break;
    case 'cash': {
      const p = postit.find((x) => x.code === msg.code);
      if (p) (p.used = true), renderPostit();
      sfx.cash();
      bigText(`+€${msg.amount}`, 'money');
      if (msg.by && state?.players?.[myId]?.name !== msg.by)
        notify({ kind: 'good', icon: 'superconnect', title: `${msg.by} incassa`, text: msg.reason === 'missione' ? `Missione completata: +€${msg.amount}` : msg.reason === 'piccione' ? 'Ha acchiappato il piccione!' : `+€${msg.amount} per la squadra` });
      break;
    }
    case 'mail':
      if (!posta) openPosta(), minimize('mail');
      posta.add(msg);
      notify({ kind: 'warn', icon: 'posta', title: msg.from, text: msg.subject });
      break;
    case 'chat':
      if (!chat) openChat(), minimize('chat');
      chat.add(msg);
      if (!isVisible('chat')) alertTask('chat', true);
      break;
    case 'notif':
      notify(msg);
      break;
    case 'event':
      onEvent(msg);
      break;
    case 'fixed':
      notify({ kind: 'good', icon: 'impostazioni', title: 'Risolto!', text: { printer: `${msg.by} ha sistemato la stampante.`, blackout: `${msg.by} ha riattaccato la corrente.`, coffee: `${msg.by} ha asciugato la tastiera.` }[msg.type] });
      if (msg.type === 'blackout') sfx.power();
      break;
    case 'bossOut':
      if (mode === 'walk') bossSay("Vediamo un po' chi lavora qui dentro!");
      bigText('ARRIVA IL CAPO!', 'bad');
      break;
    case 'bossIn':
      if (msg.praise) notify({ kind: 'good', icon: 'posta', title: 'Comm. Sbraitoni', text: msg.praise });
      break;
    case 'fine':
      if (msg.id === myId) {
        bigText(`MULTA -€${msg.amount}`, 'bad');
        sfx.fine();
        bossSay(msg.line);
      } else notify({ kind: 'bad', icon: 'posta', title: 'Multa!', text: `${msg.name} beccato in piedi: -€${msg.amount}` });
      break;
    case 'paperball':
      if (msg.from !== myId) office.throwBall(msg.from, msg.to), sfx.throwBall();
      if (msg.to === myId) setTimeout(() => paperballHit(msg.name), 550);
      else if (msg.from === myId) setTimeout(() => bigText(`PRESO ${String(msg.tname || '').toUpperCase()}!`, 'money'), 550);
      break;
    case 'dayStart':
      shutUp();
      bossQuiet(); // rivincita: il capo smette subito di parlare
      clearInterval(openBoss.tw);
      postit.length = 0;
      renderPostit();
      enterDesk(!centralino);
      bigText(msg.timed ? 'VIA! CHI INCASSA DI PIÙ VINCE' : 'VIA! PARTITA LIBERA');
      break;
    case 'evalStart':
      centralino?.end(false);
      openBoss(msg.stats, null);
      break;
    case 'eval':
      openBoss(msg.stats, msg.text);
      break;
  }
};

function onEvent(msg) {
  const titles = { printer: 'Stampante impazzita!', coffee: 'Caffè rovesciato!', pigeon: 'Piccione in ufficio!', inspection: 'Ispezione in arrivo!', blackout: 'BLACKOUT!' };
  notify({ kind: msg.type === 'pigeon' ? 'good' : 'bad', icon: msg.type === 'inspection' ? 'posta' : msg.type === 'pigeon' ? 'telecamera' : 'impostazioni', title: titles[msg.type], text: msg.text });
  if (msg.type === 'printer') sfx.printer();
  if (msg.type === 'blackout') sfx.fine();
  if (msg.type === 'coffee' && msg.target === myId) {
    bigText('CAFFÈ SULLA TASTIERA!', 'bad');
    sfx.error();
  }
}

function paperballHit(name) {
  sfx.bang();
  navigator.vibrate?.([60, 40, 60]);
  bigText('COLPITO!', 'bad');
  if (mode === 'desk') {
    const img = document.createElement('div');
    img.className = 'paperball';
    img.style.left = 20 + Math.random() * 60 + '%';
    img.style.top = 20 + Math.random() * 50 + '%';
    img.title = 'Clicca per toglierla';
    img.innerHTML = `<svg viewBox="0 0 90 90"><path d="M45 6 L70 14 L84 38 L78 66 L56 84 L28 80 L8 58 L10 30 L24 12 Z" fill="#fffdf5" stroke="#1e1a2b" stroke-width="4" stroke-linejoin="round"/><path d="M24 20 L44 40 L30 62 M50 16 L44 40 L70 50 M44 40 L56 74" fill="none" stroke="#c8c0b0" stroke-width="3"/></svg>`;
    img.onclick = () => img.remove();
    $('desktop').appendChild(img);
    for (const id of ['phone', 'sc', 'cam']) shakeWin(id);
  }
  notify({ kind: 'warn', icon: 'chat', title: 'Pallina di carta!', text: `${name} ti ha colpito. Vendetta: alzati e premi F vicino a lui.` });
}

// ================================================================ STATO
let lastRingSfx = 0;
let lastPrinterSfx = 0;
function onState(s) {
  const prev = state;
  state = s;
  office.update(s);
  preloadForRoom(s.ai);
  if (!prev?.ai || prev.ai.mode !== s.ai?.mode) refreshLobbyChecks();
  if (s.phase === 'lobby') {
    $('lobbyPlayers').innerHTML = Object.values(s.players)
      .map((p) => `<li><span class="av" style="background:${p.color}">${esc(p.name[0]?.toUpperCase() || '?')}</span>${esc(p.name)} <span class="hint">scrivania ${p.desk + 1}</span>${p.id === myId ? '<span class="me">tu</span>' : ''}</li>`)
      .join('');
    return;
  }
  if (s.phase === 'day' && (mode === 'lobby' || mode === 'menu')) enterDesk(true);
  if (s.phase === 'day' && mode === 'boss') enterDesk(false);

  const me = s.players[myId];
  const shown = s.dayLength ? s.timeLeft : s.elapsed || 0;
  const mm = Math.floor(shown / 60);
  const ss = String(Math.floor(shown % 60)).padStart(2, '0');
  const frac = s.dayLength ? 1 - s.timeLeft / s.dayLength : ((s.elapsed || 0) % 600) / 600;
  const ranking = Object.values(s.players).sort((a, b) => b.money - a.money);
  const pos = Math.max(1, ranking.findIndex((p) => p.id === myId) + 1);
  const leader = ranking[0];
  const timeTxt = s.dayLength ? `${mm}:${ss}` : `∞ ${mm}:${ss}`;
  const mins = 9 * 60 + Math.floor(frac * 9 * 60);
  const clock = `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
  office.setClock(clock);
  $('trayPersonal').textContent = `PERSONALE €${me?.money ?? 0}`;
  const late = !!s.dayLength && s.timeLeft < 30 && s.phase === 'day';
  $('trayTeam').textContent = pos === 1 ? `1° POSTO${ranking.length > 1 ? ` · 2° ${ranking[1].name} €${ranking[1].money}` : ''}` : `${pos}° · IN TESTA ${leader?.name} €${leader?.money}`;
  $('trayQuota').style.width = Math.min(100, leader?.money ? ((me?.money ?? 0) / leader.money) * 100 : 0) + '%';
  $('trayReview').textContent = s.dayLength ? `FINE TRA ${timeTxt}` : `PARTITA LIBERA ${mm}:${ss}`;
  $('trayClock').innerHTML = `${clock}<small>${pos}° posto</small>`;
  $('trayClock').classList.toggle('late', late);
  $('walkQuota').textContent = `€${me?.money ?? 0} · ${pos}°`;
  $('mTeam').textContent = `€${me?.money ?? 0} · ${pos}°`;
  $('mTime').textContent = timeTxt;
  $('walkTime').textContent = timeTxt;
  $('walkTime').classList.toggle('red', late);
  show('btnEnd', net.isHost && s.phase === 'day');
  show('mEnd', net.isHost && s.phase === 'day');
  if (camTs) camTs.textContent = `${clock} · ${pos}°`;

  centralino?.onState(s);
  // autocorrezione: l'host mi crede in chiamata ma la chiamata non mi è mai arrivata (messaggio perso) → libero la linea
  if (me?.callId && !centralino?.active) {
    onState.ghost = onState.ghost || performance.now();
    if (performance.now() - onState.ghost > 6000) (onState.ghost = 0), net.toHost({ t: 'hangup' });
  } else onState.ghost = 0;
  if (s.phase === 'day') {
    prox.init();
    prox.sync(Object.keys(s.players));
    prox.setInCall(!!centralino?.active);
    prox.refresh();
    prox.updateVolumes(office.getMe(), s.players);
  }
  alertTask('phone', !centralino?.active && s.queue.length > 0, s.queue.length || 0);
  const now = performance.now();
  if (s.phase === 'day' && mode === 'desk' && s.queue.length && !centralino?.active && now - lastRingSfx > 2600) {
    lastRingSfx = now;
    sfx.ring();
  }
  if (s.ev.printer && now - lastPrinterSfx > (mode === 'walk' ? 1200 : 3500)) {
    lastPrinterSfx = now;
    sfx.printer();
  }
  show('ovBlackout', !!s.ev.blackout && mode === 'desk');
  show('ovHang', !!s.ev.blackout && !!centralino?.active);
  // durante il blackout la telefonata in corso resta usabile (parla, riattacca)
  document.body.classList.toggle('bo-call', !!s.ev.blackout && !!centralino?.active && mode === 'desk');
  show('ovCoffee', s.ev.coffee?.id === myId && mode === 'desk');
  if (prev?.ev?.blackout && !s.ev.blackout) bigText('LUCE!');
}

// ================================================================ IN PIEDI
setInterval(() => {
  if (!state || !myId || state.phase === 'lobby') return;
  const me = office.getMe();
  net.toHost({ t: 'pos', ...me, mode: mode === 'walk' ? 'walk' : 'desk' });
  office.setInputEnabled(mode === 'walk');
  if (mode !== 'walk') return;
  const it = office.nearest();
  const p = $('walkPrompt');
  $('actE').classList.toggle('idle', !it);
  $('actELbl').textContent = it ? it.short || it.label.split(' ')[0].toUpperCase().slice(0, 9) : 'USA';
  if (it) {
    p.innerHTML = `<kbd>E</kbd>${esc(it.label)}`;
    p.classList.toggle('urgent', !!it.urgent);
    show('walkPrompt');
  } else show('walkPrompt', false);
  const ev = state.ev;
  const prog = it?.id === 'printer' && ev.printer ? ev.printer.hits / ev.printer.need : it?.id === 'coffee' && ev.coffee ? ev.coffee.hits / ev.coffee.need : null;
  show('walkProgress', prog != null);
  if (prog != null) $('walkProgress').firstElementChild.style.width = prog * 100 + '%';
}, 100);

addEventListener('keydown', (e) => {
  if (e.target.closest?.('input, textarea, select')) return;
  if (e.code === 'Space' && mode === 'desk') {
    e.preventDefault();
    if (e.repeat) return;
    if (centralino?.active) centralino.pttDown();
    else if (centralino?.answerFirst()) sfx.pickup();
    return;
  }
  if (mode !== 'walk' || state?.phase !== 'day') return;
  if (e.code === 'Space') (e.preventDefault(), office.jump());
  if (e.code === 'KeyE') interact();
  if (e.code === 'KeyF') throwBall();
});

function interact() {
  if (mode !== 'walk' || state?.phase !== 'day') return;
  const it = office.nearest();
  if (!it) return;
  if (it.id === 'sit') enterDesk(false);
  else if (it.id === 'printer' || it.id === 'fuse' || it.id === 'coffee') {
    net.toHost({ t: 'fix', what: it.id });
    it.id === 'printer' ? sfx.bang() : sfx.key();
    navigator.vibrate?.(30);
  } else if (it.id === 'door') {
    const now = performance.now();
    if (now - (interact.lastBang || 0) > 300) (interact.lastBang = now), sfx.bang();
    // bussare a raffica: il capo risponde UNA volta, e finché non ha finito di parlare (+10 s) non risponde più
    if (interact.doorBusy) return;
    interact.doorBusy = true;
    Promise.resolve(bossSay(['OCCUPATO! Sto mangiando!', 'Chi è?! Torna a lavorare!', 'Se bussi ancora ti abbasso lo stipendio!'][Math.floor(Math.random() * 3)]))
      .catch(() => {})
      .finally(() => setTimeout(() => (interact.doorBusy = false), 10000));
  } else if (it.id === 'board') {
    const r = Object.values(state.players).sort((a, b) => b.money - a.money);
    notify({ kind: 'good', icon: 'posta', title: 'Classifica', text: r.map((p, i) => `${i + 1}° ${p.name} €${p.money}`).join(' · ') });
  }
  else if (it.id === 'espresso') {
    sfx.espresso();
    office.caffeinate();
    bigText('ESPRESSO!');
  }
}
function throwBall() {
  if (mode !== 'walk') return;
  const now = performance.now();
  if (now - (throwBall.last || 0) < 700) return; // una pallina alla volta
  throwBall.last = now;
  const target = office.nearestColleague();
  office.throwBall(myId, target?.id); // si vede subito, anche senza bersaglio
  sfx.throwBall();
  navigator.vibrate?.(20);
  if (target) net.toHost({ t: 'throw', target: target.id });
}

// comandi touch: joystick "che segue il dito" (metà sinistra) e pulsanti
{
  const zone = $('joyZone');
  const joy = $('joy');
  const knob = joy.firstElementChild;
  let id = null;
  let cx = 0, cy = 0;
  const R = 56;
  const place = (x, y) => {
    const zr = zone.getBoundingClientRect();
    joy.style.left = x - zr.left - joy.offsetWidth / 2 + 'px';
    joy.style.top = y - zr.top - joy.offsetHeight / 2 + 'px';
    joy.style.bottom = 'auto';
  };
  const move = (e) => {
    let dx = e.clientX - cx;
    let dy = e.clientY - cy;
    const d = Math.hypot(dx, dy);
    if (d > R) (dx = (dx / d) * R), (dy = (dy / d) * R);
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    const n = Math.hypot(dx, dy) / R;
    // zona morta piccola per non far "tremare" il personaggio
    office.setJoystick(n < 0.12 ? 0 : dx / R, n < 0.12 ? 0 : dy / R);
  };
  const end = (e) => {
    if (e && e.pointerId !== id) return;
    id = null;
    knob.style.transform = '';
    joy.classList.remove('on');
    joy.style.left = joy.style.top = joy.style.bottom = '';
    office.setJoystick(0, 0);
  };
  zone.addEventListener('pointerdown', (e) => {
    if (id != null) return;
    e.preventDefault();
    id = e.pointerId;
    zone.setPointerCapture(id);
    cx = e.clientX;
    cy = e.clientY;
    place(cx, cy);
    joy.classList.add('on');
    move(e);
  });
  zone.addEventListener('pointermove', (e) => e.pointerId === id && move(e));
  zone.addEventListener('pointerup', end);
  zone.addEventListener('pointercancel', end);
  zone.addEventListener('lostpointercapture', end);
  addEventListener('blur', () => end());
  const tap = (el, fn) =>
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      el.classList.add('down');
      setTimeout(() => el.classList.remove('down'), 120);
      fn();
    });
  tap($('actE'), interact);
  tap($('actF'), throwBall);
  tap($('actJ'), () => office.jump());
  // iPhone: niente menu "Copia" o selezione tenendo premuto
  for (const el of [zone, $('actE'), $('actF'), $('actJ'), $('walk-hud')]) {
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('touchstart', (e) => e.target.closest('input') || e.preventDefault(), { passive: false });
  }
}
addEventListener('keyup', (e) => {
  if (e.code === 'Space' && mode === 'desk' && centralino?.active) centralino.pttUp();
});

// ================================================================ CAPO
let bossFace = null;
function openBoss(stats, text) {
  mode = 'boss';
  show('desktop', false);
  show('wallpaper', false);
  show('walk-hud', false);
  show('screen-boss');
  office.setView('walk');
  if (!bossFace) bossFace = new Face($('bossFace'), BOSS_LOOK);
  const win = stats.players.find((p) => p.id === stats.winner);
  bossFace.setExpression(win ? 'felice' : 'furioso');
  $('bossVerdict').textContent = win ? (stats.tie ? `Pareggio in testa a €${win.money}!` : `🏆 Vince ${win.name} con €${win.money}`) : 'Nessuno ha incassato niente!';
  $('bossVerdict').className = 'verdict ' + (win?.id === myId ? 'pass' : win ? '' : 'fail');
  $('bossStats').innerHTML =
    '<tr><th>#</th><th>Operatore</th><th>Chiamate</th><th>Codici</th><th>Missioni</th><th>Multe</th><th>€</th></tr>' +
    stats.players
      .map((p, i) => `<tr><td class="num">${i === 0 && p.money > 0 ? '🏆' : i + 1}</td><td><span class="dot-state" style="display:inline-block;vertical-align:-2px;background:${p.color}"></span> ${esc(p.name)}</td><td class="num">${p.calls}</td><td class="num">${p.codes}</td><td class="num">${p.missions}</td><td class="num">${p.fines ? '-€' + p.fines : '—'}</td><td class="num">${p.money}</td></tr>`)
      .join('');
  show('btnNext', !!text && net.isHost);
  show('bossWait', !!text && !net.isHost);
  $('btnNext').textContent = 'Rivincita!';
  if (!text) {
    $('bossText').textContent = 'Il Commendatore sta finendo la pizza… *mastica*';
    return;
  }
  $('bossText').textContent = '';
  let i = 0;
  clearInterval(openBoss.tw);
  openBoss.tw = setInterval(() => {
    $('bossText').textContent = text.slice(0, ++i);
    if (i >= text.length) clearInterval(openBoss.tw);
  }, 24);
  sfx.bang();
  bossSay(text, { onLevel: (v) => bossFace.setMouth(v) });
}
const endGame = () => confirm('Finire la partita adesso e vedere chi ha vinto?') && net.toHost({ t: 'endGame' });
$('btnEnd').onclick = endGame;
$('mEnd').onclick = endGame;
$('btnNext').onclick = () => {
  shutUp();
  bossQuiet();
  net.toHost({ t: 'next' });
};

// strumenti di prova dalla console: window.__tt
window.__tt = {
  net,
  office,
  prox,
  get host() { return host; },
  get state() { return state; },
  get centralino() { return centralino; },
  get superconnect() { return superconnect; },
  event: (type) => net.toHost({ t: 'debugEvent', type }),
  walk: enterWalk,
  desk: () => enterDesk(false),
};

// Schermo sempre acceso durante la partita: se il telefono di chi ha aperto l'ufficio si spegne, la stanza cade per tutti.
let wakeLock = null;
async function keepAwake() {
  try {
    if (state?.phase && state.phase !== 'lobby' && !wakeLock && document.visibilityState === 'visible') {
      wakeLock = await navigator.wakeLock?.request('screen');
      wakeLock?.addEventListener('release', () => (wakeLock = null));
    }
  } catch {}
}
document.addEventListener('visibilitychange', keepAwake);
addEventListener('pointerdown', keepAwake, { passive: true });
