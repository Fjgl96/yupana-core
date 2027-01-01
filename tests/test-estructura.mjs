// Reglas del repositorio que se comprueban solas.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sincronizar, SOLO_NODE } from '../scripts/sincronizar.mjs';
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

test('sincronizar copia a core/ y verificar detecta una edición a mano', () => {
  const app = fs.mkdtempSync(path.join(os.tmpdir(), 'app-'));
  const info = sincronizar(app, { commit: 'abc' });
  assert.ok(info.archivos['cifras.mjs'] && info.archivos['env-node.mjs']);
  assert.ok(verificar(path.join(app, 'core'), { contra: ROOT }).ok);
  fs.appendFileSync(path.join(app, 'core', 'cifras.mjs'), '\n// cambio\n');
  fs.writeFileSync(path.join(app, 'core', 'extra.mjs'), '');
  const r = verificar(path.join(app, 'core'), { contra: ROOT });
  assert.equal(r.ok, false);
  assert.deepEqual(r.problemas, ['cifras.mjs se editó a mano', 'extra.mjs no es parte de yupana-core', 'cifras.mjs es distinto del de yupana-core']);
  const nav = fs.mkdtempSync(path.join(os.tmpdir(), 'nav-'));
  const infoNav = sincronizar(nav, { navegador: true });
  assert.ok(!infoNav.archivos['env-node.js'] && !infoNav.archivos['bitacora.js'], 'la copia del navegador no lleva lo de Node');
  assert.ok(infoNav.archivos['cifras.js'] && !fs.existsSync(path.join(nav, 'core', 'cifras.mjs')), 'en el navegador termina en .js');
  assert.match(fs.readFileSync(path.join(nav, 'core', 'index.js'), 'utf8'), /from '\.\/cifras\.js'/);
  assert.ok(verificar(path.join(nav, 'core'), { contra: ROOT }).ok, 'la copia .js se compara bien con el original');
});

test('bitacora.mjs sigue igual a la de las apps mientras ellas tengan su copia', { skip: !fs.existsSync(path.join(ROOT, '..', 'glm-excel', 'bitacora.mjs')) && 'no hay glm-excel al lado' }, () => {
  const normal = (t) => t.replace(/\r\n/g, '\n');
  for (const app of ['glm-excel', 'glm-ppt', 'glm-word']) {
    const f = path.join(ROOT, '..', app, 'bitacora.mjs');
    if (fs.existsSync(f)) assert.equal(normal(src('bitacora.mjs')), normal(fs.readFileSync(f, 'utf8')), app);
  }
});
