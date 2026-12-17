// Ufficio-scantinato 3D in stile cartoon: ombreggiatura a fasce, contorni d'inchiostro, neon con bloom.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { ROOM, DESKS, SPOTS, STAIRS, dist } from '../layout.js';

const INK = 0x1e1a2b;
const R = 0.32; // raggio del giocatore

// ---------------------------------------------------------------- materiali
const gradient = (() => {
  const d = new Uint8Array([90, 170, 255]);
  const t = new THREE.DataTexture(d, 3, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
})();
const matCache = new Map();
function toon(color, extra = {}) {
  const key = color + JSON.stringify(extra);
  if (!extra.map && matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshToonMaterial({ color, gradientMap: gradient, ...extra });
  if (!extra.map) matCache.set(key, m);
  return m;
}
const inkMat = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });
function outline(mesh, s = 1.06) {
  const o = new THREE.Mesh(mesh.geometry, inkMat);
  o.scale.setScalar(s);
  o.raycast = () => {};
  mesh.add(o);
  return mesh;
}
function mesh(geo, color, { shadow = true, line = 0, extra } = {}) {
  const m = new THREE.Mesh(geo, toon(color, extra));
  m.castShadow = shadow;
  m.receiveShadow = true;
  if (line) outline(m, line);
  return m;
}
const box = (w, h, d, color, opts) => mesh(new THREE.BoxGeometry(w, h, d), color, opts);

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const redraw = (...a) => {
    const g = c.getContext('2d');
    g.clearRect(0, 0, w, h);
    draw(g, ...a);
    tex.needsUpdate = true;
  };
  redraw();
  return { tex, redraw, canvas: c };
}

function label(text, color = '#fff4e0', bg = '#1e1a2b') {
  const { tex } = canvasTex(512, 128, (g) => {
    g.font = '700 54px Rubik, system-ui, sans-serif';
    const w = Math.min(500, g.measureText(text).width + 50);
    g.fillStyle = bg;
    g.beginPath();
    g.roundRect((512 - w) / 2, 24, w, 80, 40);
    g.fill();
    g.lineWidth = 6;
    g.strokeStyle = color;
    g.stroke();
    g.fillStyle = color;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 256, 66);
  });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(1.6, 0.4, 1);
  s.renderOrder = 20;
  return s;
}

// ---------------------------------------------------------------- personaggi
function faceTexture() {
  const make = (blink, talk) =>
    canvasTex(128, 128, (g) => {
      g.fillStyle = '#1e1a2b';
      for (const x of [42, 86]) {
        if (blink) g.fillRect(x - 11, 52, 22, 5);
        else {
          g.fillStyle = '#ffffff';
          g.beginPath();
          g.ellipse(x, 54, 12, 14, 0, 0, Math.PI * 2);
          g.fill();
          g.lineWidth = 4;
          g.strokeStyle = '#1e1a2b';
          g.stroke();
          g.fillStyle = '#1e1a2b';
          g.beginPath();
          g.arc(x + 1, 57, 6, 0, Math.PI * 2);
          g.fill();
        }
      }
      g.lineWidth = 5;
      g.strokeStyle = '#1e1a2b';
      g.lineCap = 'round';
      g.beginPath();
      if (talk) {
        g.fillStyle = '#5a1f2b';
        g.ellipse(64, 92, 12, 9, 0, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      } else {
        g.moveTo(50, 90);
        g.quadraticCurveTo(64, 100, 78, 90);
        g.stroke();
      }
    }).tex;
  return { open: make(false, false), blink: make(true, false), talk: make(false, true) };
}
const FACES = faceTexture();
const SKINS = ['#f1c7a1', '#e0ac85', '#c98b62', '#f5d5bd', '#8d5a3c'];
const HAIRS = ['#3b2a20', '#1f1a24', '#c77d3a', '#7a4b3a', '#e9e6f2', '#5a3d6e'];

function hashStr(s) {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

const rbox = (w, h, d, color, r = 0.08, opts = { line: 1.05 }) => mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2)), color, opts);
const PANTS = ['#2c2640', '#3b4a6b', '#4a3a2e', '#26323a', '#5b4b7a'];
const SHOES = ['#1e1a2b', '#6b3b26', '#f4efe6', '#3a2a24'];

