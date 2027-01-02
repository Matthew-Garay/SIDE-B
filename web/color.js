// Colores del tema "portada" con contraste WCAG AA garantizado (4.5:1 texto normal).
export function hslToRgb(h, s, l) { // h 0..360, s y l 0..1 -> [r, g, b] 0..255
  const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  return [0, 8, 4].map((n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)))));
}
const lum = ([r, g, b]) => {
  const c = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * c(r) + 0.7152 * c(g) + 0.0722 * c(b);
};
export function contrast(a, b) { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); }

// Sube la luminosidad (fondo oscuro) hasta llegar al contraste pedido; devuelve l (0..1).
export function liftToContrast(h, s, l, bgRgb, min = 4.5) {
  while (l < 1 && contrast(hslToRgb(h, s, l), bgRgb) < min) l = Math.min(1, l + 0.02);
  return l;
}

// Paleta completa a partir del tono y saturación dominantes de la portada.
export function coverPalette(h, s0) {
  const s = Math.round(s0 * 100), pct = (v) => Math.max(0, Math.min(100, v)) / 100;
  const bg = [h, pct(s * 0.55), 0.10], bgRgb = hslToRgb(...bg);
  const as = pct(Math.max(45, Math.min(85, s))), al = liftToContrast(h, as, s < 12 ? 0.85 : 0.66, bgRgb);
  const ml = liftToContrast(h, pct(s * 0.25), 0.62, bgRgb); // texto secundario
  const hsl = (H, S, L, a) => `hsl(${H} ${Math.round(S * 100)}% ${Math.round(L * 100)}%${a ? ` / ${a}` : ''})`;
  return {
    '--bg': hsl(...bg), '--bg2': hsl(h, pct(s * 0.7), 0.24), '--surface': hsl(h, pct(s * 0.5), 0.15),
    '--hover': hsl(h, pct(s * 0.5), 0.2), '--line': hsl(h, pct(s * 0.4), 0.27), '--glass': hsl(...bg, 0.88),
    '--accent': hsl(h, as, al), '--muted': hsl(h, pct(s * 0.25), ml),
  };
}

export function rgbToHsl(r, g, b) { // 0..255 -> [h 0..360, s 0..1, l 0..1]
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
}

// Colores de una portada (píxeles RGBA de una miniatura): hs = tono y saturación dominantes (tema «portada»),
// main = el tono más vivo (vinilo, fondo del CD), accent = otro tono de la portada, ink = blanco o negro, el que se lea.
export function palette(px) {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const bins = Array.from({ length: 12 }, () => ({ w: 0, h: 0, s: 0, l: 0 }));
  for (let i = 0; i + 3 < px.length; i += 4) {
    const [h, s, l] = rgbToHsl(px[i], px[i + 1], px[i + 2]);
    const w = s * (1 - Math.abs(l - 0.5) * 1.6); // saturado y ni muy claro ni muy oscuro
    if (w <= 0) continue;
    const b = bins[Math.floor(h / 30) % 12];
    b.w += w; b.h += h * w; b.s += s * w; b.l += l * w;
  }
  const order = bins.filter((b) => b.w > 0).map((b) => ({ h: b.h / b.w, s: b.s / b.w, l: b.l / b.w, w: b.w })).sort((a, b) => b.w - a.w);
  const top = order[0], vivid = !!top && top.w > 3 && top.s > 0.15; // casi gris: vinilo negro y CD oscuro
  const hs = top && top.w > 3 ? [Math.round(top.h), top.s] : [220, 0.05]; // el tema «portada» tiñe aunque sea apenas
  const main = vivid ? hslToRgb(top.h, clamp(top.s, 0.35, 0.9), clamp(top.l, 0.3, 0.56)) : [22, 22, 26];
  const far = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b)) >= 60;
  const second = vivid && order.find((b) => b.w > top.w * 0.12 && far(b.h, top.h));
  const accent = second ? hslToRgb(second.h, clamp(second.s, 0.35, 0.9), 0.62)
    : vivid ? hslToRgb(top.h, clamp(top.s * 0.7, 0.2, 0.7), 0.82) : [196, 198, 204];
  const ink = contrast([255, 255, 255], main) >= contrast([17, 17, 17], main) ? [255, 255, 255] : [17, 17, 17];
  return { hs, main, accent, ink, vivid };
}
