import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseEnv, actualizarEnv } from '../src/env.mjs';
import { leerEnv, escribirEnv, cargarEntorno, envDeExcel } from '../src/env-node.mjs';

test('parseEnv: BOM del Bloc de notas, comentarios, export y comillas', () => {
  const t = '\uFEFF# comentario\nLLM_API_KEY=abc\n\nexport LLM_MODEL = "glm-5.4"\r\nLLM_BASE_URL=\'https://a.com\'\nMAL LINEA\nVACIO=\n';
  assert.deepEqual(parseEnv(t), { LLM_API_KEY: 'abc', LLM_MODEL: 'glm-5.4', LLM_BASE_URL: 'https://a.com', VACIO: '' });
  assert.deepEqual(parseEnv(null), {});
});

test('actualizarEnv cambia solo las claves pedidas y respeta comentarios y fin de línea', () => {
  const t = '# mi config\r\nLLM_MODEL=viejo\r\nOTRA=1\r\n';
  assert.equal(actualizarEnv(t, { LLM_MODEL: 'glm-5.4', LLM_API_KEY: 'k' }), '# mi config\r\nLLM_MODEL=glm-5.4\r\nOTRA=1\r\nLLM_API_KEY=k\r\n');
  assert.equal(actualizarEnv('', { A: '1' }), 'A=1\n');
  assert.throws(() => actualizarEnv('', { A: 'x\nLLM_API_KEY=robada' }), /no válido/);
  assert.throws(() => actualizarEnv('', { 'A B': '1' }), /Clave/);
  // Con la clave repetida, parseEnv se queda con la última: se guarda una sola línea y leer devuelve lo guardado.
  const dup = actualizarEnv('A=1\nexport A=2\nB=x\n', { A: '3' });
  assert.equal(dup, 'A=3\nB=x\n');
  assert.deepEqual(parseEnv(dup), { A: '3', B: 'x' });
  const t2 = actualizarEnv('# c\r\nLLM.MODELO=a\r\nexport LLM_API_KEY=k\r\n', { 'LLM.MODELO': 'b', LLM_API_KEY: 'k2', NUEVA: 'n' });
  assert.deepEqual(parseEnv(t2), { 'LLM.MODELO': 'b', LLM_API_KEY: 'k2', NUEVA: 'n' }, 'leer después de guardar devuelve exactamente lo guardado');
  assert.ok(actualizarEnv('\uFEFFA=1\n', { A: '2' }).startsWith('\uFEFFA=2'), 'conserva el BOM');
});

function carpetas() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'yupana-core-'));
  for (const d of ['glm-excel', 'glm-word']) fs.mkdirSync(path.join(base, d));
  return base;
}

test('cargarEntorno: el entorno manda, luego el .env propio, luego el de Excel', () => {
  const base = carpetas();
  fs.writeFileSync(path.join(base, 'glm-excel', '.env'), 'LLM_API_KEY=deExcel\nLLM_TEMPERATURE=0.2\nPORT=3005\n');
  const word = path.join(base, 'glm-word');
  let env = cargarEntorno({ raiz: word, entorno: {}, puertoExcel: true });
  assert.equal(env.LLM_API_KEY, 'deExcel'); assert.equal(env.LLM_BASE_URL, 'https://api.z.ai/api/paas/v4'); assert.equal(env.LLM_MODEL, 'glm-5.4');
  assert.equal(env.LLM_TEMPERATURE, '0.2'); assert.equal(env.EXCEL_PORT, '3005'); assert.equal(env.fuenteKey, 'glm-excel');
  assert.ok(!Object.keys(env).includes('fuenteKey'), 'fuenteKey no se enumera');
  assert.equal(cargarEntorno({ raiz: word, entorno: {}, avanzado: false }).LLM_TEMPERATURE, undefined);
  fs.writeFileSync(path.join(word, '.env'), 'LLM_API_KEY=propia\n');
  env = cargarEntorno({ raiz: word, entorno: {} });
  assert.equal(env.LLM_API_KEY, 'propia'); assert.equal(env.fuenteKey, 'propio'); assert.equal(env.LLM_TEMPERATURE, undefined, 'con key propia no se mezcla la config de Excel');
  assert.equal(cargarEntorno({ raiz: word, entorno: { LLM_API_KEY: 'entorno' } }).LLM_API_KEY, 'entorno');
  assert.equal(cargarEntorno({ raiz: path.join(base, 'glm-excel'), entorno: {}, compartir: false }).fuenteKey, 'propio');
});

