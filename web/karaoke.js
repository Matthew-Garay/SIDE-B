// Letra karaoke: tiempo de cada palabra de una línea.
// Si la línea trae marcas por palabra (LRC mejorado: "<00:12.30>hola <00:12.80>mundo") se usan tal cual;
// si no (lo normal en LRCLIB), se reparten entre el inicio de la línea y la siguiente según la longitud de cada palabra.
const TAG = /<(\d+):(\d+(?:\.\d+)?)>/g;

export const stripTags = (text) => (text || '').replace(TAG, '').replace(/\s+/g, ' ').trim();

export function wordTimes(text, start, end) {
  text = text || '';
  if (TAG.test(text)) {
    TAG.lastIndex = 0;
    const out = [], first = text.search(TAG), pre = text.slice(0, first).trim();
    if (pre) out.push([start, pre]);
    for (const m of text.matchAll(/<(\d+):(\d+(?:\.\d+)?)>([^<]*)/g)) {
      const w = m[3].trim();
      if (w) out.push([+m[1] * 60 + +m[2], w]);
    }
    return out;
  }
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  // una línea seguida de un solo largo de guitarra no debe cantarse a cámara lenta: máx. ~0.45 s por palabra
  const span = Math.max(0.3, Math.min(end - start, 0.45 * words.length + 0.6));
  const total = words.reduce((a, w) => a + w.length + 1, 0);
  let acc = 0;
  return words.map((w) => { const t = start + (span * acc) / total; acc += w.length + 1; return [t, w]; });
}
