// Tarjetas para compartir: dibujo en canvas, sin estado de la app. app.js reúne los datos (canción, portada,
// posición) en `k` y llama a renderCard; aquí solo se pinta.
import { locale, T } from './i18n.js';

const TAU = Math.PI * 2;
export const CARD_SIZES = { funda: [1080, 1350], historia: [1080, 1920], letra: [1080, 1920], vinilo: [1080, 1350], polaroid: [1080, 1350], entrada: [1080, 1350], cassette: [1080, 1080] };
// Zonas que tapan las apps en 9:16 (fracción del lienzo): barra superior, pie con texto y, en TikTok, la columna de botones a la derecha.
export const SAFE = { top: 0.13, bottom: 0.177, right: 0.11 };
// Margen lateral: en 9:16 deja libre la columna de botones de TikTok (≈120 px de 1080).
export const cardMargin = (W, H) => (H > 1400 ? Math.ceil(W * SAFE.right) + 20 : 84);

export function renderCard(style, k) {
  const draw = CARD_DRAW[style] ? style : 'funda', [W, H] = CARD_SIZES[draw], c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = W; c.height = H;
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  const img = k.img;
  k.cover = (x, y, w, ht) => { // rellena el rectángulo sin deformar (recorte centrado)
    const f = Math.max(w / img.naturalWidth, ht / img.naturalHeight);
    g.drawImage(img, x + (w - img.naturalWidth * f) / 2, y + (ht - img.naturalHeight * f) / 2, img.naturalWidth * f, img.naturalHeight * f);
  };
  k.M = cardMargin(W, H);
  CARD_DRAW[draw](g, W, H, k);
  return c;
}
export function fitText(g, text, max) {
  if (g.measureText(text).width <= max) return text;
  while (text.length > 1 && g.measureText(text + '…').width > max) text = text.slice(0, -1);
  return text + '…';
}
export const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
export function splitLines(g, text, maxW) {
  const lines = [];
  let line = '';
  for (const w of text.split(/\s+/)) {
    const t = line ? line + ' ' + w : w;
    if (g.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
  }
  if (line) lines.push(line);
  return lines;
}
export function wrapText(g, text, x, y, maxW, lineH, maxLines) {
  const lines = splitLines(g, text, maxW);
  lines.slice(0, maxLines).forEach((l, k) => {
    const cut = k === maxLines - 1 && lines.length > maxLines;
    g.fillText(cut ? fitText(g, l + '…', maxW) : l, x, y + k * lineH);
  });
  return Math.min(lines.length, maxLines);
}
function cardBackdrop(g, W, H, k) { // fondo común: tono de la portada, portada difuminada, oscurecido abajo y grano
  g.fillStyle = `hsl(${k.h} ${k.sat * 0.6}% ${k.light ? 92 : 10}%)`; g.fillRect(0, 0, W, H); // claro u oscuro, del tono de la portada
  if (k.img) { g.save(); g.globalAlpha = k.light ? 0.3 : 0.5; g.filter = 'blur(90px) saturate(1.3)'; k.cover(-200, -200, W + 400, H + 400); g.restore(); }
  const fade = g.createLinearGradient(0, 0, 0, H), v = k.light ? '255,255,255' : '0,0,0';
  fade.addColorStop(0, `rgba(${v},.15)`); fade.addColorStop(0.55, `rgba(${v},.35)`); fade.addColorStop(1, `rgba(${v},.8)`);
  g.fillStyle = fade; g.fillRect(0, 0, W, H);
  const noise = document.createElement('canvas'); noise.width = noise.height = 160;
  const nd = noise.getContext('2d'), px = nd.createImageData(160, 160);
  for (let i = 0; i < px.data.length; i += 4) { const v = Math.random() * 255; px.data[i] = px.data[i + 1] = px.data[i + 2] = v; px.data[i + 3] = 14; }
  nd.putImageData(px, 0, 0); g.fillStyle = g.createPattern(noise, 'repeat'); g.fillRect(0, 0, W, H);
}
function cardFooter(g, W, y, k, logo, center) { // marca y fecha
  const date = new Date().toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' });
  if (center) {
    g.textAlign = 'center'; g.font = `800 30px ${k.F}`; g.fillStyle = k.ink();
    const w = g.measureText('SIDE B').width; if (logo) g.drawImage(logo, W / 2 - w / 2 - 54, y - 32, 42, 42);
    g.fillText('SIDE B', W / 2 + 0, y); g.font = `500 22px ${k.F}`; g.fillStyle = k.ink(.55); g.fillText(date, W / 2, y + 40); g.textAlign = 'left';
    return;
  }
  if (logo) g.drawImage(logo, k.M, y - 30, 40, 40);
  g.font = `800 28px ${k.F}`; g.fillStyle = k.ink(); g.fillText('SIDE B', k.M + 52, y);
  g.font = `500 22px ${k.F}`; g.fillStyle = k.ink(.55); g.textAlign = 'right'; g.fillText(date, W - k.M, y); g.textAlign = 'left';
}
function cardProgress(g, x, y, w, k) {
  if (!k.isNow || !k.dur) return;
  const pos = k.pos, fr = pos / k.dur;
  g.fillStyle = k.ink(.18); g.beginPath(); g.roundRect(x, y, w, 6, 3); g.fill();
  g.fillStyle = k.accent; g.beginPath(); g.roundRect(x, y, Math.max(6, w * fr), 6, 3); g.fill();
  g.beginPath(); g.arc(x + Math.max(6, w * fr), y + 3, 9, 0, TAU); g.fillStyle = k.ink(); g.fill();
  g.font = `500 22px ${k.F}`; g.fillStyle = k.ink(.6); g.textAlign = 'left';
  g.fillText(k.fmt(pos), x, y + 40); g.textAlign = 'right'; g.fillText(k.fmt(k.dur), x + w, y + 40); g.textAlign = 'left';
}
function drawRecord(g, cx, cy, R, k) { // vinilo negro con surcos, brillo y la portada como etiqueta
  g.save(); g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 50; g.shadowOffsetY = 18;
  g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.fillStyle = '#0d0d0f'; g.fill(); g.restore();
  for (let r = R * 0.4; r < R - 3; r += 2.6) { g.strokeStyle = `rgba(255,255,255,${0.025 + 0.02 * Math.sin(r)})`; g.lineWidth = 1; g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.stroke(); }
  const shine = g.createConicGradient(-0.7, cx, cy);
  [[0, 0], [0.06, 0.2], [0.12, 0], [0.5, 0], [0.56, 0.14], [0.62, 0], [1, 0]].forEach(([s, a]) => shine.addColorStop(s, `rgba(255,255,255,${a})`));
  g.save(); g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.arc(cx, cy, R * 0.38, 0, TAU, true); g.clip('evenodd'); g.fillStyle = shine; g.fillRect(cx - R, cy - R, 2 * R, 2 * R); g.restore();
  const LR = R * 0.36;
  g.save(); g.beginPath(); g.arc(cx, cy, LR, 0, TAU); g.clip();
  if (k.img) k.cover(cx - LR, cy - LR, 2 * LR, 2 * LR); else { g.fillStyle = `hsl(${k.h} 40% 45%)`; g.fillRect(cx - LR, cy - LR, 2 * LR, 2 * LR); }
  g.restore();
  g.beginPath(); g.arc(cx, cy, R * 0.022, 0, TAU); g.fillStyle = '#0d0d0f'; g.fill();
  g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, R - 1, 0, TAU); g.stroke();
}
function drawStory(g, W, H, k) { // 9:16 para estados e historias: el vinilo sale de la funda por arriba
  cardBackdrop(g, W, H, k);
  // Instagram/WhatsApp tapan ~250 px arriba y ~340 abajo: todo el texto termina antes de y≈1580
  const P = 600, px = (W - P) / 2, py = 500;
  drawRecord(g, W / 2, py + 10, 306, k);
  g.save(); g.shadowColor = 'rgba(0,0,0,.65)'; g.shadowBlur = 80; g.shadowOffsetY = 34;
  g.beginPath(); g.roundRect(px, py, P, P, 10); g.fillStyle = '#111'; g.fill(); g.restore();
  g.save(); g.beginPath(); g.roundRect(px, py, P, P, 10); g.clip();
  if (k.img) k.cover(px, py, P, P); else { g.fillStyle = `hsl(${k.h} 30% 70%)`; g.fillRect(px, py, P, P); }
  const gloss = g.createLinearGradient(px, py, px + P * 0.7, py + P);
  gloss.addColorStop(0, 'rgba(255,255,255,.16)'); gloss.addColorStop(0.35, 'rgba(255,255,255,0)'); g.fillStyle = gloss; g.fillRect(px, py, P, P);
  g.restore();
  g.textAlign = 'center'; g.fillStyle = k.ink(); g.font = `800 74px ${k.F}`;
  const tw = W - 2 * k.M, n = wrapText(g, k.s.title, W / 2, 1190, tw, 82, 2);
  let y = 1190 + 82 * (n - 1) + 56;
  g.font = `500 38px ${k.F}`; g.fillStyle = k.ink(.75); g.fillText(fitText(g, k.s.artist || '', tw), W / 2, y);
  if (k.line) { g.font = `italic 500 36px ${k.F}`; g.fillStyle = k.accent; y += 62 + 46 * (wrapText(g, `“${k.line}”`, W / 2, y + 62, tw, 46, 2) - 1); }
  g.textAlign = 'left';
  if (k.isNow && k.dur) { cardProgress(g, k.M + 60, y + 50, W - 2 * k.M - 120, k); y += 50; }
  cardFooter(g, W, y + 90, k, k.logo, false);
}
function drawCassetteCard(g, W, H, k) { // cuadrado: la cinta con su etiqueta, como en el formato Cassette
  cardBackdrop(g, W, H, k);
  const BW = 900, u = BW / 1.58, BH = 0.98 * u, bx = (W - BW) / 2, by = 120, X = (x) => W / 2 + x * u, Y = (y) => by + (0.49 - y) * u;
  g.save(); g.translate(W / 2, by + BH / 2); g.rotate(-0.035); g.translate(-W / 2, -(by + BH / 2));
  g.save(); g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 60; g.shadowOffsetY = 26;
  const shell = g.createLinearGradient(0, by, 0, by + BH); shell.addColorStop(0, '#2a2a30'); shell.addColorStop(1, '#141417');
  g.beginPath(); g.roundRect(bx, by, BW, BH, 26); g.fillStyle = shell; g.fill(); g.restore();
  g.strokeStyle = 'rgba(255,255,255,.08)'; g.lineWidth = 2; g.beginPath(); g.roundRect(bx + 1, by + 1, BW - 2, BH - 2, 25); g.stroke();
  const label = k.tapeLabel(); // la misma etiqueta que el cassette 3D
  g.drawImage(label, X(-0.7), Y(0.44), 1.4 * u, 0.64 * u);
  g.fillStyle = '#2a2a2e'; g.beginPath(); g.roundRect(X(-0.34), Y(0.21), 0.68 * u, 0.26 * u, 10); g.fill(); // marco y ventana
  g.fillStyle = '#060608'; g.beginPath(); g.roundRect(X(-0.31), Y(0.18), 0.62 * u, 0.2 * u, 8); g.fill();
  const pos = k.isNow && k.dur ? k.pos / k.dur : 0.35;
  [[-0.21, 1 - pos], [0.21, pos]].forEach(([x, f]) => { // cinta enrollada según lo que va de canción
    g.fillStyle = '#3b2419'; g.beginPath(); g.arc(X(x), Y(0.08), (0.05 + 0.07 * f) * u, 0, TAU); g.fill();
    g.fillStyle = '#f2f2f2'; g.beginPath(); g.arc(X(x), Y(0.08), 0.045 * u, 0, TAU); g.fill();
    g.fillStyle = '#060608'; for (let j = 0; j < 6; j++) { const a = j / 6 * TAU; g.beginPath(); g.arc(X(x) + Math.cos(a) * 0.022 * u, Y(0.08) + Math.sin(a) * 0.022 * u, 0.008 * u, 0, TAU); g.fill(); }
  });
  g.fillStyle = '#232327'; g.beginPath(); g.moveTo(X(-0.42), Y(-0.33)); g.lineTo(X(0.42), Y(-0.33)); g.lineTo(X(0.5), Y(-0.49)); g.lineTo(X(-0.5), Y(-0.49)); g.closePath(); g.fill();
  g.fillStyle = '#060608'; [[-0.31, 0.03], [-0.13, 0.018], [0, 0.022], [0.13, 0.018], [0.31, 0.03]].forEach(([x, r]) => { g.beginPath(); g.arc(X(x), Y(-0.42), r * u, 0, TAU); g.fill(); });
  g.fillStyle = '#9aa0a8'; [[-0.74, 0.44], [0.74, 0.44], [-0.74, -0.44], [0.74, -0.44], [0, -0.265]].forEach(([x, y]) => { g.beginPath(); g.arc(X(x), Y(y), 0.022 * u, 0, TAU); g.fill(); });
  g.restore();
  g.fillStyle = k.ink(); g.font = `800 56px ${k.F}`; g.textAlign = 'left';
  g.fillText(fitText(g, k.s.title, W - 2 * k.M), k.M, 790);
  g.font = `500 32px ${k.F}`; g.fillStyle = k.ink(.72); g.fillText(fitText(g, k.s.artist || '', W - 2 * k.M), k.M, 838);
  cardProgress(g, k.M, 900, W - 2 * k.M, k);
  cardFooter(g, W, 1030, k, k.logo, false);
}
function drawLyricCard(g, W, H, k) { // 9:16: la línea que suena, enorme; sin letra, el título
  cardBackdrop(g, W, H, k);
  const T0 = 290, S = 150, tw = W - 2 * k.M; // arriba, fuera de la zona que tapa la app (≈250 px)
  g.save(); g.beginPath(); g.roundRect(k.M, T0, S, S, 12); g.clip();
  if (k.img) k.cover(k.M, T0, S, S); else { g.fillStyle = `hsl(${k.h} 30% 60%)`; g.fillRect(k.M, T0, S, S); }
  g.restore();
  g.fillStyle = k.ink(); g.font = `800 40px ${k.F}`; g.fillText(fitText(g, k.s.title, tw - S - 30), k.M + S + 30, T0 + 66);
  g.font = `500 30px ${k.F}`; g.fillStyle = k.ink(.7); g.fillText(fitText(g, k.s.artist || '', tw - S - 30), k.M + S + 30, T0 + 112);
  const text = k.line || k.s.title;
  let px = 120, lines;
  for (; px > 56; px -= 8) { g.font = `800 ${px}px ${k.F}`; lines = splitLines(g, text, tw); if (lines.length * px * 1.1 <= 820) break; }
  g.font = `800 ${px}px ${k.F}`; lines = splitLines(g, text, tw);
  const lh = px * 1.1, n = Math.min(lines.length, Math.floor(820 / lh)), y0 = 560 + (820 - n * lh) / 2 + px * 0.8;
  g.fillStyle = k.accent; g.font = `800 160px ${k.F}`; g.fillText('“', k.M - 10, y0 - px * 0.6);
  g.fillStyle = k.ink(); g.font = `800 ${px}px ${k.F}`; wrapText(g, text, k.M, y0, tw, lh, n);
  cardProgress(g, k.M, 1440, tw, k);
  cardFooter(g, W, 1550, k, k.logo, false);
}
function drawPolaroid(g, W, H, k) { // 4:5: foto instantánea sujeta con cinta, pie escrito a mano
  cardBackdrop(g, W, H, k);
  const FW = 780, P = 690, FH = 45 + P + 200, fx = (W - FW) / 2, fy = 120;
  g.save(); g.translate(W / 2, fy + FH / 2); g.rotate(-0.035); g.translate(-W / 2, -(fy + FH / 2));
  g.save(); g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 50; g.shadowOffsetY = 24;
  g.fillStyle = '#f6f4ef'; g.fillRect(fx, fy, FW, FH); g.restore();
  const ix = fx + 45, iy = fy + 45;
  g.save(); g.beginPath(); g.rect(ix, iy, P, P); g.clip(); g.filter = 'saturate(.88) contrast(1.06) sepia(.12)';
  if (k.img) k.cover(ix, iy, P, P); else { g.fillStyle = `hsl(${k.h} 30% 60%)`; g.fillRect(ix, iy, P, P); }
  g.filter = 'none'; const vig = g.createRadialGradient(ix + P / 2, iy + P / 2, P * 0.3, ix + P / 2, iy + P / 2, P * 0.75);
  vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(0,0,0,.28)'); g.fillStyle = vig; g.fillRect(ix, iy, P, P);
  g.restore();
  const hand = '"Segoe Print", "Bradley Hand", "Comic Sans MS", cursive';
  g.fillStyle = '#26262a'; g.textAlign = 'center'; g.font = `700 46px ${hand}`;
  g.fillText(fitText(g, k.s.title, FW - 90), W / 2, iy + P + 92);
  g.font = `400 32px ${hand}`; g.fillStyle = '#55555c'; g.fillText(fitText(g, k.s.artist || '', FW - 90), W / 2, iy + P + 148);
  g.textAlign = 'left';
  g.save(); g.translate(W / 2, fy + 4); g.rotate(0.06); g.fillStyle = 'rgba(235,228,205,.78)'; g.fillRect(-100, -26, 200, 52); g.restore(); // cinta adhesiva
  g.restore();
  cardFooter(g, W, 1250, k, k.logo, true);
}
function drawTicket(g, W, H, k) { // 4:5: entrada de concierto con talón troquelado y código de barras de la canción
  cardBackdrop(g, W, H, k);
  const TW = 820, TH = 1090, cut = 780, t = document.createElement('canvas'); t.width = TW; t.height = TH;
  const q = t.getContext('2d'), paper = `hsl(${k.h} 22% 93%)`, ink = '#17171a', M = 56;
  q.fillStyle = paper; q.beginPath(); q.roundRect(0, 0, TW, TH, 28); q.fill();
  q.save(); q.beginPath(); q.roundRect(0, 0, TW, 420, [28, 28, 0, 0]); q.clip();
  if (k.img) { const sc = Math.max(TW / k.img.naturalWidth, 420 / k.img.naturalHeight); q.drawImage(k.img, (TW - k.img.naturalWidth * sc) / 2, (420 - k.img.naturalHeight * sc) / 2, k.img.naturalWidth * sc, k.img.naturalHeight * sc); }
  else { q.fillStyle = `hsl(${k.h} 35% 55%)`; q.fillRect(0, 0, TW, 420); }
  q.restore();
  q.fillStyle = `hsl(${k.h} ${Math.max(k.sat, 35)}% 42%)`; q.fillRect(0, 420, TW, 14);
  q.fillStyle = ink; q.font = `700 22px ${k.F}`; q.fillText(T('Entrada') + '  ·  ' + T('Admite una persona'), M, 490);
  q.font = `800 62px ${k.F}`; const n = wrapText(q, k.s.title, M, 568, TW - 2 * M, 68, 2);
  q.font = `500 34px ${k.F}`; q.fillStyle = '#4a4a50'; q.fillText(fitText(q, k.s.artist || '', TW - 2 * M), M, 568 + 68 * (n - 1) + 54);
  const now = new Date(), dur = k.isNow ? k.dur : 0;
  const fields = [['Fecha', now.toLocaleDateString(locale(), { day: 'numeric', month: 'short' })], ['Hora', now.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })],
    ['Duración', dur ? k.fmt(dur) : '—'], ['Pista', k.isNow && k.trackNo ? String(k.trackNo) : '—']];
  fields.forEach(([l, v], j) => { const x = M + j * (TW - 2 * M) / 4; q.font = `600 20px ${k.F}`; q.fillStyle = '#76767e'; q.fillText(T(l), x, 700); q.font = `800 34px ${k.F}`; q.fillStyle = ink; q.fillText(v, x, 742); });
  q.strokeStyle = 'rgba(0,0,0,.28)'; q.lineWidth = 3; q.setLineDash([4, 12]); q.beginPath(); q.moveTo(40, cut); q.lineTo(TW - 40, cut); q.stroke(); q.setLineDash([]);
  let seed = 0; for (const ch of String(k.s.id)) seed = (Math.imul(seed, 31) + ch.charCodeAt(0)) >>> 0; // código de barras fijo para cada canción
  q.fillStyle = ink; for (let x = M; x < TW - M - 200;) { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; const w = 2 + (seed >>> 16) % 6; if ((seed >>> 12) & 1) q.fillRect(x, cut + 70, w, 150); x += w + 3; }
  q.font = `600 18px ui-monospace, Consolas, monospace`; q.fillStyle = '#55555c'; q.fillText(String(k.s.id).toUpperCase().slice(0, 12), M, cut + 254);
  if (k.logo) q.drawImage(k.logo, TW - M - 150, cut + 92, 56, 56);
  q.font = `800 30px ${k.F}`; q.fillStyle = ink; q.textAlign = 'right'; q.fillText('SIDE B', TW - M, cut + 190); q.textAlign = 'left';
  q.globalCompositeOperation = 'destination-out'; [0, TW].forEach((x) => { q.beginPath(); q.arc(x, cut, 30, 0, TAU); q.fill(); }); // muescas del troquel
  g.save(); g.translate(W / 2, H / 2); g.rotate(0.03); g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 50; g.shadowOffsetY = 24;
  g.drawImage(t, -TW / 2, -TH / 2); g.restore();
}
const CARD_DRAW = { funda: drawSleeve, historia: drawStory, letra: drawLyricCard, vinilo: drawVinylCard, polaroid: drawPolaroid, entrada: drawTicket, cassette: drawCassetteCard };
export const CARD_STYLES = Object.keys(CARD_DRAW);
function drawVinylCard(g, W, H, k) { // 4:5: el disco visto desde arriba, con la portada de etiqueta y el brazo posado
  cardBackdrop(g, W, H, k);
  const cx = W / 2, cy = 560, R = 430;
  drawRecord(g, cx, cy, R, k);
  const px = cx + R + 10, py = cy - R - 10, sx = cx + R * 0.5, sy = cy - R * 0.55, a = Math.atan2(sy - py, sx - px), L = Math.hypot(sx - px, sy - py);
  g.save(); g.translate(px, py); g.rotate(a); g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 18; g.shadowOffsetY = 10;
  const metal = g.createLinearGradient(0, -8, 0, 8); metal.addColorStop(0, '#f2f3f5'); metal.addColorStop(1, '#9aa0a8');
  g.fillStyle = metal; g.beginPath(); g.roundRect(0, -7, L - 40, 14, 7); g.fill(); // brazo
  g.fillStyle = '#2a2a2e'; g.beginPath(); g.roundRect(L - 60, -20, 74, 40, 6); g.fill(); // cápsula
  g.restore();
  g.fillStyle = '#c9ccd2'; g.beginPath(); g.arc(px, py, 46, 0, TAU); g.fill(); g.fillStyle = '#5b5f66'; g.beginPath(); g.arc(px, py, 18, 0, TAU); g.fill(); // eje
  const tw = W - 2 * k.M;
  g.textAlign = 'center'; g.fillStyle = k.ink(); g.font = `800 62px ${k.F}`; g.fillText(fitText(g, k.s.title, tw), W / 2, 1090);
  g.font = `500 32px ${k.F}`; g.fillStyle = k.ink(0.72); g.fillText(fitText(g, k.s.artist || '', tw), W / 2, 1138); g.textAlign = 'left';
  cardProgress(g, k.M, 1180, tw, k);
  cardFooter(g, W, 1300, k, k.logo, false);
}
function drawSleeve(g, W, H, k) { // 4:5: el CD medio fuera de la funda
  cardBackdrop(g, W, H, k);
  // el CD medio fuera de la funda: plateado, con surcos, arcoíris y la portada impresa solo en la etiqueta
  const P = 680, px = k.M, py = 96, R = 292, cx = 760, cy = py + P / 2, hole = R * 0.065;
  g.save(); g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 46; g.shadowOffsetX = 10; g.shadowOffsetY = 16;
  g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.fillStyle = '#c3c8cf'; g.fill(); g.restore();
  g.save(); g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.arc(cx, cy, hole, 0, TAU, true); g.clip('evenodd');
  const silver = g.createRadialGradient(cx - R * 0.2, cy - R * 0.25, R * 0.1, cx, cy, R);
  silver.addColorStop(0, '#f4f6f8'); silver.addColorStop(0.6, '#d5d9df'); silver.addColorStop(1, '#a9afb8');
  g.fillStyle = silver; g.fillRect(cx - R, cy - R, 2 * R, 2 * R);
  const rb = g.createConicGradient(0.5, cx, cy);
  [[0, 'rgba(255,0,120,0)'], [0.07, 'rgba(255,70,150,.45)'], [0.13, 'rgba(70,200,255,.45)'], [0.2, 'rgba(120,255,140,.3)'], [0.26, 'rgba(0,0,0,0)'],
    [0.5, 'rgba(0,0,0,0)'], [0.57, 'rgba(255,190,60,.38)'], [0.63, 'rgba(110,110,255,.38)'], [0.7, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0)']]
    .forEach(([k, col]) => rb.addColorStop(k, col));
  g.globalCompositeOperation = 'overlay'; g.fillStyle = rb; g.fillRect(cx - R, cy - R, 2 * R, 2 * R);
  g.globalCompositeOperation = 'source-over';
  for (let r = R * 0.4, k = 0; r < R - 4; r += 3, k++) { // surcos finos
    g.strokeStyle = k % 2 ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.045)'; g.lineWidth = 1.2; g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.stroke();
  }
  const LR = R * 0.37; // etiqueta impresa con la portada
  g.save(); g.beginPath(); g.arc(cx, cy, LR, 0, TAU); g.clip();
  if (k.img) k.cover(cx - LR, cy - LR, 2 * LR, 2 * LR); else { g.fillStyle = `hsl(${k.h} 40% 40%)`; g.fillRect(cx - LR, cy - LR, 2 * LR, 2 * LR); }
  g.restore();
  g.fillStyle = 'rgba(230,234,239,.55)'; g.beginPath(); g.arc(cx, cy, R * 0.15, 0, TAU); g.fill(); // buje transparente
  g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1.5; g.beginPath(); g.arc(cx, cy, R * 0.15, 0, TAU); g.stroke();
  g.restore();
  g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, R - 1, 0, TAU); g.stroke();
  // la funda: portada grande y nítida, con sombra, canto de luz y brillo de plástico
  g.save(); g.shadowColor = 'rgba(0,0,0,.65)'; g.shadowBlur = 70; g.shadowOffsetY = 30;
  g.beginPath(); g.roundRect(px, py, P, P, 8); g.fillStyle = '#111'; g.fill(); g.restore();
  g.save(); g.beginPath(); g.roundRect(px, py, P, P, 8); g.clip();
  if (k.img) k.cover(px, py, P, P); else { g.fillStyle = `hsl(${k.h} 30% 70%)`; g.fillRect(px, py, P, P); }
  const gloss = g.createLinearGradient(px, py, px + P * 0.7, py + P);
  gloss.addColorStop(0, 'rgba(255,255,255,.16)'); gloss.addColorStop(0.35, 'rgba(255,255,255,0)');
  g.fillStyle = gloss; g.fillRect(px, py, P, P);
  g.restore();
  g.strokeStyle = 'rgba(255,255,255,.16)'; g.lineWidth = 1.5; g.beginPath(); g.roundRect(px + 0.75, py + 0.75, P - 1.5, P - 1.5, 7.5); g.stroke();
  // textos: título, artista y la frase que sonaba
  const tw = W - 2 * k.M;
  g.textAlign = 'left'; g.fillStyle = k.ink(); g.font = `800 64px ${k.F}`;
  const n = wrapText(g, k.s.title, k.M, 884, tw, 70, 2);
  let y = 884 + 70 * (n - 1) + 52;
  g.font = `500 32px ${k.F}`; g.fillStyle = k.ink(.72);
  g.fillText(fitText(g, k.s.artist || '', tw), k.M, y);
  if (k.s.kind === 'track' && k.s.album && k.s.album !== '—') { g.font = `400 26px ${k.F}`; g.fillStyle = k.ink(.5); g.fillText(fitText(g, k.s.album, tw), k.M, y += 40); }
  if (k.line) {
    g.font = `italic 500 36px ${k.F}`; g.fillStyle = k.accent;
    const top = y + 44, n2 = wrapText(g, k.line, k.M + 28, top + 36, tw - 28, 48, Math.min(3, Math.max(1, Math.floor((1150 - top - 36) / 48) + 1))); // sin pisar la barra
    g.fillRect(k.M, top + 4, 5, 48 * (n2 - 1) + 44);
  }
  cardProgress(g, k.M, 1192, tw, k);
  cardFooter(g, W, 1292, k, k.logo, false);
}
