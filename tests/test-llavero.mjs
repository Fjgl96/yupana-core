// Llavero: la key fuera del .env, cifrada con DPAPI en Windows y con permisos 600 en los demás sistemas,
// entregada solo al origen con el que se guardó.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { carpetaConfig, crearLlavero, keyPara, protectorDelSistema, ARCHIVO_KEY } from '../src/llavero-node.mjs';
import { cargarEntorno } from '../src/env-node.mjs';

const tmp = (p = 'llavero-') => fs.mkdtempSync(path.join(os.tmpdir(), p));
const sinCifrar = protectorDelSistema('linux');

test('carpetaConfig: APPDATA en Windows, XDG o ~/.config en los demás, y nunca la real dentro de las pruebas', () => {
  assert.equal(carpetaConfig({ entorno: { APPDATA: 'C:\\U\\AppData\\Roaming' }, plataforma: 'win32' }), path.join('C:\\U\\AppData\\Roaming', 'Yupana'));
  assert.equal(carpetaConfig({ entorno: {}, plataforma: 'linux', inicio: '/home/a' }), path.join('/home/a', '.config', 'yupana'));
  assert.equal(carpetaConfig({ entorno: { XDG_CONFIG_HOME: '/x' }, plataforma: 'darwin' }), path.join('/x', 'yupana'));
  assert.equal(carpetaConfig({ entorno: { NODE_TEST_CONTEXT: 'child' }, plataforma: 'win32' }), '');
  assert.equal(carpetaConfig({ entorno: { NODE_TEST_CONTEXT: 'child', YUPANA_CONFIG_DIR: '/y' } }), path.resolve('/y'));
  assert.equal(carpetaConfig(), '', 'dentro de node --test no hay carpeta por defecto');
});

test('guardar y leer: la key vuelve solo para el mismo origen, y el archivo no la trae en claro', () => {
  const carpeta = tmp();
  const ll = crearLlavero({ carpeta, protector: { tipo: 'prueba', proteger: (t) => Buffer.from([...t].reverse().join('')).toString('base64'), desproteger: (b) => [...Buffer.from(b, 'base64').toString()].reverse().join('') } });
  const r = ll.guardar({ baseUrl: 'https://api.z.ai/api/paas/v4', apiKey: 'sk-secreta-123' });
  assert.equal(r.origen, 'https://api.z.ai');
  const texto = fs.readFileSync(path.join(carpeta, ARCHIVO_KEY), 'utf8');
  assert.ok(!texto.includes('sk-secreta-123'));
  assert.equal(keyPara(ll, 'https://api.z.ai/api/coding/paas/v4').apiKey, 'sk-secreta-123', 'mismo origen, otra ruta');
  assert.equal(keyPara(ll, 'https://api.deepseek.com').apiKey, '', 'otro proveedor');
  assert.equal(keyPara(ll, 'https://api.deepseek.com').otroOrigen, 'https://api.z.ai');
  assert.equal(keyPara(ll, 'http://api.z.ai/api/paas/v4').apiKey, '', 'http a un host remoto no es el mismo origen');
  assert.equal(keyPara(ll, 'no es url').apiKey, '');
  assert.equal(keyPara(null, 'https://api.z.ai').apiKey, '');
  ll.borrar();
  assert.equal(ll.leer(), null);
  assert.equal(keyPara(ll, 'https://api.z.ai').apiKey, '');
});

test('guardar rechaza una URL inválida o una key vacía, y sin carpeta no guarda', () => {
  const ll = crearLlavero({ carpeta: tmp(), protector: sinCifrar });
  assert.throws(() => ll.guardar({ baseUrl: 'http://remoto.com/v1', apiKey: 'k' }), /URL/);
  assert.throws(() => ll.guardar({ baseUrl: 'https://a.com', apiKey: '' }), /Falta la key/);
  const sin = crearLlavero({ carpeta: '', protector: sinCifrar });
  assert.throws(() => sin.guardar({ baseUrl: 'https://a.com', apiKey: 'k' }), /carpeta/);
  assert.equal(sin.leer(), null);
});

