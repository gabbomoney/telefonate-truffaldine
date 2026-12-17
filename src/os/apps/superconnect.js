// App "SuperConnect Pro": inserisci il codice dettato, entri nel PC (finto) della vittima,
// cerchi nei file le risposte alle missioni del capo.
import { byId } from '../../characters.js';
import { GLYPH } from '../../art/icons.js';
import { sfx } from '../../sfx.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export class SuperConnect {
  constructor(body, ctx) {
    this.body = body;
    this.ctx = ctx; // {net, notify}
    this.conn = null;
    this.renderForm();
  }

  renderForm(prefill = '') {
    this.conn = null;
    this.body.innerHTML = `
      <div class="sc">
        <h3>SuperConnect Pro</h3>
        <p style="margin:0;font-size:14px">Inserisci il <b>codice di assistenza</b> che il cliente ti ha dettato.</p>
        <div class="otp">${[0, 1, 2].map((i) => `<input inputmode="numeric" maxlength="1" data-i="${i}" />`).join('')}<span class="sep">–</span>${[3, 4, 5].map((i) => `<input inputmode="numeric" maxlength="1" data-i="${i}" />`).join('')}</div>
        <button class="btn big green go">Connetti</button>
        <p class="status scstatus"></p>
        <ol class="steps">
          <li>Rispondi al Centralino e conquista il chiamante.</li>
          <li>Quando ti detta il codice, lo trovi anche sul post-it giallo.</li>
          <li>Inseriscilo qui: incassi, e puoi frugare nei suoi file per le missioni del capo.</li>
        </ol>
      </div>`;
    const inputs = [...this.body.querySelectorAll('.otp input')];
    inputs.forEach((inp, i) => {
      inp.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Backspace' && !inp.value && i > 0) inputs[i - 1].focus();
        if (e.key === 'Enter') this.submit();
      });
      inp.addEventListener('input', () => {
        sfx.key();
        const d = inp.value.replace(/\D/g, '');
        if (d.length > 1) {
          // incolla: distribuisce le cifre
          d.split('').slice(0, 6 - i).forEach((ch, k) => (inputs[i + k].value = ch));
          inputs[Math.min(5, i + d.length)].focus();
        } else {
          inp.value = d;
          if (d && i < 5) inputs[i + 1].focus();
        }
      });
    });
    if (prefill) prefill.split('').forEach((ch, k) => (inputs[k].value = ch));
    this.inputs = inputs;
    this.body.querySelector('.go').onclick = () => this.submit();
  }

  fill(code) {
    if (this.conn) this.renderForm(code);
    else code.split('').forEach((ch, k) => this.inputs[k] && (this.inputs[k].value = ch));
  }

  focus() {
    this.inputs?.find((i) => !i.value)?.focus();
  }

  submit() {
    const code = this.inputs.map((i) => i.value).join('');
    const st = this.body.querySelector('.scstatus');
    if (code.length !== 6) {
      st.textContent = 'Il codice ha 6 cifre.';
      return;
    }
    st.className = 'status scstatus';
    st.textContent = 'Connessione in corso…';
    this.ctx.net.toHost({ t: 'code', code });
  }

  onCodeResult(msg) {
    const st = this.body.querySelector('.scstatus');
    if (!msg.ok) {
      if (st) st.textContent = msg.reason;
      sfx.error();
      this.ctx.shake?.();
      return;
    }
    const char = byId(msg.charId);
    this.body.innerHTML = `<div class="sc"><h3>Connessione al PC di ${esc(char?.nome || '???')}</h3>
      <div class="connecting">Bypass dell'antivirus "Nonno Guardiano"…<div class="bar"><i></i></div></div></div>`;
    requestAnimationFrame(() => requestAnimationFrame(() => (this.body.querySelector('.connecting .bar i').style.width = '100%')));
    setTimeout(() => this.renderRemote(msg, char), 1700);
  }

  renderRemote(msg, char) {
    this.conn = { id: msg.connId, char };
    const files = char?.dossier?.file || [];
    const groups = {};
    for (const f of files) {
      const parts = f.percorso.split('/');
      const dir = parts.length > 1 ? parts.slice(0, -1).join('/') : 'Desktop';
      (groups[dir] ??= []).push(f);
    }
    const tree = Object.entries(groups)
      .map(([dir, fs]) => `<div class="dir">${GLYPH.folder}${esc(dir)}</div>` + fs.map((f) => `<div class="row" data-p="${esc(f.percorso)}">${/\.(jpg|png)$/i.test(f.percorso) ? GLYPH.image : GLYPH.file}${esc(f.percorso.split('/').pop())}</div>`).join(''))
      .join('');
    const missions = char?.dossier?.missioni || [];
    this.body.innerHTML = `
      <div class="sc">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
          <h3 style="font-size:18px">PC di ${esc(char?.nome)} <span class="chip" style="background:#7ef0b0">+€${msg.amount}</span></h3>
          <button class="btn small paper newc">Nuova connessione</button>
        </div>
        ${missions.length ? missions.map((m, i) => `<div class="mission" data-i="${i}"><b>Missione del capo</b>${esc(m.domanda)} <span class="hint">(premio €${m.premio})</span><div class="row"><input class="input ans" placeholder="Risposta trovata nei file…"/><button class="btn small red deliver">Consegna</button></div><p class="status mst" style="margin:4px 0 0"></p></div>`).join('') : '<div class="mission done"><b>Niente missioni</b>Qui non c\'è niente di interessante. Solo disegni.</div>'}
        <div class="remote">
          <div class="tree">${tree}</div>
          <div class="viewer"><span class="ph">Apri un file a sinistra per leggerlo.</span></div>
        </div>
      </div>`;
    this.body.querySelector('.newc').onclick = () => this.renderForm();
    this.body.querySelectorAll('.tree .row').forEach((row) => {
      row.onclick = () => {
        this.body.querySelectorAll('.tree .row').forEach((r) => r.classList.toggle('sel', r === row));
        const f = files.find((x) => x.percorso === row.dataset.p);
        this.body.querySelector('.viewer').textContent = f?.contenuto || '';
        sfx.key();
      };
    });
    this.body.querySelectorAll('.mission[data-i]').forEach((el) => {
      const send = () => {
        const v = el.querySelector('.ans').value.trim();
        if (!v) return;
        el.querySelector('.mst').textContent = 'Verifica…';
        this.ctx.net.toHost({ t: 'mission', connId: this.conn.id, index: +el.dataset.i, answer: v });
      };
      el.querySelector('.deliver').onclick = send;
      el.querySelector('.ans').addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') send();
      });
    });
  }

  onMissionResult(msg) {
    if (msg.connId !== this.conn?.id) return;
    const el = this.body.querySelector(`.mission[data-i="${msg.index}"]`);
    if (!el) return;
    if (msg.ok) {
      el.classList.add('done');
      el.querySelector('.row')?.remove();
      el.querySelector('.mst').textContent = `Consegnata! +€${msg.premio}`;
      el.querySelector('.mst').className = 'status ok mst';
    } else {
      el.querySelector('.mst').textContent = 'Il capo dice che è sbagliata. Cerca meglio nei file.';
      sfx.error();
    }
  }
}
