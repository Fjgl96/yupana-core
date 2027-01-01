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
