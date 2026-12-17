// Test da riga di comando: simula chiamate e una giornata con l'LLM finto (nessuna chiave).
// Uso: npm test
import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createCall, applyTurn, parseLLMJson, sanitizeTurn, makeCode, buildSystemPrompt } from '../src/callLogic.js';
import { mockCallerTurn, mockBossSpeech } from '../src/mockLLM.js';

const dir = new URL('../characters/', import.meta.url);
const chars = readdirSync(dir)
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8')));

let ok = 0;
const check = (name, fn) => {
  try {
    fn();
    ok++;
    console.log('  ✓', name);
  } catch (e) {
    console.error('  ✗', name, '\n   ', e.message);
    process.exitCode = 1;
  }
};

console.log(`Personaggi trovati: ${chars.length}`);
const REQUIRED = ['id', 'nome', 'difficolta', 'descrizione_fisica', 'aspetto', 'voce', 'prompt', 'alza_fiducia', 'abbassa_fiducia', 'frasi_tipiche'];
for (const c of chars) {
  check(`${c.id}: schema JSON completo`, () => {
    for (const k of REQUIRED) assert.ok(c[k] !== undefined, `manca "${k}"`);
    assert.ok(c.frasi_tipiche.length >= 3, 'servono almeno 3 frasi tipiche');
    assert.ok(buildSystemPrompt(c, { trust: 50 }).includes(c.nome));
  });
}

const norm = (x) => String(x).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
for (const c of chars) {
  for (const m of c.dossier?.missioni || []) {
    check(`${c.id}: la risposta della missione è nei file`, () => {
      const testo = norm((c.dossier.file || []).map((f) => f.contenuto).join('\n'));
      assert.ok(m.risposte.some((r) => testo.includes(norm(r))), `nessuna di [${m.risposte}] compare nei file`);
    });
  }
}

check('parseLLMJson tollera ```json e chiacchiere', () => {
  const o = parseLLMJson('Ecco:\n```json\n{"risposta":"ciao","delta_fiducia":50,"umore":"ok","ha_dato_codice":false}\n```');
  const t = sanitizeTurn(o);
  assert.equal(t.risposta, 'ciao');
  assert.equal(t.delta, 20, 'delta va limitato a +20');
});

check('sanitizeTurn censura numeri lunghi inventati dall\'LLM', () => {
  assert.ok(!sanitizeTurn({ risposta: 'il codice è 123456' }).risposta.includes('123456'));
});

check('makeCode: 6 cifre', () => assert.match(makeCode(), /^\d{6}$/));

// Simulazioni di chiamata
const nonna = chars.find((c) => c.id === 'nonna-rosetta');
const bramb = chars.find((c) => c.id === 'ing-brambilla');

async function simulate(char, lines) {
  const call = createCall(char, '482917');
  const log = [];
  for (const line of lines) {
    const turn = sanitizeTurn(parseLLMJson(await mockCallerTurn(char, call, line)));
    const r = applyTurn(call, line, turn);
    log.push(`    tu: ${line}\n    ${char.nome} (${r.delta >= 0 ? '+' : ''}${r.delta} → ${r.trust}): ${r.line}`);
    if (r.event) break;
  }
  return { call, log };
}

const gentile = [
  'Buongiorno signora, che profumo di ragù! Come sta il suo nipote Michelino?',
  'Mi dica la ricetta delle polpette, per favore, mia nonna non me l\'ha mai insegnata.',
  'Grazie, lei è gentilissima. Come sta il gatto Pallino?',
  'Signora cara, il suo nipotino mi ha detto che le è arrivato un numerino sul telefono.',
];
{
  const { call, log } = await simulate(nonna, gentile);
  console.log('\n  Chiamata gentile con Nonna Rosetta:\n' + log.join('\n'));
  check('Nonna Rosetta cede il codice se le parli di nipoti e ricette', () => {
    assert.equal(call.status, 'code');
    assert.ok(call.history.at(-1).text.includes('4 8 2'), 'la battuta finale deve contenere il codice dettato');
  });
}
{
  const { call } = await simulate(bramb, ['bro', 'boh fidati', 'tipo subito bro', 'raga tranquillo', 'cioè boh']);
  check('Ing. Brambilla riattacca a chi è vago', () => assert.equal(call.status, 'hungup'));
}
{
  const { call } = await simulate(bramb, Array(20).fill('Ok.'));
  check('Le chiamate finiscono comunque dopo troppi turni', () => assert.equal(call.status, 'hungup'));
}

const boss = JSON.parse(
  await mockBossSpeech({ day: 1, quota: 1000, money: 1200, passed: true, players: [{ name: 'Gino', money: 800, calls: 3, codes: 2, fails: 1 }, { name: 'Pina', money: 400, calls: 1, codes: 1, fails: 0 }] })
);
check('Il capo mock fa un discorso con i nomi', () => assert.ok(boss.discorso.includes('Gino')));
console.log('\n  Capo: ' + boss.discorso);

console.log(`\n${ok} controlli superati${process.exitCode ? ', ALCUNI FALLITI' : ''}.`);
