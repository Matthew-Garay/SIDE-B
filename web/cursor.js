// Cursor propio: el disco de la marca sigue al ratón con lerp, crece sobre botones y se encoge al hacer clic.
// No se usa con pantallas táctiles ni con "reducir movimiento"; el giro es animación CSS (no gasta JS).
export function discCursor(root) {
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  const el = document.createElement('div');
  el.className = 'disc-cursor'; el.setAttribute('aria-hidden', 'true');
  el.innerHTML = '<img src="logo.svg" alt="">';
  document.body.append(el);
  let x = -100, y = -100, tx = x, ty = y, k = 1, tk = 1, raf = 0, down = false, over = false;
  const enabled = () => fine.matches && !document.documentElement.classList.contains('calm'); // .calm: ajuste Movimiento de SIDE B
  const apply = () => document.documentElement.classList.toggle('disc-cursor-on', enabled());
  const tick = () => {
    x += (tx - x) * 0.35; y += (ty - y) * 0.35; k += (tk - k) * 0.3;
    el.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${k})`;
    raf = Math.abs(tx - x) + Math.abs(ty - y) + Math.abs(tk - k) > 0.05 ? requestAnimationFrame(tick) : 0; // en reposo no hay bucle
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(tick); };
  const target = () => { tk = down ? 0.7 : over ? 1.6 : 1; kick(); };
  root.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || !enabled()) return;
    if (x < -50) { x = e.clientX; y = e.clientY; } // primera vez: sin barrido desde la esquina
    tx = e.clientX; ty = e.clientY; el.classList.add('show');
    over = !!e.target.closest('button, a, input, [data-t]'); target();
  });
  root.addEventListener('pointerdown', () => { down = true; target(); });
  addEventListener('pointerup', () => { down = false; target(); });
  document.addEventListener('mouseout', (e) => { if (!e.relatedTarget) el.classList.remove('show'); }); // salió de la ventana
  fine.addEventListener('change', apply); addEventListener('motionchange', apply);
  apply();
}
