// Todos los artistas de una canción. Windows da solo el primero; Spotify (si está conectado) los da todos en slot.artists.
// Sin Spotify se añaden los invitados del título: «(feat. X & Y)», «- ft. X», «(con X)», «(with X)».
const IN_BRACKETS = /[([]\s*(?:feat\.?|ft\.?|featuring|with|con)\s+([^)\]]+)[)\]]/i;
const AFTER_DASH = /\s[-–]\s*(?:feat\.?|ft\.?|featuring)\s+(.+)$/i;
export function artistsOf(slot) {
  if (slot.artists?.length) return slot.artists.join(', ');
  const base = (slot.artist || '').trim(), m = (slot.title || '').match(IN_BRACKETS) || (slot.title || '').match(AFTER_DASH);
  if (!m) return base;
  const have = base.toLowerCase().split(/\s*,\s*/);
  const guests = m[1].split(/\s*(?:,|&|\by\b|\band\b|\bx\b)\s*/i).map((x) => x.trim()).filter((x) => x && !have.includes(x.toLowerCase()));
  return [base, ...guests].filter(Boolean).join(', ');
}

// El título sin «(feat. …)» cuando esos nombres ya salen en la línea de artistas (así no se corta con puntos suspensivos).
export function titleOf(slot) {
  const t = slot.title || '', m = t.match(IN_BRACKETS) || t.match(AFTER_DASH);
  return m ? t.replace(m[0], '').trim() || t : t;
}