function makeAvatar({ color, name, seed = 'x', boss = false }) {
  const h = hashStr(seed);
  const skin = boss ? '#e39a7a' : SKINS[h % SKINS.length];
  const hair = boss ? '#2a2430' : HAIRS[(h >> 3) % HAIRS.length];
  const shirt = boss ? '#3a3f4a' : color;
  const pants = boss ? '#2a2e36' : PANTS[(h >> 6) % PANTS.length];
  const shoe = SHOES[(h >> 9) % SHOES.length];
  const W = boss ? 1.25 : 1; // il capo è più largo
  const g = new THREE.Group();
  const rig = new THREE.Group();
  g.add(rig);
  // bacino e busto (forme arrotondate, spalle larghe: non più "pupazzo di neve")
  const hips = rbox(0.56 * W, 0.22, 0.34 * W, pants, 0.08);
  hips.position.y = 0.6;
  const body = rbox(0.62 * W, 0.6, 0.36 * W, shirt, 0.12);
  body.position.y = 0.98;
  // colletto bianco e badge del call center
  const collar = rbox(0.34, 0.08, 0.3 * W, '#fff4e0', 0.03, {});
  collar.position.y = 1.28;
  rig.add(hips, body, collar);
  if (!boss) {
    const badge = rbox(0.12, 0.15, 0.03, '#fff4e0', 0.02, { line: 1.15 });
    badge.position.set(0.15, 1.04, 0.19);
    const strap = box(0.03, 0.26, 0.02, '#e8412c', {});
    strap.position.set(0.1, 1.17, 0.185);
    strap.rotation.z = 0.35;
    rig.add(badge, strap);
  }
  // gambe con scarpe
  const mkLeg = (x) => {
    const hip = new THREE.Group();
    hip.position.set(x * W, 0.56, 0);
    const leg = rbox(0.21, 0.46, 0.23, pants, 0.08);
    leg.position.y = -0.22;
    const foot = rbox(0.23, 0.12, 0.34, shoe, 0.05);
    foot.position.set(0, -0.48, 0.05);
    hip.add(leg, foot);
    return hip;
  };
  const hipL = mkLeg(-0.14);
  const hipR = mkLeg(0.14);
  // braccia: manica + avambraccio color pelle + mano
  const mkArm = (x) => {
    const sh = new THREE.Group();
    sh.position.set(x * (0.4 * W), 1.2, 0);
    const sleeve = rbox(0.18, 0.3, 0.2, shirt, 0.07);
    sleeve.position.y = -0.12;
    const fore = rbox(0.14, 0.24, 0.15, skin, 0.06);
    fore.position.y = -0.36;
    const hand = mesh(new THREE.SphereGeometry(0.085, 12, 10), skin, { line: 1.08 });
    hand.position.y = -0.52;
    sh.add(sleeve, fore, hand);
    sh.userData.hand = hand;
    return sh;
  };
  const shL = mkArm(-1);
  const shR = mkArm(1);
  // collo e testa arrotondata
  const neck = mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.14, 10), skin);
  neck.position.y = 1.34;
  rig.add(neck);
  const headY = 1.6;
  const head = new THREE.Group();
  head.position.y = headY;
  const HS = boss ? 0.56 : 0.5;
  const skull = rbox(HS, HS, HS * 0.92, skin, 0.17);
  // orecchie
  for (const sx of [-1, 1]) {
    const ear = mesh(new THREE.SphereGeometry(0.06, 8, 6), skin, { line: 1.1 });
    ear.scale.set(0.6, 1, 1);
    ear.position.set(sx * HS * 0.5, -0.02, 0);
    head.add(ear);
  }
  const faceMat = new THREE.MeshBasicMaterial({ map: FACES.open, transparent: true, depthWrite: false });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(HS * 0.86, HS * 0.86), faceMat);
  face.position.set(0, -0.03, (HS * 0.92) / 2 + 0.006);
  face.renderOrder = 2;
  head.add(skull, face);
  // capigliatura (varia per giocatore)
  const style = boss ? 0 : (h >> 12) % 5;
  const cap = rbox(HS + 0.05, 0.16, HS * 0.92 + 0.05, hair, 0.07);
  cap.position.y = HS / 2 - 0.02;
  head.add(cap);
  const back = rbox(HS + 0.05, style === 2 ? 0.62 : 0.32, 0.12, hair, 0.05);
  back.position.set(0, style === 2 ? -0.12 : 0.06, -HS * 0.46);
  head.add(back);
  if (style === 1) {
    const quiff = rbox(0.32, 0.14, 0.22, hair, 0.06);
    quiff.position.set(0, HS / 2 + 0.08, 0.1);
    quiff.rotation.x = -0.3;
    head.add(quiff);
  } else if (style === 2) {
    for (const sx of [-1, 1]) {
      const side = rbox(0.08, 0.4, HS * 0.7, hair, 0.04);
      side.position.set(sx * (HS / 2 + 0.03), 0.02, -0.06);
      head.add(side);
    }
  } else if (style === 3) {
    const bun = mesh(new THREE.SphereGeometry(0.13, 12, 10), hair, { line: 1.08 });
    bun.position.set(0, HS / 2 + 0.1, -0.12);
    head.add(bun);
  } else if (style === 4) {
    for (let i = 0; i < 7; i++) {
      const c = mesh(new THREE.SphereGeometry(0.1, 10, 8), hair, { line: 1.08 });
      c.position.set(-0.2 + (i % 4) * 0.13, HS / 2 + 0.04 + (i > 3 ? 0.06 : 0), i > 3 ? -0.08 : 0.1);
      head.add(c);
    }
  }
  if (!boss) {
    // cuffie da call center
    const band = mesh(new THREE.TorusGeometry(HS / 2 + 0.06, 0.025, 6, 20, Math.PI), '#2a2430');
    band.position.y = 0.02;
    const cupGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.07, 14);
    const cupL = mesh(cupGeo, '#2a2430', { line: 1.12 });
    const cupR = mesh(cupGeo, '#2a2430', { line: 1.12 });
    cupL.rotation.z = cupR.rotation.z = Math.PI / 2;
    cupL.position.set(-(HS / 2 + 0.04), 0, 0);
    cupR.position.set(HS / 2 + 0.04, 0, 0);
    const boom = mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.3, 6), '#2a2430');
    boom.rotation.x = Math.PI / 2;
    boom.rotation.z = 0.5;
    boom.position.set(-0.24, -0.13, 0.17);
    const micTip = mesh(new THREE.SphereGeometry(0.035, 8, 6), color);
    micTip.position.set(-0.17, -0.19, 0.31);
    head.add(band, cupL, cupR, boom, micTip);
  } else {
    // baffoni, cravatta rossa, pancia e trancio di pizza
    const stache = mesh(new THREE.CapsuleGeometry(0.05, 0.3, 4, 8), '#2a2430');
    stache.rotation.z = Math.PI / 2;
    stache.position.set(0, -0.1, HS * 0.46 + 0.03);
    head.add(stache);
    const belly = mesh(new THREE.SphereGeometry(0.36, 16, 12), shirt, { line: 1.06 });
    belly.scale.set(1.1, 0.9, 0.8);
    belly.position.set(0, 0.9, 0.12);
    const tie = box(0.1, 0.42, 0.04, '#e8412c');
    tie.position.set(0, 1.04, 0.42);
    tie.rotation.x = -0.3;
    rig.add(belly, tie);
    const slice = mesh(new THREE.ConeGeometry(0.2, 0.04, 3), '#f2b33d', { line: 1.1 });
    slice.rotation.x = Math.PI / 2;
    slice.position.set(0, -0.58, 0.08);
    shR.add(slice);
  }
  rig.add(hipL, hipR, shL, shR, head);
  const tag = label(name, boss ? '#ffd166' : color);
  tag.position.y = boss ? 2.4 : 2.2;
  g.add(tag);
  g.userData = { rig, body, head, headY, hipL, hipR, shL, shR, face, faceMat, tag, blinkT: Math.random() * 3, phase: Math.random() * 6 };
  return g;
}

function poseAvatar(a, { seated, moving, typing, talking, t, dt }) {
  const u = a.userData;
  const sw = moving ? Math.sin(t * 11 + u.phase) : 0;
  u.rig.position.y = seated ? -0.34 : moving ? Math.abs(Math.sin(t * 11 + u.phase)) * 0.06 : 0;
  u.rig.rotation.y = moving ? sw * 0.08 : 0;
  u.rig.rotation.x = moving ? 0.06 : 0;
  u.hipL.rotation.x = seated ? -1.45 : sw * 0.7;
  u.hipR.rotation.x = seated ? -1.45 : -sw * 0.7;
  if (seated) {
    const ty = typing ? Math.sin(t * 18 + u.phase) * 0.08 : 0;
    u.shL.rotation.x = -1.1 + ty;
    u.shR.rotation.x = -1.1 - ty;
    u.shL.rotation.z = 0.25;
    u.shR.rotation.z = -0.25;
  } else {
    u.shL.rotation.x = -sw * 0.7;
    u.shR.rotation.x = sw * 0.7;
    u.shL.rotation.z = 0.08;
    u.shR.rotation.z = -0.08;
  }
  u.head.rotation.z = talking ? Math.sin(t * 6 + u.phase) * 0.08 : 0;
  u.head.position.y = u.headY + (talking ? Math.abs(Math.sin(t * 9)) * 0.02 : 0);
  u.head.rotation.x = moving ? Math.sin(t * 22 + u.phase) * 0.03 : 0;
  u.blinkT -= dt;
  let map = FACES.open;
  if (u.blinkT < 0) {
    map = FACES.blink;
    if (u.blinkT < -0.12) u.blinkT = 2 + Math.random() * 3;
  } else if (talking && Math.sin(t * 14 + u.phase) > 0.2) map = FACES.talk;
  if (u.faceMat.map !== map) u.faceMat.map = map;
}

