// Gestore finestre di SbraitOS: trascina, ridimensiona, riduci a icona, porta in primo piano.
import { icon, GLYPH } from '../art/icons.js';

const wins = new Map(); // id -> {el, body, task, opts}
let z = 10;
let layer, taskbar;
const listeners = new Set();

export function initWM(windowsLayer, tasksEl) {
  layer = windowsLayer;
  taskbar = tasksEl;
  addEventListener('resize', () => {
    for (const w of wins.values()) clampIntoView(w.el);
    emit();
  });
}

export function onLayout(fn) {
  listeners.add(fn);
}
function emit() {
  for (const f of listeners) f();
}

function clampIntoView(el) {
  const r = layer.getBoundingClientRect();
  if (el.offsetWidth > r.width - 8) el.style.width = Math.max(240, r.width - 8) + 'px';
  if (el.offsetHeight > r.height - 8) el.style.height = Math.max(120, r.height - 8) + 'px';
  const x = Math.min(Math.max(0, el.offsetLeft), Math.max(0, r.width - el.offsetWidth));
  const y = Math.min(Math.max(0, el.offsetTop), Math.max(0, r.height - 50));
  el.style.left = x + 'px';
  el.style.top = y + 'px';
}

export function focusWin(id) {
  const w = wins.get(id);
  if (!w) return;
  w.el.style.zIndex = ++z;
  for (const o of wins.values()) {
    o.el.classList.toggle('focused', o === w);
    o.task.classList.toggle('active', o === w && !o.el.classList.contains('minimized'));
  }
}

/**
 * openWin({id, title, icon, color, x, y, w, h, content(body), closable, minimizable})
 * Se esiste già: la mostra e la porta davanti.
 */
export function openWin(o) {
  if (wins.has(o.id)) {
    const w = wins.get(o.id);
    w.el.classList.remove('minimized');
    focusWin(o.id);
    emit();
    return w;
  }
  const el = document.createElement('div');
  el.className = 'win opening ' + (o.className || '');
  el.style.setProperty('--wc', o.color || 'var(--tomato)');
  const r = layer.getBoundingClientRect();
  const W = Math.min(o.w || 420, r.width - 20);
  const H = Math.min(o.h || 360, r.height - 20);
  el.style.width = W + 'px';
  el.style.height = H + 'px';
  el.style.left = (typeof o.x === 'number' ? (o.x < 0 ? r.width + o.x - W : o.x) : (r.width - W) / 2) + 'px';
  el.style.top = (typeof o.y === 'number' ? (o.y < 0 ? r.height + o.y - H : o.y) : (r.height - H) / 3) + 'px';
  el.innerHTML = `
    <div class="bar">
      <span class="appicon-wrap">${icon(o.icon, 22).replace('<svg', '<svg class="appicon"')}</span>
      <span class="ttl"></span>
      ${o.minimizable !== false ? `<button class="m" title="Riduci">${GLYPH.min}</button>` : ''}
      ${o.closable !== false ? `<button class="x" title="Chiudi">${GLYPH.close}</button>` : ''}
    </div>
    <div class="body"></div>
    <div class="grip"></div>`;
  el.querySelector('.ttl').textContent = o.title;
  layer.appendChild(el);
  setTimeout(() => el.classList.remove('opening'), 250);

  const task = document.createElement('button');
  task.className = 'task';
  task.innerHTML = `${icon(o.icon, 28)}<span></span>`;
  task.querySelector('span').textContent = o.task || o.title;
  task.onclick = () => {
    if (el.classList.contains('minimized') || !el.classList.contains('focused')) {
      el.classList.remove('minimized');
      focusWin(o.id);
    } else if (!document.body.classList.contains('mobile')) minimize(o.id);
    emit();
  };
  taskbar.appendChild(task);

  const w = { el, body: el.querySelector('.body'), task, opts: o };
  wins.set(o.id, w);

  // trascinamento
  const bar = el.querySelector('.bar');
  bar.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button') || document.body.classList.contains('mobile')) return;
    focusWin(o.id);
    const sx = e.clientX - el.offsetLeft;
    const sy = e.clientY - el.offsetTop;
    bar.setPointerCapture(e.pointerId);
    const move = (ev) => {
      el.style.left = ev.clientX - sx + 'px';
      el.style.top = Math.max(0, ev.clientY - sy) + 'px';
      emit();
    };
    const up = () => {
      bar.removeEventListener('pointermove', move);
      clampIntoView(el);
      emit();
    };
    bar.addEventListener('pointermove', move);
    bar.addEventListener('pointerup', up, { once: true });
  });
  // ridimensionamento
  const grip = el.querySelector('.grip');
  grip.addEventListener('pointerdown', (e) => {
    focusWin(o.id);
    const sw = el.offsetWidth, sh = el.offsetHeight, sx = e.clientX, sy = e.clientY;
    grip.setPointerCapture(e.pointerId);
    const move = (ev) => {
      el.style.width = Math.max(o.minW || 260, sw + ev.clientX - sx) + 'px';
      el.style.height = Math.max(o.minH || 160, sh + ev.clientY - sy) + 'px';
      emit();
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', () => grip.removeEventListener('pointermove', move), { once: true });
  });
  el.addEventListener('pointerdown', () => focusWin(o.id), true);
  el.querySelector('.m')?.addEventListener('click', () => minimize(o.id));
  el.querySelector('.x')?.addEventListener('click', () => closeWin(o.id));

  o.content?.(w.body, w);
  focusWin(o.id);
  emit();
  return w;
}

export function minimize(id) {
  const w = wins.get(id);
  if (!w) return;
  w.el.classList.add('minimized');
  w.task.classList.remove('active');
  w.el.classList.remove('focused');
  // porta davanti la finestra visibile più in alto (sul telefono si vede solo quella)
  const next = [...wins.entries()].filter(([, o]) => !o.el.classList.contains('minimized')).sort((a, b) => (+b[1].el.style.zIndex || 0) - (+a[1].el.style.zIndex || 0))[0];
  if (next) focusWin(next[0]);
  emit();
}

export function closeWin(id) {
  const w = wins.get(id);
  if (!w) return;
  w.opts.onClose?.();
  w.el.remove();
  w.task.remove();
  wins.delete(id);
  emit();
}

export function getWin(id) {
  return wins.get(id);
}
export function isFocused(id) {
  return !!wins.get(id)?.el.classList.contains('focused');
}
export function isVisible(id) {
  const w = wins.get(id);
  return !!w && !w.el.classList.contains('minimized');
}
export function setTitle(id, t) {
  const w = wins.get(id);
  if (w) w.el.querySelector('.ttl').textContent = t;
}
export function alertTask(id, on, count) {
  const w = wins.get(id);
  if (!w) return;
  w.task.classList.toggle('alert', !!on);
  let c = w.task.querySelector('.count');
  if (count) {
    if (!c) {
      c = document.createElement('span');
      c.className = 'count';
      w.task.appendChild(c);
    }
    c.textContent = count;
  } else c?.remove();
}
export function shakeWin(id) {
  const w = wins.get(id);
  if (!w) return;
  w.el.classList.remove('shake');
  void w.el.offsetWidth;
  w.el.classList.add('shake');
}
export function closeAll() {
  for (const id of [...wins.keys()]) closeWin(id);
}
