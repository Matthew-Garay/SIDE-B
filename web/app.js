import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { coverPalette, palette } from './color.js';
import { discCursor } from './cursor.js';
import { artistsOf, titleOf } from './credits.js';
import { wordTimes, stripTags } from './karaoke.js';
import { lang, setLang, langChosen, locale, T } from './i18n.js';
import { SAMPLES, sampleCover } from './samples.js';
import { CARD_SIZES, renderCard, loadImg, fitText } from './cards.js';

// ---------- estado ----------
const N = 12;
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
const TAU = Math.PI * 2;

const section = $('mono'), stage = $('stage'), glCanvas = $('gl'), ink = $('ink'), ctx = ink.getContext('2d');
const ac = new AbortController(), on = (t, ev, fn, o = {}) => t.addEventListener(ev, fn, { ...o, signal: ac.signal });
const mqReduced = matchMedia('(prefers-reduced-motion: reduce)');
// Movimiento: 'on' siempre animado (por defecto: muchos Windows traen «Efectos de animación» apagados), 'auto' sigue a Windows, 'off' reducido
const MOTION = ['auto', 'on', 'off'];
let motion = 'on';
try { const m = localStorage.getItem('mono-motion'); if (MOTION.includes(m)) motion = m; } catch {}
const calcReduced = () => (motion === 'on' ? false : motion === 'off' ? true : mqReduced.matches);
let reduced = calcReduced();
document.documentElement.classList.toggle('calm', reduced);
let isMobile = innerWidth <= 991;
const isWidget = new URLSearchParams(location.search).has('widget');
document.documentElement.classList.toggle('widget', isWidget);
document.documentElement.classList.toggle('opaque', new URLSearchParams(location.search).has('opaque')); // Windows 10: sin cristal detrás
let dprCap = 1.25, minFrame = 1000 / 62;  // si el equipo no llega a ~45 fps: primero resolución 1×, luego 30 fps
let sleeping = false;                     // la app de escritorio duerme la ventana oculta mientras se usa el widget
// oculta mientras se usa el widget: sin dibujar, sin conexión con el ayudante y sin temporizador (y al volver, todo de nuevo)
window.monoSleep = (on) => {
  sleeping = !!on;
  clearInterval(progTimer); progTimer = 0;
  if (on) { es?.close(); es = null; return; }
  connect(); progTimer = setInterval(updateProgress, 250); wake();
};
let progTimer = 0;
// Modo ahorro: 30 fps y resolución 1×. «battery» lo activa solo cuando el portátil no está enchufado.
const SAVER = ['battery', 'on', 'off'];
let saver = 'battery', onBattery = false;
try { const v = localStorage.getItem('mono-saver'); if (SAVER.includes(v)) saver = v; } catch {}
function applySaver() {
  const on = saver === 'on' || (saver === 'battery' && onBattery);
  document.documentElement.classList.toggle('saver', on);
  dprCap = on ? 1 : 1.25; minFrame = on ? 1000 / 31 : 1000 / 62; // la calidad adaptativa puede bajar más desde aquí
  if (typeof resize === 'function' && renderer) { resize(); wake(); }
}
navigator.getBattery?.().then((b) => {
  const upd = () => { onBattery = !b.charging; applySaver(); };
  b.addEventListener('chargingchange', upd); upd();
}).catch(() => {});
const desktop = () => window.pywebview?.api; // presente solo dentro de la app de escritorio

// ---------- temas: claro, oscuro y "portada" (colores sacados de la portada) ----------
const THEMES = { light: 'Claro', dark: 'Oscuro', cover: 'Portada' };
const THEME_ICONS = {
  light: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5"/>',
  dark: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  cover: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r=".8"/>',
};
let theme = 'light', inkColor = '#111', coverHSL = null, coverUrl = null;
try { const t = localStorage.getItem('mono-theme'); if (t in THEMES) theme = t; } catch {}
const COVER_VARS = ['--bg', '--bg2', '--surface', '--hover', '--line', '--glass', '--accent', '--muted'];

function applyCoverColors() {
  const st = document.documentElement.style;
  if (theme !== 'cover') { COVER_VARS.forEach((v) => st.removeProperty(v)); return; }
  const pal = coverPalette(...(coverHSL || [220, 0.08])); // acento y texto secundario con contraste AA sobre el fondo
  for (const v of COVER_VARS) st.setProperty(v, pal[v]);
  inkColor = pal['--accent'];
}

// Fondo que respira: dos manchas con el color de la portada; por fotograma solo cambia --beat (opacidad y escala).
function setGlow() {
  const [h, s0] = coverHSL || [220, 0.1], st = $('glow').style, dark = theme !== 'light', s = Math.round(Math.max(0.35, s0) * 100);
  st.setProperty('--glow1', `hsl(${h} ${s}% ${dark ? 40 : 74}% / ${dark ? 0.5 : 0.55})`);
  st.setProperty('--glow2', `hsl(${(h + 40) % 360} ${s}% ${dark ? 34 : 80}% / .4)`);
}

function applyTheme() {
  document.documentElement.dataset.theme = theme;
  inkColor = theme === 'light' ? '#111' : '#f2f2f2';
  applyCoverColors();
  setGlow();
  const next = Object.keys(THEMES)[(Object.keys(THEMES).indexOf(theme) + 1) % 3];
  document.querySelectorAll('.theme-btn').forEach((b) => {
    b.querySelector('svg').innerHTML = THEME_ICONS[theme];
    b.setAttribute('aria-label', `Tema: ${THEMES[theme]}. Cambiar a ${THEMES[next]}`);
    b.title = `Tema: ${THEMES[theme]}`;
  });
  wake();
}
function toggleTheme() {
  const keys = Object.keys(THEMES);
  theme = keys[(keys.indexOf(theme) + 1) % keys.length];
  try { localStorage.setItem('mono-theme', theme); } catch {}
  applyTheme();
}

// Color dominante de una portada: el tono más "vivo" (saturado y ni muy claro ni muy oscuro).
const colorCache = new Map();
function coverColor(url) {
  if (!colorCache.has(url)) colorCache.set(url, (async () => {
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement('canvas'), S = 24;
    c.width = c.height = S;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, S, S);
    return palette(g.getImageData(0, 0, S, S).data).hs; // portada gris: neutro
  })());
  if (colorCache.size > 60) colorCache.delete(colorCache.keys().next().value); // sesiones largas: no crecer sin fin
  return colorCache.get(url);
}
function updateCoverTheme(url) {
  if (!url || url === coverUrl) return;
  coverUrl = url;
  coverColor(url).then((hsl) => { if (coverUrl === url) { coverHSL = hsl; applyCoverColors(); setGlow(); wake(); } }).catch(() => {});
}

let slots = SAMPLES.map(([title], i) => ({
  kind: 'sample', id: 's-' + i, title, artist: 'SIDE B', album: 'Colección de muestra', img: sampleCover(i),
}));
let current = null;                       // canción de Spotify
const audio = { bands: new Float32Array(48), bass: 0, level: 0 };
const bandsSm = new Float32Array(48);
let bassSm = 0;

let sel = 0, prevSel = 0, selVel = 0, tween = null;
let paused = false, onscreen = true, lost = false, lastInteract = -1e9;
const clock = { t: 0, last: 0 };

// ---------- renderer ----------
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
} catch (e) {
  console.error(e);
}
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 50);
camera.position.set(0, 0, 4.4);
const rig = new THREE.Group(), parent = new THREE.Group(); // rig: solo para la animación de apertura/cambio de formato
parent.rotation.set(-Math.PI / 6, -Math.PI / 6, 0);
rig.add(parent); scene.add(rig);

// ---------- texturas procedurales ----------
function canvas(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return [c, c.getContext('2d')];
}

function normalFromHeight(h, size, strength) {
  const data = new Uint8Array(size * size * 4);
  const at = (x, y) => h[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength;
    const l = Math.hypot(dx, dy, 1), i = (y * size + x) * 4;
    data[i] = (-dx / l * 0.5 + 0.5) * 255; data[i + 1] = (dy / l * 0.5 + 0.5) * 255;
    data[i + 2] = (1 / l * 0.5 + 0.5) * 255; data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(data, size, size);
  t.generateMipmaps = true; // sin mipmaps los surcos finos producen moiré
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

function plasticNormal() { // piel de naranja del plástico inyectado: rompe el brillo perfecto de lo dibujado por ordenador
  const S = 256, h = new Float32Array(S * S);
  for (let i = 0; i < S * S; i++) h[i] = Math.random();
  for (let k = 0; k < 2; k++) for (let i = 0; i < S * S; i++) h[i] = (h[i] + h[(i + 1) % (S * S)] + h[(i + S) % (S * S)]) / 3; // grano suave
  const t = normalFromHeight(h, S, 1.2);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 6);
  return t;
}
function grainNormal() { // grano fino + arañazos circulares de CD
  const S = 512, [c, g] = canvas(S);
  g.fillStyle = '#808080'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 160; i++) {
    const r = (0.25 + Math.random() * 0.72) * S / 2, a = Math.random() * TAU;
    g.strokeStyle = Math.random() < 0.5 ? 'rgba(255,255,255,.25)' : 'rgba(0,0,0,.2)';
    g.lineWidth = 0.6;
    g.beginPath(); g.arc(S / 2, S / 2, r, a, a + Math.random() * 0.8); g.stroke();
  }
  const px = g.getImageData(0, 0, S, S).data, h = new Float32Array(S * S);
  for (let i = 0; i < S * S; i++) h[i] = px[i * 4] / 255 + (Math.random() - 0.5) * 0.06;
  return normalFromHeight(h, S, 2);
}

function backNormal() { // relieve radial sin(r*3.2) del lado de datos
  const S = 512, h = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const r = Math.hypot(x - S / 2, y - S / 2);
    h[y * S + x] = Math.sin(r * 3.2) * 0.5 + (Math.random() - 0.5) * 0.05;
  }
  return normalFromHeight(h, S, 0.6);
}

function hubTexture() {
  const S = 1024, [c, g] = canvas(S), k = S / 2;
  g.fillStyle = '#b8bec8'; g.fillRect(0, 0, S, S);
  const grd = g.createRadialGradient(k, k, 0.14 * k, k, k, 0.24 * k);
  [[0, '#d9dde4'], [0.42, '#f0f2f5'], [0.72, '#cfd4dc'], [1, '#b8bec8']].forEach(([s, col]) => grd.addColorStop(s, col));
  g.fillStyle = grd; g.beginPath(); g.arc(k, k, 0.24 * k, 0, TAU); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = 0.6;
  for (let r = 0.145; r < 0.24; r += 0.0035) { g.beginPath(); g.arc(k, k, r * k, 0, TAU); g.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Entorno PMREM: sala neutra con tiras verticales de softbox alternas
function makeEnvironment() {
  const env = new THREE.Scene(), disposables = [];
  const add = (geo, mat, f) => { const m = new THREE.Mesh(geo, mat); f(m); env.add(m); disposables.push(geo, mat); };
  add(new THREE.BoxGeometry(20, 12, 20), new THREE.MeshBasicMaterial({ color: 0x6c6f75, side: THREE.BackSide }), () => {});
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    add(new THREE.PlaneGeometry(i % 2 ? 0.5 : 1.3, 8),
      new THREE.MeshBasicMaterial({ color: new THREE.Color().setScalar(i % 2 ? 2.5 : 5) }),
      (m) => { m.position.set(Math.sin(a) * 9.8, 0, Math.cos(a) * 9.8); m.lookAt(0, 0, 0); });
  }
  add(new THREE.PlaneGeometry(9, 2.5), new THREE.MeshBasicMaterial({ color: new THREE.Color().setScalar(6) }),
    (m) => { m.position.set(0, 5.9, 0); m.rotation.x = Math.PI / 2; });
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(env, 0.04).texture;
  pm.dispose(); disposables.forEach((d) => d.dispose());
  return tex;
}

// ---------- geometría ----------
function planarUV(geo, s = 1) {
  const p = geo.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) / s * 0.5 + 0.5; uv[i * 2 + 1] = p.getY(i) / s * 0.5 + 0.5; }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

function mirrorU(geo) { // caras traseras: visto desde atrás, la x local va al revés; sin esto el texto sale en espejo
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
  return geo;
}

function coverUV(geo, aspect) { // recorte "cover" de una portada cuadrada en una etiqueta apaisada
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setY(i, 0.5 + (uv.getY(i) - 0.5) * aspect);
  return geo;
}
const V2 = (x, y) => new THREE.Vector2(x, y);

// ---- cassette ----
function roundedRect(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
function rbox(w, h, d, r = 0.05) { // caja con cantos redondeados: el canto atrapa un hilo de luz, como el plástico moldeado
  const b = Math.min(r, d / 3), c = Math.min(r, (Math.min(w, h) - 2 * b) / 2 - 1e-3);
  return new THREE.ExtrudeGeometry(roundedRect(w - 2 * b, h - 2 * b, c), { depth: d - 2 * b, bevelThickness: b, bevelSize: b, bevelSegments: 3, curveSegments: 5 })
    .translate(0, 0, -(d - 2 * b) / 2);
}
function reelHub() { // buje blanco con 6 dientes hacia dentro, como el de una cinta real
  const s = new THREE.Shape(); s.absarc(0, 0, 0.045, 0, TAU, false);
  const hole = new THREE.Path();
  for (let k = 0; k <= 12; k++) { const a = (k / 12) * TAU, r = k % 2 ? 0.019 : 0.028; k ? hole.lineTo(Math.cos(a) * r, Math.sin(a) * r) : hole.moveTo(r, 0); }
  s.holes.push(hole);
  return new THREE.ShapeGeometry(s, 12);
}
function cassetteBits() { // tornillos (metal) y agujeros del cabezal + ranuras (negro), cada grupo en una sola malla
  const screws = [], dark = [];
  for (const [x, y] of [[-0.74, 0.44], [0.74, 0.44], [-0.74, -0.44], [0.74, -0.44], [0, -0.265]]) {
    screws.push(new THREE.CircleGeometry(0.022, 16).translate(x, y, 0.0712), new THREE.CircleGeometry(0.022, 16).rotateY(Math.PI).translate(x, y, -0.0712));
    dark.push(new THREE.PlaneGeometry(0.032, 0.006).rotateZ(0.7).translate(x, y, 0.0716));
  }
  for (const [x, r] of [[-0.31, 0.03], [-0.13, 0.018], [0, 0.022], [0.13, 0.018], [0.31, 0.03]])
    dark.push(new THREE.CircleGeometry(r, 16).translate(x, -0.42, 0.0712));
  return [mergeGeometries(screws), mergeGeometries(dark)];
}

function hubBand(r0, r1, half, r, segs) {
  const top = [], bot = [];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6, rad = r0 + (r1 - r0) * t;
    const h = half * (1 - r) + half * r * (0.6 + 0.4 * Math.cos(3 * Math.PI * t));
    top.push(new THREE.Vector2(rad, h)); bot.push(new THREE.Vector2(rad, -h));
  }
  const g = new THREE.LatheGeometry([...top, ...bot.reverse(), top[0].clone()], segs);
  g.rotateX(Math.PI / 2);
  return planarUV(g);
}

const geo = {
  front: planarUV(new THREE.RingGeometry(0.24, 0.974, 220, 1)).translate(0, 0, 0.005),
  back: planarUV(new THREE.RingGeometry(0.24, 0.974, 220, 1).rotateY(Math.PI)).translate(0, 0, -0.005),
  // estuche del CD (jewel case): bandeja negra, bisagra y tapa transparente con el libreto dentro
  caseTray: new THREE.BoxGeometry(2.2, 2.2, 0.05).translate(0, 0, -0.04),
  caseSpine: new THREE.BoxGeometry(0.09, 2.2, 0.1).translate(-1.1, 0, -0.01),
  caseLid: new THREE.BoxGeometry(2.2, 2.2, 0.03).translate(1.1, 0, 0),
  caseBook: new THREE.PlaneGeometry(2.04, 2.04).translate(1.1, 0, -0.017),
  // vinilo: polvo (gira con el disco) y brillo de los surcos (casi quieto, como el reflejo de una lámpara)
  vDust: planarUV(new THREE.RingGeometry(0.35, 0.99, 160, 1)).translate(0, 0, 0.0068),
  vSheen: planarUV(new THREE.RingGeometry(0.35, 0.995, 160, 1)).translate(0, 0, 0.0069),
  edge: new THREE.LatheGeometry([[0.974, 0.005], [0.993, 0.005], [1, 0.002], [1, -0.002], [0.993, -0.005], [0.974, -0.005]]
    .map(([x, y]) => new THREE.Vector2(x, y)), 256).rotateX(Math.PI / 2),
  frost: hubBand(0.14, 0.174, 0.0102 * 0.96 / 2, 0.4, 128),
  matrix: hubBand(0.174, 0.214, 0.0102 * 0.88 / 2, 0.12, 128),
  clear: hubBand(0.214, 0.24, 0.0102 / 2, 0.22, 160),
  // vinilo
  vFront: planarUV(new THREE.RingGeometry(0.34, 1, 220, 1)).translate(0, 0, 0.006),
  vBack: planarUV(new THREE.RingGeometry(0.34, 1, 220, 1).rotateY(Math.PI)).translate(0, 0, -0.006),
  vEdge: new THREE.LatheGeometry([V2(1, 0.006), V2(1, -0.006)], 256).rotateX(Math.PI / 2),
  // zona lisa junto a la etiqueta y separaciones brillantes entre canciones (caras delantera y trasera)
  vGloss: mergeGeometries([[0.34, 0.4], ...[0.52, 0.64, 0.76, 0.88].map((r) => [r, r + 0.005])]
    .flatMap(([a, b]) => [new THREE.RingGeometry(a, b, 128, 1).translate(0, 0, 0.0062), new THREE.RingGeometry(a, b, 128, 1).rotateY(Math.PI).translate(0, 0, -0.0062)])),
  vLabelF: planarUV(new THREE.RingGeometry(0.035, 0.34, 128, 1), 0.34).translate(0, 0, 0.0065),
  vLabelB: mirrorU(planarUV(new THREE.RingGeometry(0.035, 0.34, 128, 1).rotateY(Math.PI), 0.34)).translate(0, 0, -0.0065),
  // cassette (proporción real 100 × 63 mm)
  cBody: new THREE.ExtrudeGeometry(roundedRect(1.58, 0.98, 0.05), { depth: 0.12, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 2, curveSegments: 6 }).translate(0, 0, -0.06),
  cFrame: new THREE.PlaneGeometry(0.68, 0.26).translate(0, 0.08, 0.0708),
  cTape: new THREE.CircleGeometry(1, 48),
  cLabel: new THREE.PlaneGeometry(1.4, 0.64).translate(0, 0.12, 0.0705), // etiqueta de papel compuesta (tapeTexture)
  // CD: anillo plateado sin imprimir en el borde y en el centro, como un CD real
  cdRim: planarUV(new THREE.RingGeometry(0.936, 0.974, 220, 1)).translate(0, 0, 0.0053),
  cdInner: planarUV(new THREE.RingGeometry(0.24, 0.3, 160, 1)).translate(0, 0, 0.0053),
  // vinilo: anillo de texto sobre el borde de la etiqueta
  vLabelRing: planarUV(new THREE.RingGeometry(0.255, 0.34, 128, 1), 0.34).translate(0, 0, 0.0067),
  cWindow: new THREE.PlaneGeometry(0.62, 0.2).translate(0, 0.08, 0.071),
  cHead: new THREE.ShapeGeometry(new THREE.Shape([V2(-0.5, -0.5), V2(0.5, -0.5), V2(0.42, -0.33), V2(-0.42, -0.33)])).translate(0, 0, 0.0705),
  cReel: reelHub(),
  cTapeRun: new THREE.PlaneGeometry(0.84, 0.012).translate(0, -0.4, 0.0713), // cinta tensa en la abertura de abajo
  cLead: new THREE.PlaneGeometry(1, 1),
  // tocadiscos (el plato está en el origen; la base se desplaza a la derecha por el brazo)
  tPlinth: rbox(2.5, 1.9, 0.16, 0.035).translate(0.35, 0, -0.12),
  tPlatter: new THREE.CylinderGeometry(0.86, 0.86, 0.04, 96).rotateX(Math.PI / 2).translate(0, 0, -0.02),
  tSpindle: new THREE.CylinderGeometry(0.02, 0.02, 0.04, 16).rotateX(Math.PI / 2).translate(0, 0, 0.02),
  tBase: new THREE.CylinderGeometry(0.13, 0.15, 0.08, 48).rotateX(Math.PI / 2),
  tTube: new THREE.BoxGeometry(1.05, 0.035, 0.03).translate(0.525, 0, 0),
  tHead: new THREE.BoxGeometry(0.16, 0.08, 0.03).translate(1.05, 0, 0),
  tWeight: new THREE.CylinderGeometry(0.065, 0.065, 0.13, 32).rotateZ(Math.PI / 2).translate(-0.17, 0, 0),
  cBackLabel: coverUV(new THREE.PlaneGeometry(1.4, 0.64), 0.64 / 1.4).rotateY(Math.PI).translate(0, 0.08, -0.0705),
  cdPrint: mirrorU(planarUV(new THREE.RingGeometry(0.24, 0.974, 160, 1).rotateY(Math.PI))).translate(0, 0, -0.0056),
  tFeet: mergeGeometries([[-0.7, -0.8], [1.4, -0.8], [-0.7, 0.8], [1.4, 0.8]].map(([x, y]) =>
    new THREE.CylinderGeometry(0.13, 0.15, 0.06, 24).rotateX(Math.PI / 2).translate(x, y, -0.23))),
  // mandos sobre la base (cara superior en z = -0.04): start/33/45, reposabrazo, palanca, deslizador de pitch
  tDeck: mergeGeometries([
    new THREE.CylinderGeometry(0.025, 0.025, 0.08, 16).rotateX(Math.PI / 2).translate(1.14, -0.18, 0),
    new THREE.BoxGeometry(0.05, 0.18, 0.03).translate(1.5, 0.35, -0.025),
    new THREE.BoxGeometry(0.08, 0.05, 0.03).translate(1.45, -0.3, -0.025),
  ]),
  tSlot: new THREE.PlaneGeometry(0.025, 0.5).translate(1.45, -0.25, -0.0395),
  tLed: new THREE.CircleGeometry(0.018, 16).translate(1.48, -0.66, -0.0395),
  // reproductor de DVD: cuerpo arriba y bandeja con hueco para el disco (radio 1)
  dvdBody: rbox(2.5, 0.42, 0.42, 0.04).translate(0, 1.32, 0.08),
  dvdScreen: new THREE.PlaneGeometry(0.8, 0.16).translate(0.6, 1.32, 0.291),
  dvdTray: new THREE.BoxGeometry(2.2, 2.3, 0.04).translate(0, 0.02, -0.05),
  dvdWell: new THREE.CircleGeometry(1.03, 96).translate(0, 0, -0.029),
  dvdLip: rbox(2.2, 0.06, 0.1, 0.02).translate(0, -1.12, -0.02),
  // pletina de cassette: cuerpo detrás, hueco, teclas y puerta ahumada con bisagra abajo
  deckBody: rbox(2.1, 1.75, 0.22, 0.04).translate(0, -0.12, -0.19),
  deckWell: new THREE.PlaneGeometry(1.72, 1.14).translate(0, 0, -0.079),
  deckDoor: new THREE.PlaneGeometry(1.74, 1.16).translate(0, 0.58, 0),
  deckBar: new THREE.BoxGeometry(1.74, 0.05, 0.03).translate(0, 1.13, 0.01),
  tSticker: coverUV(new THREE.PlaneGeometry(0.9, 0.5), 0.5 / 0.9).rotateY(Math.PI).translate(0.35, 0, -0.2006),
  tKnob: new THREE.CylinderGeometry(0.08, 0.08, 0.05, 32).rotateX(Math.PI / 2).translate(-0.62, -0.72, -0.015),
};

