// Suoni sintetizzati con WebAudio: zero file, zero licenze.
import { audioCtx } from './voice/tts.js';

function tone(freq, dur, { type = 'sine', vol = 0.12, when = 0, slide = 0 } = {}) {
  const c = audioCtx();
  const o = c.createOscillator();
  const g = c.createGain();
  const t0 = c.currentTime + when;
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(c.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.03);
}
function noise(dur, { vol = 0.1, when = 0, freq = 1200, q = 1 } = {}) {
  const c = audioCtx();
  const len = Math.floor(c.sampleRate * dur);
  const b = c.createBuffer(1, len, c.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const s = c.createBufferSource();
  s.buffer = b;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = q;
  const g = c.createGain();
  g.gain.value = vol;
  s.connect(f).connect(g).connect(c.destination);
  s.start(c.currentTime + when);
}

export const sfx = {
  unlock() { audioCtx(); },
  // squillo da telefono fisso: due toni sovrapposti, trillo
  ring() {
    for (let i = 0; i < 2; i++) {
      for (let k = 0; k < 10; k++) {
        tone(440, 0.045, { type: 'square', vol: 0.035, when: i * 0.5 + k * 0.04 });
        tone(480, 0.045, { type: 'square', vol: 0.035, when: i * 0.5 + k * 0.04 + 0.02 });
      }
    }
  },
  pickup() { noise(0.08, { vol: 0.25, freq: 2000 }); tone(220, 0.06, { type: 'triangle', vol: 0.1, when: 0.05 }); },
  hangup() { noise(0.06, { vol: 0.3, freq: 900 }); tone(480, 0.25, { type: 'square', vol: 0.04, when: 0.12 }); tone(480, 0.25, { type: 'square', vol: 0.04, when: 0.5 }); },
  cash() { [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.14, { type: 'triangle', vol: 0.1, when: i * 0.06 })); noise(0.25, { vol: 0.08, freq: 6000, when: 0.25 }); },
  error() { tone(160, 0.22, { type: 'sawtooth', vol: 0.07 }); tone(120, 0.25, { type: 'sawtooth', vol: 0.07, when: 0.12 }); },
  key() { noise(0.025, { vol: 0.12, freq: 3200 + Math.random() * 1500, q: 2 }); },
  trustUp() { tone(660, 0.09, { vol: 0.07 }); tone(990, 0.12, { vol: 0.07, when: 0.07 }); },
  trustDown() { tone(380, 0.12, { vol: 0.07, slide: -120 }); },
  notif() { tone(880, 0.08, { type: 'triangle', vol: 0.06 }); tone(1320, 0.12, { type: 'triangle', vol: 0.06, when: 0.08 }); },
  bang() { noise(0.35, { vol: 0.5, freq: 180, q: 0.7 }); tone(70, 0.3, { type: 'sine', vol: 0.3 }); },
  fine() { tone(220, 0.4, { type: 'sawtooth', vol: 0.08 }); tone(165, 0.6, { type: 'sawtooth', vol: 0.08, when: 0.3 }); },
  printer() { for (let i = 0; i < 6; i++) noise(0.07, { vol: 0.12, freq: 700 + (i % 2) * 500, when: i * 0.09, q: 3 }); },
  throwBall() { noise(0.25, { vol: 0.1, freq: 2500, q: 0.5 }); },
  espresso() { noise(1.2, { vol: 0.08, freq: 400, q: 0.4 }); tone(900, 0.3, { vol: 0.03, when: 1.1 }); },
  power() { tone(60, 0.8, { type: 'sawtooth', vol: 0.08, slide: 120 }); },
};
