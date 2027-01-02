// Copia la base común a la carpeta core/ de una app y deja la huella de cada archivo en core/VERSION.json.
// Uso: node scripts/sincronizar.mjs ../glm-word
// La modalidad sale del package.json de la app: glm-browser recibe la copia del navegador (sin env-node.mjs ni
// bitacora.mjs, que usan Node, y con extensión .js, que toda versión de Chrome y Edge carga como módulo en una
// extensión); las demás reciben la copia de Node. --forzar permite copiar a una carpeta que no es una app de Yupana.
// La copia se arma en una carpeta temporal, se verifica y solo entonces reemplaza a la anterior: si algo falla a
// mitad de camino, core/ queda como estaba.
// Después, en la app: npm test, y commit de core/ junto con el cambio que lo usa.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { verificar, SOLO_NODE, PANEL } from './verificar.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export { SOLO_NODE };
// Las apps de Yupana y si su copia es la del navegador.
export const APPS = { 'glm-excel': false, 'glm-word': false, 'glm-ppt': false, 'glm-browser': true };

// En la copia del navegador los archivos terminan en .js y sus import también.
export const aJs = (texto) => String(texto).replace(/(from\s+['"]\.\/[\w-]+)\.mjs(['"])/g, '$1.js$2');
export const huella = (texto) => crypto.createHash('sha256').update(String(texto).replace(/\r\n/g, '\n')).digest('hex');

export function archivosCore({ navegador = false } = {}) {
  return fs.readdirSync(path.join(RAIZ, 'src')).filter((f) => f.endsWith('.mjs') && !(navegador && SOLO_NODE.includes(f))).concat(navegador ? [] : PANEL).sort();
}

function commitActual() {
  try { return execFileSync('git', ['-C', RAIZ, 'rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); }
  catch { return ''; }
}

// Qué app es la carpeta de destino, según su package.json. Lanza un error si no es una app de Yupana.
export function appDe(destinoApp) {
  let nombre = '';
  try { nombre = JSON.parse(fs.readFileSync(path.join(destinoApp, 'package.json'), 'utf8')).name; } catch { /* sin package.json */ }
  if (!Object.prototype.hasOwnProperty.call(APPS, nombre)) throw new Error(`${destinoApp} no es una app de Yupana (package.json con name ${Object.keys(APPS).join(', ')}). Usa --forzar si es a propósito.`);
  return nombre;
}

export function sincronizar(destinoApp, { navegador, commit = commitActual(), forzar = false } = {}) {
  const app = path.resolve(destinoApp);
  if (!forzar) {
    const nombre = appDe(app);
    if (navegador === undefined) navegador = APPS[nombre];
    else if (navegador !== APPS[nombre]) throw new Error(`${nombre} usa la copia ${APPS[nombre] ? 'del navegador' : 'de Node'}.`);
  }
  navegador = !!navegador;
  const destino = path.join(app, 'core');
  const nuevo = fs.mkdtempSync(path.join(app, '.core-nuevo-'));
  try {
    const archivos = {};
    for (const f of archivosCore({ navegador })) {
      let texto = fs.readFileSync(path.join(RAIZ, 'src', f), 'utf8');
      let nombre = f;
      if (navegador) { texto = aJs(texto); nombre = f.replace(/\.mjs$/, '.js'); }
      fs.writeFileSync(path.join(nuevo, nombre), texto);
      archivos[nombre] = huella(texto);
    }
    // verificar.mjs usa Node: en el navegador no se carga nunca, solo lo corren las pruebas.
    fs.copyFileSync(path.join(RAIZ, 'scripts', 'verificar.mjs'), path.join(nuevo, 'verificar.mjs'));
    const version = JSON.parse(fs.readFileSync(path.join(RAIZ, 'package.json'), 'utf8')).version;
    const info = { paquete: 'yupana-core', version, commit, navegador, archivos };
    fs.writeFileSync(path.join(nuevo, 'VERSION.json'), JSON.stringify(info, null, 2) + '\n');
    fs.writeFileSync(path.join(nuevo, 'LEEME.md'),
      '# core/: copia de yupana-core\n\nEsta carpeta es una copia de https://github.com/Fjgl96/yupana-core (versión ' + version + ').\n' +
      'No la edites a mano: cambia yupana-core y vuelve a copiar con `node scripts/sincronizar.mjs <esta-app>`.\n' +
      '`node core/verificar.mjs` falla si algún archivo se editó aquí.\n');
    const r = verificar(nuevo, { contra: RAIZ });
    if (!r.ok) throw new Error('La copia nueva no pasó la verificación: ' + r.problemas.join('; '));
    reemplazar(destino, nuevo);
    return info;
  } catch (e) {
    fs.rmSync(nuevo, { recursive: true, force: true });
    throw e;
  }
}

// Cambia la carpeta core/ por la copia nueva. Si el segundo paso falla, la anterior vuelve a su lugar: core/ nunca
// queda vacía ni a medias. fsImpl es para las pruebas (simular un fallo en el medio).
export function reemplazar(destino, nuevo, fsImpl = fs) {
  const viejo = destino + '.viejo-' + process.pid;
  const habia = fsImpl.existsSync(destino);
  if (habia) fsImpl.renameSync(destino, viejo);
  try { fsImpl.renameSync(nuevo, destino); }
  catch (e) {
    if (habia) fs.renameSync(viejo, destino);
    throw e;
  }
  if (habia) fs.rmSync(viejo, { recursive: true, force: true });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const destino = args.find((a) => !a.startsWith('--'));
  if (!destino) { console.error('Uso: node scripts/sincronizar.mjs <carpeta-de-la-app> [--forzar [--navegador]]'); process.exit(2); }
  try {
    const forzar = args.includes('--forzar');
    const info = sincronizar(destino, { forzar, navegador: forzar ? args.includes('--navegador') : undefined });
    console.log(`Copié yupana-core ${info.version} (${info.commit.slice(0, 7) || 'sin commit'}) a ${path.join(destino, 'core')}: ${Object.keys(info.archivos).join(', ')}`);
  } catch (e) { console.error(e.message); process.exit(1); }
}
