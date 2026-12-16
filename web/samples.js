// Portadas de muestra dibujadas por código: abstractas, de un solo tono cada una y sin derechos de terceros.
// Se generan al arrancar (unos ms) en lugar de ir como imágenes en el paquete.
export const SAMPLES = [
  ['Surcos', 28, 'rings'], ['Marea', 200, 'waves'], ['Flora', 140, 'petals'], ['Cromo', 220, 'bars'],
  ['Órbita', 260, 'sun'], ['Duna', 34, 'dunes'], ['Pulso', 350, 'pulse'], ['Cereza', 352, 'dots'],
  ['Cumbre', 190, 'peaks'], ['Fase', 45, 'half'], ['Ventana', 170, 'grid'], ['Eco', 300, 'arcs'],
];

function rng(seed) { // generador determinista: la misma portada en cada arranque
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
}

export function sampleCover(i, S = 640) {
  const [, hue, motif] = SAMPLES[i], r = rng(i * 7919 + 13);
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'), ink = (l, a = 1) => `hsl(${hue} 38% ${l}% / ${a})`;
  const bg = g.createLinearGradient(0, 0, S, S);
  bg.addColorStop(0, ink(14)); bg.addColorStop(1, ink(6));
  g.fillStyle = bg; g.fillRect(0, 0, S, S);
  g.lineCap = 'round';
  const C = S / 2;
  if (motif === 'rings') {
    for (let k = 0; k < 34; k++) { g.strokeStyle = ink(30 + (k % 3) * 12, 0.7); g.lineWidth = 2; g.beginPath(); g.arc(C, C, 30 + k * 8.5, 0, 7); g.stroke(); }
    g.fillStyle = ink(78); g.beginPath(); g.arc(C, C, 48, 0, 7); g.fill();
  } else if (motif === 'waves') {
    for (let k = 0; k < 16; k++) {
      g.strokeStyle = ink(28 + k * 3.5, 0.85); g.lineWidth = 7; g.beginPath();
      for (let x = 0; x <= S; x += 8) g.lineTo(x, 120 + k * 26 + Math.sin(x / 60 + k * 0.5) * 22);
      g.stroke();
    }
  } else if (motif === 'petals') {
    for (let k = 0; k < 12; k++) {
      g.save(); g.translate(C, C); g.rotate((k / 12) * Math.PI * 2);
      g.fillStyle = ink(40 + (k % 2) * 25, 0.55); g.beginPath(); g.ellipse(0, -120, 46, 118, 0, 0, 7); g.fill(); g.restore();
    }
    g.fillStyle = ink(85); g.beginPath(); g.arc(C, C, 36, 0, 7); g.fill();
  } else if (motif === 'bars') {
    for (let k = 0; k < 24; k++) { const h = 80 + r() * 380; g.fillStyle = ink(45 + r() * 40); g.fillRect(40 + k * 23.5, S - 60 - h, 14, h); }
  } else if (motif === 'sun') {
    const sun = g.createRadialGradient(C, C * 0.9, 10, C, C * 0.9, 220);
    sun.addColorStop(0, ink(88)); sun.addColorStop(1, ink(40, 0));
    g.fillStyle = sun; g.fillRect(0, 0, S, S);
    g.strokeStyle = ink(70, 0.5); g.lineWidth = 2; g.beginPath(); g.ellipse(C, C * 0.9, 270, 70, -0.35, 0, 7); g.stroke();
  } else if (motif === 'dunes') {
    for (let k = 0; k < 6; k++) {
      g.fillStyle = ink(22 + k * 11); g.beginPath(); g.moveTo(0, S);
      for (let x = 0; x <= S; x += 10) g.lineTo(x, 260 + k * 60 + Math.sin(x / (90 + k * 20) + k) * 40);
      g.lineTo(S, S); g.fill();
    }
  } else if (motif === 'pulse') {
    g.strokeStyle = ink(82); g.lineWidth = 6; g.beginPath();
    for (let x = 0; x <= S; x += 4) { const d = Math.abs(x - C), amp = d < 140 ? Math.sin(x / 9) * (140 - d) * 1.2 : 0; g.lineTo(x, C + amp); }
    g.stroke();
  } else if (motif === 'dots') {
    for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) {
      const rr = 6 + 16 * Math.abs(Math.sin((x + y) / 3)); g.fillStyle = ink(50 + rr * 1.5, 0.9);
      g.beginPath(); g.arc(40 + x * 51, 40 + y * 51, rr, 0, 7); g.fill();
    }
  } else if (motif === 'peaks') {
    for (let k = 0; k < 4; k++) {
      g.fillStyle = ink(30 + k * 15); g.beginPath(); g.moveTo(-40 + k * 90, S);
      g.lineTo(140 + k * 110, 180 + k * 70); g.lineTo(380 + k * 90, S); g.fill();
    }
  } else if (motif === 'half') {
    g.fillStyle = ink(80); g.beginPath(); g.arc(C, C, 190, Math.PI / 2, Math.PI * 1.5); g.fill();
    g.strokeStyle = ink(80); g.lineWidth = 3; g.beginPath(); g.arc(C, C, 190, -Math.PI / 2, Math.PI / 2); g.stroke();
  } else if (motif === 'grid') {
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.fillStyle = ink(25 + ((x * 7 + y * 3) % 5) * 13); g.fillRect(70 + x * 128, 70 + y * 128, 116, 116); }
  } else {
    for (let k = 0; k < 9; k++) { g.strokeStyle = ink(35 + k * 6, 0.8); g.lineWidth = 9; g.beginPath(); g.arc(0, S, 80 + k * 52, -Math.PI / 2, 0); g.stroke(); }
  }
  const img = g.getImageData(0, 0, S, S), d = img.data; // grano de papel: que no parezca un vector plano
  for (let k = 0; k < d.length; k += 4) { const n = (r() - 0.5) * 18; d[k] += n; d[k + 1] += n; d[k + 2] += n; }
  g.putImageData(img, 0, 0);
  return c.toDataURL('image/jpeg', 0.9);
}
