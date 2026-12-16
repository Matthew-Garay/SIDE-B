import assert from 'node:assert';
import { wordTimes, stripTags } from '../web/karaoke.js';
// estimado: empieza en el inicio de la línea, crece y no pasa del final
const w = wordTimes('Tú lo eres todo', 10, 13);
assert.deepStrictEqual(w.map(([, x]) => x), ['Tú', 'lo', 'eres', 'todo']);
assert.strictEqual(w[0][0], 10);
assert.ok(w.every(([t], i) => i === 0 || t > w[i - 1][0]) && w.at(-1)[0] < 13);
// línea antes de un solo largo: no se estira
const slow = wordTimes('hola mundo', 0, 40);
assert.ok(slow[1][0] < 2, 'no a cámara lenta');
// marcas por palabra
assert.deepStrictEqual(wordTimes('<00:01.00>Hola <00:01.50>mundo', 0.9, 3), [[1, 'Hola'], [1.5, 'mundo']]);
assert.deepStrictEqual(wordTimes('ya <01:02.5>está', 61, 63), [[61, 'ya'], [62.5, 'está']]);
assert.strictEqual(stripTags('<00:01.00>Hola  <00:01.50>mundo'), 'Hola mundo');
assert.deepStrictEqual(wordTimes('', 0, 1), []);
assert.deepStrictEqual(wordTimes('   ', 0, 1), []);
// dos llamadas seguidas con marcas: la regex global no debe quedarse con estado
assert.strictEqual(wordTimes('<00:01.00>a', 0, 2).length, 1); assert.strictEqual(wordTimes('<00:01.00>a', 0, 2).length, 1);
console.log('karaoke ok');
