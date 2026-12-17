// Stato di gioco autoritativo: gira SOLO sull'host.
// Coda chiamate, chiamate in parallelo, codici, missioni nei file, eventi caotici, ispezioni del capo.
import { makeCode, rewardFor, createCall, applyTurn, applyJudgement } from './callLogic.js';
import { byId, pickCharacter } from './characters.js';
import { pickCopione } from './copioni.js';
import { DESKS, SPOTS, BOSS_PATH, STAIRS, dist } from './layout.js';

export const COLORS = ['#ff6b5b', '#3fe0d0', '#ffd166', '#b28dff', '#7ef0b0', '#ff8fd1'];
export const MAX_PLAYERS = 6;
const RING_TIMEOUT = 26;
export const BASE_QUOTA = 700;

export function quotaFor(day) {
  return Math.round((BASE_QUOTA * Math.pow(1.35, day - 1)) / 50) * 50;
}

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const phoneNum = () => `3${Math.floor(rnd(20, 99))} ${Math.floor(rnd(100, 999))} ${Math.floor(rnd(1000, 9999))}`;

const BOSS_LINES = {
  inspectWarn: ['Tra poco passo a controllare. Fatevi trovare al telefono.', 'Sto finendo la margherita. Poi esco. Tremate.'],
  caught: ['E tu che ci fai in piedi?! Multa!', 'Ti pago per stare seduto, non per passeggiare!', 'Vedo gambe che camminano e telefoni che tacciono! MULTA!'],
  praise: ['Bravo, al telefono. Così mi piaci.', 'Sento voci che lavorano. Che bel suono.'],
};

export class HostGame {
  /** deps: {bossSpeech, callerTurn, judgeTurn, mintToken, ai()} — l'host fa da cervello per tutti */
  constructor(net, deps) {
    this.net = net;
    this.deps = deps;
    this.bossSpeech = deps.bossSpeech;
    this.callObjs = new Map(); // callId -> oggetto chiamata (storia, fiducia)
    this.state = {
      phase: 'lobby', // lobby | day | eval
      day: 1,
      quota: quotaFor(1),
      money: 0,
      dayLength: 600, // 0 = senza limite
      timeLeft: 600,
      elapsed: 0,
      winner: null,
      players: {},
      queue: [], // {id, charId, t, num}
      calls: {}, // callId -> {by, charId, trust, mood, revealed}
      ev: { printer: null, coffee: null, blackout: null, pigeon: null, inspection: null },
      boss: { x: 8.6, z: -3.6, ry: 0, visible: false, anim: '' },
      feed: [],
      ai: deps.ai?.() || { mode: 'text' },
    };
    this.codes = new Map(); // code -> {reward, revealed, used, by, charId, callId}
    this.conns = new Map(); // connId -> {charId, by, missionsDone:Set}
    this.nextCall = 4;
    this.nextEvent = 40;
    this._acc = 0;
    this._id = 1;
  }

  uid() {
    return (this._id++).toString(36);
  }

  feed(text, kind = '') {
    this.state.feed.push({ t: Date.now(), text, kind });
    if (this.state.feed.length > 7) this.state.feed.shift();
  }

  notify(to, payload) {
    if (to) this.net.sendTo(to, { t: 'notif', ...payload });
    else this.net.broadcast({ t: 'notif', ...payload });
  }

  mail(subject, body, to = null) {
    const m = { t: 'mail', id: this.uid(), from: 'Comm. Sbraitoni', subject, body, at: this.clockString() };
    if (to) this.net.sendTo(to, m);
    else this.net.broadcast(m);
  }

  clockString() {
    const s = this.state;
    const frac = s.dayLength ? 1 - s.timeLeft / s.dayLength : (s.elapsed % 600) / 600;
    const mins = 9 * 60 + Math.floor(frac * 9 * 60);
    return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
  }

