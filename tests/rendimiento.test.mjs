// Rendimiento: ninguna animación CSS infinita queda corriendo con la app lista. En monitores de 144 Hz cada una
// obligaba a recomponer toda la ventana sin parar (el logo girando costaba ≈40 % de un núcleo).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
const infinite = [...html.matchAll(/^\s*([^{}\n]+)\{[^}]*animation:[^;}]*infinite/gm)].map((m) => m[1].trim());
// solo los esqueletos de carga, que se paran al estar lista la app o al llegar la letra
assert.deepEqual(infinite.sort(), ['.lyrics .skel-line', '.skel i'], 'animaciones infinitas: ' + infinite.join(' | '));
assert.ok(html.includes('.mono.ready .skel i { animation: none; }'), 'el esqueleto debe pararse cuando el 3D está listo');
console.log('rendimiento ok');
