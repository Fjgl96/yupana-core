// Reglas del repositorio que se comprueban solas.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { sincronizar, reemplazar, SOLO_NODE } from '../scripts/sincronizar.mjs';
import { verificar } from '../scripts/verificar.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = (f) => fs.readFileSync(path.join(ROOT, 'src', f), 'utf8');
const NAVEGADOR = fs.readdirSync(path.join(ROOT, 'src')).filter((f) => f.endsWith('.mjs') && !SOLO_NODE.includes(f));

test('lo que corre en el navegador no usa módulos de Node, ?. ni ?? (regla de los archivos que corren en Office)', () => {
  for (const f of NAVEGADOR) {
    const codigo = src(f).split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
    assert.ok(!/from\s+['"]node:/.test(codigo), `${f} importa un módulo de Node`);
    assert.ok(!/\?\.|\?\?/.test(codigo.replace(/\/(?:\\.|[^/\n])+\/[gimsuy]*/g, '')), `${f} usa ?. o ??`);
  }
});

test('index.mjs exporta todo lo que corre en el navegador', async () => {
  const index = await import('../src/index.mjs');
  for (const f of NAVEGADOR.filter((f) => f !== 'index.mjs')) {
    const m = await import('../src/' + f);
    for (const k of Object.keys(m)) assert.ok(k in index, `${k} de ${f} falta en index.mjs`);
  }
});

function app(nombre) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'app-'));
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: nombre }));
  return dir;
}

test('sincronizar copia a core/ según la app, y verificar detecta ediciones a mano', () => {
  const dir = app('glm-word');
  const info = sincronizar(dir, { commit: 'abc' });
  assert.ok(info.archivos['cifras.mjs'] && info.archivos['env-node.mjs'] && !info.navegador);
  assert.ok(verificar(path.join(dir, 'core'), { contra: ROOT }).ok);
  assert.deepEqual(fs.readdirSync(dir).filter((f) => f.startsWith('.core-') || f.includes('.viejo-')), [], 'no quedan carpetas temporales');
  fs.appendFileSync(path.join(dir, 'core', 'cifras.mjs'), '\n// cambio\n');
  fs.writeFileSync(path.join(dir, 'core', 'extra.mjs'), '');
  const r = verificar(path.join(dir, 'core'), { contra: ROOT });
  assert.equal(r.ok, false);
  assert.ok(r.problemas.includes('cifras.mjs se editó a mano') && r.problemas.includes('extra.mjs no es parte de yupana-core') && r.problemas.includes('cifras.mjs es distinto del de yupana-core'), r.problemas.join('; '));
  const nav = sincronizar(app('glm-browser'), {});
  assert.ok(nav.navegador && !nav.archivos['env-node.js'] && !nav.archivos['bitacora.js'] && nav.archivos['cifras.js'], 'la copia del navegador no lleva lo de Node y termina en .js');
});

test('verificar con --contra compara el inventario, el verificador y la versión contra el core original', () => {
  const dir = app('glm-ppt'), core = path.join(dir, 'core');
  sincronizar(dir, { commit: 'x' });
  // Editar un archivo y también su huella: sin --contra pasa, con --contra no.
  const info = JSON.parse(fs.readFileSync(path.join(core, 'VERSION.json'), 'utf8'));
  fs.writeFileSync(path.join(core, 'cifras.mjs'), 'export const x = 1;\n');
  info.archivos['cifras.mjs'] = crypto.createHash('sha256').update('export const x = 1;\n').digest('hex');
  // Borrar un módulo y su entrada del manifiesto.
  fs.rmSync(path.join(core, 'politica.mjs')); delete info.archivos['politica.mjs'];
  fs.writeFileSync(path.join(core, 'VERSION.json'), JSON.stringify(info));
  fs.appendFileSync(path.join(core, 'verificar.mjs'), '\n// tocado\n');
  assert.ok(verificar(core).ok, 'sin --contra, un cambio con la huella al día no se nota (por eso la CI usa --contra)');
  const r = verificar(core, { contra: ROOT });
  assert.deepEqual(r.problemas.sort(), ['cifras.mjs es distinto del de yupana-core', 'politica.mjs falta en la copia (está en yupana-core)', 'verificar.mjs es distinto del de yupana-core'].sort());
});

