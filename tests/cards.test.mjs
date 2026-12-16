// Tarjetas: cada diseño tiene tamaño y dibujo, y en 9:16 el margen deja libre lo que tapan las apps.
import assert from 'node:assert/strict';
import { CARD_SIZES, SAFE, cardMargin, CARD_STYLES } from '../web/cards.js';

for (const style of Object.keys(CARD_SIZES)) assert.ok(CARD_STYLES.includes(style), `${style} sin función de dibujo`);
assert.deepEqual([...CARD_STYLES].sort(), Object.keys(CARD_SIZES).sort());
for (const [style, [W, H]] of Object.entries(CARD_SIZES)) {
  const M = cardMargin(W, H);
  if (H > 1400) assert.ok(M >= W * SAFE.right, `${style}: el texto pisa los botones de TikTok`);
  else assert.equal(M, 84, `${style}: los formatos no verticales mantienen su margen`);
}
// la guía de la vista previa usa las mismas cifras que el dibujo
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
const pct = (n) => `${+(n * 100).toFixed(1)}%`;
assert.ok(html.includes(`.safe.top { top: 0; height: ${pct(SAFE.top)}`));
assert.ok(html.includes(`.safe.bot { bottom: 0; height: ${pct(SAFE.bottom)}`));
assert.ok(html.includes(`width: ${pct(SAFE.right)}`));
console.log('cards ok');
