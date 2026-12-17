// Rilevamento del dispositivo: telefono/tablet o computer.
export function isMobile() {
  const coarse = matchMedia('(pointer: coarse)').matches;
  return innerWidth <= 820 || (coarse && Math.min(innerWidth, innerHeight) <= 900);
}
export function applyDeviceClass() {
  document.body.classList.toggle('mobile', isMobile());
}