test('permisos 600 en los sistemas que los usan', () => {
  const carpeta = tmp();
  const ll = crearLlavero({ carpeta, protector: sinCifrar });
  ll.guardar({ baseUrl: 'https://a.com', apiKey: 'k1' });
  if (process.platform !== 'win32') assert.equal(fs.statSync(ll.archivo).mode & 0o777, 0o600);
  else assert.ok(fs.existsSync(ll.archivo));
});

test('un archivo dañado, de otra protección o que no se puede descifrar da un error sin la key', () => {
  const carpeta = tmp();
  const ll = crearLlavero({ carpeta, protector: sinCifrar });
  fs.mkdirSync(carpeta, { recursive: true });
  fs.writeFileSync(path.join(carpeta, ARCHIVO_KEY), 'no es json');
  assert.match(ll.leer().error, /No pude descifrar/);
  fs.writeFileSync(path.join(carpeta, ARCHIVO_KEY), JSON.stringify({ version: 1, origen: 'https://a.com', proteccion: 'dpapi', dato: 'xx' }) + ' ');
  assert.match(ll.leer().error, /otra protección/);
  const roto = crearLlavero({ carpeta, protector: { tipo: 'dpapi', proteger: (t) => t, desproteger: () => { throw new Error('clave de otro usuario'); } } });
  const k = keyPara(roto, 'https://a.com');
  assert.equal(k.apiKey, '');
  assert.match(k.error, /clave de otro usuario/);
});

test('leer guarda en memoria lo descifrado mientras el archivo no cambie', () => {
  let veces = 0;
  const p = { tipo: 'prueba', proteger: (t) => Buffer.from(t).toString('base64'), desproteger: (b) => { veces++; return Buffer.from(b, 'base64').toString(); } };
  const ll = crearLlavero({ carpeta: tmp(), protector: p });
  ll.guardar({ baseUrl: 'https://a.com', apiKey: 'k1' });
  veces = 0;
  ll.leer(); ll.leer(); ll.leer();
  assert.equal(veces, 1, 'se descifra una vez y después sale de memoria');
  const otro = crearLlavero({ carpeta: ll.carpeta, protector: p });
  otro.leer(); otro.leer();
  assert.equal(veces, 2, 'otra instancia descifra una vez por su cuenta');
});

test('DPAPI: la key viaja por la entrada estándar en base64, nunca en la línea de comandos', () => {
  const llamadas = [];
  const ejecutar = (cmd, args, o) => { llamadas.push({ cmd, args, input: o.input }); return 'Q0lGUkFETw=='; };
  const p = protectorDelSistema('win32', ejecutar);
  assert.equal(p.tipo, 'dpapi');
  assert.equal(p.proteger('sk-secreta'), 'Q0lGUkFETw==');
  assert.equal(llamadas[0].cmd, 'powershell.exe');
  assert.ok(!llamadas[0].args.join(' ').includes('sk-secreta'));
  assert.equal(Buffer.from(llamadas[0].input, 'base64').toString(), 'sk-secreta');
  assert.ok(llamadas[0].args.join(' ').includes('CurrentUser'));
});

test('el protector real del sistema guarda y lee de vuelta (DPAPI de verdad en Windows)', () => {
  const p = protectorDelSistema();
  assert.equal(p.tipo, process.platform === 'win32' ? 'dpapi' : 'archivo');
  const ll = crearLlavero({ carpeta: tmp(), protector: p });
  ll.guardar({ baseUrl: 'https://api.z.ai/api/paas/v4', apiKey: 'sk-ñandú-123' });
  assert.equal(crearLlavero({ carpeta: ll.carpeta, protector: p }).leer().apiKey, 'sk-ñandú-123');
  if (p.tipo === 'dpapi') assert.ok(!fs.readFileSync(ll.archivo, 'utf8').includes(Buffer.from('sk-ñandú-123').toString('base64')), 'el archivo guarda lo cifrado, no la key en base64');
});

function carpetas() {
  const base = tmp('yupana-llavero-');
  for (const d of ['glm-excel', 'glm-word']) fs.mkdirSync(path.join(base, d));
  const ll = crearLlavero({ carpeta: path.join(base, 'config'), protector: sinCifrar });
  return { base, ll, excel: path.join(base, 'glm-excel'), word: path.join(base, 'glm-word') };
}

