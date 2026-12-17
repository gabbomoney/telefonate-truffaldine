// Pianta dell'ufficio, condivisa tra logica di gioco (host) e scena 3D.
export const ROOM = { w: 18, d: 13, h: 4.2 };

// 6 scrivanie in due file, rivolte verso il muro di fondo (-z)
export const DESKS = [
  { x: -4.8, z: -2.4 }, { x: 0, z: -2.4 }, { x: 4.8, z: -2.4 },
  { x: -4.8, z: 1.9 }, { x: 0, z: 1.9 }, { x: 4.8, z: 1.9 },
].map((d, i) => ({ ...d, i, seat: { x: d.x, z: d.z + 1.05 } }));

export const SPOTS = {
  printer: { x: 7.4, z: 4.2, label: 'Sistema la stampante', hits: 6 },
  fuse: { x: -8.0, z: -4.6, label: 'Riattacca la corrente', hits: 1 },
  door: { x: 8.0, z: -3.6, label: 'Bussa al capo' },
  board: { x: 0, z: -5.2, label: 'Leggi la lavagna' },
  coffee: { x: 7.3, z: 5.6, label: 'Fatti un caffè' },
};

export const BOSS_DOOR = { x: 8.6, z: -3.6 };
export const BOSS_PATH = [
  { x: 8.2, z: -3.6 }, { x: 6.6, z: -0.2 }, { x: 2.4, z: -0.2 }, { x: -2.4, z: -0.2 }, { x: -6.6, z: -0.2 },
  { x: -6.8, z: 4.2 }, { x: 0, z: 4.4 }, { x: 6.4, z: 4.0 }, { x: 6.6, z: -0.2 }, { x: 8.2, z: -3.6 },
];

export const STAIRS = { x: -7.6, z: 5.4 };

export function dist(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}
