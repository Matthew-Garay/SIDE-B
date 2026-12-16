import assert from 'node:assert';
import { hslToRgb, contrast, coverPalette } from '../web/color.js';
assert.deepStrictEqual(hslToRgb(0, 1, 0.5), [255, 0, 0]);
assert.deepStrictEqual(hslToRgb(120, 1, 0.25), [0, 128, 0]);
assert.ok(Math.abs(contrast([0, 0, 0], [255, 255, 255]) - 21) < 0.01);
const parse = (v) => { const [h, s, l] = v.match(/[\d.]+/g).map(Number); return hslToRgb(h, s / 100, l / 100); };
// temas fijos: texto secundario sobre fondo
for (const [fg, bg] of [['#6b6f76', '#ffffff'], ['#8d9198', '#0b0b0c']]) {
  const rgb = (x) => [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16));
  assert.ok(contrast(rgb(fg), rgb(bg)) >= 4.5, fg + ' sobre ' + bg);
}
// portada: todos los tonos y saturaciones dan acento y texto secundario AA sobre el fondo
let worst = 99;
for (let h = 0; h < 360; h += 15) for (const s of [0, 0.05, 0.3, 0.6, 1]) {
  const p = coverPalette(h, s), bg = parse(p['--bg']);
  for (const k of ['--accent', '--muted']) { const c = contrast(parse(p[k]), bg); worst = Math.min(worst, c); assert.ok(c >= 4.5, `${k} h${h} s${s}: ${c}`); }
  assert.ok(contrast([17, 17, 17], parse(p['--accent'])) >= 4.5, 'icono oscuro sobre el botón de acento');
}
console.log('color ok, peor contraste', worst.toFixed(2));