test('la key de Excel solo viaja a SU proveedor', () => {
  const base = carpetas();
  fs.writeFileSync(path.join(base, 'glm-excel', '.env'), 'LLM_BASE_URL=https://api.z.ai/api/paas/v4\nLLM_API_KEY=deExcel\n');
  const word = path.join(base, 'glm-word');
  // Otro proveedor en el .env propio y sin key propia: no se hereda la key de Excel.
  fs.writeFileSync(path.join(word, '.env'), 'LLM_BASE_URL=https://api.deepseek.com/v1\nLLM_MODEL=deepseek-chat\n');
  let env = cargarEntorno({ raiz: word, entorno: {} });
  assert.equal(env.LLM_API_KEY, undefined); assert.equal(env.fuenteKey, ''); assert.equal(env.sinKeyPorProveedor, true);
  assert.equal(env.LLM_BASE_URL, 'https://api.deepseek.com/v1');
  // Lo mismo si el otro proveedor viene del entorno.
  fs.rmSync(path.join(word, '.env'));
  env = cargarEntorno({ raiz: word, entorno: { LLM_BASE_URL: 'https://openrouter.ai/api/v1' } });
  assert.equal(env.LLM_API_KEY, undefined); assert.equal(env.sinKeyPorProveedor, true);
  // El mismo proveedor (otra ruta en el mismo host) sí hereda la key, y el modelo propio manda.
  fs.writeFileSync(path.join(word, '.env'), 'LLM_BASE_URL=https://api.z.ai/api/paas/v4/\nLLM_MODEL=glm-4.6\n');
  env = cargarEntorno({ raiz: word, entorno: {} });
  assert.equal(env.LLM_API_KEY, 'deExcel'); assert.equal(env.LLM_MODEL, 'glm-4.6'); assert.equal(env.fuenteKey, 'glm-excel');
  // Claves vacías (como las del .env.example) cuentan como no puestas: no borran lo heredado.
  fs.writeFileSync(path.join(word, '.env'), 'LLM_BASE_URL=\nLLM_API_KEY=\nLLM_MODEL=\n');
  env = cargarEntorno({ raiz: word, entorno: { LLM_API_KEY: '' } });
  assert.equal(env.LLM_API_KEY, 'deExcel'); assert.equal(env.LLM_BASE_URL, 'https://api.z.ai/api/paas/v4'); assert.equal(env.LLM_MODEL, 'glm-5.4');
  // Sin URL en Excel vale la de Z.ai por defecto: otra URL en la app no hereda.
  fs.writeFileSync(path.join(base, 'glm-excel', '.env'), 'LLM_API_KEY=deExcel\n');
  fs.writeFileSync(path.join(word, '.env'), 'LLM_BASE_URL=https://api.deepseek.com/v1\n');
  assert.equal(cargarEntorno({ raiz: word, entorno: {} }).LLM_API_KEY, undefined);
});

test('un .env que existe pero no se puede leer no cae en silencio a otra configuración', { skip: process.platform === 'win32' || (process.getuid && process.getuid() === 0) ? 'en Windows o como root no se puede quitar el permiso de lectura' : false }, () => {
  const base = carpetas();
  fs.writeFileSync(path.join(base, 'glm-excel', '.env'), 'LLM_API_KEY=deExcel\n');
  const propio = path.join(base, 'glm-word', '.env');
  fs.writeFileSync(propio, 'LLM_API_KEY=propia\n');
  fs.chmodSync(propio, 0o000);
  try {
    assert.throws(() => leerEnv(propio), /No pude leer/);
    assert.throws(() => cargarEntorno({ raiz: path.join(base, 'glm-word'), entorno: {} }), /No pude leer/);
  } finally { fs.chmodSync(propio, 0o600); }
});

test('leerEnv: un directorio en lugar del archivo también es un error, no una configuración vacía', () => {
  const base = carpetas();
  fs.mkdirSync(path.join(base, 'glm-word', '.env'));
  assert.throws(() => leerEnv(path.join(base, 'glm-word', '.env')), /No pude leer/);
});

test('envDeExcel también encuentra el .env cuando la app vive dentro de glm-excel', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'yupana-core-'));
  fs.writeFileSync(path.join(base, 'package.json'), '{"name":"glm-excel"}');
  fs.mkdirSync(path.join(base, 'word'));
  assert.equal(envDeExcel(path.join(base, 'word')), path.join(base, '.env'));
  assert.equal(envDeExcel(os.tmpdir()), '');
});