  // ------------------------------------------------------------ giocatori
  addPlayer(id, name) {
    const ps = this.state.players;
    if (ps[id]) return true;
    if (Object.keys(ps).length >= MAX_PLAYERS) return false;
    const usedC = new Set(Object.values(ps).map((p) => p.color));
    const usedD = new Set(Object.values(ps).map((p) => p.desk));
    const color = COLORS.find((c) => !usedC.has(c)) ?? COLORS[0];
    const desk = DESKS.find((d) => !usedD.has(d.i))?.i ?? 0;
    ps[id] = {
      id,
      name: String(name || 'Operatore').slice(0, 16),
      color,
      desk,
      mode: 'desk',
      x: DESKS[desk].seat.x,
      z: DESKS[desk].seat.z,
      ry: Math.PI,
      anim: '',
      callId: null,
      money: 0,
      calls: 0,
      codes: 0,
      fails: 0,
      missions: 0,
      fines: 0,
    };
    this.feed(`${ps[id].name} timbra il cartellino.`);
    return true;
  }

  removePlayer(id, quiet = false) {
    const p = this.state.players[id];
    if (!p) return;
    if (!quiet) this.feed(`${p.name} è uscito a prendere un caffè. Per sempre.`);
    if (p.callId) delete this.state.calls[p.callId], this.callObjs.delete(p.callId);
    delete this.state.players[id];
  }

  // ------------------------------------------------------------ giornata
  startDay(dayLength) {
    const s = this.state;
    if (dayLength != null && !Number.isNaN(+dayLength)) s.dayLength = +dayLength;
    s.phase = 'day';
    s.timeLeft = s.dayLength || 0;
    s.elapsed = 0;
    s.winner = null;
    s.day = 1;
    s.money = 0;
    s.quota = quotaFor(s.day);
    s.queue = [];
    s.calls = {};
    this.callObjs.clear();
    s.ai = this.deps.ai?.() || s.ai;
    s.ev = { printer: null, coffee: null, blackout: null, pigeon: null, inspection: null };
    s.boss.visible = false;
    for (const p of Object.values(s.players))
      Object.assign(p, { money: 0, calls: 0, codes: 0, fails: 0, missions: 0, fines: 0, callId: null, mode: 'desk', x: DESKS[p.desk].seat.x, z: DESKS[p.desk].seat.z });
    this.codes.clear();
    this.conns.clear();
    this.nextCall = 3;
    this.nextEvent = rnd(45, 70);
    this.lastCoffee = null;
    this.feed(`Si apre l'ufficio! Chi incassa di più vince.`);
    this.net.broadcast({ t: 'dayStart', day: 1, timed: !!s.dayLength });
    setTimeout(() => {
      this.mail('Gara del mese', `Buongiorno, schiavi. Oggi è GARA: chi porta più soldi diventa Impiegato del Mese e si prende la foto sopra il forno. Gli altri puliscono le teglie. — S.`);
    }, 1500);
  }

  async endDay() {
    const s = this.state;
    if (s.phase !== 'day') return;
    s.phase = 'eval';
    for (const p of Object.values(s.players)) if (p.callId) this.net.sendTo(p.id, { t: 'forceHangup' }), (p.callId = null);
    s.calls = {};
    s.queue = [];
    s.boss.visible = false;
    const players = Object.values(s.players)
      .map(({ id, name, money, calls, codes, fails, missions, fines, color }) => ({ id, name, money, calls, codes, fails, missions, fines, color }))
      .sort((a, b) => b.money - a.money);
    s.winner = players[0]?.money > 0 ? players[0].id : null;
    const stats = {
      gara: true,
      minutes: Math.round(s.elapsed / 60),
      money: s.money,
      passed: true,
      winner: s.winner,
      tie: players.length > 1 && players[0].money === players[1].money,
      players,
    };
    this.net.broadcast({ t: 'evalStart', stats });
    const text = await this.bossSpeech(stats);
    this.net.broadcast({ t: 'eval', stats, text });
  }

  nextDay() {
    if (this.state.phase !== 'eval') return;
    this.startDay();
  }

  // ------------------------------------------------------------ tick
  tick(dt) {
    const s = this.state;
    if (s.phase === 'day') {
      s.elapsed += dt;
      // la difficoltà cresce col passare del tempo (un "giorno" ogni 4 minuti, massimo 4)
      s.day = Math.min(4, 1 + Math.floor(s.elapsed / 240));
      if (s.dayLength) s.timeLeft = Math.max(0, s.dayLength - s.elapsed);
      this.tickCalls(dt);
      this.tickEvents(dt);
      if (s.dayLength && s.timeLeft <= 0) this.endDay();
    }
    this._acc += dt;
    if (this._acc >= 0.1) {
      this._acc = 0;
      this.net.broadcast({ t: 'state', s });
    }
  }

