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