// ---------- materiales ----------
// Difracción de un CD: rayos de arcoíris que salen del centro. Se calculan en el espacio de la cámara,
// así se quedan quietos mientras el disco gira, como el reflejo de una luz en un CD real.
function rainbowCD(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCdCenter;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvCdCenter = (modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCdCenter;')
      .replace('#include <dithering_fragment>', `
      {
        vec3 P = -vViewPosition - vCdCenter;
        float a = atan(P.y, P.x), rr = length(vNormalMapUv - 0.5) * 2.0;
        vec3 col = vec3(0.0);
        for (int k = 0; k < 3; k++) {
          float L = float(k) * 1.05 + 0.55, w = 0.16 + 0.05 * float(k);
          float d = mod(a - L + 1.5708, 3.14159) - 1.5708; // distancia al rayo y a su opuesto
          float f = 1.0 - clamp(abs(d) / w, 0.0, 1.0);
          col += (0.5 + 0.5 * cos(6.2831 * (vec3(0.0, 0.33, 0.67) + d / w * 0.55 + rr * 0.35))) * f * f;
        }
        gl_FragColor.rgb += col * smoothstep(0.3, 0.95, rr) * 0.75;
      }
      #include <dithering_fragment>`);
  };
  return mat;
}
function dustTexture() { // motas y algún pelo, solo en la zona de surcos
  const S = 512, [c, g] = canvas(S);
  for (let i = 0; i < 420; i++) {
    const r = (0.36 + Math.random() * 0.62) * S / 2, a = Math.random() * TAU;
    g.fillStyle = `rgba(255,255,255,${0.25 + Math.random() * 0.5})`;
    g.beginPath(); g.arc(S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r, 0.4 + Math.random() * 1.1, 0, TAU); g.fill();
  }
  g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 0.7;
  for (let i = 0; i < 6; i++) {
    const r = (0.4 + Math.random() * 0.5) * S / 2, a = Math.random() * TAU, x = S / 2 + Math.cos(a) * r, y = S / 2 + Math.sin(a) * r;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 6 - Math.random() * 12, y + 6 - Math.random() * 12, x + 14 - Math.random() * 28, y + 14 - Math.random() * 28); g.stroke();
  }
  return new THREE.CanvasTexture(c);
}
function sheenTexture() { // dos cuñas de luz opuestas: el reflejo típico de los surcos
  const S = 256, [c, g] = canvas(S), cg = g.createConicGradient(-0.6, S / 2, S / 2);
  [[0, 0], [0.05, 0.55], [0.11, 0], [0.5, 0], [0.55, 0.4], [0.61, 0], [1, 0]].forEach(([k, a]) => cg.addColorStop(k, `rgba(255,255,255,${a})`));
  g.fillStyle = cg; g.fillRect(0, 0, S, S);
  return new THREE.CanvasTexture(c);
}
const maps = renderer ? { grain: grainNormal(), back: backNormal(), hub: hubTexture(), dust: dustTexture(), sheen: sheenTexture(), plastic: plasticNormal() } : {};
const blank = new THREE.DataTexture(new Uint8Array([235, 236, 239, 255]), 1, 1);
blank.needsUpdate = true;
const clearTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
clearTex.needsUpdate = true;
const mats = renderer ? {
  back: rainbowCD(new THREE.MeshPhysicalMaterial({ // cara de datos: plata azulada con rayos de arcoíris
    color: 0xd4dce8, roughness: 0.18, metalness: 1, clearcoat: 0.3, iridescence: 0.35, iridescenceIOR: 1.6,
    iridescenceThicknessRange: [300, 700], normalMap: maps.back, normalScale: new THREE.Vector2(0.25, 0.25),
  })),
  edge: new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.04, metalness: 0.55, side: THREE.DoubleSide }),
  clear: new THREE.MeshPhysicalMaterial({
    // sin transmission: evita un segundo render de toda la escena por fotograma
    color: 0xffffff, roughness: 0.38, metalness: 0.1, clearcoat: 1, opacity: 0.32, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  }),
  matrix: new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: maps.hub, roughness: 0.28, metalness: 0.82, side: THREE.DoubleSide }),
  frost: new THREE.MeshPhysicalMaterial({
    color: 0xffffff, map: maps.hub, roughness: 0.547, opacity: 0.75, transparent: true, side: THREE.DoubleSide,
  }),
  vinyl: new THREE.MeshPhysicalMaterial({
    color: 0x0c0c0e, roughness: 0.3, metalness: 0.15, clearcoat: 0.9, clearcoatRoughness: 0.15,
    normalMap: maps.back, normalScale: new THREE.Vector2(0.35, 0.35),
  }),
  vinylEdge: new THREE.MeshPhysicalMaterial({ color: 0x0c0c0e, roughness: 0.4, side: THREE.DoubleSide }),
  // cassette de plástico transparente ahumado: se ve lo que hay detrás y las bobinas destacan
  shell: new THREE.MeshPhysicalMaterial({ color: 0xaab6c2, roughness: 0.1, clearcoat: 1, transparent: true, opacity: 0.3, depthWrite: false }),
  tapeWindow: new THREE.MeshPhysicalMaterial({ color: 0x20262c, roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.35, depthWrite: false }),
  window: new THREE.MeshPhysicalMaterial({ color: 0x050506, roughness: 0.15, clearcoat: 1 }),
  head: new THREE.MeshPhysicalMaterial({ color: 0x2a2a2e, roughness: 0.6 }),
  reel: new THREE.MeshPhysicalMaterial({ color: 0xf4f4f4, roughness: 0.5, side: THREE.DoubleSide }),
  plinth: new THREE.MeshPhysicalMaterial({ color: 0xe6e4de, roughness: 0.48, clearcoat: 0.25, clearcoatRoughness: 0.35,
    normalMap: maps.plastic, normalScale: new THREE.Vector2(0.12, 0.12) }),
  platter: new THREE.MeshPhysicalMaterial({ color: 0x2b2c30, roughness: 0.35, metalness: 0.8 }),
  chrome: new THREE.MeshPhysicalMaterial({ color: 0xd9dce1, roughness: 0.18, metalness: 1 }),
  door: new THREE.MeshPhysicalMaterial({ color: 0x1a1a1e, transparent: true, opacity: 0.24, roughness: 0.05, clearcoat: 1, depthWrite: false, side: THREE.DoubleSide }),
  screen: new THREE.MeshBasicMaterial({ color: 0x0d2a22 }),
  wax: new THREE.MeshPhysicalMaterial({ color: 0x0c0c0e, roughness: 0.08, clearcoat: 1, side: THREE.DoubleSide }),
  led: new THREE.MeshBasicMaterial({ color: 0xff3b30 }),
  tape: new THREE.MeshPhysicalMaterial({ color: 0x3b2419, roughness: 0.3, sheen: 1, sheenColor: 0x8a5a3c }),
  dust: new THREE.MeshBasicMaterial({ map: maps.dust, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.5 }),
  sheen: new THREE.MeshBasicMaterial({ map: maps.sheen, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.45, toneMapped: false }),
  caseTray: new THREE.MeshPhysicalMaterial({ color: 0x0e0e10, roughness: 0.25, clearcoat: 1, transparent: true, opacity: 0.92 }),
  caseClear: new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.04, clearcoat: 1, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }),
} : {};
[geo.cScrews, geo.cDark] = cassetteBits();

// ---------- formato: CD, vinilo o cassette ----------
// shortcut: el formato «vinyl» sigue en el motor 3D pero ya no se ofrece (el tocadiscos lo incluye); borrarlo si no vuelve
const FORMATS = ['cd', 'cassette', 'turntable'];
let format = 'cd';
try { const f = localStorage.getItem('mono-format'); if (FORMATS.includes(f)) format = f; else if (f === 'vinyl') format = 'turntable'; } catch {}
function applyFormat() {
  discs.forEach((d) => { for (const k in d.forms) d.forms[k].visible = k === format; d.sheen.visible = format === 'vinyl'; });
  ensureTapes();
  document.querySelectorAll('[data-format]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.format === format)));
  wake();
}
function commitFormat(f) {
  format = f;
  try { localStorage.setItem('mono-format', f); } catch {}
  applyFormat();
  if (W > 1) resize(); // el tocadiscos ocupa más: reencuadrar
}
// Cambio de formato en ~600 ms: el objeto se inclina y se hunde hacia su funda/aparato (300 ms), se cambia,
// y vuelve con el movimiento inverso (300 ms). La interfaz se funde mientras tanto.
const SWAP = 0.3;
let swap = null; // { t0, to, switched }
function setFormat(f) {
  if (!FORMATS.includes(f) || (f === format && !swap)) return;
  document.querySelectorAll('[data-format]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.format === f)));
  if (swap) { swap.to = f; if (swap.switched) commitFormat(f); return; }
  if (paused || lost || !running && document.hidden) return commitFormat(f); // sin bucle de dibujo: cambio directo
  swap = { t0: clock.t, to: f, switched: false };
  section.classList.add('swapping', ...(reduced ? ['fade'] : []));
  wake();
}
function intro() { // apertura: solo la mitad de entrada; después aparece la interfaz
  if (reduced || paused || !renderer) { section.classList.add('ui-in'); return; }
  swap = { t0: clock.t - SWAP, to: format, switched: true };
  wake();
}
function updateSwap() {
  if (!swap) return false;
  const t = clock.t - swap.t0;
  if (!swap.switched && t >= SWAP) { swap.switched = true; commitFormat(swap.to); section.classList.remove('fade'); }
  const k = t < SWAP ? 1 - ease(1 - t / SWAP) : 1 - ease(clamp((t - SWAP) / SWAP, 0, 1)); // sale acelerando, entra frenando
  if (!reduced) { rig.position.set(0, -0.9 * k, -1.4 * k); rig.rotation.x = -0.6 * k; rig.rotation.z = 0.12 * k; }
  if (t >= 2 * SWAP) {
    swap = null; rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0);
    section.classList.remove('swapping', 'fade'); section.classList.add('ui-in');
  }
  return true;
}

// ---------- discos ----------
const TT_SCALE = 0.68, TT_PIVOT = [1.22, 0.62], TT_ARM = 1.05, TT_REST = -Math.PI / 2 - 0.1;
// Ángulo del brazo para que la aguja caiga a radio r del centro del plato (solución del lado derecho).
function armAngleFor(r) {
  const [px, py] = TT_PIVOT, P = Math.hypot(px, py);
  const k = (r * r - P * P - TT_ARM * TT_ARM) / (2 * TT_ARM);
  return Math.atan2(py, px) - Math.acos(clamp(k / P, -1, 1));
}
const discs = [], pickables = [], buttons = [];
function buildDiscs() {
  for (let i = 0; i < N; i++) {
    const group = new THREE.Group(), flip = new THREE.Group(), spin = new THREE.Group();
    group.rotation.order = 'YZX'; // inclinación y alabeo después del giro base
    group.add(flip); flip.add(spin); parent.add(group);
    const art = (o) => new THREE.MeshPhysicalMaterial({ map: blank, ...o });
    const front = art({ roughness: 0.3, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08, iridescence: 0.55, iridescenceIOR: 1.5, // portada bajo laca holográfica
      iridescenceThicknessRange: [250, 650], normalMap: maps.grain, normalScale: new THREE.Vector2(0.12, 0.12) });
    const vin = [mats.vinyl.clone(), mats.wax.clone(), mats.vinylEdge.clone()]; // vinilo, cera y canto: cada disco con el color de su portada
    const label = art({ roughness: 0.6, clearcoat: 0.2 }), tapeLabel = art({ roughness: 0.55, clearcoat: 0.3 });
    const sideB = art({ roughness: 0.7, clearcoat: 0.15 }); // etiqueta del lado B (vinilo, cassette, pegatina del tocadiscos)
    const print = new THREE.MeshBasicMaterial({ map: clearTex, transparent: true, depthWrite: false, opacity: 0.85 }); // texto impreso del CD
    const form = (holder, list) => {
      const g = new THREE.Group();
      for (const [gm, mat, pick] of list) {
        const m = new THREE.Mesh(gm, mat);
        g.add(m);
        if (pick) { m.userData.i = i; pickables.push(m); }
      }
      holder.add(g);
      return g;
    };
    const forms = {
      cd: form(spin, [[geo.front, front, 1], [geo.cdRim, mats.back], [geo.cdInner, mats.back], [geo.back, mats.back, 1], [geo.cdPrint, print], [geo.edge, mats.edge, 1],
        [geo.frost, mats.frost], [geo.matrix, mats.matrix], [geo.clear, mats.clear]]),
      vinyl: form(spin, [[geo.vFront, vin[0], 1], [geo.vBack, vin[0], 1], [geo.vEdge, vin[2], 1], [geo.vDust, mats.dust],
        [geo.vGloss, vin[1]], [geo.vLabelF, label], [geo.vLabelB, sideB]]),
      cassette: form(flip, [[geo.cBody, mats.shell, 1], [geo.cLabel, tapeLabel], [geo.cFrame, mats.head], [geo.cWindow, mats.tapeWindow],
        [geo.cHead, mats.tapeWindow], [geo.cScrews, mats.chrome], [geo.cDark, mats.window], [geo.cBackLabel, sideB], [geo.cTapeRun, mats.tape]]),
    };
    // tocadiscos: base fija, plato con vinilo que gira y brazo que se posa según el progreso
    const tt = form(flip, [[geo.tPlinth, mats.plinth, 1], [geo.tPlatter, mats.platter, 1], [geo.tKnob, mats.chrome],
      [geo.tFeet, mats.head], [geo.tSticker, sideB], [geo.tDeck, mats.chrome], [geo.tSlot, mats.window], [geo.tLed, mats.led]]);
    tt.scale.setScalar(TT_SCALE);
    const ringMat = new THREE.MeshBasicMaterial({ map: clearTex, transparent: true, depthWrite: false });
    const ttSpin = form(tt, [[geo.vFront, vin[0], 1], [geo.vBack, vin[0]], [geo.vEdge, vin[2]], [geo.vDust, mats.dust],
      [geo.vGloss, vin[1]], [geo.vLabelF, label], [geo.vLabelRing, ringMat], [geo.tSpindle, mats.chrome]]);
    ttSpin.scale.setScalar(0.8);
    ttSpin.position.z = 0.007;
    const sheen = new THREE.Mesh(geo.vSheen, mats.sheen), ttSheen = new THREE.Mesh(geo.vSheen, mats.sheen); // no giran con el disco
    flip.add(sheen); ttSheen.scale.setScalar(0.8); tt.add(ttSheen);
    const base = new THREE.Mesh(geo.tBase, mats.chrome);
    base.position.set(TT_PIVOT[0], TT_PIVOT[1], 0);
    const arm = new THREE.Group();
    arm.position.set(TT_PIVOT[0], TT_PIVOT[1], 0.06);
    [geo.tTube, geo.tHead, geo.tWeight].forEach((g) => arm.add(new THREE.Mesh(g, mats.chrome)));
    arm.rotation.z = TT_REST;
    tt.add(base, arm);
    const ttBtns = ttButtons(tt), ttStrobe = strobeMesh();
    ttStrobe.scale.setScalar(1.25); ttStrobe.position.z = -0.0065; ttSpin.add(ttStrobe); // gira con el disco, en el borde del plato
    forms.turntable = tt;
    const reels = [-0.21, 0.21].map((x) => {
      const r = new THREE.Mesh(geo.cReel, mats.reel);
      r.position.set(x, 0.08, 0.0725);
      forms.cassette.add(r);
      return r;
    });
    // cinta enrollada en cada bobina: la izquierda se vacía y la derecha se llena según avanza la canción
    const tapes = [-0.21, 0.21].map((x) => {
      const t = new THREE.Mesh(geo.cTape, mats.tape);
      t.position.set(x, 0.08, 0.0714);
      forms.cassette.add(t);
      return t;
    });
    const leads = [0, 1].map(() => { const l = new THREE.Mesh(geo.cLead, mats.tape); forms.cassette.add(l); return l; });
    const p = targetPose(i, isMobile);
    discs.push({ group, flip, spin, forms, reels, tapes, leads, ttSpin, arm, ttBtns, sheen, ttSheen, caseT: null, dropT0: 0, armAngle: TT_REST, spinRate: 0, insertT: null, artMats: [front, label, tapeLabel], vin, backMats: [sideB, print, ringMat], cur: { ...p }, flipAngle: 0, flipVel: 0, flipTarget: 0, released: -1e9 });
  }
  const mesh = (g, m) => new THREE.Mesh(g, m);
  const tray = new THREE.Group(); tray.add(mesh(geo.dvdTray, mats.platter), mesh(geo.dvdWell, mats.window), mesh(geo.dvdLip, mats.plinth));
  devices.cd.add(mesh(geo.dvdBody, mats.plinth), mesh(geo.dvdScreen, lcd.mat), tray);
  // frontal del reproductor de CD: expulsar, anterior, reproducir/pausa, siguiente, y luz de encendido
  [['eject', 'eject'], ['prev', 'prev'], ['toggle', 'toggle'], ['next', 'next']].forEach(([act, icon], k) =>
    makeButton(devices.cd, { act, icon, size: [0.17, 0.1, 0.03], pos: [-1.0 + 0.21 * k, 1.32, 0.305], latch: act === 'toggle' ? isPlaying : null }));
  const power = mesh(new THREE.CircleGeometry(0.022, 16), mats.led); power.position.set(1.12, 1.32, 0.291); devices.cd.add(power);
  const door = new THREE.Group(); door.position.set(0, -0.58, 0.1); door.add(mesh(geo.deckDoor, mats.door), mesh(geo.deckBar, mats.chrome));
  devices.cassette.add(mesh(geo.deckBody, mats.plinth), mesh(geo.deckWell, mats.window), door);
  devices.deckLed = mesh(new THREE.CircleGeometry(0.026, 16), new THREE.MeshBasicMaterial({ color: 0x3a1210, toneMapped: false }));
  devices.deckLed.position.set(0.86, 0.67, -0.078); devices.cassette.add(devices.deckLed); // luz de estado: verde suena, ámbar en pausa, apagada parada
  // teclas de piano de la pletina: grabar (guarda la tarjeta), rebobinar, ▶, avanzar, parar, expulsar
  [['rec', 'rec'], ['prev', 'rew'], ['play', 'play'], ['next', 'ff'], ['stop', 'stop'], ['eject', 'eject']].forEach(([act, icon], k) =>
    makeButton(devices.cassette, { act, icon, size: [0.26, 0.12, 0.06], pos: [-0.75 + 0.3 * k, -0.84, -0.05], travel: 0.03, latch: act === 'play' ? isPlaying : null }));
  // tocadiscos para el formato vinilo: el de "Tocadiscos" a escala de un disco de radio 1
  const arm = new THREE.Group(); arm.position.set(TT_PIVOT[0], TT_PIVOT[1], 0.06); arm.rotation.z = TT_REST;
  [geo.tTube, geo.tHead, geo.tWeight].forEach((g) => arm.add(mesh(g, mats.chrome)));
  const base = mesh(geo.tBase, mats.chrome); base.position.set(TT_PIVOT[0], TT_PIVOT[1], 0);
  devices.vinyl.add(mesh(geo.tPlinth, mats.plinth), mesh(geo.tPlatter, mats.platter), mesh(geo.tKnob, mats.chrome), mesh(geo.tFeet, mats.head),
    mesh(geo.tDeck, mats.chrome), mesh(geo.tSlot, mats.window), mesh(geo.tLed, mats.led), base, arm);
  ttButtons(devices.vinyl);
  devices.strobe = strobeMesh(); devices.strobe.position.z = 0.0005; devices.vinyl.add(devices.strobe);
  devices.vinyl.position.z = -0.008; // la cara del plato justo bajo el disco
  devices.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false, toneMapped: false }));
  devices.shadow.position.set(0, -0.34, -0.42); devices.shadow.renderOrder = -1; // cae hacia abajo: la luz fuerte es cenital
  const lid = new THREE.Group(), booklet = mesh(geo.caseBook, new THREE.MeshStandardMaterial({ map: blank, roughness: 0.55, side: THREE.DoubleSide }));
  lid.position.set(-1.1, 0, 0.035); lid.add(mesh(geo.caseLid, mats.caseClear), booklet);
  devices.jewel.add(mesh(geo.caseTray, mats.caseTray), mesh(geo.caseSpine, mats.caseTray), lid);
  devices.jewel.visible = false;
  // funda del vinilo (tocadiscos): cartón con la portada delante; el disco sale de ella hacia el plato
  const card = new THREE.MeshStandardMaterial({ color: 0xe6dfd0, roughness: 0.9 });
  devices.sleeveCover = new THREE.MeshStandardMaterial({ map: blank, roughness: 0.65 });
  devices.sleeve = mesh(new THREE.BoxGeometry(1.72, 1.72, 0.03), [card, card, card, card, devices.sleeveCover, card]);
  devices.sleeve.visible = false;
  Object.assign(devices, { tray, door, arm, lid, booklet });
  applyFormat();
}