test('sincronizar solo copia a apps de Yupana y no deja core/ a medias si algo falla', () => {
  assert.throws(() => sincronizar(app('otra-cosa')), /no es una app de Yupana/);
  assert.throws(() => sincronizar(app('glm-word'), { navegador: true }), /copia de Node/);
  assert.ok(sincronizar(app('otra-cosa'), { forzar: true }).archivos['cifras.mjs'], '--forzar deja copiar a propósito');
  const dir = app('glm-excel');
  sincronizar(dir, { commit: 'bueno' });
  const antes = fs.readFileSync(path.join(dir, 'core', 'VERSION.json'), 'utf8');
  // Sin permiso para crear la carpeta temporal, la copia falla antes de tocar core/.
  if (process.platform !== 'win32' && !(process.getuid && process.getuid() === 0)) {
    fs.chmodSync(dir, 0o500);
    try { assert.throws(() => sincronizar(dir, { commit: 'malo' })); }
    finally { fs.chmodSync(dir, 0o700); }
    assert.equal(fs.readFileSync(path.join(dir, 'core', 'VERSION.json'), 'utf8'), antes, 'core/ quedó como estaba');
  }
});

test('si el reemplazo falla a mitad de camino, core/ vuelve a estar como antes', () => {
  const dir = app('glm-excel');
  sincronizar(dir, { commit: 'bueno' });
  const core = path.join(dir, 'core');
  const antes = fs.readFileSync(path.join(core, 'VERSION.json'), 'utf8');
  const nuevo = path.join(dir, '.core-nuevo-prueba');
  fs.mkdirSync(nuevo); fs.writeFileSync(path.join(nuevo, 'VERSION.json'), '{}');
  // El primer renameSync (core/ a su respaldo) funciona; el segundo (la copia nueva a core/) falla.
  let llamadas = 0;
  const fsFalla = { ...fs, renameSync: (a, b) => { if (++llamadas === 2) throw new Error('disco lleno'); return fs.renameSync(a, b); } };
  assert.throws(() => reemplazar(core, nuevo, fsFalla), /disco lleno/);
  assert.equal(fs.readFileSync(path.join(core, 'VERSION.json'), 'utf8'), antes, 'core/ volvió a su lugar');
  assert.deepEqual(fs.readdirSync(dir).filter((f) => f.startsWith('core.viejo')), [], 'sin respaldo suelto');
});

test('la lista de archivos solo de Node es la misma en sincronizar y en verificar', async () => {
  const v = await import('../scripts/verificar.mjs');
  assert.deepEqual(SOLO_NODE, v.SOLO_NODE);
});

test('bitacora.mjs sigue igual a la de las apps mientras ellas tengan su copia', { skip: !fs.existsSync(path.join(ROOT, '..', 'glm-excel', 'bitacora.mjs')) && 'no hay glm-excel al lado' }, () => {
  const normal = (t) => t.replace(/\r\n/g, '\n');
  for (const app of ['glm-excel', 'glm-ppt', 'glm-word']) {
    const f = path.join(ROOT, '..', app, 'bitacora.mjs');
    if (fs.existsSync(f)) assert.equal(normal(src('bitacora.mjs')), normal(fs.readFileSync(f, 'utf8')), app);
  }
});

test('verificar --procedencia: el commit declarado existe y la copia es la de ese commit', { skip: !fs.existsSync(path.join(ROOT, '.git')) && 'sin historial de git' }, async () => {
  const { execFileSync } = await import('node:child_process');
  const cabeza = execFileSync('git', ['-C', ROOT, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const limpio = execFileSync('git', ['-C', ROOT, 'status', '--porcelain', 'src', 'scripts/verificar.mjs', 'package.json'], { encoding: 'utf8' }).trim() === '';
  const dir = app('glm-word');
  sincronizar(dir, { commit: cabeza });
  const core = path.join(dir, 'core');
  if (limpio) assert.ok(verificar(core, { contra: ROOT, procedencia: true }).ok, 'la copia recién hecha es la del commit actual');
  const info = JSON.parse(fs.readFileSync(path.join(core, 'VERSION.json'), 'utf8'));
  for (const malo of ['0123456789abcdef0123456789abcdef01234567', 'inventado']) {
    fs.writeFileSync(path.join(core, 'VERSION.json'), JSON.stringify({ ...info, commit: malo }));
    const r = verificar(core, { contra: ROOT, procedencia: true });
    assert.ok(!r.ok && /commit/.test(r.problemas.join(' ')), malo + ': ' + r.problemas.join('; '));
    assert.ok(verificar(core, { contra: ROOT }).ok, 'sin --procedencia el contenido sigue cuadrando');
  }
  // Un commit real pero de otra versión de los archivos: el primero del repositorio no tiene estos módulos.
  const primero = execFileSync('git', ['-C', ROOT, 'rev-list', '--max-parents=0', 'HEAD'], { encoding: 'utf8' }).trim().split('\n')[0];
  fs.writeFileSync(path.join(core, 'VERSION.json'), JSON.stringify({ ...info, commit: primero }));
  assert.ok(!verificar(core, { contra: ROOT, procedencia: true }).ok, 'un commit de otra versión no pasa');
});
