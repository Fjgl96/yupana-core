// Copia la base común a la carpeta core/ de una app y deja la huella de cada archivo en core/VERSION.json.
// Uso: node scripts/sincronizar.mjs ../glm-word            (servidor en Node: copia todo)
//      node scripts/sincronizar.mjs ../glm-browser --navegador  (sin env-node.mjs ni bitacora.mjs, que usan Node)
// Después, en la app: npm test, y commit de core/ junto con el cambio que lo usa.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SOLO_NODE = ['env-node.mjs', 'bitacora.mjs'];

export const huella = (texto) => crypto.createHash('sha256').update(String(texto).replace(/\r\n/g, '\n')).digest('hex');

export function archivosCore({ navegador = false } = {}) {
  return fs.readdirSync(path.join(RAIZ, 'src')).filter((f) => f.endsWith('.mjs') && !(navegador && SOLO_NODE.includes(f))).sort();
}

function commitActual() {
  try { return execFileSync('git', ['-C', RAIZ, 'rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); }
  catch { return ''; }
}

export function sincronizar(destinoApp, { navegador = false, commit = commitActual() } = {}) {
  const destino = path.join(path.resolve(destinoApp), 'core');
  fs.mkdirSync(destino, { recursive: true });
  // Quita lo que ya no es parte del core, para que no queden copias viejas.
  for (const f of fs.readdirSync(destino)) if (f.endsWith('.mjs')) fs.rmSync(path.join(destino, f));
  const archivos = {};
  for (const f of archivosCore({ navegador })) {
    const texto = fs.readFileSync(path.join(RAIZ, 'src', f), 'utf8');
    fs.writeFileSync(path.join(destino, f), texto);
    archivos[f] = huella(texto);
  }
  fs.copyFileSync(path.join(RAIZ, 'scripts', 'verificar.mjs'), path.join(destino, 'verificar.mjs'));
  const version = JSON.parse(fs.readFileSync(path.join(RAIZ, 'package.json'), 'utf8')).version;
  const info = { paquete: 'yupana-core', version, commit, navegador, archivos };
  fs.writeFileSync(path.join(destino, 'VERSION.json'), JSON.stringify(info, null, 2) + '\n');
  fs.writeFileSync(path.join(destino, 'LEEME.md'),
    '# core/: copia de yupana-core\n\nEsta carpeta es una copia de https://github.com/Fjgl96/yupana-core (versión ' + version + ').\n' +
    'No la edites a mano: cambia yupana-core y vuelve a copiar con `node scripts/sincronizar.mjs <esta-app>`.\n' +
    '`node core/verificar.mjs` falla si algún archivo se editó aquí.\n');
  return info;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const destino = args.find((a) => !a.startsWith('--'));
  if (!destino) { console.error('Uso: node scripts/sincronizar.mjs <carpeta-de-la-app> [--navegador]'); process.exit(2); }
  const info = sincronizar(destino, { navegador: args.includes('--navegador') });
  console.log(`Copié yupana-core ${info.version} (${info.commit.slice(0, 7) || 'sin commit'}) a ${path.join(destino, 'core')}: ${Object.keys(info.archivos).join(', ')}`);
}