  tickCalls(dt) {
    const s = this.state;
    for (const c of s.queue) c.t += dt;
    const expired = s.queue.filter((c) => c.t > RING_TIMEOUT);
    if (expired.length) {
      s.queue = s.queue.filter((c) => c.t <= RING_TIMEOUT);
      for (const c of expired) this.feed(`Chiamata persa da ${c.num}. Il capo ha sentito.`, 'bad');
    }
    const nPlayers = Math.max(1, Object.keys(s.players).length);
    const maxQueue = Math.min(4, nPlayers + 1);
    this.nextCall -= dt;
    if (this.nextCall <= 0 && (!s.dayLength || s.timeLeft > 20)) {
      if (s.queue.length < maxQueue) {
        const char = pickCharacter(s.day);
        s.queue.push({ id: this.uid(), charId: char.id, t: 0, num: char.id === 'piccione' ? 'Sconosciuto (piazza)' : phoneNum() });
        this.net.broadcast({ t: 'ring' });
      }
      const speed = 1 + (s.day - 1) * 0.18 + (nPlayers - 1) * 0.25;
      this.nextCall = rnd(7, 15) / speed;
    }
  }

  // ------------------------------------------------------------ eventi caotici
  tickEvents(dt) {
    const s = this.state;
    const ev = s.ev;
    this.nextEvent -= dt;
    if (this.nextEvent <= 0 && (!s.dayLength || s.timeLeft > 30)) {
      this.startRandomEvent();
      this.nextEvent = rnd(35, 60) / (1 + (s.day - 1) * 0.2);
    }
    // ispezione: il capo cammina lungo il percorso
    const ins = ev.inspection;
    if (ins) {
      ins.t += dt;
      if (ins.phase === 'warn' && ins.t > 8) {
        ins.phase = 'walk';
        ins.t = 0;
        s.boss.visible = true;
        this.net.broadcast({ t: 'bossOut' });
      } else if (ins.phase === 'walk') {
        const speed = 1.5;
        let remaining = speed * dt;
        while (remaining > 0 && ins.seg < BOSS_PATH.length - 1) {
          const a = s.boss;
          const b = BOSS_PATH[ins.seg + 1];
          const d = Math.hypot(b.x - a.x, b.z - a.z);
          if (d <= remaining) {
            a.x = b.x;
            a.z = b.z;
            remaining -= d;
            ins.seg++;
          } else {
            a.x += ((b.x - a.x) / d) * remaining;
            a.z += ((b.z - a.z) / d) * remaining;
            a.ry = Math.atan2(b.x - a.x, b.z - a.z);
            remaining = 0;
          }
        }
        s.boss.anim = 'walk';
        // chi è in piedi vicino al capo prende la multa
        for (const p of Object.values(s.players)) {
          if (p.mode === 'walk' && !ins.fined.includes(p.id) && dist(p, s.boss) < 3.2 && !this.isFixing(p)) {
            ins.fined.push(p.id);
            p.fines += 80;
            p.money = Math.max(0, p.money - 80);
            s.money = Math.max(0, s.money - 80);
            this.feed(`${p.name} beccato in piedi dal capo: multa di €80!`, 'bad');
            this.net.broadcast({ t: 'fine', id: p.id, name: p.name, amount: 80, line: pick(BOSS_LINES.caught) });
          }
        }
        if (ins.seg >= BOSS_PATH.length - 1) {
          const workers = Object.values(s.players).filter((p) => p.callId);
          for (const p of workers) {
            p.money += 40;
            s.money += 40;
          }
          if (workers.length) this.feed(`Il capo ha visto ${workers.map((p) => p.name).join(', ')} al telefono: +€40 a testa.`, 'good');
          this.net.broadcast({ t: 'bossIn', praise: workers.length ? pick(BOSS_LINES.praise) : '' });
          ev.inspection = null;
          s.boss.visible = false;
          s.boss.anim = '';
        }
      }
    }
    if (ev.pigeon) {
      const pg = ev.pigeon;
      pg.t += dt;
      pg.x += Math.cos(pg.dir) * dt * 1.6;
      pg.z += Math.sin(pg.dir) * dt * 1.6;
      if (Math.abs(pg.x) > 8 || Math.abs(pg.z) > 5.8 || Math.random() < dt * 0.4) pg.dir = Math.atan2(-pg.z + rnd(-2, 2), -pg.x + rnd(-2, 2));
      for (const p of Object.values(s.players)) {
        if (p.mode === 'walk' && dist(p, pg) < 0.9) {
          p.money += 100;
          s.money += 100;
          this.feed(`${p.name} ha acchiappato il piccione! Porta fortuna: +€100.`, 'good');
          this.net.broadcast({ t: 'cash', amount: 100, by: p.name, reason: 'piccione' });
          ev.pigeon = null;
          break;
        }
      }
      if (ev.pigeon && pg.t > 28) {
        this.feed('Il piccione è volato via dalle scale.');
        ev.pigeon = null;
      }
    }
  }