test('cargarEntorno: Excel sin key en su .env usa la del llavero, solo para el mismo origen', () => {
  const { excel, ll } = carpetas();
  fs.writeFileSync(path.join(excel, '.env'), 'LLM_BASE_URL=https://api.deepseek.com\nLLM_API_KEY=\n');
  ll.guardar({ baseUrl: 'https://api.deepseek.com/v1', apiKey: 'sk-ds' });
  let env = cargarEntorno({ raiz: excel, entorno: {}, compartir: false, llavero: ll });
  assert.equal(env.LLM_API_KEY, 'sk-ds');
  assert.equal(env.fuenteKey, 'llavero');
  assert.equal(env.keyProtegida, true);
  // El .env pasa a otro proveedor a mano: la key del llavero no le llega.
  fs.writeFileSync(path.join(excel, '.env'), 'LLM_BASE_URL=https://openrouter.ai/api/v1\n');
  env = cargarEntorno({ raiz: excel, entorno: {}, compartir: false, llavero: ll });
  assert.equal(env.LLM_API_KEY, undefined);
  assert.equal(env.keyProtegida, false);
  assert.equal(env.sinKeyPorProveedor, true, 'se marca, para que el guardado del panel vuelva atrás');
  // Una key en el entorno o en el .env manda sobre el llavero.
  fs.writeFileSync(path.join(excel, '.env'), 'LLM_BASE_URL=https://api.deepseek.com\nLLM_API_KEY=sk-env\n');
  env = cargarEntorno({ raiz: excel, entorno: {}, compartir: false, llavero: ll });
  assert.equal(env.LLM_API_KEY, 'sk-env');
  assert.equal(env.fuenteKey, 'propio');
  assert.equal(env.keyProtegida, false);
});

test('cargarEntorno: Word hereda la key del llavero como la de Excel, con la URL de Excel', () => {
  const { excel, word, ll } = carpetas();
  fs.writeFileSync(path.join(excel, '.env'), 'LLM_BASE_URL=https://api.deepseek.com\nLLM_MODEL=deepseek-chat\n');
  ll.guardar({ baseUrl: 'https://api.deepseek.com', apiKey: 'sk-ds' });
  let env = cargarEntorno({ raiz: word, entorno: {}, llavero: ll });
  assert.equal(env.LLM_API_KEY, 'sk-ds');
  assert.equal(env.LLM_BASE_URL, 'https://api.deepseek.com');
  assert.equal(env.LLM_MODEL, 'deepseek-chat');
  assert.equal(env.fuenteKey, 'glm-excel');
  assert.equal(env.keyProtegida, true);
  // Word fija otro proveedor sin key propia: la del llavero no viaja.
  fs.writeFileSync(path.join(word, '.env'), 'LLM_BASE_URL=https://api.z.ai/api/paas/v4\n');
  env = cargarEntorno({ raiz: word, entorno: {}, llavero: ll });
  assert.equal(env.LLM_API_KEY, undefined);
  assert.equal(env.sinKeyPorProveedor, true);
});

test('cargarEntorno: un llavero que no se puede descifrar no rompe la carga y deja el motivo', () => {
  const { excel } = carpetas();
  const roto = { leer: () => ({ error: 'No pude descifrar la key guardada (otra PC).' }) };
  const env = cargarEntorno({ raiz: excel, entorno: {}, compartir: false, llavero: roto });
  assert.equal(env.LLM_API_KEY, undefined);
  assert.match(env.llaveroError, /otra PC/);
  assert.equal(cargarEntorno({ raiz: excel, entorno: {}, compartir: false, llavero: null }).llaveroError, '');
});

