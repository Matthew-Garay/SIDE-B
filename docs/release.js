// Descarga directa del instalador de la última versión y su número. Sin JavaScript o sin conexión con GitHub,
// el botón sigue llevando a la página de versiones (el href del HTML).
(async () => {
  try {
    const r = await fetch('https://api.github.com/repos/Matthew-Garay/SIDE-B/releases/latest');
    if (!r.ok) return;
    const rel = await r.json(), setup = (rel.assets || []).find((a) => /^SideB-Setup-[\d.]+\.exe$/.test(a.name));
    if (setup) document.getElementById('download').href = setup.browser_download_url;
    const en = document.documentElement.lang === 'en', v = String(rel.tag_name || '').replace(/^v/, '');
    if (!v) return;
    const ver = document.getElementById('ver');
    ver.textContent = `${en ? 'Version' : 'Versión'} ${v}` + (setup ? ` · ${Math.round(setup.size / 1048576)} MB` : '');
    ver.hidden = false;
  } catch { /* sin red: queda el enlace a la página de versiones */ }
})();
