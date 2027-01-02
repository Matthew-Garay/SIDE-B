// Paleta de los discos: el color principal de la portada (vinilo, fondo del CD), un acento distinto y una tinta legible.
import assert from 'node:assert/strict';
import { palette, contrast } from '../web/color.js';
const px = (...parts) => new Uint8ClampedArray(parts.flatMap(([n, rgb]) => Array.from({ length: n }, () => [...rgb, 255]).flat()));
const p = palette(px([340, [230, 30, 30]], [170, [30, 50, 220]], [66, [128, 128, 128]]));
assert.ok(p.vivid, 'rojo y azul: portada viva');
assert.ok(p.main[0] > p.main[2] * 2, 'principal rojo: ' + p.main);
assert.ok(p.accent[2] > p.accent[0], 'acento azul (otro tono): ' + p.accent);
const gris = palette(px([576, [120, 120, 124]]));
assert.equal(gris.vivid, false, 'portada gris: vinilo negro clásico');
assert.ok(Math.max(...gris.main) < 40, 'gris: principal casi negro ' + gris.main);
assert.equal(palette(new Uint8ClampedArray(0)).vivid, false, 'sin píxeles (portada rota): neutra');
for (let h = 0; h < 360; h += 20) { // cualquier tono: la tinta del CD se lee sobre el fondo
  const rgb = [Math.cos(h) * 100 + 128, Math.cos(h + 2) * 100 + 128, Math.cos(h + 4) * 100 + 128].map(Math.round);
  const q = palette(px([576, rgb]));
  assert.ok(contrast(q.ink, q.main) >= 4.5, `tinta h${h}: ${contrast(q.ink, q.main)}`);
}
console.log('paleta ok');