test('moverKeyAlLlavero: pasa la key del .env al llavero, la borra del .env y la carga sigue igual', async () => {
  const { moverKeyAlLlavero } = await import('../src/env-node.mjs');
  const { excel, ll } = carpetas();
  const archivoEnv = path.join(excel, '.env');
  fs.writeFileSync(archivoEnv, '# mi config\nLLM_BASE_URL=https://api.deepseek.com\nLLM_API_KEY=sk-plana\nLLM_MODEL=deepseek-chat\n');
  const antes = cargarEntorno({ raiz: excel, entorno: {}, compartir: false, llavero: ll });
  const r = moverKeyAlLlavero({ archivoEnv, llavero: ll });
  assert.deepEqual(r, { movida: true, origen: 'https://api.deepseek.com', proteccion: 'archivo' });
  const texto = fs.readFileSync(archivoEnv, 'utf8');
  assert.ok(!texto.includes('sk-plana'));
  assert.ok(texto.includes('# mi config') && texto.includes('LLM_MODEL=deepseek-chat'));
  const despues = cargarEntorno({ raiz: excel, entorno: {}, compartir: false, llavero: ll });
  assert.equal(despues.LLM_API_KEY, antes.LLM_API_KEY);
  assert.equal(despues.keyProtegida, true);
  assert.deepEqual(moverKeyAlLlavero({ archivoEnv, llavero: ll }), { movida: false }, 'la segunda vez no hay nada que mover');
});

test('moverKeyAlLlavero: si no puede guardar, o la URL no sirve, el .env queda como estaba', async () => {
  const { moverKeyAlLlavero } = await import('../src/env-node.mjs');
  const { excel } = carpetas();
  const archivoEnv = path.join(excel, '.env');
  const original = 'LLM_BASE_URL=https://a.com\nLLM_API_KEY=sk-plana\n';
  fs.writeFileSync(archivoEnv, original);
  const falla = { archivo: '/x/key.json', guardar: () => { throw new Error('PowerShell no respondió'); } };
  assert.match(moverKeyAlLlavero({ archivoEnv, llavero: falla }).error, /PowerShell no respondió/);
  assert.equal(fs.readFileSync(archivoEnv, 'utf8'), original);
  fs.writeFileSync(archivoEnv, 'LLM_BASE_URL=http://remoto.com\nLLM_API_KEY=sk-plana\n');
  assert.match(moverKeyAlLlavero({ archivoEnv, llavero: crearLlavero({ carpeta: tmp(), protector: sinCifrar }) }).error, /no es válida/);
  assert.ok(fs.readFileSync(archivoEnv, 'utf8').includes('sk-plana'));
  assert.deepEqual(moverKeyAlLlavero({ archivoEnv, llavero: crearLlavero({ carpeta: '', protector: sinCifrar }) }), { movida: false });
});

test('guardar: si la verificación falla, la key anterior queda intacta y no quedan temporales', () => {
  const carpeta = tmp();
  let romper = false;
  const p = { tipo: 'prueba', proteger: (t) => Buffer.from(t).toString('base64'), desproteger: (b) => { if (romper) throw new Error('fallo al descifrar sk-nueva-123'); return Buffer.from(b, 'base64').toString(); } };
  const ll = crearLlavero({ carpeta, protector: p });
  ll.guardar({ baseUrl: 'https://a.com', apiKey: 'sk-vieja-123' });
  const antes = fs.readFileSync(ll.archivo, 'utf8');
  romper = true;
  assert.throws(() => ll.guardar({ baseUrl: 'https://a.com', apiKey: 'sk-nueva-123' }), (e) => /No pude guardar la key/.test(e.message) && !e.message.includes('sk-nueva-123'));
  romper = false;
  assert.equal(fs.readFileSync(ll.archivo, 'utf8'), antes);
  assert.equal(crearLlavero({ carpeta, protector: p }).leer().apiKey, 'sk-vieja-123');
  assert.deepEqual(fs.readdirSync(carpeta).filter((f) => f.endsWith('.tmp')), []);
});

test('el origen va cifrado junto con la key: editar el origen del archivo no desvía la key', () => {
  const carpeta = tmp();
  const ll = crearLlavero({ carpeta, protector: sinCifrar });
  ll.guardar({ baseUrl: 'https://api.deepseek.com', apiKey: 'sk-ds' });
  const d = JSON.parse(fs.readFileSync(ll.archivo, 'utf8'));
  d.origen = 'https://atacante.example';
  fs.writeFileSync(ll.archivo, JSON.stringify(d));
  const otro = crearLlavero({ carpeta, protector: sinCifrar });
  assert.equal(keyPara(otro, 'https://atacante.example').apiKey, '');
  assert.match(otro.leer().error, /no coincide/);
});

