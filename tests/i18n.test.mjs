// Traducciones: textos fijos, textos con datos, lo que no debe tocarse y que ningún idioma tenga huecos.
import assert from 'node:assert/strict';
import fs from 'node:fs';
let stored = 'en';
globalThis.localStorage = { getItem: () => stored, setItem() {} };
const { T, lang, LANGS } = await import('../web/i18n.js?en');
assert.equal(lang, 'en');
assert.equal(T('Detener giro'), 'Stop spinning');
assert.equal(T('  Letra '), '  Lyrics ');                       // conserva los espacios del nodo
assert.equal(T('Conectado a YouTube Music'), 'Connected to YouTube Music');
assert.equal(T('Tema: Oscuro. Cambiar a Claro'), 'Theme: Dark. Switch to Light'); // los datos también se traducen
assert.equal(T('1:05 de 3:20'), '1:05 of 3:20');
assert.equal(T('Hijos de Barrón'), 'Hijos de Barrón');           // un título con «de» no es un tiempo
assert.equal(T('16 escuchas'), '16 plays');

stored = 'de';
const de = await import('../web/i18n.js?de');
assert.equal(de.T('Detener giro'), 'Drehung stoppen');
assert.equal(de.T('Tema: Oscuro. Cambiar a Claro'), 'Design: Dunkel. Wechseln zu Hell');
assert.equal(de.T('Guardado.'), 'Gespeichert.');

// cada fila de la tabla y de los patrones tiene una traducción por idioma, sin vacíos
const src = fs.readFileSync(new URL('../web/i18n.js', import.meta.url), 'utf8');
const n = Object.keys(LANGS).length - 1;
const rows = [...src.matchAll(/^ {2}(?:".*?":|\[\/.*\/,) (\[".*"\])\]?,$/gm)];
assert.ok(rows.length > 250, 'filas: ' + rows.length);
for (const [line, arr] of rows) {
  const v = JSON.parse(arr);
  assert.equal(v.length, n, line);
  assert.ok(v.every((s) => typeof s === 'string' && s.trim()), line);
}
console.log('i18n ok');
// una clave repetida en el diccionario se pisa sin avisar: que no haya ninguna
const keys = [...fs.readFileSync(new URL('../web/i18n.js', import.meta.url), 'utf8').matchAll(/^ {2}("(?:[^"\\]|\\.)*"): \[/gm)].map((m) => m[1]);
assert.deepEqual(keys.filter((k, i) => keys.indexOf(k) !== i), [], 'claves repetidas en i18n.js');
assert.equal(T('La cola, la búsqueda y las listas usan una cuenta de Spotify. Con Apple Music ya tienes letra, controles, formatos y tarjetas.'),
  'Queue, search and playlists use a Spotify account. With Apple Music you already get lyrics, controls, formats and cards.');
assert.equal(T('1.3.0 · creado por'), '1.3.0 · made by'); // la versión cambia sin tocar las traducciones
// Esquemas del tutorial: solo números y lo que se lee en la web de Spotify (en inglés); las frases van traducidas en el HTML.
for (const f of fs.readdirSync(new URL('../web/tut/', import.meta.url)).filter((x) => x.endsWith('.svg'))) {
  const svg = fs.readFileSync(new URL('../web/tut/' + f, import.meta.url), 'utf8');
  for (const [, t] of svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g))
    assert.ok(/^[\x20-\x7e…]*$/.test(t) && !/\b(la|el|de|tu|y|pulsa|copia|pega)\b/i.test(t), `${f}: texto sin traducir «${t}»`);
}