// ---------------------------------------------------------------- scena
export function createOffice(container, opts = {}) {
  const mobile = !!opts.mobile;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.3 : 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#140f22');

  const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 80);
  camera.position.set(0, 9, 9);
  const camSec = new THREE.PerspectiveCamera(64, 16 / 10, 0.1, 60);
  camSec.position.set(-8.2, 3.7, 6.1);
  camSec.lookAt(0.8, 0.6, -1.2);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.38, 0.45, 0.95);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // ------------------------------------------------ luci
  const hemi = new THREE.HemisphereLight('#c9d4ff', '#3a2a24', 1.1);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff1dc', 1.6);
  sun.position.set(-4, 12, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 9, bottom: -9, near: 1, far: 30 });
  sun.shadow.bias = -0.0008;
  scene.add(sun);
  const neonLights = [];
  for (const [x, z, c] of [[-4, -0.3, '#cfe8ff'], [4, -0.3, '#e6dcff']]) {
    const l = new THREE.PointLight(c, 10, 13, 1.4);
    l.position.set(x, 3.7, z);
    scene.add(l);
    neonLights.push(l);
    const tube = new THREE.Mesh(new THREE.BoxGeometry(3, 0.09, 0.14), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(1.15) }));
    tube.position.set(x, 4.0, z);
    scene.add(tube);
    l.userData.tube = tube;
  }
  const warm = new THREE.PointLight('#ff9a3c', 16, 9, 1.6);
  warm.position.set(STAIRS.x + 0.4, 2.6, STAIRS.z - 0.4);
  scene.add(warm);
  const bossLight = new THREE.PointLight('#ffb35c', 6, 5, 2);
  bossLight.position.set(8.2, 2.2, -3.6);
  scene.add(bossLight);
  const emergency = new THREE.PointLight('#ff2a2a', 0, 20, 1.2);
  emergency.position.set(0, 3.6, 0);
  scene.add(emergency);

  // ------------------------------------------------ stanza
  const colliders = [];
  const solid = (x, z, w, d) => colliders.push({ minX: x - w / 2 - R, maxX: x + w / 2 + R, minZ: z - d / 2 - R, maxZ: z + d / 2 + R });

  const floorTex = canvasTex(512, 512, (g) => {
    const n = 8;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        g.fillStyle = (i + j) % 2 ? '#d9c39b' : '#bfa57c';
        g.fillRect(i * 64, j * 64, 64, 64);
      }
    g.globalAlpha = 0.15;
    for (let k = 0; k < 40; k++) {
      g.fillStyle = k % 2 ? '#5a4632' : '#fff';
      g.beginPath();
      g.arc(Math.random() * 512, Math.random() * 512, 2 + Math.random() * 10, 0, 7);
      g.fill();
    }
  }).tex;
  floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
  floorTex.repeat.set(ROOM.w / 4, ROOM.d / 4);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.w, ROOM.d), toon('#ffffff', { map: floorTex }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const wallTex = canvasTex(256, 256, (g) => {
    g.fillStyle = '#4f6b66';
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#2f4a48';
    g.fillRect(0, 168, 256, 88);
    g.fillStyle = '#1e1a2b';
    g.fillRect(0, 164, 256, 6);
    g.globalAlpha = 0.08;
    for (let x = 0; x < 256; x += 16) {
      g.fillStyle = '#000';
      g.fillRect(x, 0, 2, 164);
    }
  }).tex;
  wallTex.wrapS = THREE.RepeatWrapping;
  const wall = (w, x, z, ry) => {
    const t = wallTex.clone();
    t.needsUpdate = true;
    t.repeat.set(w / 3, 1);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, ROOM.h), toon('#ffffff', { map: t }));
    m.position.set(x, ROOM.h / 2, z);
    m.rotation.y = ry;
    m.receiveShadow = true;
    scene.add(m);
    return m;
  };
  wall(ROOM.w, 0, -ROOM.d / 2, 0);
  wall(ROOM.d, -ROOM.w / 2, 0, Math.PI / 2);
  wall(ROOM.d, ROOM.w / 2, 0, -Math.PI / 2);
  // muretto davanti (la camera guarda da qui)
  const front = box(ROOM.w, 0.45, 0.25, '#2f4a48', { line: 1.0 });
  front.position.set(0, 0.22, ROOM.d / 2);
  scene.add(front);
  // tubi a soffitto
  for (const [z, c] of [[-6.2, '#9aa4b5'], [-5.95, '#c26a3c']]) {
    const p = mesh(new THREE.CylinderGeometry(0.08, 0.08, ROOM.w, 10), c);
    p.rotation.z = Math.PI / 2;
    p.position.set(0, 3.85, z);
    scene.add(p);
  }

  // ------------------------------------------------ scrivanie
  const screens = [];
  const screenTex = canvasTex(256, 160, (g, on = true, alert = false) => {
    if (!on) {
      g.fillStyle = '#050308';
      g.fillRect(0, 0, 256, 160);
      return;
    }
    const gr = g.createLinearGradient(0, 0, 0, 160);
    gr.addColorStop(0, '#3a1f5c');
    gr.addColorStop(1, '#e8412c');
    g.fillStyle = gr;
    g.fillRect(0, 0, 256, 160);
    g.fillStyle = '#f6c15a';
    g.beginPath();
    g.arc(180, 60, 30, 0, 7);
    g.fill();
    g.fillStyle = '#fff4e0';
    g.fillRect(20, 30, 90, 70);
    g.fillStyle = '#1e1a2b';
    g.fillRect(20, 30, 90, 12);
    g.fillRect(0, 144, 256, 16);
    if (alert) {
      g.fillStyle = '#e8412c';
      g.fillRect(130, 100, 100, 34);
      g.fillStyle = '#fff';
      g.font = 'bold 20px Rubik, sans-serif';
      g.fillText('SQUILLA', 140, 124);
    }
  });
  const screenOff = canvasTex(8, 8, (g) => {
    g.fillStyle = '#050308';
    g.fillRect(0, 0, 8, 8);
  }).tex;
  const puddles = [];
  for (const d of DESKS) {
    const g = new THREE.Group();
    g.position.set(d.x, 0, d.z);
    const top = box(2.1, 0.08, 1.0, '#b07b4f', { line: 1.02 });
    top.position.y = 0.76;
    g.add(top);
    for (const [lx, lz] of [[-0.98, -0.42], [0.98, -0.42], [-0.98, 0.42], [0.98, 0.42]]) {
      const leg = box(0.07, 0.74, 0.07, '#2c2640');
      leg.position.set(lx, 0.37, lz);
      g.add(leg);
    }
    const panel = box(2.2, 0.62, 0.07, '#3f7d5a', { line: 1.02 });
    panel.position.set(0, 1.08, -0.53);
    g.add(panel);
    const mon = box(0.95, 0.6, 0.07, '#1e1a2b', { line: 1.04 });
    mon.position.set(0, 1.18, -0.22);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.5), new THREE.MeshBasicMaterial({ map: screenTex.tex, color: new THREE.Color(0.78, 0.78, 0.78) }));
    scr.position.set(0, 1.18, -0.18);
    const stand = box(0.08, 0.3, 0.08, '#1e1a2b');
    stand.position.set(0, 0.92, -0.22);
    const kb = box(0.62, 0.03, 0.2, '#e9e2d4', { line: 1.05 });
    kb.position.set(-0.05, 0.815, 0.12);
    const mug = mesh(new THREE.CylinderGeometry(0.06, 0.055, 0.14, 12), ['#e8412c', '#fff4e0', '#3fb8c9', '#f2b33d'][d.i % 4], { line: 1.12 });
    mug.position.set(0.72, 0.87, 0.05);
    const papers = box(0.32, 0.04, 0.24, '#fffdf5');
    papers.position.set(-0.7, 0.82, 0.0);
    papers.rotation.y = 0.3;
    g.add(mon, scr, stand, kb, mug, papers);
    // sedia
    const chair = new THREE.Group();
    const seat = box(0.55, 0.08, 0.55, '#2c2640', { line: 1.04 });
    seat.position.y = 0.5;
    const back = box(0.55, 0.6, 0.08, '#2c2640', { line: 1.04 });
    back.position.set(0, 0.85, 0.27);
    const post = mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.4, 8), '#555');
    post.position.y = 0.26;
    const base = mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.05, 5), '#1e1a2b');
    base.position.y = 0.05;
    chair.add(seat, back, post, base);
    chair.position.set(0, 0, 1.05);
    g.add(chair);
    // pozza di caffè (evento)
    const puddle = new THREE.Mesh(new THREE.CircleGeometry(0.5, 20), new THREE.MeshBasicMaterial({ color: '#5c361a', transparent: true, opacity: 0.9 }));
    puddle.rotation.x = -Math.PI / 2;
    puddle.position.set(0.3, 0.805, 0.1);
    puddle.scale.set(1, 0.7, 1);
    puddle.visible = false;
    g.add(puddle);
    puddles.push(puddle);
    scene.add(g);
    solid(d.x, d.z - 0.05, 2.2, 1.1);
    screens.push(scr);
  }

  // ------------------------------------------------ arredi ed eventi
  // stampante
  const printer = new THREE.Group();
  const cab = box(1.1, 0.8, 0.8, '#9aa4b5', { line: 1.03 });
  cab.position.y = 0.4;
  const pr = box(0.9, 0.45, 0.65, '#e9e2d4', { line: 1.04 });
  pr.position.y = 1.03;
  const tray = box(0.6, 0.04, 0.35, '#c8c0b0');
  tray.position.set(0, 1.27, 0.2);
  const prLed = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), new THREE.MeshBasicMaterial({ color: '#3fe0d0' }));
  prLed.position.set(0.32, 1.1, 0.33);
  printer.add(cab, pr, tray, prLed);
  printer.position.set(SPOTS.printer.x + 0.9, 0, SPOTS.printer.z);
  printer.rotation.y = -Math.PI / 2;
  scene.add(printer);
  solid(SPOTS.printer.x + 0.9, SPOTS.printer.z, 0.9, 1.2);
  const papersFly = [];
  for (let i = 0; i < 14; i++) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.3), new THREE.MeshBasicMaterial({ color: '#fffdf5', side: THREE.DoubleSide }));
    p.visible = false;
    p.userData = { v: new THREE.Vector3(), t: Math.random() * 2 };
    scene.add(p);
    papersFly.push(p);
  }
  // macchina del caffè
  const cm = box(0.6, 1.4, 0.55, '#c0392b', { line: 1.03 });
  cm.position.set(SPOTS.coffee.x + 0.9, 0.7, SPOTS.coffee.z);
  const cmWin = box(0.35, 0.3, 0.02, '#1e1a2b');
  cmWin.position.set(SPOTS.coffee.x + 0.58, 0.95, SPOTS.coffee.z);
  cmWin.rotation.y = Math.PI / 2;
  scene.add(cm, cmWin);
  solid(SPOTS.coffee.x + 0.9, SPOTS.coffee.z, 0.6, 0.6);
  // boccione d'acqua
  const cooler = new THREE.Group();
  const cb = box(0.45, 0.9, 0.45, '#e9e2d4', { line: 1.04 });
  cb.position.y = 0.45;
  const bottle = mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.5, 14), '#7fd1ff', { extra: { transparent: true, opacity: 0.8 } });
  bottle.position.y = 1.15;
  cooler.add(cb, bottle);
  cooler.position.set(-8.3, 0, 1.2);
  scene.add(cooler);
  solid(-8.3, 1.2, 0.5, 0.5);
  // quadro elettrico
  const fuse = box(0.7, 0.9, 0.18, '#6c7a89', { line: 1.04 });
  fuse.position.set(-ROOM.w / 2 + 0.1, 1.5, SPOTS.fuse.z);
  const lever = box(0.08, 0.3, 0.08, '#e8412c');
  lever.position.set(-ROOM.w / 2 + 0.24, 1.5, SPOTS.fuse.z);
  const hazard = canvasTex(64, 64, (g) => {
    g.fillStyle = '#f2b33d';
    g.beginPath();
    g.moveTo(32, 4);
    g.lineTo(60, 58);
    g.lineTo(4, 58);
    g.closePath();
    g.fill();
    g.fillStyle = '#1e1a2b';
    g.font = 'bold 40px sans-serif';
    g.fillText('!', 26, 52);
  }).tex;
  const hz = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.3), new THREE.MeshBasicMaterial({ map: hazard, transparent: true }));
  hz.position.set(-ROOM.w / 2 + 0.2, 2.15, SPOTS.fuse.z);
  hz.rotation.y = Math.PI / 2;
  scene.add(fuse, lever, hz);
  // piante
  for (const [x, z] of [[-8.2, -5.8], [8.2, 5.9], [-2.4, 5.9]]) {
    const pot = mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.45, 10), '#c26a3c', { line: 1.06 });
    pot.position.set(x, 0.22, z);
    const leaves = mesh(new THREE.IcosahedronGeometry(0.48, 0), '#4caf6e', { line: 1.05 });
    leaves.position.set(x, 0.85, z);
    scene.add(pot, leaves);
    solid(x, z, 0.5, 0.5);
  }
  // porta del capo
  const doorFrame = box(0.2, 2.9, 1.7, '#1e1a2b');
  doorFrame.position.set(ROOM.w / 2 - 0.05, 1.45, -3.6);
  const door = box(0.12, 2.6, 1.4, '#7a4a2e', { line: 1.02 });
  door.position.set(ROOM.w / 2 - 0.1, 1.3, -3.6);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffcf8a').multiplyScalar(1.05) }));
  glass.position.set(ROOM.w / 2 - 0.17, 1.8, -3.6);
  glass.rotation.y = -Math.PI / 2;
  const bossSign = label('COMM. SBRAITONI', '#ffd166');
  bossSign.position.set(ROOM.w / 2 - 0.3, 3.15, -3.6);
  bossSign.scale.set(2, 0.5, 1);
  scene.add(doorFrame, door, glass, bossSign);
  // scale e insegna al neon
  for (let i = 0; i < 6; i++) {
    const st = box(1.8, 0.22 * (i + 1), 0.42, '#8d7b68', { line: 1.01 });
    st.position.set(STAIRS.x, (0.22 * (i + 1)) / 2, ROOM.d / 2 - 0.25 - i * 0.42);
    st.rotation.y = 0;
    scene.add(st);
  }
  solid(STAIRS.x, ROOM.d / 2 - 1.2, 1.9, 2.6);
  const neon = canvasTex(512, 160, (g) => {
    g.font = '400 92px "Bowlby One", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.shadowColor = '#ff4fa3';
    g.shadowBlur = 24;
    g.fillStyle = '#ff7cc0';
    g.fillText('PIZZA ↑', 256, 84);
  });
  const neonSign = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.75), new THREE.MeshBasicMaterial({ map: neon.tex, transparent: true, toneMapped: false, color: new THREE.Color(1.5, 1.5, 1.5) }));
  neonSign.position.set(-ROOM.w / 2 + 0.12, 3.1, STAIRS.z - 0.4);
  neonSign.rotation.y = Math.PI / 2;
  scene.add(neonSign);
  document.fonts?.ready.then(() => neon.redraw());

  // lavagna
  const board = canvasTex(1024, 640, (g, st = { rows: [] }) => {
    g.fillStyle = '#fbfaf5';
    g.fillRect(0, 0, 1024, 640);
    g.strokeStyle = '#9aa4b5';
    g.lineWidth = 24;
    g.strokeRect(0, 0, 1024, 640);
    g.fillStyle = '#e8412c';
    g.font = '700 92px Caveat, cursive';
    g.fillText('Classifica', 50, 110);
    g.font = '700 74px Caveat, cursive';
    (st.rows || []).slice(0, 5).forEach((r, i) => {
      g.fillStyle = r.color || '#2b3a67';
      g.fillRect(50, 150 + i * 92, 26, 60);
      g.fillStyle = '#2b3a67';
      g.fillText(`${i + 1}. ${r.name}`, 96, 205 + i * 92);
      g.textAlign = 'right';
      g.fillText(`€${r.money}`, 970, 205 + i * 92);
      g.textAlign = 'left';
    });
    if (!st.rows?.length) {
      g.fillStyle = '#7a6f86';
      g.fillText('Chi incassa di più vince', 50, 260);
    }
  });
  const boardMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.25), new THREE.MeshLambertMaterial({ map: board.tex }));
  boardMesh.position.set(0, 2.4, -ROOM.d / 2 + 0.03);
  scene.add(boardMesh);
  document.fonts?.ready.then(() => board.redraw(lastBoard));
  let lastBoard = { key: "", rows: [] };

  // poster
  const poster = (lines, bg, fg, x, z, ry, w = 1.2, h = 1.6) => {
    const t = canvasTex(300, 400, (g) => {
      g.fillStyle = bg;
      g.fillRect(0, 0, 300, 400);
      g.strokeStyle = '#1e1a2b';
      g.lineWidth = 14;
      g.strokeRect(0, 0, 300, 400);
      g.fillStyle = fg;
      g.textAlign = 'center';
      lines.forEach(([txt, size, y, font = 'Bowlby One']) => {
        g.font = `400 ${size}px "${font}", sans-serif`;
        g.fillText(txt, 150, y);
      });
    });
    document.fonts?.ready.then(() => t.redraw());
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: t.tex }));
    m.position.set(x, 2.3, z);
    m.rotation.y = ry;
    scene.add(m);
  };
  poster([['DIPENDENTE', 38, 70], ['DEL MESE', 38, 115], ['?', 170, 300], ['(nessuno)', 36, 370, 'Caveat']], '#f2b33d', '#1e1a2b', -5.2, -ROOM.d / 2 + 0.03, 0);
  poster([['SORRIDI', 46, 90], ['IL CLIENTE', 34, 160], ['TI SENTE', 34, 205], ['— La Direzione', 34, 330, 'Caveat']], '#3fb8c9', '#1e1a2b', 4.6, -ROOM.d / 2 + 0.03, 0);
  poster([['MENU', 52, 80], ['Margherita 6€', 30, 160, 'Caveat'], ['Diavola 7€', 30, 210, 'Caveat'], ['Sbraitona 19€', 30, 260, 'Caveat'], ['(solo capo)', 26, 300, 'Caveat']], '#fff4e0', '#e8412c', -ROOM.w / 2 + 0.03, 3.2, Math.PI / 2);

  // orologio
  const clock = canvasTex(256, 256, (g, txt = '09:00') => {
    g.fillStyle = '#fff4e0';
    g.beginPath();
    g.arc(128, 128, 118, 0, 7);
    g.fill();
    g.lineWidth = 14;
    g.strokeStyle = '#1e1a2b';
    g.stroke();
    g.fillStyle = '#1e1a2b';
    g.font = '800 64px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(txt, 128, 132);
  });
  const clockMesh = new THREE.Mesh(new THREE.CircleGeometry(0.45, 24), new THREE.MeshLambertMaterial({ map: clock.tex }));
  clockMesh.position.set(2.6, 3.3, -ROOM.d / 2 + 0.03);
  scene.add(clockMesh);

  // ventilatore
  const fan = new THREE.Group();
  const hub = mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.15, 10), '#2c2640');
  fan.add(hub);
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group();
    arm.rotation.y = (i * Math.PI) / 2;
    const blade = box(1.2, 0.03, 0.26, '#8d7b68', { line: 1.03 });
    blade.position.x = 0.65;
    arm.add(blade);
    fan.add(arm);
  }
  fan.position.set(0, 3.7, 0.6);
  scene.add(fan);
  // il ventilatore è appeso a una trave (prima galleggiava nel vuoto)
  const rod = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.7, 8), '#2c2640');
  rod.position.set(0, 4.05, 0.6);
  const beam = box(ROOM.w, 0.22, 0.32, '#5a4636', { line: 1.0 });
  beam.position.set(0, ROOM.h - 0.12, 0.6);
  const lampShade = mesh(new THREE.CylinderGeometry(0.12, 0.22, 0.16, 14, 1, true), '#2c2640');
  lampShade.position.set(0, 3.57, 0.6);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshBasicMaterial({ color: '#fff1c2' }));
  bulb.position.set(0, 3.5, 0.6);
  scene.add(rod, beam, lampShade, bulb);
  // soffitto: visibile solo quando sei in piedi (dall'alto coprirebbe la vista dell'ufficio)
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.w, ROOM.d), toon('#3a2f3f'));
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, ROOM.h, 0);
  ceiling.visible = false;
  scene.add(ceiling);

  // piccione
  const pigeon = new THREE.Group();
  const pb = mesh(new THREE.SphereGeometry(0.22, 12, 10), '#9aa4b5', { line: 1.08 });
  pb.scale.set(1, 0.85, 1.3);
  const ph = mesh(new THREE.SphereGeometry(0.12, 10, 8), '#8d97a8', { line: 1.1 });
  ph.position.set(0, 0.2, 0.22);
  const beak = mesh(new THREE.ConeGeometry(0.04, 0.12, 6), '#f2b33d');
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, 0.18, 0.36);
  const wingGeo = new THREE.PlaneGeometry(0.35, 0.22);
  const wingL = new THREE.Mesh(wingGeo, toon('#7d8798', { side: THREE.DoubleSide }));
  const wingR = new THREE.Mesh(wingGeo, toon('#7d8798', { side: THREE.DoubleSide }));
  wingL.position.set(-0.2, 0.05, 0);
  wingR.position.set(0.2, 0.05, 0);
  pigeon.add(pb, ph, beak, wingL, wingR);
  pigeon.visible = false;
  scene.add(pigeon);

  // pallina di carta (sabotaggio)
  const ball = mesh(new THREE.IcosahedronGeometry(0.22, 0), '#fffdf5', { line: 1.1 });
  ball.visible = false;
  scene.add(ball);
  let ballAnim = null;

  // il capo
  const boss = makeAvatar({ color: '#ffd166', name: 'IL CAPO', seed: 'boss', boss: true });
  boss.visible = false;
  scene.add(boss);

  // ------------------------------------------------ giocatori
  const avatars = new Map();
  let myId = null;
  const me = { x: 0, z: 3, y: 0, vy: 0, ry: Math.PI, moving: false, mode: 'desk' };
  const keys = new Set();
  let inputEnabled = true;
  const joy = { x: 0, z: 0 };
  let camYaw = Math.PI;
  let lastDrag = 0;
  addEventListener('keydown', (e) => {
    if (e.target.closest?.('input, textarea, select')) return;
    keys.add(e.code);
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());

  function collide(x, z) {
    x = Math.max(-ROOM.w / 2 + 0.2 + R, Math.min(ROOM.w / 2 - 0.2 - R, x));
    z = Math.max(-ROOM.d / 2 + 0.2 + R, Math.min(ROOM.d / 2 - 0.35 - R, z));
    for (const c of colliders) {
      if (x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ) {
        const dx = Math.min(x - c.minX, c.maxX - x);
        const dz = Math.min(z - c.minZ, c.maxZ - z);
        if (dx < dz) x = x - c.minX < c.maxX - x ? c.minX : c.maxX;
        else z = z - c.minZ < c.maxZ - z ? c.minZ : c.maxZ;
      }
    }
    return [x, z];
  }

  let state = null;
  function syncPlayers(s) {
    const ids = new Set(Object.keys(s.players));
    for (const [id, a] of avatars) if (!ids.has(id)) (scene.remove(a), avatars.delete(id));
    for (const p of Object.values(s.players)) {
      let a = avatars.get(p.id);
      if (!a) {
        a = makeAvatar({ color: p.color, name: p.name, seed: p.name + p.id });
        a.position.set(p.x, 0, p.z);
        a.userData.tx = p.x;
        a.userData.tz = p.z;
        a.userData.try = p.ry;
        scene.add(a);
        avatars.set(p.id, a);
      }
      if (p.id !== myId) Object.assign(a.userData, { tx: p.x, tz: p.z, ty: p.y || 0, try: p.ry, mode: p.mode, anim: p.anim });
      a.userData.inCall = !!p.callId;
      a.userData.desk = p.desk;
    }
  }

  // ------------------------------------------------ viste
  let view = 'walk'; // walk | cam | off
  let camRect = null;
  function resize() {
    const w = container.clientWidth || innerWidth;
    const h = container.clientHeight || innerHeight;
    renderer.setSize(w, h);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize);
  resize();

  let last = performance.now();
  let t = 0;
  const camTarget = new THREE.Vector3(0, 0.4, 0);
  // trascinando lo schermo (mouse o dito) si gira la visuale
  // un dito alla volta: il dito del joystick non deve girare la visuale
  let dragX = null, dragId = null;
  renderer.domElement.style.touchAction = 'none';
  renderer.domElement.addEventListener('pointerdown', (e) => {
    if (view !== 'walk' || dragId != null) return;
    dragId = e.pointerId;
    dragX = e.clientX;
  });
  addEventListener('pointermove', (e) => {
    if (e.pointerId !== dragId) return;
    camYaw -= (e.clientX - dragX) * (e.pointerType === 'touch' ? 0.008 : 0.006);
    dragX = e.clientX;
    lastDrag = performance.now();
  });
  const dragEnd = (e) => e.pointerId === dragId && ((dragId = null), (dragX = null));
  addEventListener('pointerup', dragEnd);
  addEventListener('pointercancel', dragEnd);
  function frame() {
    requestAnimationFrame(frame);
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    t += dt;
    if (view === 'off') return;

    // movimento locale
    let mx = 0, mz = 0;
    // salto
    if (me.y > 0 || me.vy) {
      me.vy -= 18 * dt;
      me.y += me.vy * dt;
      if (me.y <= 0) (me.y = 0), (me.vy = 0);
    }
    if (inputEnabled && me.mode === 'walk' && (joy.x || joy.z)) {
      mx = joy.x;
      mz = joy.z;
    } else if (inputEnabled && me.mode === 'walk') {
      if (keys.has('KeyW') || keys.has('ArrowUp')) mz -= 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) mz += 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;
    }
    me.moving = Math.hypot(mx, mz) > 0.15;
    if (me.moving) {
      const len = Math.hypot(mx, mz);
      const analog = Math.min(1, len); // joystick: più lo spingi, più corri
      const run = keys.has('ShiftLeft') || keys.has('ShiftRight') || (joy.x || joy.z ? analog > 0.92 : false);
      const speed = (run ? 6.2 : 3.8 * (joy.x || joy.z ? Math.max(0.45, analog) : 1)) * (me.caffeine > 0 ? 1.35 : 1);
      // movimento relativo alla telecamera (dietro le spalle)
      const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
      const dx = (fx * -mz + -fz * mx) / len, dz = (fz * -mz + fx * mx) / len;
      [me.x, me.z] = collide(me.x + dx * speed * dt, me.z + dz * speed * dt);
      me.ry = Math.atan2(dx, dz);
      if (performance.now() - lastDrag > 1500 && mz < -0.75 * len) camYaw = lerpAngle(camYaw, me.ry, 0.02);
    }
    if (me.caffeine > 0) me.caffeine -= dt;

    for (const [id, a] of avatars) {
      const u = a.userData;
      const mine = id === myId;
      const mode = mine ? me.mode : u.mode;
      let moving = false;
      if (mode === 'desk' && u.desk != null) {
        const seat = DESKS[u.desk].seat;
        a.position.x += (seat.x - a.position.x) * 0.3;
        a.position.z += (seat.z - 0.12 - a.position.z) * 0.3;
        a.rotation.y = lerpAngle(a.rotation.y, Math.PI, 0.3);
      } else if (mine) {
        a.position.x = me.x;
        a.position.z = me.z;
        a.position.y = me.y || 0;
        a.rotation.y = lerpAngle(a.rotation.y, me.ry, 0.25);
        moving = me.moving;
      } else {
        const ox = a.position.x, oz = a.position.z;
        a.position.x += (u.tx - a.position.x) * 0.2;
        a.position.z += (u.tz - a.position.z) * 0.2;
        a.position.y += ((u.ty || 0) - a.position.y) * 0.3;
        a.rotation.y = lerpAngle(a.rotation.y, u.try, 0.2);
        moving = Math.hypot(a.position.x - ox, a.position.z - oz) > 0.004;
      }
      poseAvatar(a, { seated: mode === 'desk', moving, typing: mode === 'desk' && !u.inCall, talking: u.inCall, t, dt });
    }

    // capo
    if (state?.boss?.visible) {
      boss.visible = true;
      boss.position.x += (state.boss.x - boss.position.x) * 0.15;
      boss.position.z += (state.boss.z - boss.position.z) * 0.15;
      boss.rotation.y = lerpAngle(boss.rotation.y, state.boss.ry, 0.15);
      poseAvatar(boss, { seated: false, moving: true, talking: true, t, dt });
    } else boss.visible = false;

    // eventi
    const ev = state?.ev || {};
    const printing = !!ev.printer;
    printer.rotation.z = printing ? Math.sin(t * 40) * 0.03 : 0;
    prLed.material.color.set(printing ? (Math.sin(t * 20) > 0 ? '#ff2a2a' : '#ffd166') : '#3fe0d0');
    for (const p of papersFly) {
      if (printing) {
        const u = p.userData;
        u.t += dt;
        if (!p.visible || u.t > 1.6) {
          p.visible = true;
          u.t = 0;
          p.position.set(printer.position.x - 0.2, 1.3, printer.position.z);
          u.v.set(-1.5 - Math.random() * 2, 2 + Math.random() * 2, (Math.random() - 0.5) * 3);
        }
        u.v.y -= 6 * dt;
        p.position.addScaledVector(u.v, dt);
        if (p.position.y < 0.02) (p.position.y = 0.02), u.v.set(0, 0, 0);
        p.rotation.x += dt * 6;
        p.rotation.y += dt * 4;
      } else p.visible = false;
    }
    puddles.forEach((pd, i) => (pd.visible = ev.coffee?.desk === i));
    const dark = !!ev.blackout;
    hemi.intensity += ((dark ? 0.12 : 1.1) - hemi.intensity) * 0.1;
    sun.intensity += ((dark ? 0.05 : 1.6) - sun.intensity) * 0.1;
    emergency.intensity = dark ? 8 + Math.sin(t * 4) * 6 : 0;
    neonLights.forEach((l, i) => {
      const flick = !dark && i === 1 && Math.random() < 0.02 ? 0.1 : 1;
      l.intensity = dark ? 0 : 10 * flick;
      l.userData.tube.visible = !dark && flick === 1;
    });
    screens.forEach((s, i) => {
      const owner = state && Object.values(state.players).find((p) => p.desk === i);
      s.material.map = dark || !owner ? screenOff : screenTex.tex;
    });
    if (ev.pigeon) {
      pigeon.visible = true;
      pigeon.position.x += (ev.pigeon.x - pigeon.position.x) * 0.15;
      pigeon.position.z += (ev.pigeon.z - pigeon.position.z) * 0.15;
      pigeon.position.y = 0.25 + Math.abs(Math.sin(t * 5)) * 0.4;
      pigeon.rotation.y = Math.atan2(Math.cos(ev.pigeon.dir), Math.sin(ev.pigeon.dir));
      wingL.rotation.z = Math.sin(t * 30) * 0.9;
      wingR.rotation.z = -Math.sin(t * 30) * 0.9;
    } else pigeon.visible = false;
    if (ballAnim) {
      ballAnim.t += dt / 0.6;
      const k = Math.min(1, ballAnim.t);
      ball.visible = true;
      ball.position.lerpVectors(ballAnim.from, ballAnim.to, k);
      ball.position.y += Math.sin(k * Math.PI) * 1.4;
      ball.rotation.x += dt * 12;
      if (k >= 1) (ballAnim = null), (ball.visible = false);
    }
    fan.rotation.y += dt * (dark ? 0.3 : 2.4);
    fan.rotation.z = Math.sin(t * 3.1) * 0.05;

    // render
    if (view === 'walk') {
      // terza persona, dietro le spalle
      // telefono in verticale: camera un po' più alta e campo più stretto (niente bande nere sopra e sotto)
      const portrait = camera.aspect < 1;
      const back = portrait ? 3.4 : 3.2;
      const want = new THREE.Vector3(me.x - Math.sin(camYaw) * back, (me.y || 0) + (portrait ? 2.5 : 2.1), me.z - Math.cos(camYaw) * back);
      want.x = Math.max(-ROOM.w / 2 + 0.5, Math.min(ROOM.w / 2 - 0.5, want.x));
      want.z = Math.max(-ROOM.d / 2 + 0.5, Math.min(ROOM.d / 2 - 0.7, want.z));
      camera.position.lerp(want, 0.18);
      camTarget.lerp(new THREE.Vector3(me.x + Math.sin(camYaw) * 2.5, (me.y || 0) + (portrait ? 0.95 : 1.25), me.z + Math.cos(camYaw) * 2.5), 0.25);
      camera.lookAt(camTarget);
      const fov = portrait ? 60 : 68;
      if (camera.fov !== fov) (camera.fov = fov), camera.updateProjectionMatrix();
      ceiling.visible = me.mode === 'walk';
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, renderer.domElement.clientWidth, renderer.domElement.clientHeight);
      if (mobile) renderer.render(scene, camera);
      else composer.render();
    } else if (view === 'cam' && camRect) {
      ceiling.visible = false;
      const H = renderer.domElement.clientHeight;
      const { x, y, w, h } = camRect;
      renderer.setScissorTest(true);
      renderer.setScissor(0, 0, renderer.domElement.clientWidth, H);
      renderer.setClearColor('#000000', 0);
      renderer.clear();
      renderer.setScissor(x, H - y - h, w, h);
      renderer.setViewport(x, H - y - h, w, h);
      camSec.aspect = w / h;
      camSec.updateProjectionMatrix();
      renderer.render(scene, camSec);
      renderer.setScissorTest(false);
    }
  }
  requestAnimationFrame(frame);

  // ------------------------------------------------ API
  return {
    setMyId(id) {
      myId = id;
    },
    setInputEnabled(v) {
      inputEnabled = v;
      if (!v) keys.clear();
    },
    /** view: 'walk' (schermo intero) | 'cam' (dentro rect, in px CSS) | 'off' */
    setView(v, rect) {
      view = v;
      camRect = rect || null;
      if (v !== 'cam') renderer.setClearColor('#140f22', 1);
    },
    setMode(mode) {
      me.mode = mode;
      const p = state?.players?.[myId];
      if (mode === 'walk' && p) {
        const seat = DESKS[p.desk].seat;
        [me.x, me.z] = collide(seat.x, seat.z + 0.5);
        me.ry = Math.PI;
        camYaw = Math.PI;
      }
    },
    setJoystick(x, z) {
      joy.x = x;
      joy.z = z;
    },
    teleport(x, z) {
      [me.x, me.z] = collide(x, z);
    },
    caffeinate() {
      me.caffeine = 25;
    },
    jump() {
      if (me.mode === 'walk' && !me.y) me.vy = 6.5;
    },
    getMe() {
      const p = state?.players?.[myId];
      if (me.mode === 'desk' && p && DESKS[p.desk]) return { x: DESKS[p.desk].seat.x, z: DESKS[p.desk].seat.z, y: 0, ry: Math.PI, anim: '', mode: 'desk' };
      return { x: me.x, z: me.z, y: Math.round((me.y || 0) * 100) / 100, ry: me.ry, anim: me.moving ? 'walk' : '', mode: me.mode };
    },
    update(s) {
      state = s;
      syncPlayers(s);
      const rows = Object.values(s.players || {}).sort((a, b) => b.money - a.money).map((p) => ({ name: p.name, money: p.money, color: p.color }));
      const key = JSON.stringify(rows);
      if (key !== lastBoard.key) {
        lastBoard = { key, rows };
        board.redraw(lastBoard);
      }
    },
    setClock(txt) {
      if (txt !== clock.last) {
        clock.last = txt;
        clock.redraw(txt);
      }
    },
    /** Lancia la pallina verso un collega, o dritta davanti a sé se non c'è nessuno. */
    throwBall(fromId, toId) {
      const a = avatars.get(fromId);
      if (!a) return;
      const b = toId && avatars.get(toId);
      const to = b ? b.position.clone().setY(1.5) : a.position.clone().add(new THREE.Vector3(Math.sin(a.rotation.y) * 7, 0, Math.cos(a.rotation.y) * 7)).setY(0.3);
      ballAnim = { t: 0, from: a.position.clone().setY(1.5), to };
    },
    nearest() {
      if (!state || me.mode !== 'walk') return null;
      const p = state.players[myId];
      const ev = state.ev || {};
      const cand = [];
      if (p) cand.push({ id: 'sit', ...DESKS[p.desk].seat, label: 'Torna alla tua scrivania', short: 'SIEDITI', r: 1.3 });
      if (ev.coffee) cand.push({ id: 'coffee', ...DESKS[ev.coffee.desk].seat, label: 'Asciuga la tastiera dal caffè', short: 'ASCIUGA', r: 1.6, urgent: true });
      if (ev.printer) cand.push({ id: 'printer', ...SPOTS.printer, label: 'Prendi a calci la stampante', short: 'CALCIO', r: 1.6, urgent: true });
      if (ev.blackout) cand.push({ id: 'fuse', ...SPOTS.fuse, label: 'Riattacca la corrente', short: 'CORRENTE', r: 1.6, urgent: true });
      cand.push({ id: 'door', ...SPOTS.door, label: 'Bussa al capo', short: 'BUSSA', r: 1.4 });
      cand.push({ id: 'board', ...SPOTS.board, label: 'Leggi la classifica', short: 'CLASSIFICA', r: 1.6 });
      cand.push({ id: 'espresso', ...SPOTS.coffee, label: 'Fatti un caffè (corri più veloce)', short: 'CAFFÈ', r: 1.4 });
      let best = null;
      let bd = 99;
      for (const c of cand) {
        const d = dist(me, c);
        if (d < c.r && (d < bd || (c.urgent && !best?.urgent))) {
          bd = d;
          best = c;
        }
      }
      return best;
    },
    nearestColleague() {
      if (!state) return null;
      let best = null, bd = 12;
      for (const p of Object.values(state.players)) {
        if (p.id === myId) continue;
        const a = avatars.get(p.id);
        if (!a) continue;
        const d = Math.hypot(a.position.x - me.x, a.position.z - me.z);
        if (d < bd) (bd = d), (best = p);
      }
      return best;
    },
  };
}

function lerpAngle(a, b, k) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
}