  isFixing(p) {
    const ev = this.state.ev;
    if (ev.printer && dist(p, SPOTS.printer) < 1.6) return true;
    if (ev.blackout && dist(p, SPOTS.fuse) < 1.6) return true;
    if (ev.coffee && dist(p, DESKS[ev.coffee.desk].seat) < 1.6) return true;
    return false;
  }

  startRandomEvent(force) {
    const s = this.state;
    const ev = s.ev;
    const seated = Object.values(s.players).filter((p) => p.mode === 'desk');
    const options = [];
    if (!ev.printer) options.push('printer');
    // il caffè capita solo ogni tanto: almeno 3 minuti tra uno e l'altro, e non sempre
    if (!ev.coffee && seated.length && s.elapsed - (this.lastCoffee ?? -999) > 180 && Math.random() < 0.4) options.push('coffee');
    if (!ev.pigeon) options.push('pigeon');
    if (!ev.inspection && s.day >= 1) options.push('inspection', 'inspection');
    if (!ev.blackout && s.day >= 2) options.push('blackout');
    const type = force || pick(options);
    if (!type) return;
    if (type === 'printer') {
      ev.printer = { hits: 0, need: SPOTS.printer.hits };
      this.feed('La stampante è impazzita! I clienti sentono un rumore infernale.', 'warn');
      this.net.broadcast({ t: 'event', type, text: 'La stampante sputa fogli e urla. I chiamanti si fidano la metà finché qualcuno non la sistema (in fondo a destra, premi E più volte).' });
    } else if (type === 'coffee') {
      const victim = pick(seated);
      this.lastCoffee = s.elapsed;
      ev.coffee = { desk: victim.desk, id: victim.id, hits: 0, need: 4 };
      this.feed(`${victim.name} ha rovesciato il caffè sulla tastiera!`, 'warn');
      this.net.broadcast({ t: 'event', type, target: victim.id, text: `${victim.name} ha rovesciato il caffè: il suo PC fa le bizze finché qualcuno non asciuga la tastiera.` });
    } else if (type === 'pigeon') {
      ev.pigeon = { x: STAIRS.x, z: STAIRS.z - 0.5, dir: -0.6, t: 0 };
      this.feed('Un piccione è entrato dalle scale della pizzeria!', 'warn');
      this.net.broadcast({ t: 'event', type, text: 'Un piccione è entrato in ufficio! Chi lo acchiappa (in piedi, corrigli addosso) prende €100.' });
    } else if (type === 'inspection') {
      ev.inspection = { phase: 'warn', t: 0, seg: 0, fined: [] };
      Object.assign(s.boss, { x: BOSS_PATH[0].x, z: BOSS_PATH[0].z });
      this.mail('ISPEZIONE', pick(BOSS_LINES.inspectWarn) + ' — S.');
      this.net.broadcast({ t: 'event', type, text: 'Il capo sta per uscire dall\'ufficio! Chi è in piedi senza motivo prende la multa. Chi è al telefono prende un bonus.' });
    } else if (type === 'blackout') {
      ev.blackout = { hits: 0, need: 1 };
      this.feed('BLACKOUT! Si è staccata la corrente.', 'bad');
      this.net.broadcast({ t: 'event', type, text: 'Blackout! I PC sono spenti (le telefonate in corso continuano). Qualcuno vada al quadro elettrico in fondo a sinistra.' });
    }
  }

