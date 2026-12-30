// Sintaxis de todos los .js de la interfaz: un error aquí deja la app en blanco y ninguna otra prueba lo detecta
// (app.js importa three.js y no se puede cargar en Node, así que se comprueba con `node --check`).
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const web = new URL('../web/', import.meta.url), tmp = mkdtempSync(join(tmpdir(), 'sideb-'));
try {
  for (const f of readdirSync(web).filter((x) => x.endsWith('.js'))) {
    const copy = join(tmp, f.replace(/\.js$/, '.mjs')); // como módulo, igual que en la página
    copyFileSync(new URL(f, web), copy);
    execFileSync(process.execPath, ['--check', copy], { stdio: 'pipe' });
  }
} finally { rmSync(tmp, { recursive: true, force: true }); }
console.log('sintaxis ok');