test('escribirEnv parte de la plantilla y escribe de forma atómica', () => {
  const base = carpetas();
  const plantilla = path.join(base, '.env.example'), archivo = path.join(base, '.env');
  fs.writeFileSync(plantilla, '# Yupana\nLLM_BASE_URL=\nLLM_API_KEY=\n');
  escribirEnv(archivo, { LLM_API_KEY: 'k', LLM_BASE_URL: 'https://a.com' }, plantilla);
  assert.deepEqual(leerEnv(archivo), { LLM_BASE_URL: 'https://a.com', LLM_API_KEY: 'k' });
  assert.ok(!fs.existsSync(archivo + '.tmp'));
  assert.deepEqual(leerEnv(path.join(base, 'no-existe')), {});
});

test('la key va solo al origen completo de su URL: protocolo, host y puerto, y nunca con una URL inválida', () => {
  const base = carpetas();
  const word = path.join(base, 'glm-word');
  fs.writeFileSync(path.join(base, 'glm-excel', '.env'), 'LLM_BASE_URL=https://prov.test/v1\nLLM_API_KEY=deExcel\n');
  const con = (propio, entorno = {}) => {
    if (propio === null) fs.rmSync(path.join(word, '.env'), { force: true }); else fs.writeFileSync(path.join(word, '.env'), propio);
    return cargarEntorno({ raiz: word, entorno });
  };
  // Mismo host, de https a http: otro origen, no hereda.
  let env = con('LLM_BASE_URL=http://prov.test/v1\n');
  assert.equal(env.LLM_API_KEY, undefined); assert.equal(env.urlInvalida, true, 'http fuera de la PC no es una URL válida');
  // Mismo host, otro puerto: otro origen.
  env = con('LLM_BASE_URL=https://prov.test:8443/v1\n');
  assert.equal(env.LLM_API_KEY, undefined); assert.equal(env.sinKeyPorProveedor, true);
  // URL propia inválida: no hereda, aunque Excel también tuviera una inválida.
  env = con('LLM_BASE_URL=no es una url\n');
  assert.equal(env.LLM_API_KEY, undefined); assert.equal(env.urlInvalida, true);
  fs.writeFileSync(path.join(base, 'glm-excel', '.env'), 'LLM_BASE_URL=tampoco\nLLM_API_KEY=deExcel\n');
  env = con('LLM_BASE_URL=no es una url\n');
  assert.equal(env.LLM_API_KEY, undefined, 'dos URL inválidas no son «el mismo proveedor»');
  env = con(null);
  assert.equal(env.LLM_API_KEY, undefined); assert.equal(env.urlInvalida, true, 'la URL de Excel tampoco sirve');
  // http sí vale para un modelo en la misma PC.
  fs.writeFileSync(path.join(base, 'glm-excel', '.env'), 'LLM_BASE_URL=http://localhost:11434/v1\nLLM_API_KEY=ollama\n');
  env = con(null);
  assert.equal(env.LLM_API_KEY, 'ollama'); assert.equal(env.fuenteKey, 'glm-excel');
});

test('una key propia no se mezcla con una URL de otra capa que apunta a otro proveedor', () => {
  const base = carpetas();
  const word = path.join(base, 'glm-word');
  // Key y URL en el .env propio; el entorno cambia la URL a otro proveedor: la key del .env no viaja allá.
  fs.writeFileSync(path.join(word, '.env'), 'LLM_BASE_URL=https://prov-a.test/v1\nLLM_API_KEY=keyA\n');
  let env = cargarEntorno({ raiz: word, entorno: { LLM_BASE_URL: 'https://prov-b.test/v1' } });
  assert.equal(env.LLM_API_KEY, undefined); assert.equal(env.sinKeyPorProveedor, true); assert.equal(env.LLM_BASE_URL, 'https://prov-b.test/v1');
  // Con la misma URL (solo otra ruta), sí.
  env = cargarEntorno({ raiz: word, entorno: { LLM_BASE_URL: 'https://prov-a.test/v2' } });
  assert.equal(env.LLM_API_KEY, 'keyA'); assert.equal(env.fuenteKey, 'propio');
  // Key y URL en el entorno: van juntas, mande lo que mande el .env.
  env = cargarEntorno({ raiz: word, entorno: { LLM_BASE_URL: 'https://prov-b.test/v1', LLM_API_KEY: 'keyB' } });
  assert.equal(env.LLM_API_KEY, 'keyB'); assert.equal(env.LLM_BASE_URL, 'https://prov-b.test/v1');
  // Key en el entorno sin URL en el entorno: va con la URL del .env.
  env = cargarEntorno({ raiz: word, entorno: { LLM_API_KEY: 'keyB' } });
  assert.equal(env.LLM_API_KEY, 'keyB'); assert.equal(env.LLM_BASE_URL, 'https://prov-a.test/v1');
});
