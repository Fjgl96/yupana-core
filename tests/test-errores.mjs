import test from 'node:test';
import assert from 'node:assert/strict';
import { errorPublico, errorDiagnostico } from '../src/errores.mjs';

const KEY = 'sk-marcador-secreto-987';

test('errorPublico: con estado HTTP, el mensaje sale del estado y nunca del cuerpo del proveedor', () => {
  const e = Object.assign(new Error(`upstream dijo: tu key ${KEY} no sirve`), { status: 401 });
  const m = errorPublico(e, { secretos: KEY });
  assert.match(m, /rechazó la key/); assert.ok(!m.includes(KEY));
});

test('errorPublico: sin estado HTTP, el mensaje va limpio y corto', () => {
  const m = errorPublico(new Error(`algo falló con ${KEY} ` + 'x'.repeat(400)), { secretos: KEY });
  assert.ok(!m.includes(KEY)); assert.ok(m.length <= 201);
  const t = Object.assign(new Error('se acabó'), { name: 'TimeoutError' });
  assert.match(errorPublico(t), /tardó/);
  assert.match(errorPublico(new TypeError('fetch failed')), /No se pudo conectar/);
  assert.equal(errorPublico(null), 'Error desconocido');
});

test('errorDiagnostico: nombre, mensaje y parte del stack, sin la key', () => {
  const e = new RangeError(`valor con ${KEY}`);
  e.stack = `RangeError: valor con ${KEY}\n    at a (x.js:1)\n    at b (y.js:2)\n    at c (z.js:3)\n    at d (w.js:4)`;
  const d = errorDiagnostico(e, { secretos: [KEY] });
  assert.ok(!d.includes(KEY), d); assert.match(d, /RangeError/); assert.match(d, /x\.js:1/); assert.ok(!d.includes('w.js'), 'solo unas líneas del stack');
  assert.ok(!errorDiagnostico(e, { secretos: KEY, stack: false }).includes('x.js'));
});