  fix(p, what) {
    const s = this.state;
    const ev = s.ev;
    const near = (spot) => dist(p, spot) < 1.8;
    if (what === 'printer' && ev.printer && near(SPOTS.printer)) {
      ev.printer.hits++;
      if (ev.printer.hits >= ev.printer.need) {
        ev.printer = null;
        this.feed(`${p.name} ha domato la stampante (a calci).`, 'good');
        this.net.broadcast({ t: 'fixed', type: 'printer', by: p.name });
      }
    } else if (what === 'fuse' && ev.blackout && near(SPOTS.fuse)) {
      ev.blackout = null;
      this.feed(`${p.name} ha riattaccato la corrente!`, 'good');
      this.net.broadcast({ t: 'fixed', type: 'blackout', by: p.name });
    } else if (what === 'coffee' && ev.coffee && near(DESKS[ev.coffee.desk].seat)) {
      ev.coffee.hits++;
      if (ev.coffee.hits >= ev.coffee.need) {
        const target = ev.coffee.id;
        ev.coffee = null;
        this.feed(`${p.name} ha asciugato la tastiera. Sa di cappuccino.`, 'good');
        this.net.broadcast({ t: 'fixed', type: 'coffee', by: p.name, target });
      }
    }
  }

  /** Dopo ogni battuta: aggiorna fiducia, rivela il codice o fa riattaccare. */
  afterTurn(from, callId, res, playerText, callerText) {
    const s = this.state;
    const p = s.players[from];
    const c = s.calls[callId];
    if (!c) return;
    c.trust = res.trust;
    c.mood = res.mood;
    if (playerText) this.net.broadcast({ t: 'callLine', callId, who: 'player', by: from, name: p?.name, text: playerText });
    if (callerText) this.net.broadcast({ t: 'callLine', callId, who: 'caller', by: from, charId: c.charId, text: callerText });
    let code = null;
    if (res.event === 'code' && !c.revealed) {
      c.revealed = true;
      for (const [k, v] of this.codes) {
        if (v.callId === callId && !v.revealed) {
          v.revealed = true;
          v.reward = rewardFor(byId(v.charId), c.trust);
          code = k;
          this.feed(`${p?.name} ha strappato un codice a ${byId(v.charId)?.nome}!`, 'good');
        }
      }
    }
    this.net.sendTo(from, { t: 'turn', callId, line: res.line, delta: res.delta, trust: res.trust, mood: res.mood, event: res.event, code });
  }

