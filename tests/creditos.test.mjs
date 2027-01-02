// Todos los artistas de una canción: los de Spotify si los hay; si no, los de Windows más los invitados del título.
import assert from 'node:assert/strict';
import { artistsOf, titleOf } from '../web/credits.js';
assert.equal(artistsOf({ artist: 'Al2 El Aldeano', artists: ['Al2 El Aldeano', 'Dj Figu'] }), 'Al2 El Aldeano, Dj Figu');
assert.equal(artistsOf({ title: 'Tema (feat. Bad Bunny & Jhay Cortez)', artist: 'J Balvin' }), 'J Balvin, Bad Bunny, Jhay Cortez');
assert.equal(artistsOf({ title: 'Otra - ft. Nathy Peluso', artist: 'C. Tangana' }), 'C. Tangana, Nathy Peluso');
assert.equal(artistsOf({ title: 'Con Calma (con Snow)', artist: 'Daddy Yankee' }), 'Daddy Yankee, Snow');
assert.equal(artistsOf({ title: 'Dúo (feat. Rosalía)', artist: 'Rosalía, Ozuna' }), 'Rosalía, Ozuna', 'sin repetir a quien ya está');
assert.equal(artistsOf({ title: 'Software', artist: 'Kase.O' }), 'Kase.O', 'una palabra con «ft» dentro no es un invitado');
assert.equal(artistsOf({ title: 'Live with me', artist: 'Massive Attack' }), 'Massive Attack', '«with» fuera de paréntesis es parte del título');
assert.equal(artistsOf({}), '');
assert.equal(titleOf({ title: 'Tema (feat. Bad Bunny & Jhay Cortez)' }), 'Tema');
assert.equal(titleOf({ title: 'Otra - ft. Nathy Peluso' }), 'Otra');
assert.equal(titleOf({ title: 'Live with me' }), 'Live with me');
assert.equal(titleOf({ title: '(feat. X)' }), '(feat. X)', 'nunca deja el título vacío');
console.log('créditos ok');
