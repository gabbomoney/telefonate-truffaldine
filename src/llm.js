// Provider AI intercambiabili: Gemini (free tier), Ollama (locale), Mock (senza chiave).
// Le chiavi stanno SOLO nel localStorage del browser di ogni giocatore.

import {
  buildSystemPrompt,
  parseLLMJson,
  sanitizeTurn,
  BOSS_PROMPT,
  buildBossUserPrompt,
  buildJudgePrompt,
  clamp,
} from './callLogic.js';
import { mockCallerTurn, mockBossSpeech, scoreText } from './mockLLM.js';

const KEY = 'tt-settings';
// chiave della casa (vedi vite.config.js): vale per chiunque apra un ufficio
const CASA = (() => {
  try {
    // eslint-disable-next-line no-undef
    const n = typeof __CHIAVE_CASA__ === 'string' ? __CHIAVE_CASA__ : '';
    return n ? atob(n).split('').reverse().join('') : '';
  } catch {
    return '';
  }
})();
export const HAS_CASA = !!CASA;
const DEFAULTS = {
  provider: 'mock', // gemini | ollama | mock
  voiceEngine: 'neurale', // neurale | sistema | off
  voiceDevice: 'auto', // auto | cpu
  sttEngine: 'auto', // auto | chrome | whisper
  whisperModel: 'base', // base | small
  volume: 0.9,
  geminiKey: '',
  geminiModel: 'gemini-flash-lite-latest',
  judgeModel: 'gemini-flash-lite-latest',
  liveModel: 'gemini-4-live',
  liveOn: true, // con Gemini: voce in tempo reale
  shareKey: false, // se i pass temporanei non funzionano: condividere la chiave con la stanza
  ollamaUrl: 'http://localhost:11434',
  ollamaModel: 'llama3.2',
  playerName: '',
  ttsOn: true,
};

export function getSettings() {
  let raw = {};
  try {
    raw = JSON.parse(localStorage.getItem(KEY) || '{}');
  } catch {}
  const s = { ...DEFAULTS, ...raw };
  if (CASA) {
    if (!raw.v3) (s.provider = 'gemini'), (s.liveOn = true), (s.geminiModel = 'gemini-flash-lite-latest'); // aggiornamento: si parte con la voce vera
    if (!s.geminiKey) s.geminiKey = CASA;
  }
  if (s.geminiModel === 'gemini-flash-latest') s.geminiModel = 'gemini-flash-lite-latest'; // quello "pensante" ci mette un minuto
  return s;
}

export function saveSettings(patch) {
  const s = { ...getSettings(), ...patch, v3: true };
  if (s.geminiKey === CASA) s.geminiKey = ''; // la chiave della casa non si salva nel browser
  localStorage.setItem(KEY, JSON.stringify(s));
  return s;
}

export class LLMError extends Error {
  constructor(msg, kind) {
    super(msg);
    this.kind = kind;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** history: [{role:'player'|'caller', text}] */
async function gemini(s, system, history, userText, model) {
  if (!s.geminiKey) throw new LLMError('Manca la chiave Gemini: inseriscila nelle Impostazioni (o usa "Mock").', 'nokey');
  const contents = history.map((h) => ({
    role: h.role === 'player' ? 'user' : 'model',
    parts: [{ text: h.text }],
  }));
  contents.push({ role: 'user', parts: [{ text: userText }] });
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model || s.geminiModel)}:generateContent`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000); // meglio qualche secondo in più che una risposta fuori contesto, ma mai attese infinite
  const res = await fetch(url, {
    method: 'POST',
    signal: ctrl.signal,
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': s.geminiKey },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: system }] },
      contents,
      generationConfig: { responseMimeType: 'application/json', temperature: 0.95, maxOutputTokens: 1024 },
    }),
  }).catch((e) => {
    throw new LLMError(e.name === 'AbortError' ? 'Gemini lento' : 'Gemini non raggiungibile', 'slow');
  }).finally(() => clearTimeout(timer));
  if (res.status === 429) throw new LLMError('Gemini: troppe richieste (limite gratuito). Riprovo tra poco...', 'rate');
  if (res.status === 400 || res.status === 403)
    throw new LLMError('Gemini: chiave non valida o modello non disponibile. Controlla le Impostazioni.', 'auth');
  if (!res.ok) throw new LLMError(`Gemini: errore ${res.status}`, 'http');
  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') ?? '';
  if (!text) throw new LLMError('Gemini: risposta vuota (forse bloccata dai filtri).', 'empty');
  return text;
}

async function ollama(s, system, history, userText) {
  const messages = [{ role: 'system', content: system }];
  for (const h of history) messages.push({ role: h.role === 'player' ? 'user' : 'assistant', content: h.text });
  messages.push({ role: 'user', content: userText });
  let res;
  try {
    res = await fetch(`${s.ollamaUrl.replace(/\/$/, '')}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: s.ollamaModel, messages, format: 'json', stream: false, options: { temperature: 0.9 } }),
    });
  } catch {
    throw new LLMError(
      `Ollama non raggiungibile su ${s.ollamaUrl}. È avviato? Se giochi dal sito pubblicato serve OLLAMA_ORIGINS (vedi README).`,
      'net'
    );
  }
  if (res.status === 404) throw new LLMError(`Ollama: modello "${s.ollamaModel}" non trovato. Fai "ollama pull ${s.ollamaModel}".`, 'model');
  if (!res.ok) throw new LLMError(`Ollama: errore ${res.status}`, 'http');
  const data = await res.json();
  return data?.message?.content ?? '';
}