test('respaldo y restaurar vuelven el llavero al estado anterior, también a «sin key»', () => {
  const ll = crearLlavero({ carpeta: tmp(), protector: sinCifrar });
  assert.equal(ll.respaldo(), null);
  ll.guardar({ baseUrl: 'https://a.com', apiKey: 'k1' });
  const copia = ll.respaldo();
  ll.guardar({ baseUrl: 'https://b.com', apiKey: 'k2' });
  ll.restaurar(copia);
  assert.equal(keyPara(ll, 'https://a.com').apiKey, 'k1');
  ll.restaurar(null);
  assert.equal(ll.leer(), null);
});

test('moverKeyAlLlavero: el error de una migración fallida nunca trae la key', async () => {
  const { moverKeyAlLlavero } = await import('../src/env-node.mjs');
  const { excel } = carpetas();
  const archivoEnv = path.join(excel, '.env');
  fs.writeFileSync(archivoEnv, 'LLM_BASE_URL=https://a.com\nLLM_API_KEY=sk-plana-secreta\n');
  const falla = { archivo: '/x/key.json', guardar: ({ apiKey }) => { throw new Error('no pude con ' + apiKey); } };
  const r = moverKeyAlLlavero({ archivoEnv, llavero: falla });
  assert.equal(r.movida, false);
  assert.ok(!r.error.includes('sk-plana-secreta'), r.error);
  assert.ok(fs.readFileSync(archivoEnv, 'utf8').includes('sk-plana-secreta'), 'el .env queda como estaba');
});

test('moverKeyAlLlavero: si no puede quitar la key del .env, el llavero vuelve a como estaba y no queda temporal', async () => {
  const { moverKeyAlLlavero } = await import('../src/env-node.mjs');
  const d = tmp();
  const archivoEnv = path.join(d, '.env');
  const textoEnv = 'LLM_BASE_URL=https://api.deepseek.com/v1\nLLM_API_KEY=sk-vieja-del-env\n';
  fs.writeFileSync(archivoEnv, textoEnv);
  const ll = crearLlavero({ carpeta: tmp(), protector: sinCifrar });
  ll.guardar({ baseUrl: 'https://api.z.ai/api/paas/v4', apiKey: 'sk-anterior-cifrada' });
  const antes = fs.readFileSync(ll.archivo, 'utf8');
  // Simula un .env de solo lectura en Windows: el reemplazo del archivo falla.
  const renombrar = fs.renameSync;
  fs.renameSync = (de, a) => { if (a === archivoEnv) { const e = new Error('EPERM: operation not permitted, rename sk-vieja-del-env'); e.code = 'EPERM'; throw e; } return renombrar(de, a); };
  let r;
  try { r = moverKeyAlLlavero({ archivoEnv, llavero: ll }); } finally { fs.renameSync = renombrar; }
  assert.equal(r.movida, false);
  assert.match(r.error, /No pude quitar la key del \.env/);
  assert.match(r.error, /dejé la key protegida anterior como estaba/);
  assert.ok(!r.error.includes('sk-vieja-del-env'), 'el aviso no trae la key');
  assert.equal(fs.readFileSync(ll.archivo, 'utf8'), antes, 'el llavero queda como estaba');
  assert.equal(keyPara(ll, 'https://api.z.ai').apiKey, 'sk-anterior-cifrada');
  assert.equal(fs.readFileSync(archivoEnv, 'utf8'), textoEnv, 'el .env queda como estaba');
  assert.deepEqual(fs.readdirSync(d).filter((f) => f.endsWith('.tmp')), [], 'no queda el temporal del .env');
  assert.deepEqual(fs.readdirSync(path.dirname(ll.archivo)).filter((f) => f.endsWith('.tmp')), [], 'ni del llavero');
});