// ---------- mandos de los aparatos: botones 3D que se hunden al pulsarlos y hacen lo que dicen ----------
let rpm = 33; // velocidad del plato: 33⅓ o 45 (solo cambia cómo gira el disco)
try { if (localStorage.getItem('mono-rpm') === '45') rpm = 45; } catch {}
const ICON_INK = '#1d1f24';
function iconTexture(kind) { // icono o rótulo dibujado una vez (lienzo 128×64)
  const c = document.createElement('canvas'); c.width = 128; c.height = 64;
  const g = c.getContext('2d'), tri = (x, y, w, h, dir = 1) => { g.beginPath(); g.moveTo(x, y - h / 2); g.lineTo(x + dir * w, y); g.lineTo(x, y + h / 2); g.closePath(); g.fill(); };
  g.fillStyle = kind === 'rec' ? '#e0382f' : ICON_INK; g.translate(64, 32);
  if (kind === 'play') tri(-9, 0, 20, 24);
  else if (kind === 'pause' || kind === 'stop') { if (kind === 'stop') g.fillRect(-10, -10, 20, 20); else { g.fillRect(-10, -11, 7, 22); g.fillRect(3, -11, 7, 22); } }
  else if (kind === 'toggle') { tri(-20, 0, 16, 20); g.fillRect(2, -10, 6, 20); g.fillRect(12, -10, 6, 20); }
  else if (kind === 'next' || kind === 'ff') { tri(-16, 0, 15, 20); tri(kind === 'ff' ? 0 : -2, 0, 15, 20); if (kind === 'next') g.fillRect(13, -10, 4, 20); }
  else if (kind === 'prev' || kind === 'rew') { tri(16, 0, 15, 20, -1); tri(kind === 'rew' ? 0 : 2, 0, 15, 20, -1); if (kind === 'prev') g.fillRect(-17, -10, 4, 20); }
  else if (kind === 'eject') { g.beginPath(); g.moveTo(-12, 4); g.lineTo(0, -10); g.lineTo(12, 4); g.closePath(); g.fill(); g.fillRect(-12, 8, 24, 4); }
  else if (kind === 'rec') { g.beginPath(); g.arc(0, 0, 11, 0, TAU); g.fill(); }
  else { g.font = '800 30px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(kind, 0, 1); } // rótulos: START, 33, 45
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
const iconMats = new Map();
const iconMat = (kind) => { if (!iconMats.has(kind)) iconMats.set(kind, new THREE.MeshBasicMaterial({ map: iconTexture(kind), transparent: true, toneMapped: false, depthWrite: false })); return iconMats.get(kind); };
// un botón: caja + icono encima. axis: hacia dónde mira la cara (z en todos), travel: cuánto se hunde
function tapeLead(m, s, r) { // cinta tensa: sale tangente de la bobina hacia la guía de abajo; solo se ve dentro de la ventana
  const cx = s * 0.21, cy = 0.08, gx = s * 0.31, gy = -0.42, a = Math.atan2(gy - cy, gx - cx) + s * Math.acos(r / Math.hypot(gx - cx, gy - cy));
  const tx = cx + r * Math.cos(a), ty = cy + r * Math.sin(a), f = (ty + 0.02) / (ty - gy); // corte en el borde de la ventana (y = -0.02)
  m.visible = f > 0;
  if (!m.visible) return;
  const ex = tx + f * (gx - tx), ey = ty + f * (gy - ty);
  m.position.set((tx + ex) / 2, (ty + ey) / 2, 0.0713); m.rotation.z = Math.atan2(ey - ty, ex - tx); m.scale.set(Math.hypot(ex - tx, ey - ty), 0.006, 1);
}
let windT = -9, windDir = 1; // avance o rebobinado rápido de la pletina al saltar de canción
const windRate = () => { const age = clock.t - windT; return age < 0.9 && !reduced ? windDir * 16 * Math.sin(Math.PI * age / 0.9) : 0; };
function deckCue(act) { // la pletina reacciona a lo que pides: la tecla se hunde y la cinta corre
  if (format !== 'cassette') return;
  const b = buttons.find((x) => x.userData.act === act && devices.cassette.children.includes(x));
  if (b) b.userData.t = clock.t;
  if (act === 'next' || act === 'prev') { windT = clock.t; windDir = act === 'prev' ? -1 : 1; }
  wake();
}
function makeButton(parent, { act, icon, size, pos, travel = 0.012, latch = null }) {
  const [w, h, dpt] = size, box = new THREE.Mesh(rbox(w, h, dpt, Math.min(w, h) * 0.12), mats.chrome);
  box.position.set(...pos);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.9, h * 0.9), iconMat(icon));
  face.position.z = dpt / 2 + 0.0008;
  box.add(face);
  box.userData = { btn: true, act, z0: pos[2], travel, latch, t: -9 };
  parent.add(box);
  buttons.push(box);
  return box;
}
const isPlaying = () => !!current?.playing;
function ttButtons(holder) { // tocadiscos: START/STOP y 33/45 (se quedan hundidos como los de verdad)
  return [['toggle', 'START', isPlaying], ['33', '33', () => rpm === 33], ['45', '45', () => rpm === 45]].map(([act, icon, latch], k) =>
    makeButton(holder, { act, icon, latch, size: [0.13, 0.07, 0.025], pos: [0.95 + 0.17 * k, -0.8, -0.0275], travel: 0.01 }));
}
const strobeTex = (() => { // puntos estroboscópicos del borde del plato: se ve que gira
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'); g.fillStyle = '#e8eaee'; g.translate(S / 2, S / 2);
  for (let k = 0; k < 90; k++) { const a = (k / 90) * TAU; g.beginPath(); g.arc(Math.cos(a) * 241, Math.sin(a) * 241, 4, 0, TAU); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();
const strobeMesh = () => new THREE.Mesh(planarUV(new THREE.RingGeometry(0.8, 0.86, 128, 1), 0.86),
  new THREE.MeshBasicMaterial({ map: strobeTex, transparent: true, toneMapped: false, depthWrite: false }));
// pantalla del reproductor de CD: tiempo y pista en verde de LCD
const lcd = (() => {
  const c = document.createElement('canvas'); c.width = 640; c.height = 128;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return { c, g: c.getContext('2d'), t, text: '', mat: new THREE.MeshBasicMaterial({ map: t, toneMapped: false }) };
})();
function drawLcd() {
  const s = slots[targetIndex()], isNow = current && s.id === current.id;
  const pos = isNow ? nowPos() : 0, dur = isNow ? current.duration || 0 : 0;
  const state = !isNow ? '■' : current.playing ? '▶' : '❚❚';
  const track = String(isNow && current.track_number ? current.track_number : 1).padStart(2, '0');
  const text = `${state}|${track}|${fmt(pos)}|${dur ? '-' + fmt(Math.max(0, dur - pos)) : ''}|${rpm}`;
  if (text === lcd.text) return;
  lcd.text = text;
  const { g, c } = lcd;
  g.fillStyle = '#061a14'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#5dffb4'; g.shadowColor = '#2dff9a'; g.shadowBlur = 12; g.textBaseline = 'middle';
  g.font = '700 30px ui-monospace, Consolas, monospace'; g.fillText(state, 26, 64);
  g.font = '600 18px ui-monospace, Consolas, monospace'; g.fillText('PISTA', 84, 40); g.font = '700 40px ui-monospace, Consolas, monospace'; g.fillText(track, 84, 78);
  g.font = '700 60px ui-monospace, Consolas, monospace'; g.fillText(fmt(pos), 210, 66);
  g.font = '600 26px ui-monospace, Consolas, monospace'; g.globalAlpha = 0.7; if (dur) g.fillText('-' + fmt(Math.max(0, dur - pos)), 470, 66); g.globalAlpha = 1;
  g.shadowBlur = 0;
  lcd.t.needsUpdate = true;
}
function pressButton(b) {
  b.userData.t = clock.t; wake();
  const act = b.userData.act;
  if (act === 'toggle') togglePlay();
  else if (act === 'play') { if (!isPlaying()) togglePlay(); }
  else if (act === 'stop') { if (isPlaying()) togglePlay(); }
  else if (act === 'next' || act === 'prev') command(act);
  else if (act === 'eject') { drop(discs[targetIndex()]); setStatus('Expulsando y volviendo a cargar el disco', 'ok', true); }
  else if (act === 'rec') shareCard(); // grabar = guardar la tarjeta de la canción
  else if (act === '33' || act === '45') { rpm = +act; try { localStorage.setItem('mono-rpm', act); } catch {} setStatus(`Plato a ${act === '33' ? '33⅓' : '45'} rpm`, 'ok', true); }
}
const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
function hitButton(e) {
  const r = glCanvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  return ray.intersectObjects(buttons, false).find((x) => shown(x.object))?.object || null;
}
function updateButtons() { // se hunden al pulsar y se quedan abajo si están "enclavados" (START, 33/45, ▶)
  let busy = false;
  for (const b of buttons) {
    if (!shown(b)) continue;
    const u = b.userData, age = clock.t - u.t, tap = age < 0.22 ? Math.sin(Math.PI * clamp(age / 0.22, 0, 1)) : 0;
    const depth = Math.max(u.latch?.() ? 0.7 : 0, tap);
    b.position.z = u.z0 - u.travel * depth;
    if (tap) busy = true;
  }
  return busy;
}

// Aparatos: un solo reproductor de DVD y una sola pletina, que se colocan en el disco del centro.
const CASE_OPEN = 0.5; // s: el estuche se abre antes de que el CD caiga en la bandeja
const SLEEVE = 1.0, SLEEVE_X = -1.75, SLEEVE_Z = 1.6; // s y posición: la funda llega y el vinilo sale de ella antes de caer al plato
const leadTime = () => (format === 'cd' ? CASE_OPEN : format === 'turntable' ? SLEEVE : 0);
const sleeveSlide = (d) => (format === 'turntable' && d.caseT != null ? smooth(clamp((clock.t - d.caseT - 0.3) / 0.7, 0, 1)) : 1);
const devices = { cd: new THREE.Group(), cassette: new THREE.Group(), vinyl: new THREE.Group(), jewel: new THREE.Group(), lid: null, booklet: null, shadow: null, tray: null, door: null, arm: null, armAngle: TT_REST, host: -1, t: 0 };
const SHADOW = { cd: [3.3, 3.5, 0], vinyl: [4.4, 3.4, 0.45], cassette: [3, 2.6, 0], turntable: [2.6, 2, 0.24] }; // ancho, alto, desplazamiento
function shadowTexture() { // sombra difusa barata (sin shadow maps): la silueta del aparato, muy difuminada
  const [c, g] = canvas(256);
  g.filter = 'blur(26px)'; g.fillStyle = 'rgba(0,0,0,.62)';
  g.beginPath(); g.roundRect(52, 52, 152, 152, 18); g.fill();
  return new THREE.CanvasTexture(c);
}
const smooth = (x) => x * x * (3 - 2 * x);
function updateDevices(dt) {
  const hi = targetIndex(), d = discs[hi];
  if (devices.host !== hi) { devices.host = hi; devices.t = clock.t; d.group.add(devices.cd, devices.cassette, devices.vinyl, devices.shadow, devices.jewel); d.forms.turntable.add(devices.sleeve); devices.armAngle = TT_REST; }
  const [sw, sh, sx] = SHADOW[format]; // sombra de contacto: cada aparato tiene su huella
  devices.shadow.scale.set(sw * 1.35, sh * 1.35, 1); devices.shadow.position.x = sx;
  devices.cd.visible = format === 'cd'; devices.cassette.visible = format === 'cassette'; devices.vinyl.visible = format === 'vinyl';
  devices.deckLed.material.color.setHex(hi !== playingIndex() ? 0x3a1210 : current?.playing ? 0x34d058 : 0xffb020);
  const s = 0.85 + 0.15 * smooth(clamp((clock.t - devices.t) / 0.3, 0, 1)); // aparece al cambiar de disco
  devices.cd.scale.setScalar(s); devices.cassette.scale.setScalar(s); devices.vinyl.scale.setScalar(s / 0.8);
  const t = d.insertT != null ? clock.t - d.insertT : 99;
  // brazo del vinilo: en reposo mientras se coloca el disco, luego avanza con la canción
  const p = hi === playingIndex() && current?.duration ? clamp(nowPos() / current.duration, 0, 1) : -1;
  const target = p < 0 || t < FALL + 0.35 ? TT_REST : armAngleFor(0.8 * (0.95 - 0.55 * p));
  devices.armAngle = reduced ? target : damp(devices.armAngle, target, 3, dt);
  devices.arm.rotation.z = devices.armAngle;
  devices.arm.position.z = 0.06 + 0.05 * clamp(Math.abs(devices.armAngle - target) * 4, 0, 1); // se levanta para viajar
  devices.strobe.rotation.z = d.spin.rotation.z;
  if (format === 'cd') drawLcd();
  mats.led.color.setHex(isPlaying() ? 0xff3b30 : 0x4a1410); // luz encendida mientras suena
  const pressing = updateButtons();
  const armMoving = format === 'vinyl' && Math.abs(devices.armAngle - target) > 1e-3;
  devices.tray.position.y = 1.25 * (1 - smooth(clamp(t / 0.32, 0, 1))); // la bandeja sale del aparato
  // la puerta se abre, entra la cinta y se cierra con un pequeño golpe
  const open = t < 0.15 ? t / 0.15 : t < FALL + 0.1 ? 1 : 1 - easeOutBack(clamp((t - FALL - 0.1) / 0.35, 0, 1));
  devices.door.rotation.x = Math.max(-0.04, 1.05 * open);
  // estuche: se abre como un libro (libreto = portada), el disco sale y cae en la bandeja, y el estuche se aparta
  const ct = d.caseT != null ? clock.t - d.caseT : 99, J = devices.jewel;
  J.visible = format === 'cd' && ct < CASE_OPEN + 0.55 && d.artMats[0].map !== blank;
  if (J.visible) {
    if (d.tapeSrc && devices.booklet.material.map !== d.tapeSrc) devices.booklet.material.map = d.tapeSrc; // el libreto lleva la portada, no el disco
    devices.lid.rotation.y = -2.5 * smooth(clamp(ct / CASE_OPEN, 0, 1));
    const away = smooth(clamp((ct - CASE_OPEN - 0.05) / 0.45, 0, 1));
    J.position.set(-1.6 * away, 0.3 - 0.7 * away, 1.8 - 0.5 * away); J.rotation.set(0.6, 0, -0.5 * away); J.scale.setScalar(1 - 0.6 * away);
  }
  const S = devices.sleeve; // funda: entra, el disco sale deslizándose y se aparta mientras el disco cae
  S.visible = format === 'turntable' && ct < SLEEVE + 0.55 && !!d.tapeSrc;
  if (S.visible) {
    if (devices.sleeveCover.map !== d.tapeSrc) devices.sleeveCover.map = d.tapeSrc;
    const come = 1 - smooth(clamp(ct / 0.3, 0, 1)), away = smooth(clamp((ct - SLEEVE - 0.05) / 0.45, 0, 1));
    S.position.set(SLEEVE_X - 0.9 * come - 1.3 * away, 0.3 * come - 0.7 * away, SLEEVE_Z + 0.5 * come - 0.5 * away);
    S.rotation.set(0, 0.35 * come, -0.35 * away); S.scale.setScalar(1 - 0.5 * away);
  }
  if (ct >= leadTime() + 0.55) d.caseT = null;
  return t < 99 || ct < 99 || clock.t - devices.t < 0.3 || armMoving || pressing;
}

const SPREAD = { vinyl: 1.55, cd: 1.3 };
function targetPose(m, mobile) {
  const near = 1 - clamp(Math.abs(m), 0, 1), k = SPREAD[format] || 1; // más separación si el del centro va en su aparato
  // con la letra abierta, los vecinos salen de la vista: a la derecha tapaban la letra y a la izquierda el título
  const away = lyricsOn && !mobile && !isWidget && !ambient ? 6 * Math.sign(m) * clamp(Math.abs(m) - 0.3, 0, 1) : 0;
  if (mobile) {
    const a = Math.min(Math.abs(m), 2.5);
    return { x: 2.2 * k * m, y: -a, z: -0.5 * a, yaw: 0, s: 0.6 + 0.9 * near };
  }
  const th = 0.35 * m;
  return { x: Math.sin(th) * 2.3 * 2.4 * k + away, y: 0.06 * near, z: (1 - Math.cos(th)) * 2.4, yaw: -th, s: 0.8 + 0.2 * near };
}

// ---------- carga de portadas ----------
const texCache = new Map(); // clave -> Promise<Texture>
function printTexture(slot) {
  const key = slot.img || 'ph:' + slot.id;
  if (!texCache.has(key)) texCache.set(key, (async () => {
    const S = 1024, [c, g] = canvas(S);
    const placeholder = (note) => {
      g.fillStyle = '#e9eaee'; g.fillRect(0, 0, S, S);
      g.fillStyle = '#111'; g.font = '600 56px system-ui'; g.textAlign = 'center';
      g.fillText((note || slot.title).slice(0, 22), S / 2, S * 0.72); // la caché va por URL: el aviso no lleva título ajeno
    };
    if (slot.img) {
      try {
        const img = new Image();
        img.src = slot.img;
        await img.decode();
        g.imageSmoothingQuality = 'high'; // las de 300 px (Windows) se amplían suaves, sin escalones
        const s = Math.max(S / img.naturalWidth, S / img.naturalHeight); // recorte "cover" a cuadrado
        g.drawImage(img, (S - img.naturalWidth * s) / 2, (S - img.naturalHeight * s) / 2, img.naturalWidth * s, img.naturalHeight * s);
      } catch (e) {
        console.warn('No se pudo cargar la portada', slot.img, e);
        placeholder('Portada no disponible'); // el disco nunca queda en blanco
      }
    } else placeholder();
    const mini = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); // colores de la portada para los discos
    mini.canvas.width = mini.canvas.height = 24; mini.drawImage(c, 0, 0, 24, 24);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    t.userData.pal = palette(mini.getImageData(0, 0, 24, 24).data);
    return t;
  })());
  return texCache.get(key);
}

// Reverso: etiqueta "lado B" (papel con los datos) y texto impreso alrededor del CD. Se dibujan al momento, sin red.
const backCache = new Map(); // id -> [etiqueta, impreso]
function backTextures(slot) {
  if (backCache.has(slot.id)) return backCache.get(slot.id);
  const S = 512, k = S / 2, info = [slot.title, artistsOf(slot), slot.album].filter((x) => x && x !== '—');
  const [c1, g] = canvas(S); // etiqueta: el texto cabe en la franja central (cassette) y en el círculo (vinilo)
  g.fillStyle = '#f2efe7'; g.fillRect(0, 0, S, S);
  g.fillStyle = '#111'; g.textAlign = 'center'; g.textBaseline = 'middle';
  // el centro (y 0.45–0.55) queda libre: ahí va el agujero del vinilo
  g.font = '600 17px system-ui'; g.fillText('SIDE B  ·  STEREO', k, S * 0.31);
  g.beginPath(); g.arc(S * 0.15, S * 0.5, S * 0.06, 0, TAU); g.fill(); // la "B" de la cara, como en las cintas de verdad
  g.fillStyle = '#f2efe7'; g.font = '800 44px system-ui'; g.fillText('B', S * 0.15, S * 0.505); g.fillStyle = '#111';
  g.font = '700 40px system-ui'; g.fillText(fitText(g, slot.title, S * 0.7), k, S * 0.39);
  g.fillRect(S * 0.3, S * 0.435, S * 0.4, 2);
  g.font = '500 26px system-ui'; g.fillStyle = '#444';
  g.fillText(fitText(g, artistsOf(slot), S * 0.72), k, S * 0.6);
  g.font = 'italic 400 21px system-ui'; g.fillText(fitText(g, slot.album && slot.album !== '—' ? slot.album : '', S * 0.62), k, S * 0.67);
  const [c2, h] = canvas(S); // impreso del CD: texto en anillo junto al borde y una línea junto al centro
  h.fillStyle = 'rgba(28,34,46,.78)'; // tinta oscura: se lee sobre la plata h.textAlign = 'center'; h.textBaseline = 'middle';
  const ring = (text, r, px, weight) => {
    h.font = `${weight} ${px}px system-ui`;
    const unit = text + '   •   ', w = h.measureText(unit).width, n = Math.max(1, Math.floor(TAU * r / w));
    const all = unit.repeat(n), step = TAU / n / unit.length;
    [...all].forEach((ch, j) => {
      const a = -Math.PI / 2 + j * step;
      h.save(); h.translate(k + Math.cos(a) * r, k + Math.sin(a) * r); h.rotate(a + Math.PI / 2); h.fillText(ch, 0, 0); h.restore();
    });
  };
  ring(info.join('  —  ').toUpperCase(), k * 0.9, 14, 600);
  ring('SIDE B  ·  DIGITAL AUDIO  ·  ' + (slot.title || '').toUpperCase(), k * 0.3, 10, 500);
  const [c3, v] = canvas(S); // vinilo: banda oscura al borde de la etiqueta con el título en anillo
  v.strokeStyle = 'rgba(8,8,10,.62)'; v.lineWidth = k * 0.2; v.beginPath(); v.arc(k, k, k * 0.86, 0, TAU); v.stroke();
  v.strokeStyle = 'rgba(255,255,255,.35)'; v.lineWidth = 1.5; v.beginPath(); v.arc(k, k, k * 0.765, 0, TAU); v.stroke();
  v.fillStyle = 'rgba(255,255,255,.92)'; v.textAlign = 'center'; v.textBaseline = 'middle';
  const arc = (text, r, px) => {
    v.font = `700 ${px}px system-ui`;
    const unit = text + '   ●   ', w = v.measureText(unit).width, n = Math.max(1, Math.floor(TAU * r / w)), all = unit.repeat(n), step = TAU / n / unit.length;
    [...all].forEach((ch, j) => { const a = -Math.PI / 2 + j * step; v.save(); v.translate(k + Math.cos(a) * r, k + Math.sin(a) * r); v.rotate(a + Math.PI / 2); v.fillText(ch, 0, 0); v.restore(); });
  };
  arc(['LADO A', slot.title, artistsOf(slot)].filter(Boolean).join('  ·  ').toUpperCase(), k * 0.865, 20);
  const tex = [c1, c2, c3].map((c) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  });
  backCache.set(slot.id, tex);
  return tex;
}

// Etiqueta de papel del cassette: portada entera a la izquierda de la ventana, título arriba y franjas de su color.
// Medidas en píxeles = milésimas de unidad (etiqueta 1,4 × 0,64; la ventana ocupa x 360–1040, y 230–490).
const tapeCache = new Map(); // id|portada -> textura
function tapeTexture(slot, coverTex) {
  const key = [slot.id, slot.img || '', artistsOf(slot)].join('|');
  if (tapeCache.has(key)) return tapeCache.get(key);
  const c = document.createElement('canvas'); c.width = 1400; c.height = 640;
  const g = c.getContext('2d'), img = coverTex.image;
  const one = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); // color medio de la portada
  one.canvas.width = one.canvas.height = 1; one.drawImage(img, 0, 0, 1, 1);
  const [r, gg, b] = one.getImageData(0, 0, 1, 1).data, ink = `rgb(${r * 0.55 | 0},${gg * 0.55 | 0},${b * 0.55 | 0})`;
  g.fillStyle = '#f1ece1'; g.fillRect(0, 0, 1400, 640);
  for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(90,70,40,${Math.random() * 0.05})`; g.fillRect(Math.random() * 1400, Math.random() * 640, 2, 2); } // fibra del papel
  // portada completa y centrada, con un marco fino
  g.save(); g.shadowColor = 'rgba(0,0,0,.25)'; g.shadowBlur = 10; g.shadowOffsetY = 3;
  g.drawImage(img, 40, 205, 290, 290); g.restore();
  g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 2; g.strokeRect(40, 205, 290, 290);
  // título y artista en la franja de arriba
  g.textBaseline = 'alphabetic'; g.fillStyle = '#16140f'; g.font = '800 66px system-ui, sans-serif';
  g.fillText(fitText(g, slot.title || '', 1300), 44, 108);
  g.fillStyle = '#5b5446'; g.font = '500 40px system-ui, sans-serif';
  g.fillText(fitText(g, [artistsOf(slot), slot.album !== '—' && slot.album].filter(Boolean).join('  ·  '), 1300), 46, 168);
  g.strokeStyle = 'rgba(40,30,20,.18)'; g.lineWidth = 2; for (const y of [190]) { g.beginPath(); g.moveTo(40, y); g.lineTo(1360, y); g.stroke(); }
  // lado A a la derecha de la ventana
  g.strokeStyle = ink; g.lineWidth = 6; g.beginPath(); g.roundRect(1110, 245, 190, 190, 22); g.stroke();
  g.fillStyle = ink; g.textAlign = 'center'; g.font = '900 150px system-ui, sans-serif'; g.fillText('A', 1205, 395);
  g.font = '700 26px system-ui, sans-serif'; g.fillText(slot.dur ? `STEREO · ${fmt(slot.dur)}` : 'STEREO · 60 MIN', 1205, 480); // duración real de la canción g.textAlign = 'left';
  // franjas de color abajo, como las cintas de toda la vida
  [[1, 0], [0.75, 1], [0.5, 2]].forEach(([k, j]) => {
    g.fillStyle = `rgb(${Math.min(255, r * k + 255 * (1 - k)) | 0},${Math.min(255, gg * k + 255 * (1 - k)) | 0},${Math.min(255, b * k + 255 * (1 - k)) | 0})`;
    g.fillRect(360, 525 + j * 30, 1000, 22);
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  tapeCache.set(key, t);
  return t;
}

// Cara del CD: la portada de borde a borde bajo laca holográfica, y una banda de cristal oscuro junto al borde con los datos
// completos: título arriba, todos los artistas abajo y, por dentro, álbum, año, pista y duración.
const cdCache = new Map(); // id|portada|artistas|año -> textura
function arcText(g, text, k, r, px, bottom, weight = 800) { // texto en arco: arriba se lee por fuera, abajo derecho; encoge antes de cortar
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const maxA = Math.PI * 0.9, fits = (t, p) => { g.font = `${weight} ${p}px system-ui, sans-serif`; return g.measureText(t).width / r <= maxA; };
  let t = text, size = px;
  while (size > px * 0.55 && !fits(t, size)) size -= 1;
  while (t.length > 2 && !fits(t, size)) t = t.slice(0, -2) + '…';
  const w = [...t].map((ch) => g.measureText(ch).width), dir = bottom ? -1 : 1;
  let a = (bottom ? Math.PI / 2 : -Math.PI / 2) - dir * w.reduce((x, y) => x + y, 0) / r / 2;
  [...t].forEach((ch, j) => {
    a += dir * w[j] / r / 2;
    g.save(); g.translate(k + Math.cos(a) * r, k + Math.sin(a) * r); g.rotate(a + dir * Math.PI / 2); g.fillText(ch, 0, 0); g.restore();
    a += dir * w[j] / r / 2;
  });
}
function cdTexture(slot, coverTex) {
  const who = artistsOf(slot), key = [slot.id, slot.img || '', who, slot.year || ''].join('|');
  if (cdCache.has(key)) return cdCache.get(key);
  for (const [old, t] of cdCache) if (old.startsWith(slot.id + '|')) { t.dispose(); cdCache.delete(old); } // la versión con menos datos
  const S = 1024, k = S / 2, [c, g] = canvas(S);
  g.drawImage(coverTex.image, 0, 0, S, S);
  const band = g.createRadialGradient(k, k, 0.74 * k, k, k, 0.94 * k);
  band.addColorStop(0, 'rgba(0,0,0,0)'); band.addColorStop(0.3, 'rgba(0,0,0,.58)'); band.addColorStop(1, 'rgba(0,0,0,.72)');
  g.fillStyle = band; g.beginPath(); g.arc(k, k, 0.94 * k, 0, TAU); g.arc(k, k, 0.74 * k, 0, TAU, true); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1.5;
  for (const r of [0.798, 0.93]) { g.beginPath(); g.arc(k, k, r * k, 0, TAU); g.stroke(); }
  const details = [slot.album !== '—' && slot.album, slot.year, slot.n && `${T('Pista')} ${slot.n}${slot.total ? '/' + slot.total : ''}`, slot.dur && fmt(slot.dur)].filter(Boolean).join('  ·  ');
  g.fillStyle = '#fff';
  arcText(g, titleOf(slot).toUpperCase(), k, 0.868 * k, 40);
  arcText(g, who, k, 0.868 * k, 32, true, 700);
  g.fillStyle = 'rgba(255,255,255,.78)';
  if (details) arcText(g, details, k, 0.77 * k, 19, true, 600);
  arcText(g, 'SIDE B  ·  STEREO', k, 0.77 * k, 15, false, 700);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  cdCache.set(key, t);
  return t;
}
function tintVinyl(d, pal) { // vinilo del color de la portada (oscurecido, como la pasta de color); portada gris: negro clásico
  const c = pal.vivid ? new THREE.Color().setRGB(...pal.main.map((v) => v / 255), THREE.SRGBColorSpace).multiplyScalar(0.75) : new THREE.Color(0x0c0c0e);
  d.vin.forEach((m, j) => m.color.copy(c).multiplyScalar(j ? 0.7 : 1));
}

let tapeJob = 0;
async function ensureTapes() { // las etiquetas del cassette leen la portada de la GPU (≈45 ms cada una): solo si se ve el cassette, y de una en una
  if (format !== 'cassette') return;
  const job = ++tapeJob, order = discs.map((_, i) => i).sort((a, b) => Math.abs(a - sel) - Math.abs(b - sel)); // primero las de delante
  for (const i of order) {
    const d = discs[i];
    if (!d.tapeSrc || d.tapeFor === d.tapeSrc) continue;
    d.artMats[2].map = tapeTexture(slots[i], d.tapeSrc); d.tapeFor = d.tapeSrc; wake();
    await new Promise(requestAnimationFrame); // un fotograma entre etiqueta y etiqueta: sin tirones
    if (job !== tapeJob || format !== 'cassette') return;
  }
}
function assignTextures() {
  slots.forEach((slot, i) => { const [a, b, c] = backTextures(slot); discs[i].backMats[0].map = a; discs[i].backMats[1].map = b; discs[i].backMats[2].map = c; });
  const ids = new Set(slots.map((s) => s.id));
  for (const [id, ts] of backCache) if (!ids.has(id)) { ts.forEach((t) => t.dispose()); backCache.delete(id); }
  for (const cache of [tapeCache, cdCache]) for (const [k, t] of cache) if (!ids.has(k.split('|')[0])) { t.dispose(); cache.delete(k); }
  const used = new Set(slots.map((s) => s.img || 'ph:' + s.id));
  slots.forEach((slot, i) => {
    const key = slot.img || 'ph:' + slot.id;
    printTexture(slot).then((t) => {
      const now = slots[i].img || 'ph:' + slots[i].id;
      if (now === key) { const d = discs[i], [f, l] = d.artMats; f.map = cdTexture(slots[i], t); l.map = t; d.tapeSrc = t; tintVinyl(d, t.userData.pal); ensureTapes(); wake(); }
    }).catch((e) => console.warn('No se pudo cargar la portada', slot.img, e));
  });
  for (const [key, p] of texCache) if (!used.has(key)) { p.then((t) => t.dispose()).catch(() => {}); texCache.delete(key); }
}

// ---------- selección ----------
const FALL = 0.42, SETTLE = 1.3; // entrada: segundos de caída y de asentarse
let impact = null; // trazos de tinta al tocar fondo: { t, i, seed }
const pulses = []; let bassAvg = 0, lastPulse = 0; // anillos que salen del disco en cada golpe de graves
const VIZ = ['ring', 'wave', 'dots'], VIZ_NAMES = { ring: 'anillo', wave: 'onda', dots: 'puntos' };
let viz = 'ring';
try { const v = localStorage.getItem('mono-viz'); if (VIZ.includes(v)) viz = v; } catch {}
const easeOutBack = (k) => 1 + 2.70158 * (k - 1) ** 3 + 1.70158 * (k - 1) ** 2;
const bez = (s, a, b) => 3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3;
function ease(t) { // cubic-bezier(.32,.72,0,1)
  let lo = 0, hi = 1, s = t;
  for (let i = 0; i < 22; i++) { if (bez(s, 0.32, 0) < t) lo = s; else hi = s; s = (lo + hi) / 2; }
  return bez(s, 0.72, 1);
}
const targetIndex = () => (tween ? tween.to : clamp(Math.round(sel), 0, N - 1));
function drop(d) { // arranca la entrada tipo moneda en ese disco
  if (reduced) return;
  const lead = leadTime(); // CD: primero se abre su estuche; vinilo: sale de su funda
  Object.assign(d, { insertT: clock.t + lead, dropT0: clock.t, landed: false, caseT: lead ? clock.t : null });
  d.flip.rotation.x = 0; d.ttSpin.rotation.set(0, 0, d.ttSpin.rotation.z);
}
function goTo(i) {
  i = clamp(Math.round(i), 0, N - 1);
  lastInteract = performance.now();
  if (i !== targetIndex()) drop(discs[i]); // al cambiar de disco, el nuevo cae en su sitio
  if (reduced) { sel = prevSel = i; tween = null; } else tween = { from: sel, to: i, t0: clock.t, dur: 0.46 };
  updateMeta(); wake();
}
const step = (dir) => goTo(targetIndex() + dir);

function flipActive() {
  const d = discs[targetIndex()];
  d.flipTarget = d.flipTarget ? 0 : Math.PI;
  d.released = clock.t;
  if (reduced) { d.flipAngle = d.flipTarget; d.flipVel = 0; }
  wake();
}

// ---------- bucle ----------
let running = false, idleFor = 0, due = 0;
function wake() {
  if (running || paused || sleeping || document.hidden || !onscreen || lost || !discs.length) return;
  running = true; idleFor = 0; due = 0; clock.last = performance.now();
  requestAnimationFrame(frame);
}

// Si los fotogramas tardan de media más de ~22 ms durante 2 s: bajar la resolución a 1× y, si sigue lento, a 30 fps.
const perf = { t0: 0, n: 0, sum: 0, prev: 0 };
function adaptQuality(now) {
  const ft = perf.prev ? now - perf.prev : 0;
  perf.prev = now;
  if (minFrame > 20 || !ft || ft > 200) return; // ya en mínimo, o hubo una pausa
  perf.sum += ft; perf.n++;
  if (perf.n >= 120) {
    if (perf.sum / perf.n > 22) {
      if (dprCap > 1) { dprCap = 1; resize(); } else minFrame = 1000 / 31;
    }
    perf.sum = 0; perf.n = 0;
  }
}

let lastBeat = -1;
const glowEl = $('glow');
let unfocused = false; // ventana sin foco (o el widget sobre el escritorio): basta con 30 fps
function frame(now) {
  // cita para el siguiente fotograma: ~60 fps estables en monitores de 60, 120 o 144 Hz (comparar con el
  // último fotograma daba 48 fps: cualquier temblor de 0,1 ms hacía saltar uno)
  const target = unfocused ? Math.max(minFrame, 1000 / 31) : minFrame;
  if (now < due - 2) { requestAnimationFrame(frame); return; }
  due = now - due > target ? now + target : due + target;
  const dt = Math.min((now - clock.last) / 1000, 1 / 20); // sin saltos tras pausas
  clock.last = now; clock.t += dt;
  const busy = update(dt);
  const beat = reduced ? 0 : Math.min(1, bassSm * 1.4); // el fondo late con los graves
  if (Math.abs(beat - lastBeat) > 0.03) { lastBeat = beat; glowEl.style.opacity = (0.45 + beat * 0.55).toFixed(2); } // solo opacity: lo mueve la GPU
  renderer.render(scene, camera);
  drawInk(dt);
  adaptQuality(now);
  idleFor = busy ? 0 : idleFor + dt;
  if (idleFor > 1 || paused || sleeping || document.hidden || !onscreen || lost) { running = false; return; }
  requestAnimationFrame(frame);
}

const playingIndex = () => (current?.playing && slots[0].id === current.id ? 0 : -1);

function update(dt) {
  let busy = updateSwap();
  if (tween) {
    const p = clamp((clock.t - tween.t0) / tween.dur, 0, 1);
    sel = tween.from + (tween.to - tween.from) * ease(p);
    if (p >= 1) { sel = tween.to; tween = null; }
    busy = true;
  }
  const raw = (sel - prevSel) / Math.max(dt, 1e-3);
  prevSel = sel;
  selVel = reduced ? 0 : damp(selVel, raw, 12, dt);
  const moving = !!tween || drag?.mode === 'carousel' || Math.abs(selVel) > 0.002;
  if (Math.abs(selVel) > 0.002) busy = true;
  const lean = clamp(0.055 * selVel, -0.3, 0.3), bank = 0.32 * lean, dip = Math.min(0.09, 0.014 * Math.abs(selVel));

  for (let i = 0; i < 48; i++) bandsSm[i] = damp(bandsSm[i], audio.bands[i], audio.bands[i] > bandsSm[i] ? 28 : 7, dt);
  bassSm = damp(bassSm, audio.bass, audio.bass > bassSm ? 30 : 8, dt);
  bassAvg = damp(bassAvg, audio.bass, 1.5, dt);
  if (!reduced && audio.bass > 0.45 && audio.bass > bassAvg * 1.3 && clock.t - lastPulse > 0.3) { // golpe: el grave salta sobre su media
    lastPulse = clock.t; pulses.push(clock.t); if (pulses.length > 4) pulses.shift();
  }
  const playing = playingIndex(), active = clamp(Math.round(sel), 0, N - 1);

  discs.forEach((d, i) => {
    const m = i - sel, t = targetPose(m, isMobile);
    const rate = moving ? Math.max(6.5, 15 - 1.15 * Math.abs(m)) : 11;
    for (const k in t) {
      d.cur[k] = reduced ? t[k] : damp(d.cur[k], t[k], rate, dt);
      if (Math.abs(d.cur[k] - t[k]) > 1e-4) busy = true;
    }
    const live = i === playing && i === active && !reduced && !paused;
    d.group.visible = Math.abs(m) < (isWidget || ambient || current || (lyricsOn && !isMobile) ? 0.6 : 3.2); // con Spotify sonando o la letra abierta, solo el del centro
    d.group.position.set(d.cur.x, d.cur.y - dip, d.cur.z);
    d.group.rotation.set(0, d.cur.yaw + lean, bank);
    d.group.scale.setScalar(d.cur.s * (live ? 1 + bassSm * 0.035 : 1));
    // giro con arranque y frenada suaves, como el motor de un reproductor (vinilo a 33⅓ rpm)
    const groove = clamp(bassAvg / 0.55, 0, 1); // energía de la canción (graves medios de los últimos segundos): lenta → despacio, movida → rápido
    const want = i === playing ? (format === 'cassette' ? 1.4 + groove * 3.6 + bassSm : format === 'cd' ? 0.5 + groove * 4 + bassSm * 0.8 : (rpm === 45 ? 4.71 : 3.49) * (0.8 + 0.45 * groove)) : 0;
    d.spinRate = reduced ? 0 : damp(d.spinRate, want, 2.5, dt);
    if (d.spinRate > 0.005) {
      if (format === 'turntable') d.ttSpin.rotation.z -= dt * d.spinRate;
      else if (format !== 'cassette') d.spin.rotation.z -= dt * d.spinRate;
      busy = true;
    }

    d.sheen.rotation.z = 0.06 * d.spin.rotation.z; // el brillo apenas se mueve: los surcos pasan por debajo
    d.ttSheen.rotation.z = 0.06 * d.ttSpin.rotation.z; d.ttSheen.position.set(d.ttSpin.position.x, 0, d.ttSpin.position.z + 0.0005);
    if (!(drag?.mode === 'rotate' && drag.index === i)) { // muelle amortiguado (frecuencia 9.5, amortiguación 12)
      const off = d.flipAngle - d.flipTarget;
      if (Math.abs(off) > 1e-3 || Math.abs(d.flipVel) > 1e-3) {
        d.flipVel += (-9.5 * 9.5 * off - 12 * d.flipVel) * dt;
        d.flipAngle += d.flipVel * dt;
        if (clock.t - d.released > 1.2) { d.flipAngle = d.flipTarget; d.flipVel = 0; }
        busy = true;
      }
    } else busy = true;
    d.flip.rotation.y = d.flipAngle;
    if (d.insertT == null) d.flip.position.z = 0.22 * Math.abs(Math.sin(d.flipAngle)); // se levanta al voltearse, como en la mano
    if (d.insertT != null) { // entrada: cae y se asienta como una moneda sobre la mesa
      const t = clock.t - d.insertT, tt = format === 'turntable', box = format === 'cassette';
      const obj = tt ? d.ttSpin : d.flip;
      const waiting = d.artMats[0].map === blank && clock.t - d.dropT0 < 1.5; // no entra en blanco: espera la portada
      d.flip.visible = d.ttSpin.visible = true; obj.visible = !waiting;
      if (waiting) { d.insertT = clock.t + (d.caseT != null ? leadTime() : 0); if (d.caseT != null) d.caseT = clock.t; }
      if (t < FALL) { // caída con gravedad, inclinado
        const g = t < 0 ? 1 : 1 - (t / FALL) ** 2; // t < 0: aún dentro del estuche
        if (tt) { d.ttSpin.position.z = 0.007 + SLEEVE_Z * g; d.ttSpin.position.x = SLEEVE_X * (1 - sleeveSlide(d)); } // dentro de la funda, luego hacia el plato
        else { d.flip.position.set(0, 0.3 * g, 1.8 * g); d.flip.rotation.x = 0.6 * g; } // se coloca en la bandeja, la pletina o el plato
      } else {
        const w = t - FALL, A = (tt ? 0.07 : box ? 0.12 : 0.2) * Math.exp(-3.4 * w);
        if (!d.landed) { d.landed = true; d.flip.position.set(0, 0, 0); d.ttSpin.position.set(0, 0, 0.007); impact = { t: clock.t, i, seed: Math.random() * 99 }; }
        if (box) obj.rotation.x = A * Math.sin(22 * w); // la caja cabecea sobre su canto
        else { // disco de Euler: al bajar la inclinación, el bamboleo se acelera
          const phi = 8 * w + 9 * w * w;
          obj.rotation.x = A * Math.sin(phi);
          obj.rotation.y = (tt ? 0 : d.flipAngle) + A * Math.cos(phi);
        }
        if (w > SETTLE) { d.insertT = null; d.landed = false; obj.rotation.x = 0; if (tt) obj.rotation.y = 0; }
      }
      scene.environmentRotation.y = 0.9 * Math.sin(Math.PI * clamp(t / (FALL + 0.7), 0, 1)); // un destello cruza la superficie
      busy = true;
    }
    if (format === 'cassette') { // radios de la cinta: 0.098 llena, 0.05 vacía (cabe en la ventana)
      const p = i === playing && current?.duration ? clamp(nowPos() / current.duration, 0, 1) : 0.5;
      const rad = [0.098 - 0.048 * p, 0.05 + 0.048 * p], wind = i === active ? windRate() : 0;
      if (wind) busy = true;
      d.tapes.forEach((t, k) => { t.scale.setScalar(rad[k]); tapeLead(d.leads[k], k ? 1 : -1, rad[k]); });
      // la cinta pasa por el cabezal a velocidad fija: la bobina con menos cinta gira más rápido
      d.reels.forEach((r, k) => { r.rotation.z -= dt * (d.spinRate + wind) * 0.074 / rad[k]; });
      if (live) d.group.position.y += 0.004 * bassSm * Math.sin(clock.t * 71); // tiembla un poco con los graves
    }
    if (format === 'turntable') { // brazo: de la primera a la última pista según avanza la canción
      const p = i === playing && current?.duration ? clamp(nowPos() / current.duration, 0, 1) : -1;
      const placing = d.insertT != null && clock.t - d.insertT < FALL + 0.35; // el brazo se acerca cuando el disco ya está en el plato
      const target = p < 0 || placing ? TT_REST : armAngleFor(0.8 * (0.95 - 0.55 * p));
      d.armAngle = reduced ? target : damp(d.armAngle, target, 3, dt);
      d.arm.rotation.z = d.armAngle;
      d.arm.position.z = 0.06 + 0.05 * clamp(Math.abs(d.armAngle - target) * 4, 0, 1);
      if (Math.abs(d.armAngle - target) > 1e-3) busy = true;
    }
  });
  if (updateDevices(dt)) busy = true;
  return busy || hover.on || (playing === active && audio.level > 0.001);
}

// ---------- capa 2D: garabato y anillo de espectro ----------
const hover = { on: false, t0: 0, jt: -1, jit: [[], []], start: [0, 0], sweep: [0, 0] };
const smM = new THREE.Matrix4(), tmpV = new THREE.Vector3();
let smInit = false, W = 1, H = 1, DPR = 1;

function setHover(v) {
  if (reduced) v = false;
  if (v === hover.on) return;
  hover.on = v;
  if (v) {
    hover.t0 = clock.t; hover.jt = -1;
    for (let L = 0; L < 2; L++) { hover.start[L] = Math.random() * TAU; hover.sweep[L] = TAU + Math.random() * 0.4; }
  }
  wake();
}

function proj(lx, ly) {
  tmpV.set(lx, ly, 0).applyMatrix4(smM).project(camera);
  return [(tmpV.x * 0.5 + 0.5) * W, (-tmpV.y * 0.5 + 0.5) * H];
}

function drawInk(dt) {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, W, H);
  if (reduced) return;
  const active = clamp(Math.round(sel), 0, N - 1), M = discs[active].group.matrixWorld;
  if (!smInit) { smM.copy(M); smInit = true; }
  const a = 1 - Math.exp(-15 * dt);
  for (let k = 0; k < 16; k++) smM.elements[k] += (M.elements[k] - smM.elements[k]) * a;
  const [cx, cy] = proj(0, 0), [rx, ry] = proj(1, 0), [ux, uy] = proj(0, 1);
  const R = (Math.hypot(rx - cx, ry - cy) + Math.hypot(ux - cx, uy - cy)) / 2;
  ctx.strokeStyle = inkColor; ctx.lineCap = 'round'; ctx.lineJoin = 'round';

  if (active === playingIndex() && audio.level > 0.001) { // anillo de espectro en el plano del disco
    ctx.lineWidth = Math.max(1, R * 0.01);
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    const tt = format === 'turntable', r0 = tt ? 0.62 : 1.06;
    for (let k = 0; k < 96; k++) {
      const b = bandsSm[k < 48 ? k : 95 - k], ang = Math.PI / 2 - (k / 96) * TAU, r1 = r0 + 0.025 + (tt ? 0.16 : 0.3) * b;
      const [x1, y1] = proj(Math.cos(ang) * r1, Math.sin(ang) * r1);
      if (viz === 'wave') { if (k) ctx.lineTo(x1, y1); else ctx.moveTo(x1, y1); } // contorno cerrado que respira
      else if (viz === 'dots') { ctx.moveTo(x1 + 0.01, y1); ctx.lineTo(x1, y1); } // con lineCap redondo, un punto
      else { const [x0, y0] = proj(Math.cos(ang) * r0, Math.sin(ang) * r0); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); }
    }
    if (viz === 'wave') ctx.closePath();
    if (viz === 'dots') ctx.lineWidth = Math.max(2, R * 0.022);
    ctx.stroke();
    // golpes de graves: anillos que se expanden y se apagan en el plano del disco
    ctx.lineWidth = Math.max(1, R * 0.006);
    for (const t0 of pulses) {
      const age = clock.t - t0;
      if (age > 0.7) continue;
      const rr = r0 + 0.05 + age * 0.6;
      ctx.globalAlpha = 0.45 * (1 - age / 0.7);
      ctx.beginPath();
      for (let k = 0; k <= 48; k++) { const ang = (k / 48) * TAU, [x, y] = proj(Math.cos(ang) * rr, Math.sin(ang) * rr); if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  if (impact && impact.i === active) { // trazos a mano en el punto de contacto (abajo), crecen y se borran
    const age = clock.t - impact.t;
    if (age > 0.5) impact = null;
    else {
      const R0 = { cd: 1.22, vinyl: 1.22, cassette: 0.56, turntable: 0.7 }[format], grow = Math.min(1, age / 0.1);
      ctx.globalAlpha = 1 - age / 0.5; ctx.lineWidth = Math.max(1.2, R * 0.014);
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const rnd = (n) => { const x = Math.sin(impact.seed * 13.1 + k * 7.7 + n * 3.3) * 43758.5; return x - Math.floor(x); };
        const ang = -Math.PI / 2 + (k - 2.5) * 0.24 + (rnd(1) - 0.5) * 0.12;
        const r0 = R0 + 0.03 + age * 0.25, r1 = r0 + (0.1 + rnd(2) * 0.12) * grow;
        const [x0, y0] = proj(Math.cos(ang) * r0, Math.sin(ang) * r0), [x1, y1] = proj(Math.cos(ang) * r1, Math.sin(ang) * r1);
        ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
      }
      ctx.stroke(); ctx.globalAlpha = 1;
    }
  }
  if (!hover.on) return;
  if (clock.t - hover.jt >= 0.1) { // nuevo temblor a 10 Hz
    hover.jt = clock.t;
    hover.jit = [0, 1].map(() => Array.from({ length: 24 }, () => (Math.random() * 2 - 1) * 0.028));
  }
  const p = 1 - (1 - clamp((clock.t - hover.t0) / 0.68, 0, 1)) ** 3;
  ctx.lineWidth = Math.max(1, R * 0.012);
  for (let L = 0; L < 2; L++) {
    const jit = hover.jit[L], S = 120, n = Math.ceil(S * p);
    ctx.beginPath();
    for (let j = 0; j <= n; j++) {
      const ang = hover.start[L] + hover.sweep[L] * (j / S) * Math.min(1, p * S / Math.max(n, 1));
      const f = (((ang / TAU) * 24) % 24 + 24) % 24, i0 = Math.floor(f), w = (1 - Math.cos((f - i0) * Math.PI)) / 2;
      const r = (format === 'turntable' ? 1.32 : 1) + 0.06 + L * 0.045 + jit[i0] * (1 - w) + jit[(i0 + 1) % 24] * w;
      const [x, y] = proj(Math.cos(ang) * r, Math.sin(ang) * r);
      j ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.stroke();
  }
}

// ---------- ajuste al viewport ----------
function resize() {
  W = stage.clientWidth; H = stage.clientHeight; DPR = Math.min(devicePixelRatio || 1, dprCap);
  isMobile = innerWidth <= 991;
  // escala de la interfaz: 1 en 1440×860; más grande en monitores 2K/4K, más pequeña en portátiles y ventanas estrechas (sin bajar de 0,72)
  document.documentElement.style.setProperty('--ui', isWidget ? 1 : clamp(Math.min(innerWidth / 1440, innerHeight / 860), 0.72, 1.7).toFixed(3));
  renderer.setPixelRatio(DPR);
  renderer.setSize(W, H, false);
  ink.width = W * DPR; ink.height = H * DPR;
  camera.aspect = W / H;
  camera.updateProjectionMatrix();
  fitScale();
  wake();
}

function fitScale() { // búsqueda binaria (24 pasos) de una escala uniforme que encuadre el disco activo
  const rp = rig.position.clone(), rr = rig.rotation.clone(); // medir sin el desplazamiento de la animación de cambio
  rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0); rig.updateMatrixWorld(true);
  const pose = targetPose(0, isMobile), probe = new THREE.Object3D();
  parent.add(probe);
  probe.position.set(0, pose.y, 0); probe.scale.setScalar(pose.s * (format === 'turntable' ? 1.42 : format === 'vinyl' ? 2.05 : format === 'cd' ? 1.75 : format === 'cassette' || isMini() ? 1.3 : 1.12));
  const mini = isMini(); // barra horizontal: disco a la izquierda, datos a la derecha
  const below = !mini && (isMobile || ambient); // datos debajo del disco
  const side = lyricsOn && !below ? 380 : 0; // hueco simétrico: panel de letra a la derecha, datos a la izquierda
  // en móvil y widget el bloque de datos va abajo: reservar exactamente lo que ocupa
  const metaTop = document.querySelector('.meta').getBoundingClientRect().top - stage.getBoundingClientRect().top;
  const mx = mini ? 6 : isMobile ? 16 : Math.max(64, side), top = mini ? 6 : isWidget || ambient ? 48 : isMobile ? 120 : 64;
  const bottom = mini ? 6 : below ? Math.max(120, H - metaTop + 8) : 120;
  const right = mini ? H : W; // en mini el disco ocupa un cuadrado de H×H a la izquierda
  // centrar el disco en el hueco libre (entre lo de arriba y los datos), no en toda la ventana
  const offY = H / 2 - (top + H - bottom) / 2;
  if (mini) camera.setViewOffset(W, H, W / 2 - H / 2, 0, W, H);
  else if (below) camera.setViewOffset(W, H, 0, offY, W, H); else camera.clearViewOffset();
  const fits = (s) => {
    parent.scale.setScalar(s); parent.updateMatrixWorld(true);
    for (let k = 0; k < 32; k++) {
      const a = (k / 32) * TAU;
      tmpV.set(Math.cos(a), Math.sin(a), 0).applyMatrix4(probe.matrixWorld).project(camera);
      const x = (tmpV.x * 0.5 + 0.5) * W, y = (-tmpV.y * 0.5 + 0.5) * H;
      if (x < mx || x > right - mx || y < top || y > H - bottom) return false;
    }
    return true;
  };
  let lo = 0.05, hi = 3;
  for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (fits(mid)) lo = mid; else hi = mid; }
  parent.remove(probe);
  parent.scale.setScalar(Math.min(1.08, lo));
  rig.position.copy(rp); rig.rotation.copy(rr);
}

// ---------- metadatos ----------
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
let metaKey = '';
let metaId = null;
const RISE = [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }];
function updateMeta() {
  const i = targetIndex(), s = slots[i];
  const isNow = s.kind === 'track' && current && s.id === current.id;
  const kicker = s.kind === 'sample' ? 'Muestra' : isNow ? (current.playing ? 'Sonando ahora' : 'En pausa') : 'Sonó antes';
  const key = [i, s.id, kicker, s.img, artistsOf(s)].join('|');
  if (key !== metaKey) {
    if (!reduced && s.id !== metaId) ['title', 'sub'].forEach((id, k) => $(id).animate(RISE, { duration: 420, delay: k * 60, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' }));
    metaKey = key; metaId = s.id;
    $('kicker').textContent = kicker;
    $('title').textContent = titleOf(s); $('title').title = s.title; // el título completo, al pasar el ratón
    $('sub').replaceChildren(Object.assign(document.createElement('b'), { textContent: artistsOf(s) }), document.createElement('br'), s.album);
    // contador del historial: "Ahora" para la que suena; las demás, cuántas canciones hace que sonaron
    const ago = i + (current && slots[0].id === current.id ? 0 : 1), cnt = $('count');
    cnt.textContent = isNow ? 'Ahora' : s.kind === 'track' ? `Hace ${ago}` : 'Muestra';
    cnt.title = isNow ? 'La canción que suena' : s.kind === 'track' ? `Sonó hace ${ago} ${ago === 1 ? 'canción' : 'canciones'}` : 'Disco de muestra';
    cnt.classList.toggle('now', isNow);
    $('prev').disabled = i === 0; $('next').disabled = i === N - 1;
    const dl = $('details');
    dl.replaceChildren();
    const rows = [['Origen', s.kind === 'track' ? (current?.app || 'Spotify') : 'Muestra SIDE B']]; // artista y álbum ya están bajo el título
    if (isNow && current.track_number) rows.push(['Pista', String(current.track_number)]);
    if (isNow && current.duration) rows.push(['Duración', fmt(current.duration)]);
    for (const [k, v] of rows) { const dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = k; dd.textContent = v; dl.append(dt, dd); }
    if (s.img) {
      const dt = document.createElement('dt'), dd = document.createElement('dd'), a = document.createElement('a');
      dt.textContent = 'Portada'; a.href = s.img; a.textContent = 'Ver portada';
      a.addEventListener('click', (e) => { e.preventDefault(); openViewer(s); }); // dentro de la app, no en el navegador
      dd.append(a); dl.append(dt, dd);
    }
    if (lost) showFallback();
    updateCoverTheme(s.img);
    if (isMobile && W > 1) fitScale(); // el bloque de datos de abajo cambió de alto
  }
}

// ---------- letra sincronizada ----------
let lyrics = { id: null, lines: [], plain: '', state: 'idle' }, lyricsOn = !isMobile, activeLine = -1, lyricsUserScroll = 0;

async function loadLyrics(t) {
  if (lyrics.id === t.id && (lyrics.state !== 'error' || Date.now() - lyrics.at < 30000)) return; // reintento cada 30 s
  lyrics = { id: t.id, lines: [], plain: '', state: 'loading' };
  renderLyrics();
  let d = null;
  try {
    const r = await fetch('/lyrics?id=' + encodeURIComponent(t.id));
    if (r.ok) d = await r.json();
    else if (r.status !== 404) throw new Error(r.status);
  } catch (e) {
    if (lyrics.id === t.id) { lyrics.state = 'error'; lyrics.why = String(e.message) === '429' ? 'limit' : navigator.onLine ? 'net' : 'offline'; lyrics.at = Date.now(); renderLyrics(); }
    return;
  }
  if (lyrics.id !== t.id) return; // la canción cambió mientras se buscaba
  lyrics = { id: t.id, lines: d?.synced || [], plain: d?.plain || '', instrumental: d?.instrumental, state: 'done' };
  renderLyrics();
}

function renderLyrics() {
  const box = $('lyricsBody');
  box.replaceChildren();
  activeLine = -1;
  const add = (text, cls, t) => {
    const p = document.createElement('p');
    p.className = cls; p.textContent = text;
    if (t !== undefined) p.dataset.t = t;
    box.append(p);
  };
  if (!current) return add('Reproduce una canción para ver la letra', 'lmsg');
  if (lyrics.state === 'loading') { // esqueleto mientras se busca
    for (const w of [70, 92, 55, 84, 63]) { const i = document.createElement('div'); i.className = 'skel-line'; i.style.width = w + '%'; box.append(i); }
    return;
  }
  if (lyrics.state === 'error') return add({
    limit: 'La base de letras pide esperar un momento. Lo reintento en 30 s.',
    offline: 'Sin internet: no se puede buscar la letra. Vuelvo a probar al reconectar.',
    net: 'No se pudo cargar la letra. Lo reintento en 30 s.' }[lyrics.why], 'lmsg');
  if (lyrics.instrumental) return add('Instrumental ♪', 'lmsg');
  if (lyrics.lines.length) lyrics.lines.forEach(([t, text]) => add(stripTags(text) || '♪', 'line', t));
  else if (lyrics.plain) lyrics.plain.split('\n').forEach((l) => add(l || ' ', 'line plain'));
  else add('Esta canción no tiene letra publicada. La música sigue sonando.', 'lmsg');
  box.scrollTop = 0;
  syncLyrics();
}

function syncLyrics() {
  if (!current || lyrics.id !== current.id || !lyrics.lines.length) {
    $('lyricLine').textContent = '';
    return;
  }
  const pos = nowPos() + 0.25; // pequeño adelanto para que la línea se ilumine a tiempo
  const i = lyrics.lines.findLastIndex(([t]) => t <= pos);
  if (i === activeLine) return;
  activeLine = i;
  $('lyricLine').textContent = i >= 0 ? stripTags(lyrics.lines[i][1]) || '♪' : '♪'; // línea única del widget
  if (isWidget && !reduced) $('lyricLine').animate(RISE, { duration: 350, easing: 'ease-out' });
  const prevOn = $('lyricsBody').querySelector('.line.on');
  if (prevOn?.dataset.plain) prevOn.textContent = prevOn.dataset.plain; // la línea ya cantada vuelve a ser texto normal
  kWords = [];
  if (!lyricsOn) return;
  const box = $('lyricsBody');
  box.querySelector('.line.on')?.classList.remove('on');
  const el = box.querySelectorAll('.line')[i];
  if (!el) return;
  el.classList.add('on');
  setWords(el, i);
  if (performance.now() - lyricsUserScroll > 4000) // si la persona está leyendo a mano, no le movemos el scroll
    box.scrollTo({ top: el.offsetTop - box.clientHeight / 2 + el.offsetHeight / 2, behavior: reduced ? 'auto' : 'smooth' });
}

// karaoke: la línea activa se parte en palabras con su tiempo y se van rellenando
let kWords = [], kRaf = 0; // kRaf: temporizador de la siguiente palabra
function setWords(el, i) {
  const [t0, raw] = lyrics.lines[i], words = wordTimes(raw, t0, lyrics.lines[i + 1]?.[0] ?? t0 + 5);
  el.dataset.plain = el.textContent;
  if (!words.length) return;
  kWords = words.map(([t, w]) => ({ t, el: Object.assign(document.createElement('span'), { className: 'w', textContent: w }), done: false }));
  el.replaceChildren(...kWords.flatMap((w, k) => (k ? [' ', w.el] : [w.el])));
  karaoke();
}
function karaoke() { // un temporizador hasta la siguiente palabra, no un bucle a 60 fps
  clearTimeout(kRaf); kRaf = 0;
  if (!current?.playing || document.hidden || !kWords.length) return;
  const pos = nowPos() + 0.25;
  let next = Infinity;
  for (const w of kWords) if (!w.done) { if (w.t <= pos) { w.el.classList.add('sung'); w.done = true; } else next = Math.min(next, w.t); }
  if (next < Infinity) kRaf = setTimeout(karaoke, Math.max(16, (next - pos) * 1000));
}

function toggleLyrics() {
  lyricsOn = !lyricsOn;
  $('lyrics').hidden = !lyricsOn;
  $('lyr').setAttribute('aria-pressed', String(lyricsOn));
  activeLine = -1;
  resize();
  syncLyrics();
}

// ---------- reproductor ----------
let seeking = false;
const nowPos = () => clamp(current.position + (current.playing ? Date.now() / 1000 - current.t : 0), 0, current.duration || 0);

function updateProgress() {
  if (!current?.duration || seeking || document.hidden) return;
  if (!kRaf && kWords.some((w) => !w.done)) karaoke(); // reanuda el karaoke tras una pausa
  syncLyrics();
  const pos = nowPos(), seek = $('seek');
  seek.value = Math.round((pos / current.duration) * 1000);
  seek.style.setProperty('--p', seek.value / 10 + '%'); // parte recorrida de la barra (Chromium/WebView2)
  $('tcur').textContent = fmt(pos);
  seek.setAttribute('aria-valuetext', `${fmt(pos)} de ${fmt(current.duration)}`);
}

function renderPlayer() {
  $('player').hidden = !current;
  if (!current) return;
  const play = $('tplay');
  play.setAttribute('aria-label', current.playing ? 'Pausar canción' : 'Reproducir canción');
  play.querySelector('.i-play').style.display = current.playing ? 'none' : '';
  play.querySelector('.i-pause').style.display = current.playing ? '' : 'none';
  $('tdur').textContent = fmt(current.duration || 0);
  const sh = $('tshuf'), rp = $('trep'), R = ['no', 'una canción', 'toda la lista'], mode = current.repeat || 0;
  sh.disabled = !current.can_shuffle; rp.disabled = !current.can_repeat;
  sh.setAttribute('aria-pressed', String(!!current.shuffle));
  sh.title = current.can_shuffle ? `Aleatorio: ${current.shuffle ? 'activado' : 'desactivado'}` : `${current.app || 'Spotify'} no permite cambiar el aleatorio ahora`;
  rp.dataset.mode = mode; rp.setAttribute('aria-pressed', String(mode > 0));
  rp.setAttribute('aria-label', `Repetir: ${R[mode]}`); rp.title = `Repetir: ${R[mode]}`;
  updateProgress();
}

// volumen de Spotify (de la app, no del sistema): lo lee y cambia el ayudante con Core Audio
let volTimer = 0, lastVol = 1;
function showVolume(v) {
  $('volrow').hidden = v == null; // sin sesión de audio de Spotify no hay nada que mover
  if (v == null) return;
  const vol = $('vol'), m = $('mute');
  vol.value = Math.round(v * 100); vol.style.setProperty('--p', vol.value + '%');
  vol.setAttribute('aria-valuetext', vol.value + ' %');
  m.setAttribute('aria-pressed', String(v === 0)); m.setAttribute('aria-label', v === 0 ? 'Quitar silencio' : 'Silenciar Spotify');
  if (v > 0) lastVol = v;
}
const refreshVolume = () => fetch('/volume').then((r) => r.json()).then((d) => showVolume(d.volume)).catch(() => {});
function setVolume(v) {
  showVolume(v);
  clearTimeout(volTimer); // el deslizador manda decenas de eventos: solo el último cuenta
  volTimer = setTimeout(() => command('volume', v), 60);
}

async function command(action, value) {
  if (action === 'next' || action === 'prev') deckCue(action);
  try {
    const r = await fetch('/control', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Mono': '1' }, body: JSON.stringify({ action, value }),
    });
    if (r.status === 503) return setStatus('El ayudante aún se está conectando con Windows. Prueba en un momento.', 'bad', true);
    const d = r.ok ? await r.json() : null;
    if (!d?.ok) setStatus(d?.msg || (action === 'volume' ? 'No encuentro el audio de Spotify: reproduce algo primero.'
      : d?.spotify === false ? 'No hay ninguna app de música abierta.' : `${current?.app || 'Spotify'} no aceptó la orden. Inténtalo de nuevo.`), 'bad', true);
    return d;
  } catch {
    setStatus('Sin conexión con el ayudante. Reconectando…', 'bad', true);
  }
}

function togglePlay() {
  if (!current) return;
  current.position = nowPos(); current.t = Date.now() / 1000; current.playing = !current.playing; // respuesta inmediata
  if (!current.playing) deckCue('stop');
  renderPlayer(); updateMeta(); wake();
  command('toggle');
}

// ---------- modo fondo (ambiente a pantalla completa) y tamaños del widget ----------
// El widget no tiene tamaños fijos: se estira desde la esquina y recuerda el último tamaño.
const WDEF = [340, 560], WMIN = [260, 150], WMAX = [1000, 1200], BAR_H = 260, BAR_MINW = 360; // bajo 260 px de alto solo cabe la barra
const OLD_SIZES = { XS: [400, 170], S: [280, 440], M: [340, 560], L: [440, 720] }; // ajustes de versiones anteriores
const clampSize = ([w, h]) => { h = clamp(Math.round(h), WMIN[1], WMAX[1]); return [clamp(Math.round(w), h < BAR_H ? BAR_MINW : WMIN[0], WMAX[0]), h]; };
let wsize = WDEF, ambient = false, awakeTimer = 0;
try { const z = localStorage.getItem('mono-wsize'); wsize = clampSize(OLD_SIZES[z] || (/^\d+x\d+$/.test(z) ? z.split('x').map(Number) : WDEF)); } catch {}
// ancho y bajo: barra horizontal (disco a la izquierda, datos a la derecha)
const isMini = () => isWidget && !ambient && innerHeight < BAR_H;
const updateMini = () => document.documentElement.classList.toggle('mini', isMini());
function applyWidgetSize(size = wsize) { desktop()?.widget_size(...size); }
function saveWidgetSize(size) { wsize = clampSize(size); try { localStorage.setItem('mono-wsize', wsize.join('x')); } catch {} }
function bindResizeGrip(grip) { // arrastrar la esquina: el origen de la ventana no se mueve, basta con la distancia recorrida
  let start = null, pending = null;
  on(grip, 'pointerdown', (e) => { start = { x: e.screenX, y: e.screenY, w: innerWidth, h: innerHeight }; grip.setPointerCapture(e.pointerId); e.preventDefault(); });
  on(grip, 'pointermove', (e) => {
    if (!start) return;
    const first = !pending; pending = clampSize([start.w + e.screenX - start.x, start.h + e.screenY - start.y]);
    if (first) requestAnimationFrame(() => { applyWidgetSize(pending); pending = null; }); // como mucho un cambio por fotograma
  });
  const end = () => { if (start) saveWidgetSize([innerWidth, innerHeight]); start = null; };
  on(grip, 'pointerup', end); on(grip, 'pointercancel', end);
  on(grip, 'keydown', (e) => { // también con el teclado: flechas, 10 px por pulsación
    const d = { ArrowRight: [10, 0], ArrowLeft: [-10, 0], ArrowDown: [0, 10], ArrowUp: [0, -10] }[e.key];
    if (!d) return;
    e.preventDefault(); saveWidgetSize([innerWidth + d[0], innerHeight + d[1]]); applyWidgetSize();
  });
}

function setAmbient(on) {
  if (on === ambient) return;
  ambient = on;
  document.documentElement.classList.toggle('ambient', on);
  setHover(false);
  if (desktop()) desktop().ambient(isWidget, on);
  else if (on) document.documentElement.requestFullscreen?.().catch(() => {});
  else if (document.fullscreenElement) document.exitFullscreen();
  if (on) wakeAmbientUI(); else section.focus({ preventScroll: true });
  resize();
}
function wakeAmbientUI() { // el botón de salir aparece al mover el ratón y se esconde solo
  document.documentElement.classList.add('awake');
  clearTimeout(awakeTimer);
  awakeTimer = setTimeout(() => document.documentElement.classList.remove('awake'), 2500);
}

let deskFs = false; // la ventana de escritorio no avisa a la página: llevamos la cuenta aquí para que Esc sepa salir
function toggleFullscreen() {
  if (desktop()) return desktop().fullscreen().then((v) => { deskFs = !!v; });
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.().catch(() => setStatus('El navegador no permitió la pantalla completa', 'bad'));
}

function toggleDetails() {
  const dl = $('details'), open = dl.hidden;
  dl.hidden = !open;
  $('more').setAttribute('aria-expanded', String(open));
  if (isMobile && W > 1) { fitScale(); wake(); }
}

function openViewer(s) {
  const v = $('viewer'), img = $('viewerImg');
  img.src = s.img; img.alt = `Portada de ${s.title} — ${s.artist}`;
  const b = document.createElement('b'), sub = document.createElement('span');
  b.textContent = s.title; sub.textContent = [artistsOf(s), s.album !== '—' && s.album].filter(Boolean).join(' · ');
  $('viewerCap').replaceChildren(b, sub);
  v.showModal(); // Esc lo cierra y el foco vuelve al enlace
}

function showFallback() {
  lost = true;
  section.classList.add('ui-in');
  const s = slots[targetIndex()], a = $('fallback'), img = a.querySelector('img');
  stage.classList.add('lost');
  section.classList.add('ready');
  a.hidden = false;
  if (s.img) { a.href = s.img; img.src = s.img; a.onclick = (e) => { e.preventDefault(); openViewer(s); }; }
  img.alt = `Portada de ${s.title} — ${s.artist}`;
}

let statusHold = 0; // un error se queda visible 4 s aunque lleguen datos nuevos
function showCover() { // la portada del disco de delante, en grande
  const s = slots[targetIndex()];
  if (s?.img) openViewer(s); else setStatus('Esta canción no tiene portada.', 'bad', true);
}
const openAbout = () => { if (!$('aboutDlg').open) $('aboutDlg').showModal(); };
function setStatus(text, kind, sticky) {
  if (!sticky && Date.now() < statusHold) return;
  if (sticky) statusHold = Date.now() + 4000;
  $('status').textContent = text;
  $('dot').className = $('wdot').className = 'dot ' + (kind || '');
}

// ---------- datos de Spotify (ayudante local) ----------
let es, retries = 0;
function connect() { // EventSource reintenta solo; si el servidor la cierra, reconectamos con espera creciente (1 s … 15 s)
  es?.close();
  es = new EventSource('/events');
  on(es, 'open', () => { retries = 0; });
  on(es, 'error', () => {
    retries++;
    setStatus(retries > 3 ? 'Sin conexión con el ayudante: ¿está abierto SIDE B? Reintentando…' : 'Reconectando con el ayudante…', 'bad');
    if (es.readyState === EventSource.CLOSED) setTimeout(connect, Math.min(15000, 1000 * 2 ** retries));
  });
  on(es, 'track', (e) => {
    const t = JSON.parse(e.data);
    if (t.id && t.id !== current?.id) { refreshVolume(); refreshLike(); if (lib.tab === 'queue') renderLib(); }
    if (!t.id) {
      current = null;
      document.documentElement.classList.remove('playing');
      renderPlayer(); renderLyrics();
      setStatus('Reproduce música en Spotify, YouTube Music o tu app favorita');
      updateMeta();
      return;
    }
    if (current?.id === t.id && current.playing && !t.playing) deckCue('stop'); // pausa (también desde la app): se hunde STOP
    current = t;
    const app = t.app || 'Spotify';
    setStatus(t.playing ? `Conectado a ${app}` : `${app} en pausa`, 'ok');
    document.documentElement.classList.toggle('playing', !!t.playing); // el logo gira mientras suena
    renderPlayer();
    loadLyrics(t);
    const entry = { kind: 'track', id: t.id, title: t.title, artist: t.artist, album: t.album || '—', img: t.art, dur: t.duration || 0 };
    const found = slots.findIndex((s) => s.id === t.id);
    if (found === 0) {
      if (slots[0].img !== t.art) { slots[0] = entry; assignTextures(); }
    } else {
      // sale la canción repetida o, si no, la última muestra (o el disco más antiguo)
      const si = slots.findLastIndex((s) => s.kind === 'sample');
      const removed = found > 0 ? found : si >= 0 ? si : N - 1;
      slots.splice(removed, 1);
      slots.unshift(entry);
      // los discos 0..removed-1 avanzan un puesto: conservar la vista y, si no se está navegando, ir a la nueva
      const viewing = targetIndex(), follow = viewing === 0 || performance.now() - lastInteract > 8000; // reloj real: clock.t se congela en reposo
      sel = prevSel = clamp(viewing + (viewing < removed ? 1 : 0), 0, N - 1); tween = null;
      shiftDiscPoses(removed);
      discs[0].artMats.forEach((m) => { m.map = blank; }); discs[0].tapeSrc = null; // la funda y el libreto esperan la portada nueva
      assignTextures();
      if (follow) { const li = lastInteract; goTo(0); lastInteract = li; }
    }
    updateMeta(); wake();
  });
  on(es, 'audio', (e) => {
    const a = JSON.parse(e.data);
    audio.bands.set(a.bands); audio.bass = a.bass; audio.level = a.level;
    if (a.level > 0.001) wake();
  });
}

// Al insertar una canción las portadas avanzan un disco: movemos también las poses para que no "salten".
function shiftDiscPoses(end) {
  const poses = discs.map((d) => ({ cur: d.cur, flipAngle: d.flipAngle, flipTarget: d.flipTarget, spin: d.spin.rotation.z }));
  for (let i = end; i >= 1; i--) Object.assign(discs[i], { cur: { ...poses[i - 1].cur }, flipAngle: poses[i - 1].flipAngle, flipTarget: poses[i - 1].flipTarget });
  for (let i = end; i >= 1; i--) discs[i].spin.rotation.z = poses[i - 1].spin;
  const p = targetPose(-sel, isMobile); // aparece ya en su sitio y "entra" con la animación
  Object.assign(discs[0], { cur: { ...p }, flipAngle: 0, flipTarget: 0, spinRate: 0, insertT: null });
  drop(discs[0]);
  discs[0].spin.rotation.z = 0;
}

// ---------- entrada ----------
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function hitIndex(e) {
  const r = glCanvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const h = ray.intersectObjects(pickables, false).find((x) => x.object.parent.visible); // solo el formato visible
  return h ? h.object.userData.i : -1;
}

let drag = null, hoverEv = null, hoverRaf = 0, resizeTimer = 0;
function bindInput() {
  on(section, 'keydown', (e) => {
    const onButton = e.target.closest('button, a');
    if (e.target.matches('input') || e.ctrlKey || e.metaKey || e.altKey) return; // la barra de posición usa sus flechas
    const tabs = [...document.querySelectorAll('.ptabs [role=tab]')], ti = tabs.indexOf(e.target);
    if (ti >= 0 && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { // pestañas: flechas entre ellas (patrón ARIA)
      const nx = tabs[(ti + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      setTab(nx.dataset.tab); nx.focus(); e.preventDefault(); return;
    }
    if (e.key === 'ArrowLeft') { step(-1); e.preventDefault(); }
    else if (e.key === 'ArrowRight') { step(1); e.preventDefault(); }
    else if (e.key === 'Home') { goTo(0); e.preventDefault(); }
    else if (e.key === 'End') { goTo(N - 1); e.preventDefault(); }
    else if (e.key === ' ' && !onButton) { flipActive(); e.preventDefault(); }
    else if (e.key === 'Enter' && !onButton) { toggleDetails(); e.preventDefault(); }
    else if (e.key === 'p' || e.key === 'P') togglePause();
    else if (e.key === 'k' || e.key === 'K') togglePlay();
    else if (e.key === 'f' || e.key === 'F') toggleFullscreen();
    else if (e.key === 'l' || e.key === 'L') toggleLyrics();
    else if (e.key === '?') toggleHint();
    else if (e.key === 's' || e.key === 'S') shareCard();
    else if (e.key === 'c' || e.key === 'C') showCover();
    else if (e.key === 'w' || e.key === 'W') openWeek();
    else if (e.key === 'v' || e.key === 'V') { // estilo del espectro: anillo, onda o puntos
      viz = VIZ[(VIZ.indexOf(viz) + 1) % VIZ.length];
      try { localStorage.setItem('mono-viz', viz); } catch {}
      setStatus('Espectro: ' + VIZ_NAMES[viz], 'ok', true); wake();
    }
  });
  on(window, 'keydown', (e) => { // Esc sale del modo pantalla aunque el foco no esté en el visor
    if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return;
    if (ambient) setAmbient(false); else if (deskFs) toggleFullscreen(); else return;
    e.preventDefault();
  });
  on($('toambient'), 'click', () => setAmbient(true));
  on($('wambient'), 'click', () => setAmbient(true));
  on($('ambExit'), 'click', () => setAmbient(false));
  on(section, 'dblclick', () => { if (ambient) setAmbient(false); });
  on(section, 'pointermove', () => { if (ambient) wakeAmbientUI(); });
  on(document, 'fullscreenchange', () => { if (ambient && !desktop() && !document.fullscreenElement) setAmbient(false); });
  on($('lyr'), 'click', toggleLyrics);
  on($('lyricsBody'), 'click', (e) => { // tocar una línea salta a ese momento
    const line = e.target.closest('.line[data-t]');
    if (!line || !current) return;
    current.position = +line.dataset.t; current.t = Date.now() / 1000;
    lyricsUserScroll = 0; activeLine = -1; syncLyrics();
    command('seek', current.position);
  });
  on($('tplay'), 'click', togglePlay);
  on($('tshuf'), 'click', () => { if (!current) return; current.shuffle = !current.shuffle; renderPlayer(); command('shuffle', current.shuffle); });
  on($('trep'), 'click', () => { if (!current) return; current.repeat = [2, 0, 1][current.repeat || 0]; renderPlayer(); command('repeat', current.repeat); }); // no → lista → canción
  on($('vol'), 'input', (e) => setVolume(e.target.value / 100));
  on($('mute'), 'click', () => setVolume(+$('vol').value ? 0 : lastVol || 0.5));
  on($('help'), 'click', toggleHint);
  on($('share'), 'click', shareCard);
  on($('cover'), 'click', showCover);
  on($('about'), 'click', openAbout);
  on($('wsAbout'), 'click', openAbout);
  on($('crAbout'), 'click', openAbout);
  on($('aboutClose'), 'click', () => $('aboutDlg').close());
  document.querySelectorAll('#cardStyles button').forEach((b) => on(b, 'click', () => {
    cardStyle = b.dataset.style; try { localStorage.setItem('mono-card', cardStyle); } catch {}
    renderCardPreview();
  }));
  document.querySelectorAll('#cardThemes button').forEach((b) => on(b, 'click', () => {
    cardTheme = b.dataset.theme; try { localStorage.setItem('mono-card-theme', cardTheme); } catch {}
    renderCardPreview();
  }));
  on($('cardClose'), 'click', () => $('cardDlg').close());
  on($('cardSave'), 'click', async () => { if (cardCanvas && await saveCard(cardCanvas)) $('cardMsg').textContent = desktop() ? 'Guardada en Imágenes › SIDE B.' : 'Descargada.'; });
  on($('cardCopy'), 'click', () => cardCanvas && copyCard());
  on($('cardShare'), 'click', async () => { // menú de compartir de Windows; si no está, se copia para pegarla en la app que quieras
    if (!cardCanvas) return;
    const file = new File([await cardBlob()], `SIDE B - ${slots[targetIndex()].title}.png`, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'SIDE B' }); $('cardMsg').textContent = ''; } catch (e) { if (e.name !== 'AbortError') copyCard(); }
    } else if (await copyCard()) $('cardMsg').textContent = 'Imagen copiada. Ábrela en WhatsApp, Instagram o donde quieras y pégala con Ctrl+V.';
  });
  on($('week'), 'click', () => openWeek());
  document.querySelectorAll('.wr-range:not(#cardStyles):not(#cardThemes) button').forEach((b) => on(b, 'click', () => openWeek(+b.dataset.days)));
  on($('wrClose'), 'click', () => $('wrapped').close());
  on($('wrapped'), 'click', (e) => { if (e.target === $('wrapped')) $('wrapped').close(); });
  document.querySelectorAll('.ptabs [role=tab]').forEach((b) => on(b, 'click', () => setTab(b.dataset.tab)));
  const runSearch = () => { clearTimeout(lib.timer); lib.q = $('libQ').value.trim(); lib.view = null; renderLib(); };
  on($('libQ'), 'input', () => { clearTimeout(lib.timer); lib.timer = setTimeout(runSearch, 300); }); // mientras escribes, como Spotify
  on($('libQ'), 'keydown', (e) => { if (e.key === 'Enter') { runSearch(); keepSearch(); } }); // Enter = «esta búsqueda me sirve»
  on($('tlike'), 'click', toggleLike);
  on(glCanvas, 'dblclick', (e) => { // doble clic en el disco del centro: ver la portada en grande
    const h = hitIndex(e);
    if (!ambient && h === targetIndex() && slots[h].img) openViewer(slots[h]);
  });
  on($('viewerClose'), 'click', () => $('viewer').close());
  on($('viewer'), 'click', (e) => { if (e.target === $('viewer')) $('viewer').close(); }); // clic en el fondo oscuro
  on(window, 'focus', () => { unfocused = false; refreshVolume(); wake(); });
  on(window, 'blur', () => { unfocused = true; });
  on(window, 'offline', () => setStatus('Sin internet: la letra y las portadas HD no se cargarán.', 'bad', true));
  on(window, 'online', () => { if (current) { lyrics.at = 0; loadLyrics(current); } });
  on($('tprev'), 'click', () => command('prev'));
  on($('tnext'), 'click', () => command('next'));
  on($('full'), 'click', toggleFullscreen);
  document.querySelectorAll('[data-format]').forEach((b) => on(b, 'click', () => setFormat(b.dataset.format)));
  on(document, 'fullscreenchange', () => {
    const fs = !!document.fullscreenElement;
    $('full').setAttribute('aria-pressed', String(fs));
    $('full').setAttribute('aria-label', fs ? 'Salir de pantalla completa' : 'Pantalla completa');
  });
  on($('seek'), 'input', (e) => {
    seeking = true;
    e.target.style.setProperty('--p', e.target.value / 10 + '%');
    if (current?.duration) $('tcur').textContent = fmt((e.target.value / 1000) * current.duration);
  });
  on($('seek'), 'change', (e) => {
    seeking = false;
    if (!current?.duration) return;
    current.position = (e.target.value / 1000) * current.duration; current.t = Date.now() / 1000;
    command('seek', current.position);
  });
  progTimer = setInterval(updateProgress, 250);
  on(section, 'focusout', (e) => { if (!section.contains(e.relatedTarget)) setHover(false); });
  on($('prev'), 'click', () => step(-1));
  on($('next'), 'click', () => step(1));
  on($('more'), 'click', toggleDetails);
  on($('pause'), 'click', togglePause);

  // Rueda: distinguir intención de las colas de inercia del trackpad
  const wh = { acc: 0, last: 0, lastStep: 0, armed: true, prevAbs: 0 };
  on(section, 'wheel', (e) => {
    if (e.target.closest('.lyrics')) { lyricsUserScroll = performance.now(); return; } // scroll nativo de la letra
    e.preventDefault();
    const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1;
    const rawD = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * k;
    if (Math.abs(rawD) < 0.3) return;
    const d = clamp(rawD, -24, 24), now = performance.now(), gap = now - wh.last;
    const tick = e.deltaMode !== 0 || (Number.isInteger(rawD) && Math.abs(rawD) >= 50); // rueda de ratón
    wh.acc *= Math.exp(-gap / 550);
    if (gap > 150 || Math.sign(d) !== Math.sign(wh.acc)) wh.acc = 0;
    if (gap > 130 || tick || Math.abs(d) > wh.prevAbs * 1.5) wh.armed = true; // nueva subida
    wh.acc += d; wh.last = now; wh.prevAbs = Math.abs(d);
    if (wh.armed && Math.abs(wh.acc) >= 6 && now - wh.lastStep >= (tick ? 90 : 190)) {
      step(Math.sign(wh.acc)); wh.acc = 0; wh.lastStep = now; wh.armed = false;
    }
  }, { passive: false });

  on(glCanvas, 'pointerdown', (e) => {
    if (e.button !== 0) return;
    drag = { id: e.pointerId, x0: e.clientX, sel0: sel, btn: hitButton(e), hit: hitIndex(e), mode: null, lastX: e.clientX, lastT: performance.now(), v: 0, rv: 0, index: -1 };
    glCanvas.setPointerCapture(e.pointerId);
  });
  on(glCanvas, 'pointermove', (e) => {
    if (!drag) { // raycast como mucho una vez por fotograma, no en cada evento del ratón
      if (e.pointerType === 'mouse') { hoverEv = e; hoverRaf ||= requestAnimationFrame(() => { hoverRaf = 0; const h = hitIndex(hoverEv); setHover(h >= 0 && h === clamp(Math.round(sel), 0, N - 1)); glCanvas.classList.toggle('on-btn', !!hitButton(hoverEv)); }); }
      return;
    }
    const dx = e.clientX - drag.x0, now = performance.now(), dtp = Math.max(1, now - drag.lastT) / 1000;
    if (!drag.mode) {
      if (Math.abs(dx) < 5) return;
      const active = clamp(Math.round(sel), 0, N - 1);
      drag.mode = drag.hit === active && e.pointerType === 'mouse' ? 'rotate' : 'carousel';
      drag.index = active; tween = null; lastInteract = performance.now();
      if (drag.mode === 'carousel') setHover(false);
    }
    if (drag.mode === 'carousel') {
      const px = W * (isMobile ? 0.5 : 0.2), before = sel;
      sel = clamp(drag.sel0 - dx / px, -0.35, N - 1 + 0.35);
      drag.v = drag.v * 0.75 + ((sel - before) / dtp) * 0.25;
    } else {
      const d = discs[drag.index], inst = (e.clientX - drag.lastX) * 0.95 * 0.01;
      d.flipAngle += inst;
      drag.rv = clamp(drag.rv * (1 - 0.32) + inst * 0.32, -0.5, 0.5);
    }
    drag.lastX = e.clientX; drag.lastT = now;
    wake();
  });
  const end = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.mode && drag.btn) pressButton(drag.btn);
    else if (!drag.mode && isWidget && drag.hit === targetIndex()) { // widget: un clic en el disco enseña la portada (la mini no tiene sitio: abre SIDE B)
      if (!isMini() && slots[drag.hit].img) openViewer(slots[drag.hit]); else desktop()?.open_full();
    }
    else if (!drag.mode && drag.hit >= 0 && drag.hit !== targetIndex()) goTo(drag.hit);
    else if (drag.mode === 'carousel') goTo(sel + drag.v * 0.15); // proyectar la inercia en la dirección del gesto
    else if (drag.mode === 'rotate') {
      const d = discs[drag.index];
      d.flipVel = drag.rv * 60; d.released = clock.t;
      // fricción .89 por fotograma a 60 Hz antes de que el muelle tome el control
      let v = drag.rv; while (Math.abs(v) > 0.01) { d.flipAngle += v; v *= 0.89; }
    }
    drag = null; updateMeta(); wake();
  };
  on(glCanvas, 'pointerup', end);
  on(glCanvas, 'pointercancel', end);
  on(glCanvas, 'pointerleave', (e) => { if (e.pointerType === 'mouse') setHover(false); });

  on(window, 'resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(resize, 80); });
  on(document, 'visibilitychange', wake);
  on(mqReduced, 'change', applyMotion);
  on(glCanvas, 'webglcontextlost', (e) => { e.preventDefault(); showFallback(); });
  on(window, 'pagehide', dispose);
}

function togglePause() {
  paused = !paused;
  $('pause').setAttribute('aria-pressed', String(paused));
  $('pause').textContent = paused ? 'Reanudar giro' : 'Detener giro'; // solo la animación 3D: la música sigue
  if (!paused) wake();
}
function toggleHint() {
  const on = section.classList.toggle('show-hint');
  $('help').setAttribute('aria-expanded', String(on));
}

// ---------- tarjeta para compartir (1080×1350, formato de post/historia) ----------
// ---------- tarjeta para compartir: tres diseños, vista previa, compartir, copiar y guardar ----------
let cardStyle = 'funda', cardCanvas = null, cardTheme = 'dark';
try { if (localStorage.getItem('mono-card-theme') === 'light') cardTheme = 'light'; } catch {}
try { const v = localStorage.getItem('mono-card'); if (CARD_SIZES[v]) cardStyle = v; } catch {}
async function saveCard(c) {
  const s = slots[targetIndex()], url = c.toDataURL('image/png');
  if (desktop()) {
    const path = await desktop().save_card(url, s.title).catch(() => null);
    setStatus(path ? 'Tarjeta guardada en Imágenes › SIDE B' : 'No se pudo guardar la tarjeta.', path ? 'ok' : 'bad', true);
    return !!path;
  }
  Object.assign(document.createElement('a'), { href: url, download: `SIDE B - ${s.title}.png` }).click();
  setStatus('Tarjeta descargada.', 'ok', true);
  return true;
}
const cardBlob = () => new Promise((r) => cardCanvas.toBlob(r, 'image/png'));
async function copyCard() {
  try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': await cardBlob() })]); $('cardMsg').textContent = 'Imagen copiada: pégala con Ctrl+V en WhatsApp, Instagram o donde quieras.'; return true; }
  catch { $('cardMsg').textContent = 'No se pudo copiar la imagen. Usa «Guardar» y compártela desde la carpeta.'; return false; }
}
async function renderCardPreview() {
  document.querySelectorAll('#cardStyles button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.style === cardStyle)));
  $('cardMsg').textContent = 'Creando la tarjeta…';
  const style = cardStyle, c = await drawCard(style);
  if (style !== cardStyle) return; // cambiaron de diseño mientras se dibujaba
  document.querySelectorAll('#cardThemes button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.theme === cardTheme)));
  $('cardPrev').classList.toggle('tall', CARD_SIZES[style][1] > 1400); // guías: lo que tapan Instagram y WhatsApp
  cardCanvas = c; $('cardImg').src = c.toDataURL('image/png'); $('cardImg').alt = 'Vista previa de la tarjeta, diseño ' + style;
  $('cardMsg').textContent = '';
}
async function shareCard() {
  if (isWidget || !$('cardDlg')) return saveCard(await drawCard(cardStyle)); // el widget es pequeño: guarda directamente
  if (!$('cardDlg').open) $('cardDlg').showModal();
  renderCardPreview();
}
async function drawCard(style = 'funda') {
  const s = slots[targetIndex()], F = '"Schibsted Grotesk", system-ui, sans-serif';
  await Promise.allSettled([document.fonts.load(`800 64px ${F}`), document.fonts.load(`500 36px ${F}`)]);
  const [h] = coverHSL || [220];
  let img = null;
  try { img = await loadImg(s.img); } catch {} // la portada en HD si el ayudante la encontró
  const sat = Math.min(coverHSL?.[1] ?? 30, 70), light = cardTheme === 'light';
  const accent = `hsl(${h} ${Math.max(sat, 25)}% ${light ? 34 : 80}%)`, ink = (a = 1) => light ? `rgba(24,22,20,${a})` : `rgba(255,255,255,${a})`;
  const isNow = !!current && s.id === current.id;
  const line = isNow && lyrics.id === current.id && activeLine >= 0 ? stripTags(lyrics.lines[activeLine][1]) : '';
  let logo = null; try { logo = await loadImg('logo.svg'); } catch {}
  let labelSrc = img;
  if (!labelSrc) { labelSrc = document.createElement('canvas'); labelSrc.width = labelSrc.height = 8; const lg = labelSrc.getContext('2d'); lg.fillStyle = `hsl(${h} 30% 60%)`; lg.fillRect(0, 0, 8, 8); }
  return renderCard(style, { s, img, h, sat, accent, F, isNow, line, logo, light, ink, fmt,
    dur: isNow ? current.duration : 0, pos: isNow ? nowPos() : 0, trackNo: isNow ? current.track_number : 0,
    tapeLabel: () => tapeTexture(s, { image: labelSrc }).image });
}
// ---------- tu semana (estadísticas) ----------
function byMonth(perDay) { // para el año: una barra por mes
  const m = new Map();
  for (const { day, min } of perDay) m.set(day.slice(0, 7), (m.get(day.slice(0, 7)) || 0) + min);
  return [...m].map(([ym, min]) => { const dt = new Date(ym + '-15T12:00');
    return { min, name: dt.toLocaleDateString(locale(), { month: 'long', year: 'numeric' }), label: dt.toLocaleDateString(locale(), { month: 'short' }).replace('.', '') }; });
}
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function thumb(src) {
  if (!src) return el('span', 'ph');
  src = src.replace(/^(https:\/\/is\d-ssl\.mzstatic\.com\/.+\/)\d+x\d+bb\.(jpg|png)$/, '$1120x120bb.$2'); // miniatura, no la de 1000 px
  const img = Object.assign(document.createElement('img'), { src, alt: '', referrerPolicy: 'no-referrer' });
  img.addEventListener('error', () => img.replaceWith(el('span', 'ph')), { once: true });
  return img;
}
const RANGES = { 7: ['Tu semana', 'últimos 7 días'], 30: ['Tu mes', 'últimos 30 días'], 365: ['Tu año', 'últimos 12 meses'] };
async function openWeek(days = 7) {
  const dlg = $('wrapped');
  if (!dlg.open) dlg.showModal();
  $('wrTitle').textContent = RANGES[days][0]; $('wrKicker').textContent = 'SIDE B · ' + RANGES[days][1];
  document.querySelectorAll('.wr-range:not(#cardStyles):not(#cardThemes) button').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.days === days)));
  let d;
  try { d = await (await fetch('/stats?days=' + days)).json(); } catch {
    $('wrEmpty').hidden = false; $('wrEmpty').textContent = 'No se pudo leer tu historial: ¿está abierto el ayudante?'; return;
  }
  $('wrMin').textContent = d.minutes.toLocaleString(locale());
  $('wrPlays').textContent = d.plays.toLocaleString(locale());
  $('wrHour').textContent = d.top_hour == null ? '—' : `${d.top_hour}:00`;
  $('wrEmpty').hidden = d.plays > 0;
  const item = (k, art, title, sub, count) => {
    const li = el('li'), t = el('div', 't');
    t.append(el('b', null, title || '—'), el('span', null, sub || ''));
    li.append(el('span', 'n', String(k).padStart(2, '0')), thumb(art), t, el('span', 'c', `×${count}`));
    return li;
  };
  $('wrTracks').replaceChildren(...d.top_tracks.map((x, k) => item(k + 1, x.art, x.title, x.artist, x.count)));
  $('wrArtists').replaceChildren(...d.top_artists.map((x, k) => item(k + 1, x.art, x.artist, `${x.count} escucha${x.count === 1 ? "" : "s"}`, x.count)));
  const bars = days > 31 ? byMonth(d.per_day) : d.per_day.map(({ day, min }) => {
    const dt = new Date(day + 'T12:00');
    return { min, name: dt.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric' }),
      label: days > 7 ? String(dt.getDate()) : dt.toLocaleDateString(locale(), { weekday: 'short' }).replace('.', '') };
  });
  const max = Math.max(1, ...bars.map((x) => x.min));
  $('wrDays').style.setProperty('--cols', bars.length);
  $('wrDays').replaceChildren(...bars.map(({ min, name, label }) => {
    const box = el('div'), bar = el('i');
    bar.style.height = '0%'; requestAnimationFrame(() => { bar.style.height = `${(min / max) * 100}%`; }); // las barras crecen
    box.title = `${name}: ${min} min`;
    box.append(bar, el('span', null, label));
    return box;
  }));
  $('wrDays').setAttribute('aria-label', `Minutos por ${days > 31 ? 'mes' : 'día'}: ` + bars.map((b) => `${b.name} ${b.min} min`).join(', '));
}

// ---------- Spotify (API web, opcional): cola, búsqueda, listas y "me gusta" ----------
const lib = { tab: 'lyrics', status: null, q: '', timer: 0, poll: 0, view: null, searchType: 'all', seq: 0, page: null }; // view: artista, álbum o lista abiertos
const spGet = (path) => fetch(path).then((r) => r.json()).catch(() => ({ ok: false, msg: 'Sin conexión con el ayudante.' }));
function setTab(tab) {
  lib.tab = tab; lib.view = null;
  document.querySelectorAll('.ptabs [role=tab]').forEach((b) => { const on = b.dataset.tab === tab; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
  $('lyricsBody').hidden = tab !== 'lyrics'; $('libBody').hidden = tab === 'lyrics' || tab === 'credits'; $('creditsBody').hidden = tab !== 'credits';
  $('libBody').setAttribute('aria-labelledby', 'tab-' + tab);
  $('libQ').hidden = tab !== 'search';
  if (tab === 'search') $('libQ').focus();
  if (tab !== 'lyrics' && tab !== 'credits') renderLib();
}
const libBox = () => ($('spDlg').open ? $('spBody') : $('libList')); // el asistente sirve en el panel y en el diálogo de inicio
const libMsg = (text) => libBox().replaceChildren(el('p', 'msg', text));
const nSongs = (n) => `${n} ${T(n === 1 ? 'canción' : 'canciones')}`;
const openView = (kind, id) => { keepSearch(); lib.view = { kind, id, uri: `spotify:${kind}:${id}`, back: lib.view }; renderLib(); };
function trackRow(x, acts) {
  const r = el('div', 'row' + (x.id && x.id === lib.nowId ? ' now' : '')), t = el('div', 't'), a = el('div', 'acts');
  if (x.id) r.dataset.id = x.id;
  const name = el('b', null, x.name);
  if (x.explicit) name.prepend(Object.assign(el('i', 'e', 'E'), { title: T('Explícita') }));
  const sub = el('span', null, x.sub ?? (x.artist_list?.length ? '' : x.artists ?? ''));
  if (x.sub == null && x.artist_list?.length) x.artist_list.forEach((ar, k) => { // como en Spotify: cada artista abre su página
    const b = el('button', 'to-artist', ar.name); b.type = 'button'; b.setAttribute('aria-label', `${T('Ver artista')}: ${ar.name}`);
    b.addEventListener('click', (e) => { e.stopPropagation(); openView('artist', ar.id); });
    sub.append(...(k ? [', ', b] : [b]));
  });
  t.append(name, sub);
  if (x.dur) a.append(el('span', 'dur', fmt(x.dur / 1000)));
  for (const [label, title, fn] of acts) {
    const b = el('button', null, label);
    b.type = 'button'; b.title = T(title); b.setAttribute('aria-label', `${T(title)}: ${x.name}`); // las filas no pasan por el traductor (llevan nombres)
    b.addEventListener('click', fn);
    a.append(b);
  }
  const inThisAlbum = lib.view?.kind === 'album' && lib.view.id === x.album_id;
  if (x.album_id && !inThisAlbum) { // la portada abre el álbum
    const b = el('button', 'to-album'); b.type = 'button'; b.setAttribute('aria-label', `${T('Ver álbum')}: ${x.album || x.name}`);
    b.append(thumb(x.img)); b.addEventListener('click', (e) => { e.stopPropagation(); openView('album', x.album_id); });
    r.append(b, t, a);
  } else r.append(thumb(x.img), t, a);
  return r;
}
function markNowPlaying() { document.querySelectorAll('#libList .row[data-id]').forEach((row) => row.classList.toggle('now', row.dataset.id === lib.nowId)); }
// la búsqueda pasa a «recientes» cuando se usa un resultado (abrir, reproducir, añadir) o con Enter; mientras se teclea, no
const keepSearch = () => { if (lib.tab === 'search' && lib.q) rememberSearch(lib.q); };
const playAct = (x) => ['▶', 'Reproducir', async () => { keepSearch(); if ((await command('sp_play', x.uri))?.ok) setStatus('Reproduciendo en Spotify', 'ok', true); }];
const queueAct = (x) => ['+', 'Añadir a la cola', async () => { keepSearch(); if ((await command('sp_queue', x.uri))?.ok) setStatus('Añadida a la cola', 'ok', true); }];
// dentro de un álbum o una lista la canción suena en su contexto: Spotify sabe qué sigue y la cola no queda vacía
const playInAct = (x, ctx) => ['▶', 'Reproducir', async () => { if ((await command('sp_play', [x.uri, ctx]))?.ok) setStatus('Reproduciendo en Spotify', 'ok', true); }];
// desde una lista (búsqueda, populares) suena esa y después siguen las demás, como en Spotify
const playFromAct = (list, i) => ['▶', 'Reproducir', async () => {
  keepSearch();
  if ((await command('sp_play', { uris: list.map((t) => t.uri), index: i }))?.ok) setStatus('Reproduciendo en Spotify', 'ok', true);
}];
const openAct = (kind, x) => ['›', 'Abrir', () => { keepSearch(); lib.view = { kind, id: x.id || x.uri.split(':').pop(), uri: x.uri, back: lib.view }; renderLib(); }];
const albumRow = (x) => trackRow({ ...x, sub: [x.artists, x.year].filter(Boolean).join(' · ') }, [playAct(x), openAct('album', x)]);
// ---------- búsqueda, como la de Spotify: filtros, resultado principal, «Mostrar más» y búsquedas recientes ----------
const SEARCH_TABS = [['all', 'Todo'], ['track', 'Canciones'], ['artist', 'Artistas'], ['album', 'Álbumes'], ['playlist', 'Listas'],
  ['show', 'Podcasts'], ['episode', 'Episodios'], ['audiobook', 'Audiolibros']];
const SEARCH_KEY = { track: 'tracks', artist: 'artists', album: 'albums', playlist: 'playlists', show: 'shows', episode: 'episodes', audiobook: 'audiobooks' };
let recent = [];
try { recent = JSON.parse(localStorage.getItem('mono-sp-recent') || '[]').filter((x) => typeof x === 'string').slice(0, 8); } catch {}
function saveRecent(list) { recent = list; try { localStorage.setItem('mono-sp-recent', JSON.stringify(list)); } catch {} }
const rememberSearch = (q) => saveRecent([q, ...recent.filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 8));
const fold = (v) => (v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
function topResult(d, q) { // como Spotify: el artista si es lo que se está escribiendo («canser» → Canserbero); si no, la primera canción
  const a = d.artists[0], n = fold(a?.name), w = fold(q);
  if (a && (n === w || (w.length >= 4 && n.startsWith(w)))) return { kind: 'artist', x: a };
  if (d.tracks[0]) return { kind: 'track', x: d.tracks[0] };
  if (a) return { kind: 'artist', x: a };
  for (const kind of ['album', 'playlist', 'show', 'audiobook']) if (d[SEARCH_KEY[kind]]?.[0]) return { kind, x: d[SEARCH_KEY[kind]][0] };
  return null;
}
function songRow(x, i, list) { // doble clic: suena (y siguen las demás de la lista)
  const play = list ? playFromAct(list, i) : playAct(x), r = trackRow(x, [play, queueAct(x)]);
  r.addEventListener('dblclick', play[2]);
  return r;
}
const artistRow = (x) => { const r = trackRow({ ...x, sub: T('Artista') }, [playAct(x), openAct('artist', x)]); r.classList.add('is-artist'); return r; };
const playlistRow = (x) => trackRow({ ...x, sub: [x.owner, x.count != null && nSongs(x.count)].filter(Boolean).join(' · ') }, [playAct(x), openAct('playlist', x)]);
const showRow = (x) => trackRow({ ...x, sub: [T('Podcast'), x.owner].filter(Boolean).join(' · ') }, [playAct(x), openAct('show', x)]);
const dateLabel = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d || '') ? new Date(d + 'T12:00').toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' }) : d || '');
const episodeRow = (x) => { const r = trackRow({ ...x, sub: dateLabel(x.artists) }, [playAct(x), queueAct(x)]); r.addEventListener('dblclick', playAct(x)[2]); return r; };
const bookRow = (x) => trackRow({ ...x, sub: [T('Audiolibro'), x.artists].filter(Boolean).join(' · ') }, [playAct(x)]);
const SEARCH_ROW = { track: songRow, artist: artistRow, album: (x) => albumRow(x), playlist: playlistRow, show: showRow, episode: episodeRow, audiobook: bookRow };
function topCard({ kind, x }) {
  const c = el('div', 'top-result' + (kind === 'artist' ? ' is-artist' : '')), play = el('button', 'top-play', '▶');
  const sub = { artist: T('Artista'), track: `${T('Canción')} · ${x.artists}`, album: `${T('Álbum')} · ${x.artists}`, playlist: `${T('Lista')} · ${x.owner || ''}`,
    show: `${T('Podcast')} · ${x.owner || ''}`, audiobook: `${T('Audiolibro')} · ${x.artists}` }[kind];
  play.type = 'button'; play.title = T('Reproducir'); play.setAttribute('aria-label', `${T('Reproducir')}: ${x.name}`);
  play.addEventListener('click', (e) => { e.stopPropagation(); playAct(x)[2](); });
  c.append(thumb(x.img), el('b', null, x.name), el('span', null, sub), play);
  if (kind === 'track' || kind === 'audiobook') c.addEventListener('dblclick', playAct(x)[2]);
  else {
    const open = openAct(kind, x)[2];
    c.classList.add('open'); c.tabIndex = 0; c.setAttribute('role', 'button'); c.setAttribute('aria-label', `${T('Abrir')}: ${x.name}`);
    c.addEventListener('click', open);
    c.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target === c) { e.preventDefault(); open(); } }); // como un botón
  }
  return c;
}
function searchSection(label, kind) { // «Canciones · Ver todas» lleva al filtro de ese tipo
  const head = el('div', 'sec-row'), all = el('button', 'link', 'Ver todas');
  all.type = 'button'; all.addEventListener('click', () => { lib.searchType = kind; renderSearch(); });
  head.append(el('p', 'sec', label), all);
  return head;
}
async function renderSearch(more = false) {
  const box = $('libList'), q = lib.q, kind = lib.searchType, seq = ++lib.seq;
  if (!q) { // caja vacía: búsquedas recientes, como Spotify
    const out = [el('p', 'msg', 'Busca canciones, artistas, álbumes, listas, podcasts y audiolibros en todo Spotify.')];
    if (recent.length) {
      const head = el('div', 'sec-row'), clear = el('button', 'link', 'Borrar');
      clear.type = 'button'; clear.addEventListener('click', () => { saveRecent([]); renderSearch(); });
      head.append(el('p', 'sec', 'Búsquedas recientes'), clear);
      out.push(head, ...recent.map((text) => {
        const b = el('button', 'recent', text); b.type = 'button';
        b.addEventListener('click', () => { $('libQ').value = text; lib.q = text; renderSearch(); });
        return b;
      }));
    }
    return box.replaceChildren(...out);
  }
  const chips = el('div', 'chips');
  chips.setAttribute('role', 'group'); chips.setAttribute('aria-label', T('Filtrar resultados'));
  for (const [k, label] of SEARCH_TABS) {
    const b = el('button', 'chip', label); b.type = 'button'; b.setAttribute('aria-pressed', String(k === kind));
    b.addEventListener('click', () => { lib.searchType = k; renderSearch(); });
    chips.append(b);
  }
  if (!more) { lib.page = null; box.replaceChildren(chips, el('p', 'msg', 'Cargando…')); }
  const offset = more ? lib.page.items.length : 0;
  const r = await spGet(`/sp/search?q=${encodeURIComponent(q)}&type=${kind}&offset=${offset}`);
  if (seq !== lib.seq || lib.tab !== 'search' || lib.view) return; // llegó tarde: ya se buscó otra cosa
  if (!r.ok) return box.replaceChildren(chips, el('p', 'msg', r.msg));
  const d = r.data, out = [chips], none = el('p', 'msg', `Sin resultados para «${q}».`);
  if (kind === 'all') {
    const top = topResult(d, q);
    if (!top) out.push(none);
    else out.push(el('p', 'sec', 'Resultado principal'), topCard(top));
    for (const [k, label] of SEARCH_TABS.slice(1)) {
      const items = d[SEARCH_KEY[k]];
      const shown = items.slice(0, 4);
      if (items.length) out.push(searchSection(label, k), ...shown.map((x, i) => SEARCH_ROW[k](x, i, shown)));
    }
  } else {
    const items = (more ? lib.page.items : []).concat(d[SEARCH_KEY[kind]]);
    lib.page = { items };
    out.push(...(items.length ? items.map((x, i) => SEARCH_ROW[kind](x, i, items)) : [none]));
    if (d.more) {
      const b = el('button', 'btn more', 'Mostrar más'); b.type = 'button';
      b.addEventListener('click', () => { b.disabled = true; renderSearch(true); });
      out.push(b);
    }
  }
  const keep = box.scrollTop;
  box.replaceChildren(...out);
  box.scrollTop = more ? keep : 0;
}
async function renderDetail() { // página de un artista, un álbum o una lista, con «Atrás»
  const v = lib.view, tab = lib.tab;
  libMsg('Cargando…');
  const r = await spGet(`/sp/${v.kind}?id=${encodeURIComponent(v.id)}`);
  if (lib.view !== v || lib.tab !== tab) return;
  const back = el('button', 'btn', 'Atrás'); back.type = 'button';
  back.addEventListener('click', () => { lib.view = v.back; renderLib(); });
  if (!r.ok) return libBox().replaceChildren(back, el('p', 'msg', r.msg));
  const d = r.data, head = v.kind === 'artist' ? d.artist : v.kind === 'album' ? d.album : v.kind === 'show' ? d.show : null;
  const all = el('button', 'btn primary', 'Reproducir todo'); all.type = 'button';
  all.addEventListener('click', async () => { if ((await command('sp_play', v.uri))?.ok) setStatus('Reproduciendo en Spotify', 'ok', true); });
  const out = [back], rows = v.kind === 'album' ? d.tracks : v.kind === 'playlist' ? d : v.kind === 'show' ? d.episodes : [];
  const mins = Math.round(rows.reduce((t, x) => t + (x.dur || 0), 0) / 60000);
  if (head) out.push(trackRow({ ...head, artist_list: null, sub: v.kind === 'album'
    ? [head.artists, head.year, nSongs(rows.length), mins && `${mins} min`].filter(Boolean).join(' · ')
    : v.kind === 'show' ? [T('Podcast'), head.owner].filter(Boolean).join(' · ') : T('Artista') }, []));
  if (v.kind === 'artist') out.at(-1).classList.add('is-artist'); // foto redonda, como en el resto de la búsqueda
  out.push(all);
  if (v.kind === 'artist') {
    const albums = d.albums.filter((x) => x.type === 'album'), singles = d.albums.filter((x) => x.type !== 'album');
    if (d.top?.length) out.push(el('p', 'sec', 'Populares'), ...d.top.map((x, i) => songRow(x, i, d.top)));
    if (albums.length) out.push(el('p', 'sec', 'Álbumes'), ...albums.map(albumRow));
    if (singles.length) out.push(el('p', 'sec', 'Sencillos y EP'), ...singles.map(albumRow));
    if (!d.top?.length && !d.albums.length) out.push(el('p', 'msg', 'Sin álbumes.'));
  } else if (v.kind === 'show') {
    out.push(el('p', 'sec', 'Episodios'), ...(rows.length ? rows.map(episodeRow) : [el('p', 'msg', 'Sin episodios.')]));
  } else {
    out.push(el('p', 'sec', 'Canciones'), ...(rows.length ? rows.map((x) => {
      const row = trackRow(x, [playInAct(x, v.uri), queueAct(x)]); row.addEventListener('dblclick', playInAct(x, v.uri)[2]); return row;
    }) : [el('p', 'msg', 'Sin canciones.')]));
  }
  $('libList').replaceChildren(...out);
  $('libList').scrollTop = 0;
}
async function renderLib() {
  const tab = lib.tab;
  if (tab === 'lyrics') return;
  const st = await spGet('/sp/status');
  if (lib.tab !== tab) return;
  if (!st.ok) return libMsg(st.msg);
  lib.status = st.data;
  if (!st.data.configured && source !== 'auto' && source !== 'spotify' && !lib.wantsSpotify) { // otra app elegida: decir por qué aquí se habla de Spotify
    const go = el('button', 'btn', 'Conectar Spotify de todos modos'); go.type = 'button';
    go.addEventListener('click', () => { lib.wantsSpotify = true; renderSetup(); });
    return libBox().replaceChildren(el('p', 'msg', `La cola, la búsqueda y las listas usan una cuenta de Spotify. Con ${SOURCE_NAMES[source]} ya tienes letra, controles, formatos y tarjetas.`), go);
  }
  if (!st.data.configured) return renderSetup();
  if (!st.data.connected) return renderConnect();
  if (lib.view) return renderDetail();
  if (tab === 'search') return renderSearch();
  libMsg('Cargando…');
  const saved = tab === 'lists' ? Promise.all(['albums', 'shows'].map((k) => spGet('/sp/saved?kind=' + k))) : null; // a la vez que las listas
  const r = await spGet(tab === 'queue' ? '/sp/queue' : '/sp/playlists');
  const [albums, shows] = saved ? await saved : [];
  if (lib.tab !== tab) return;
  if (!r.ok) return libMsg(r.msg);
  const out = [];
  if (tab === 'queue') {
    if (r.data.current) out.push(el('p', 'sec', 'Sonando'), trackRow(r.data.current, []));
    out.push(el('p', 'sec', 'A continuación'));
    out.push(...(r.data.queue.length ? r.data.queue.map((x) => trackRow(x, [playAct(x)])) : [el('p', 'msg', r.data.current ? 'Spotify no tiene nada en cola: estás escuchando una canción suelta, no una lista ni un álbum. Pon una lista desde «Listas» o añade canciones desde «Buscar».' : 'La cola está vacía. Añade canciones desde «Buscar».')]));
  } else {
    out.push(el('p', 'sec', 'Tus listas'), ...(r.data.length ? r.data.map((x) => trackRow({ ...x, sub: `${x.count ?? '?'} canciones · ${x.owner || ''}` }, [playAct(x), openAct('playlist', x)])) : [el('p', 'msg', 'No tienes listas.')]));
    if (albums?.ok && albums.data.length) out.push(el('p', 'sec', 'Tus álbumes'), ...albums.data.map(albumRow)); // si falla, el resto de la biblioteca se ve igual
    if (shows?.ok && shows.data.length) out.push(el('p', 'sec', 'Tus podcasts'), ...shows.data.map(showRow));
  }
  const off = el('button', 'btn', 'Desconectar Spotify');
  off.type = 'button';
  off.addEventListener('click', async () => { await command('sp_logout'); $('tlike').hidden = true; renderLib(); });
  out.push(el('p', 'sec', ''));
  const left = st.data.days_left;
  if (left != null && left <= 14) { // renovar antes de que Spotify la cierre (a los 180 días de iniciar sesión)
    const renew = el('button', 'btn primary', 'Renovar sesión');
    renew.type = 'button'; renew.addEventListener('click', connectSpotify);
    out.push(el('p', 'msg', `Tu sesión de Spotify caduca en ${left} días.`), renew, ' ');
  }
  out.push(off);
  $('libList').replaceChildren(...out);
}
let spStep = 0, spDraft = '';
const SP_DASH = 'https://developer.spotify.com/dashboard';
function copyBtn(text, label) { // copia y confirma en el propio botón
  const b = el('button', 'btn copy', 'Copiar');
  b.type = 'button'; b.setAttribute('aria-label', 'Copiar ' + label);
  b.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(text); b.textContent = 'Copiado ✓'; } catch { b.textContent = 'Selecciona y copia'; }
    setTimeout(() => { b.textContent = 'Copiar'; }, 1800);
  });
  return b;
}
function field(name, value, note) { // una casilla del formulario de Spotify, con lo que hay que poner
  const row = el('div', 'tut-field'), head = el('div', 'tut-fhead');
  head.append(el('span', 'tut-fname', name), note ? el('span', 'tut-fnote', note) : '');
  const val = el('div', 'tut-fval');
  val.append(el('code', null, value), copyBtn(value, name));
  row.append(head, val);
  return row;
}
function renderSetup(step = spStep) {
  spStep = step;
  const box = el('div', 'tut'), STEPS = ['Abre Spotify', 'Crea la app', 'Pega el Client ID'];
  const bar = el('ol', 'tut-bar');
  STEPS.forEach((s, i) => { const li = el('li', i < step ? 'done' : i === step ? 'now' : '', s); if (i === step) li.setAttribute('aria-current', 'step'); bar.append(li); });
  const body = el('div', 'tut-body'), nav = el('div', 'tut-nav');
  const back = el('button', 'btn', 'Atrás'), next = el('button', 'btn primary', 'Siguiente');
  back.type = next.type = 'button';
  back.addEventListener('click', () => renderSetup(step - 1));
  if (step < 2) next.addEventListener('click', () => renderSetup(step + 1));
  const TUT_ALT = ['Esquema: la web de Spotify for Developers con el botón «Log in» arriba a la derecha',
    'Esquema: el formulario «Create app» con App name, App description, Redirect URIs, la casilla Web API y el botón Save',
    'Esquema: la página de la app en Spotify, con el Client ID en «Basic Information»'];
  const TUT_LEGEND = [['Pulsa «Log in» y entra con tu cuenta de Spotify.', 'La primera vez: acepta los términos para desarrolladores y confirma tu correo.'],
    ['Pulsa «Create app».', 'Pega la dirección en «Redirect URIs» y pulsa «Add».', 'Marca «Web API».', 'Pulsa «Save». Lo demás (Website, Android, iOS…) déjalo vacío.'],
    ['Copia el «Client ID» y pégalo en SIDE B.', 'El «Client secret» no lo copies: SIDE B no lo necesita.']]; // lo que señalan los números del esquema (el SVG solo lleva números y botones de Spotify)
  body.append(Object.assign(el('img', 'tut-img'), { src: `tut/paso${step + 1}.svg`, alt: TUT_ALT[step], width: 640, height: 300 }),
    el('ol', 'tut-legend'));
  body.lastChild.append(...TUT_LEGEND[step].map((t) => el('li', null, t)));
  if (step === 0) {
    const open = Object.assign(el('a', 'btn primary', 'Abrir el panel de Spotify'), { href: SP_DASH, target: '_blank', rel: 'noopener' });
    body.append(
      el('h3', null, 'Registra SIDE B en tu cuenta de Spotify'),
      el('p', 'msg', 'Spotify pide que cada persona registre las apps que usan su cuenta. Es gratis, se hace una sola vez y tarda unos 2 minutos.'),
      open,
      el('p', 'tut-tip', 'Se abre en tu navegador. Inicia sesión con tu cuenta de Spotify; si es la primera vez, acepta los términos para desarrolladores y confirma tu correo si te lo pide. Luego vuelve aquí.'));
    next.textContent = 'Ya entré';
  } else if (step === 1) {
    body.append(
      el('h3', null, 'Pulsa «Create app» y rellena el formulario'),
      el('p', 'msg', 'Copia cada valor en su casilla. Lo que no aparece aquí, déjalo vacío.'),
      field('App name', 'SIDE B'),
      field('App description', 'Visualizador de música'),
      field('Redirect URIs', lib.status?.redirect || 'http://127.0.0.1:8765/callback', 'pégalo y pulsa «Add»'),
      el('p', 'tut-check', '☑  En «Which API/SDKs are you planning to use?» marca Web API.'),
      el('p', 'tut-check', '☑  Acepta los términos y pulsa Save.'));
    next.textContent = 'Ya la creé';
  } else {
    const input = Object.assign(el('input'), { type: 'text', placeholder: 'Pega aquí el Client ID', spellcheck: false, autocomplete: 'off', value: spDraft });
    input.setAttribute('aria-label', 'Client ID de tu app de Spotify');
    const hint = el('p', 'tut-valid'); hint.setAttribute('aria-live', 'polite');
    next.textContent = 'Conectar con Spotify';
    const check = () => {
      const v = (spDraft = input.value.trim().toLowerCase()), ok = /^[0-9a-f]{32}$/.test(v);
      next.disabled = !ok;
      hint.className = 'tut-valid' + (ok ? ' ok' : v ? ' bad' : '');
      hint.textContent = ok ? '✓ Client ID válido' : v ? `Faltan o sobran caracteres (${v.length} de 32). Debe tener solo números y letras de la a a la f.` : '';
    };
    input.addEventListener('input', check);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !next.disabled) next.click(); });
    next.addEventListener('click', async () => { if ((await command('sp_client', spDraft))?.ok) { spStep = 0; connectSpotify(); } });
    body.append(
      el('h3', null, 'Copia el Client ID de tu app'),
      el('p', 'msg', 'Al guardar, Spotify te lleva a la página de la app. Arriba, en «Basic Information», está el «Client ID»: un código de 32 letras y números. Cópialo y pégalo aquí.'),
      input, hint,
      el('p', 'tut-tip', 'No copies el «Client secret»: SIDE B no lo necesita y no debes compartirlo.'));
    setTimeout(() => { input.focus(); check(); });
  }
  back.hidden = step === 0;
  nav.append(back, next);
  box.append(bar, body, nav);
  libBox().replaceChildren(box);
}
let pendingAsk = null;
// la app de música preferida: el ayudante le da prioridad cuando suenan varias
const SOURCE_NAMES = { auto: 'tu app de música', spotify: 'Spotify', youtube: 'YouTube Music', applemusic: 'Apple Music', deezer: 'Deezer', tidal: 'TIDAL', amazon: 'Amazon Music' };
let source = 'auto';
try { const v = localStorage.getItem('mono-source'); if (v in SOURCE_NAMES) source = v; } catch {}
const sourceChosen = () => { try { return !!localStorage.getItem('mono-source'); } catch { return true; } };
function setSource(v) {
  if (!(v in SOURCE_NAMES)) return;
  source = v;
  try { localStorage.setItem('mono-source', v); } catch {}
  command('source', v);
}
// guía corta por app: cómo hacer que SIDE B la vea, y una comprobación en vivo de lo que suena
const PLAY = 'La canción aparece en SIDE B en unos segundos, con letra y portada.', WEB_TAB = 'Con la web, deja la pestaña abierta (puede estar en segundo plano).';
const BROWSERS = ['Chrome', 'Edge', 'Firefox', 'Opera', 'Brave'];
const GUIDES = {
  spotify: { apps: ['Spotify'], steps: ['Abre la app de Spotify o open.spotify.com y pon una canción.', 'La canción aparece en SIDE B al momento, con controles y volumen.',
    'Opcional: conecta tu cuenta en la pestaña «Cola» para ver tu cola, buscar y guardar en «me gusta».'] },
  youtube: { apps: ['YouTube Music', ...BROWSERS], steps: ['Abre music.youtube.com en Chrome, Edge o Firefox, o instala la app de escritorio de YouTube Music.', 'Inicia sesión y pon una canción.', PLAY],
    tip: 'Si no aparece, en el navegador activa la gestión de teclas multimedia (viene activada por defecto).' },
  applemusic: { apps: ['Apple Music', 'iTunes', ...BROWSERS], steps: ['Instala Apple Music desde Microsoft Store (o usa iTunes).', 'Inicia sesión y pon una canción.', PLAY], tip: 'La web music.apple.com también funciona en el navegador.' },
  deezer: { apps: ['Deezer', ...BROWSERS], steps: ['Instala Deezer desde Microsoft Store o abre deezer.com en el navegador.', 'Inicia sesión y pon una canción.', PLAY], tip: WEB_TAB },
  tidal: { apps: ['TIDAL', ...BROWSERS], steps: ['Instala TIDAL desde tidal.com/download o abre listen.tidal.com en el navegador.', 'Inicia sesión y pon una canción.', PLAY], tip: WEB_TAB },
  amazon: { apps: ['Amazon Music', ...BROWSERS], steps: ['Instala Amazon Music desde Microsoft Store o abre music.amazon.com en el navegador.', 'Inicia sesión y pon una canción.', PLAY], tip: WEB_TAB },
  auto: { apps: null, steps: ['Abre cualquier reproductor: VLC, MusicBee, foobar2000, el Reproductor multimedia de Windows o una web de música.',
    'Pon una canción y comprueba que sale en los controles multimedia de Windows (al subir o bajar el volumen).', PLAY], tip: 'Si suenan varias apps, SIDE B elige la que está sonando.' },
};
let guideTimer = 0;
function showGuide(src) { // dentro del diálogo de apps; «Listo» cierra. Sin app: vuelve a la lista
  clearInterval(guideTimer);
  const box = $('srcGuide');
  box.hidden = !src; $('srcOpts').hidden = $('srcSub').hidden = !!src;
  if (!src) { $('srcTitle').textContent = '¿Con qué escuchas música?'; return; }
  const g = GUIDES[src], check = el('p', 'src-check');
  check.setAttribute('role', 'status');
  const ol = el('ol'); g.steps.forEach((t) => ol.append(el('li', null, t)));
  const back = el('button', 'btn', 'Elegir otra app'), done = el('button', 'btn primary', 'Listo');
  back.type = done.type = 'button';
  back.addEventListener('click', () => showGuide(null));
  done.addEventListener('click', () => $('srcDlg').close());
  const nav = el('div', 'src-nav'); nav.append(back, done);
  box.replaceChildren(ol, ...(g.tip ? [el('p', 'tut-tip', g.tip)] : []), check, nav);
  const name = SOURCE_NAMES[src];
  $('srcTitle').textContent = `Cómo usar ${name} con SIDE B`;
  const tick = () => {
    const ok = current?.app && (!g.apps || g.apps.includes(current.app));
    check.className = 'src-check' + (ok ? ' ok' : '');
    check.textContent = ok ? `✓ Funciona: suena «${current.title}» en ${current.app}.` : `Esperando… pon una canción en ${name}.`;
  };
  tick(); guideTimer = setInterval(tick, 1000);
}
function openGuide(src) { showGuide(src); if (!$('srcDlg').open) $('srcDlg').showModal(); }
function askSpotify(st) { // primera vez: idioma → app de música → (si es Spotify) conectar. Después, sin más avisos
  if (isWidget || $('spDlg').open || $('srcDlg').open) return;
  if (!langChosen()) { pendingAsk = st; if (!$('langDlg').open) $('langDlg').showModal(); return; } // primero, el idioma
  if (!sourceChosen()) { pendingAsk = st; $('srcDlg').showModal(); return; }
  if (st.days_left != null && st.days_left <= 7 && st.connected) // Spotify cierra la sesión a los 6 meses: avisar antes
    setStatus(`Tu sesión de Spotify caduca en ${st.days_left} días: renuévala en la pestaña Cola.`, 'ok', true);
  if (source !== 'spotify' || st.connected) return;
  let asked = false;
  try { asked = !!localStorage.getItem('mono-sp-ask'); localStorage.setItem('mono-sp-ask', 'done'); } catch {}
  if (asked && !st.expired) return; // caducada sí se avisa: si no, la cola y la búsqueda dejan de ir sin explicación
  $('spDlg').showModal();
  if (st.configured) renderConnect(); else renderSetup();
}
function renderConnect() {
  const go = el('button', 'btn primary', 'Conectar con Spotify'), change = el('button', 'btn', 'Cambiar Client ID');
  go.type = change.type = 'button';
  go.addEventListener('click', connectSpotify);
  change.addEventListener('click', () => renderSetup(2));
  if (lib.status?.expired) { // Spotify cierra la sesión de las apps a los 180 días; el Client ID se conserva
    go.textContent = 'Volver a conectar';
    return libBox().replaceChildren(el('p', 'msg', 'Spotify cierra la sesión de las apps cada 6 meses: vuelve a iniciar sesión (un clic).'), go);
  }
  if ($('spDlg').open) libBox().replaceChildren(el('p', 'msg', 'Inicia sesión en Spotify para ver tu cola, tus listas, buscar y guardar en «me gusta». Se abrirá tu navegador.'), go);
  else libBox().replaceChildren(el('p', 'msg', 'Inicia sesión en Spotify: se abrirá tu navegador.'), go, ' ', change);
}
async function connectSpotify() {
  if (!(await command('sp_login'))?.ok) return;
  libMsg('Se abrió tu navegador: acepta el permiso y vuelve aquí. Esperando…');
  clearInterval(lib.poll);
  let n = 0;
  lib.poll = setInterval(async () => { // hasta 3 min
    const st = await spGet('/sp/status');
    if (st.ok && st.data.connected) { clearInterval(lib.poll); lib.status = st.data; setStatus('Spotify conectado', 'ok', true); if ($('spDlg').open) $('spDlg').close(); renderLib(); refreshLike(); }
    else if (++n > 90) { clearInterval(lib.poll); renderConnect(); }
  }, 2000);
}
function setLike(on) {
  const b = $('tlike');
  b.setAttribute('aria-pressed', String(on));
  b.setAttribute('aria-label', on ? 'Quitar de tus me gusta' : 'Guardar en tus me gusta'); b.title = b.getAttribute('aria-label');
}
async function refreshLike() {
  if (!lib.status?.connected) { $('tlike').hidden = true; return; }
  const r = await spGet('/sp/liked');
  lib.nowId = r.ok ? r.data.id : null; markNowPlaying(); // la que suena, marcada en las listas
  const s = r.ok && r.data.name && slots.find((x) => x.kind === 'track' && fold(x.title) === fold(r.data.name));
  if (s && r.data.artists?.length && artistsOf(s) !== r.data.artists.join(', ')) { // Windows solo da el primer artista: el disco y el título, completos
    Object.assign(s, { artists: r.data.artists, year: r.data.year, n: r.data.n, total: r.data.total });
    backCache.get(s.id)?.forEach((t) => t.dispose()); backCache.delete(s.id);
    const d = discs[slots.indexOf(s)]; if (d) d.tapeFor = null; // la etiqueta del cassette también se rehace
    assignTextures(); updateMeta();
  }
  $('tlike').hidden = !(r.ok && r.data.id);
  if (r.ok) setLike(r.data.liked);
}
async function toggleLike() {
  const want = $('tlike').getAttribute('aria-pressed') !== 'true';
  setLike(want); // respuesta inmediata; se deshace si Spotify no acepta
  if (!(await command('sp_like', want))?.ok) setLike(!want);
}

function applyMotion() {
  reduced = calcReduced();
  document.documentElement.classList.toggle('calm', reduced);
  if (reduced) { setHover(false); tween = null; sel = prevSel = targetIndex(); }
  dispatchEvent(new Event('motionchange')); // el cursor de disco también lo sigue
  wake();
}
function setMotion(m) {
  if (!MOTION.includes(m)) return;
  motion = m;
  try { localStorage.setItem('mono-motion', m); } catch {}
  applyMotion();
}

// ---------- ajustes del widget (solo en la app de escritorio) ----------
const setLocked = (on) => document.querySelector('.wbar').classList.toggle('pywebview-drag-region', !on); // bloqueado: la barra ya no arrastra
let wsCorner = '';
async function openSettings() {
  if (!desktop()) return;
  if (isWidget && (innerWidth < WDEF[0] || innerHeight < WDEF[1])) applyWidgetSize(WDEF); // el diálogo necesita sitio; al cerrar vuelve
  const st = await desktop().widget_settings();
  $('wsLocked').checked = st.locked; $('wsLayer').value = st.layer; $('wsAuto').checked = st.autostart;
  $('wsSaver').value = saver; $('wsSource').value = source; $('wsLang').value = lang; $('wsMotion').value = motion; $('wsFormat').value = format; $('wsCorner').value = ''; $('wsMsg').textContent = ''; wsCorner = '';
  if (!$('wset').open) $('wset').showModal();
}
async function wsSave(key, value) {
  const ok = await desktop()?.set_widget(key, value).catch(() => false);
  $('wsMsg').textContent = ok ? 'Guardado.' : 'No se pudo guardar ese ajuste.';
  return ok;
}

let io;
function dispose() {
  ac.abort(); es?.close(); io?.disconnect();
  Object.values(geo).forEach((g) => g.dispose());
  Object.values(mats).forEach((m) => m.dispose());
  Object.values(maps).forEach((t) => t.dispose());
  discs.forEach((d) => [...d.artMats, ...d.vin, ...d.backMats].forEach((m) => m.dispose()));
  for (const ts of backCache.values()) ts.forEach((t) => t.dispose());
  for (const p of texCache.values()) p.then((t) => t.dispose()).catch(() => {});
  scene.environment?.dispose();
  renderer?.dispose();
}

// ---------- arranque ----------
async function init() {
  updateMeta();
  if (isMobile) { // en móvil y widget empezamos con la letra cerrada para dejar sitio al disco
    $('lyrics').hidden = true; $('lyr').setAttribute('aria-pressed', 'false');
  }
  discCursor(section);
  setTimeout(() => section.classList.add('ui-in'), 4000); // red de seguridad: la interfaz nunca se queda oculta
  // botones de la app de escritorio (pywebview inyecta window.pywebview al estar lista)
  const showDesktop = () => document.querySelectorAll('.desktop-only').forEach((b) => { b.hidden = false; });
  const onDesktop = () => { showDesktop(); if (isWidget) applyWidgetSize(); desktop().set_lang?.(lang); }; // la bandeja, en el idioma de la página
  if (desktop()) onDesktop(); else on(window, 'pywebviewready', onDesktop);
  updateMini(); on(window, 'resize', updateMini);
  if (isWidget) bindResizeGrip($('wgrip'));
  on($('wsSizeReset'), 'click', () => { saveWidgetSize(WDEF); applyWidgetSize(); $('wsMsg').textContent = 'Tamaño restablecido.'; });
  on($('towidget'), 'click', () => desktop()?.open_widget());
  on($('wfull'), 'click', () => desktop()?.open_full());
  on($('wclose'), 'click', () => desktop()?.quit());
  if (isWidget) (desktop() ? Promise.resolve() : new Promise((r) => on(window, 'pywebviewready', r)))
    .then(() => desktop()?.widget_settings()).then((st) => { if (!st) return; setLocked(st.locked); });
  on($('wgear'), 'click', openSettings);
  on($('wsettings'), 'click', openSettings);
  on($('wsClose'), 'click', () => $('wset').close());
  on($('wsCorner'), 'change', (e) => { wsCorner = e.target.value; if (wsCorner) wsSave('corner', wsCorner); });
  on($('wsLocked'), 'change', async (e) => { if (await wsSave('locked', e.target.checked) && isWidget) setLocked(e.target.checked); });
  on($('wsLayer'), 'change', (e) => wsSave('layer', e.target.value));
  on($('wsAuto'), 'change', async (e) => { if (!(await wsSave('autostart', e.target.checked))) e.target.checked = !e.target.checked; });
  on($('wsFormat'), 'change', (e) => setFormat(e.target.value));
  on($('wsSaver'), 'change', (e) => { saver = e.target.value; try { localStorage.setItem('mono-saver', saver); } catch {} applySaver(); $('wsMsg').textContent = 'Guardado.'; });
  on($('wsMotion'), 'change', (e) => { setMotion(e.target.value); $('wsMsg').textContent = 'Guardado.'; });
  on($('wsLang'), 'change', (e) => { setLang(e.target.value); location.reload(); }); // lo ya traducido no se re-traduce: recargar
  document.querySelectorAll('.lang-btn[data-lang]').forEach((b) => on(b, 'click', () => {
    const was = lang;
    if (was !== 'es') { setLang(b.dataset.lang); return location.reload(); }
    setLang(b.dataset.lang); desktop()?.set_lang?.(lang); // primer arranque sin recargar: avisar a la bandeja aquí
    $('langDlg').close();
    if (pendingAsk) setTimeout(() => askSpotify(pendingAsk), 300);
  }));
  on($('langDlg'), 'cancel', (e) => e.preventDefault()); // hay que elegir uno
  document.querySelectorAll('[data-src]').forEach((b) => on(b, 'click', () => {
    setSource(b.dataset.src);
    if (source !== 'spotify') return showGuide(source); // su guía, con la comprobación en vivo
    $('srcDlg').close();
    const st = pendingAsk || lib.status; if (st) setTimeout(() => askSpotify(st), 300);
  }));
  on($('srcDlg'), 'close', () => { clearInterval(guideTimer); showGuide(null); });
  on($('srcDlg'), 'cancel', (e) => { e.preventDefault(); setSource('auto'); $('srcDlg').close(); }); // Esc: la que suene
  on($('wsSource'), 'change', (e) => { setSource(e.target.value); $('wsMsg').textContent = 'Guardado.'; openGuide(source); });
  if (sourceChosen()) command('source', source); // el ayudante no lo guarda: se lo recordamos al abrir
  if (lang !== 'es') setLang(lang);
  if (!isWidget && !langChosen()) $('langDlg').showModal(); // primera vez: lo primero es el idioma
  on($('wset'), 'close', () => { // vuelve al tamaño que tenía; luego se recoloca en la esquina elegida
    desktop()?.set_widget('setup', true);
    if (!isWidget) return;
    applyWidgetSize();
    if (wsCorner) setTimeout(() => desktop()?.set_widget('corner', wsCorner), 300);
  });
  document.querySelectorAll('.theme-btn').forEach((b) => on(b, 'click', toggleTheme));
  applyTheme();
  renderLyrics();
  bindInput();
  spGet('/sp/status').then((st) => { if (st.ok) { lib.status = st.data; refreshLike(); setTimeout(() => askSpotify(st.data), 1500); } });
  on($('spLater'), 'click', () => $('spDlg').close());
  on($('spClose'), 'click', () => $('spDlg').close());
  on($('spDlg'), 'close', () => clearInterval(lib.poll));
  if (!renderer) { connect(); return showFallback(); }
  renderer.toneMapping = THREE.NeutralToneMapping; // colores fieles, como una foto de producto (ACES satura y oscurece)
  renderer.toneMappingExposure = 0.86;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  scene.environment = makeEnvironment();
  scene.environmentIntensity = 1;
  const light = (color, i, x, y, z) => { const l = new THREE.DirectionalLight(color, i); l.position.set(x, y, z); scene.add(l); };
  light(0xffe2c4, 0.75, 3.5, -8, 4);  // clave cálida
  light(0xffffff, 0.3, -4, 2, 5);     // relleno
  light(0x499ff5, 0.75, -3, 3, -5);   // contraluz azul
  light(0xffffff, 1.9, 0, 8, 1);      // tira cenital
  buildDiscs();
  // compilar ya los shaders de todos los formatos: cambiar de formato no da tirones
  discs.forEach((d) => Object.values(d.forms).forEach((f) => { f.visible = true; }));
  discs[0].group.add(devices.cd, devices.cassette, devices.vinyl);
  await renderer.compileAsync(scene, camera); // compila en paralelo (KHR_parallel_shader_compile) sin bloquear la página
  applyFormat();
  // decodificar las portadas antes de mostrar la escena
  await Promise.allSettled(slots.map((s) => printTexture(s)));
  assignTextures();
  resize();
  connect(); // después de crear los discos: la primera canción ya puede colocarse
  io = new IntersectionObserver(([en]) => { onscreen = en.isIntersecting; wake(); }, { rootMargin: '200px' });
  io.observe(section);
  requestAnimationFrame(() => { section.classList.add('ready'); $('bootError').hidden = true; intro(); }); // si el aviso llegó a salir, fuera
  section.focus({ preventScroll: true });
}
init().catch((e) => { // error al arrancar: se ve la portada y un mensaje, nunca una pantalla en blanco
  window.sidebLog?.('init', e);
  showFallback();
  setStatus('El visor 3D falló al iniciar: se muestra la portada.', 'bad', true);
});