async function withRetry(fn, onStatus) {
  const waits = [2500, 6000];
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      const retriable = e.kind === 'rate' || e instanceof SyntaxError || e.kind === 'empty';
      if (!retriable || i >= waits.length) throw e;
      onStatus?.(e.kind === 'rate' ? e.message : 'Risposta confusa, richiedo...');
      await sleep(waits[i]);
    }
  }
}

/** Un turno del chiamante. Restituisce {risposta, delta, umore, ha_dato_codice}. */
export async function callerTurn(call, userText, onStatus, ctx = {}) {
  const s = getSettings();
  const system = buildSystemPrompt(call.char, call, ctx);
  if (s.provider === 'gemini') {
    const fast = s.judgeModel || 'gemini-flash-lite-latest';
    for (const model of [fast, fast, s.geminiModel]) {
      try {
        return sanitizeTurn(parseLLMJson(await gemini(s, system, call.history, userText, model)));
      } catch (e) {
        console.warn('[chiamata]', model, e.message);
        if (e.kind === 'auth' || e.kind === 'nokey') throw e;
      }
    }
    // niente risposte di riserva fuori contesto: si chiede di ripetere
    throw new LLMError('Linea disturbata: il personaggio non ha sentito. Ripeti la frase (è già nel campo, premi Invio).', 'slow');
  }
  return withRetry(async () => {
    let raw;
    if (s.provider === 'gemini') raw = await gemini(s, system, call.history, userText);
    else if (s.provider === 'ollama') raw = await ollama(s, system, call.history, userText);
    else raw = await mockCallerTurn(call.char, call, userText);
    return sanitizeTurn(parseLLMJson(raw));
  }, onStatus);
}

/** Discorso del capo a fine giornata. Non fallisce mai: in caso d'errore usa il mock. */
export async function bossSpeech(stats) {
  const s = getSettings();
  const user = buildBossUserPrompt(stats);
  try {
    let raw;
    if (s.provider === 'gemini') raw = await gemini(s, BOSS_PROMPT, [], user);
    else if (s.provider === 'ollama') raw = await ollama(s, BOSS_PROMPT, [], user);
    else raw = await mockBossSpeech(stats);
    const d = parseLLMJson(raw);
    if (d?.discorso) return String(d.discorso).slice(0, 1200);
  } catch (e) {
    console.warn('[capo] fallback mock:', e.message);
  }
  return parseLLMJson(await mockBossSpeech(stats)).discorso;
}

/** Giudice della modalità voce: quanto cambia la fiducia dopo una battuta. Non fallisce mai (ripiega sulle parole chiave). */
export async function judgeTurn(call, userText, callerText) {
  const s = getSettings();
  const fallback = () => {
    const { delta } = scoreText(call.char, userText || '');
    return { delta, umore: delta > 3 ? 'felice' : delta < -8 ? 'arrabbiato' : delta < -3 ? 'sospettoso' : 'neutro' };
  };
  if (s.provider !== 'gemini' || !s.geminiKey || !userText) return fallback();
  const system = buildJudgePrompt(call.char, call);
  const user = `Battuta dell'operatore: "${userText}"\nRisposta del personaggio: "${callerText || '...'}"`;
  for (const model of [s.judgeModel, s.geminiModel]) {
    try {
      const d = parseLLMJson(await gemini(s, system, [], user, model));
      return { delta: clamp(Math.round(Number(d.delta_fiducia) || 0), -20, ['facile', 'media'].includes(call.char.difficolta) ? 20 : 15), umore: String(d.umore || 'neutro').slice(0, 20) };
    } catch (e) {
      console.warn('[giudice]', model, e.message);
    }
  }
  return fallback();
}
