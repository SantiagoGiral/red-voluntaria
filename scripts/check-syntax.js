// Revisa la sintaxis de todos los archivos .js del proyecto (lo usa GitHub Actions).
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';

const carpetas = ['src', 'scripts', 'test', 'public'];
let archivos = 0;
for (const carpeta of carpetas) {
  for (const nombre of readdirSync(carpeta, { recursive: true })) {
    if (!String(nombre).endsWith('.js')) continue;
    execFileSync(process.execPath, ['--check', path.join(carpeta, String(nombre))], { stdio: 'inherit' });
    archivos += 1;
  }
}
console.log(`Sintaxis correcta en ${archivos} archivos.`);