  // ------------------------------------------------------------ messaggi
  handle(from, msg) {
    const s = this.state;
    const p = s.players[from];
    switch (msg.t) {
      case 'hello': {
        // stesso dispositivo rientrato (o doppio tocco): via il vecchio "clone"
        const key = String(msg.key || '').slice(0, 40);
        if (key) {
          for (const old of Object.values(s.players)) {
            if (old.key === key && old.id !== from) {
              this.removePlayer(old.id, true);
              this.net.kick(old.id);
            }
          }
        }
        const ok = this.addPlayer(from, msg.name);
        if (ok && s.players[from]) s.players[from].key = key;
        if (!ok) {
          this.net.sendTo(from, { t: 'full' });
          setTimeout(() => this.net.kick(from), 300);
        } else this.net.sendTo(from, { t: 'welcome', id: from, room: this.net.room });
        break;
      }
      case 'pos':
        if (!p) return;
        p.x = +msg.x || 0;
        p.z = +msg.z || 0;
        p.ry = +msg.ry || 0;
        p.anim = String(msg.anim || '').slice(0, 12);
        p.y = +msg.y || 0;
        if (msg.mode === 'walk' && p.callId) break; // non ci si alza durante una chiamata
        if (msg.mode === 'desk' || msg.mode === 'walk') p.mode = msg.mode;
        break;
      case 'answer': {
        if (!p || s.phase !== 'day' || p.callId || p.mode !== 'desk') return;
        if (s.ev.blackout) return this.notify(from, { kind: 'bad', title: 'PC spento', text: 'C\'è il blackout: niente nuove chiamate.' });
        const idx = s.queue.findIndex((c) => c.id === msg.callId) >= 0 ? s.queue.findIndex((c) => c.id === msg.callId) : 0;
        const q = s.queue[idx];
        if (!q) return;
        s.queue.splice(idx, 1);
        const char = byId(q.charId) || pickCharacter(s.day);
        const code = makeCode();
        const callId = q.id;
        this.codes.set(code, { reward: 0, revealed: false, used: false, by: from, charId: char.id, callId });
        s.calls[callId] = { by: from, charId: char.id, trust: char.fiducia_iniziale ?? 30, mood: 'neutro', revealed: false };
        const copione = pickCopione();
        const obj = createCall(char, code, copione);
        obj.history.push({ role: 'caller', text: char.frasi_tipiche?.[0] ?? 'Pronto?' });
        this.callObjs.set(callId, obj);
        p.callId = callId;
        p.calls++;
        this.feed(`${p.name} risponde: è ${char.nome}!`);
        this.net.sendTo(from, { t: 'callStart', callId, charId: char.id, code, num: q.num, mode: s.ai.mode, liveModel: s.ai.liveModel, copione });
        break;
      }
      case 'say': {
        // modalità testo: l'host fa rispondere il personaggio (anche per chi non ha nessuna chiave)
        const callId = p?.callId;
        const obj = this.callObjs.get(callId);
        if (!obj || obj.busy || obj.status === 'hungup') return; // dopo il codice si può continuare a parlare
        const text = String(msg.text || '').slice(0, 400).trim();
        if (!text) return;
        obj.busy = true;
        this.deps
          .callerTurn(obj, text, (m) => this.net.sendTo(from, { t: 'callStatus', text: m }), { rumore: !!s.ev.printer })
          .then((turn) => {
            if (this.callObjs.get(callId) !== obj) return;
            const res = applyTurn(obj, text, turn, Math.random, { rumore: !!s.ev.printer });
            this.afterTurn(from, callId, res, text, res.line);
          })
          .catch((e) => this.net.sendTo(from, { t: 'callStatus', text: e.message || String(e), failed: true, retry: text }))
          .finally(() => (obj.busy = false));
        break;
      }
      case 'judge': {
        // modalità voce: il personaggio ha già risposto a voce, l'host calcola la fiducia
        const callId = p?.callId;
        const obj = this.callObjs.get(callId);
        if (!obj || obj.status !== 'active') return;
        const userText = String(msg.userText || '').slice(0, 400);
        const callerText = String(msg.callerText || '').slice(0, 600);
        if (!userText.trim()) return;
        this.deps.judgeTurn(obj, userText, callerText).then((j) => {
          if (this.callObjs.get(callId) !== obj || obj.status !== 'active') return;
          if (s.ev.printer && j.delta > 0) j.delta = Math.ceil(j.delta / 2);
          const res = applyJudgement(obj, userText, callerText, j);
          this.afterTurn(from, callId, res, userText, callerText);
        });
        break;
      }
      case 'liveToken': {
        // l'host genera un pass monouso: la chiave non lascia il suo dispositivo
        this.deps
          .mintToken()
          .then((token) => this.net.sendTo(from, { t: 'liveToken', req: msg.req, token }))
          .catch((e) => this.net.sendTo(from, { t: 'liveToken', req: msg.req, error: e.message || String(e) }));
        break;
      }
      case 'hangup': {
        if (!p?.callId) return;
        const c = s.calls[p.callId];
        const char = byId(c?.charId);
        if (c && !c.revealed && !char?.mai_codice) {
          p.fails++;
          this.feed(`${char?.nome ?? 'Il chiamante'} ha riattaccato in faccia a ${p.name}.`, 'bad');
        }
        delete s.calls[p.callId];
        this.callObjs.delete(p.callId);
        this.net.broadcast({ t: 'callEnded', callId: p.callId, by: from });
        p.callId = null;
        break;
      }
      case 'code': {
        if (!p || s.phase !== 'day') return;
        if (s.ev.blackout) return this.net.sendTo(from, { t: 'codeResult', ok: false, reason: 'Blackout: il PC è spento.' });
        if (s.ev.coffee?.id === from) return this.net.sendTo(from, { t: 'codeResult', ok: false, reason: 'La tastiera è piena di caffè: i tasti si incollano.' });
        const code = String(msg.code || '').replace(/\D/g, '');
        const k = this.codes.get(code);
        if (k && k.revealed && !k.used) {
          k.used = true;
          s.money += k.reward;
          p.money += k.reward;
          p.codes++;
          const char = byId(k.charId);
          const connId = this.uid();
          this.conns.set(connId, { charId: k.charId, by: from, done: new Set() });
          this.feed(`KA-CHING! ${p.name} entra nel PC di ${char?.nome}: +€${k.reward}.`, 'good');
          this.net.sendTo(from, { t: 'codeResult', ok: true, amount: k.reward, connId, charId: k.charId, code });
          this.net.broadcast({ t: 'cash', amount: k.reward, by: p.name, code });
        } else {
          this.net.sendTo(from, { t: 'codeResult', ok: false, reason: k?.used ? 'Codice già usato.' : k && !k.revealed ? 'Questo codice non è ancora stato dettato…' : 'Codice errato o scaduto.' });
        }
        break;
      }
      case 'mission': {
        if (!p) return;
        const conn = this.conns.get(msg.connId);
        const char = byId(conn?.charId);
        const m = char?.dossier?.missioni?.[msg.index | 0];
        if (!conn || !m || conn.done.has(msg.index | 0)) return;
        const norm = (x) => String(x).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
        const ans = norm(msg.answer);
        const ok = ans.length > 0 && m.risposte.some((r) => ans === norm(r) || ans.includes(norm(r)));
        if (ok) {
          conn.done.add(msg.index | 0);
          s.money += m.premio;
          p.money += m.premio;
          p.missions++;
          this.feed(`${p.name} ha completato la missione del capo: +€${m.premio}.`, 'good');
          this.net.broadcast({ t: 'cash', amount: m.premio, by: p.name, reason: 'missione' });
        }
        this.net.sendTo(from, { t: 'missionResult', connId: msg.connId, index: msg.index | 0, ok, premio: ok ? m.premio : 0 });
        break;
      }
      case 'fix':
        if (p && s.phase === 'day') this.fix(p, msg.what);
        break;
      case 'throw': {
        const target = s.players[msg.target];
        if (!p || !target || p.mode !== 'walk' || dist(p, target) > 13) return;
        this.feed(`${p.name} ha centrato ${target.name} con una pallina di carta.`);
        this.net.broadcast({ t: 'paperball', from: from, to: target.id, name: p.name, tname: target.name });
        // il capo è in giro e ti vede: multa
        if (s.boss.visible && dist(p, s.boss) < 9) {
          p.fines += 60;
          p.money = Math.max(0, p.money - 60);
          s.money = Math.max(0, s.money - 60);
          this.feed(`Il capo ha visto ${p.name} tirare palline di carta: multa di €60!`, 'bad');
          this.net.broadcast({ t: 'fine', id: p.id, name: p.name, amount: 60, line: pick(['Palline di carta in orario di lavoro?! MULTA!', 'Qui si lavora, non si gioca a pallavolo! Sessanta euro!', 'Ti ho visto! La carta costa! Multa!']) });
        }
        break;
      }
      case 'chat':
        if (p) this.net.broadcast({ t: 'chat', name: p.name, color: p.color, text: String(msg.text || '').slice(0, 200) });
        break;
      case 'start':
        if (from === this.net.myId && s.phase === 'lobby') this.startDay(msg.dayLength);
        break;
      case 'next':
        if (from === this.net.myId) this.nextDay();
        break;
      case 'endGame':
        if (from === this.net.myId && s.phase === 'day') this.endDay();
        break;
      case 'debugEvent':
        if (from === this.net.myId && s.phase === 'day') this.startRandomEvent(msg.type);
        break;
    }
  }
}
