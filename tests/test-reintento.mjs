import test from 'node:test';
import assert from 'node:assert/strict';
import { pedirConReintento, esperaPara, REINTENTABLES } from '../src/reintento.mjs';

const resp = (status, retry) => ({ status, headers: { get: (h) => (h === 'retry-after' ? retry : null) } });

test('429 y 5xx se reintentan con la espera que pide el proveedor, hasta 20 s', async () => {
  const esperas = [], motivos = [];
  let n = 0;
  const r = await pedirConReintento(async () => { n++; return resp(429, '90'); }, { esperar: async (ms) => { esperas.push(ms); }, alReintentar: (x) => motivos.push(x.motivo) });
  assert.equal(r.status, 429); assert.equal(n, 3); assert.deepEqual(esperas, [20000, 20000]); assert.deepEqual(motivos, ['http 429', 'http 429']);
  n = 0;
  const ok = await pedirConReintento(async () => (++n < 2 ? resp(503) : resp(200)), { esperar: async () => {} });
  assert.equal(ok.status, 200); assert.equal(n, 2);
  assert.deepEqual([esperaPara(1), esperaPara(2), esperaPara(1, '4')], [1000, 3000, 4000]);
  assert.ok(REINTENTABLES.has(502) && !REINTENTABLES.has(400));
});

test('un 400 o 401 no se reintenta: no se arregla solo', async () => {
  for (const s of [400, 401, 403, 404]) {
    let n = 0;
    const r = await pedirConReintento(async () => { n++; return resp(s); }, { esperar: async () => {} });
    assert.equal(r.status, s); assert.equal(n, 1);
  }
});

test('un fallo de red se reintenta; un tiempo agotado o una cancelación no', async () => {
  let n = 0;
  await assert.rejects(pedirConReintento(async () => { n++; throw new Error('fetch failed'); }, { esperar: async () => {} }), /fetch failed/);
  assert.equal(n, 3);
  for (const name of ['TimeoutError', 'AbortError']) {
    n = 0;
    await assert.rejects(pedirConReintento(async () => { n++; const e = new Error(name); e.name = name; throw e; }, { esperar: async () => {} }));
    assert.equal(n, 1, name);
  }
});

test('Detener corta de verdad la espera (no espera los 20 s) y no hace otro intento', async () => {
  const ctrl = new AbortController();
  let n = 0;
  const t0 = Date.now();
  setTimeout(() => ctrl.abort(), 30);
  await assert.rejects(pedirConReintento(async () => { n++; return resp(429, '20'); }, { signal: ctrl.signal }), (e) => e.name === 'AbortError');
  assert.ok(Date.now() - t0 < 2000, 'terminó en cuanto se pulsó Detener'); assert.equal(n, 1);
  // Cancelar durante la espera después de un fallo de red: tampoco hay otro intento.
  const c2 = new AbortController();
  n = 0;
  setTimeout(() => c2.abort(), 30);
  await assert.rejects(pedirConReintento(async () => { n++; throw new Error('fetch failed'); }, { signal: c2.signal }), (e) => e.name === 'AbortError');
  assert.equal(n, 1);
  // Ya cancelado antes de empezar: ni un intento.
  n = 0;
  await assert.rejects(pedirConReintento(async () => { n++; return resp(200); }, { signal: AbortSignal.abort() }), (e) => e.name === 'AbortError');
  assert.equal(n, 0);
});

test('intentos: 0 o 1 hacen un solo intento, como antes', async () => {
  for (const intentos of [0, 1]) {
    let n = 0;
    const r = await pedirConReintento(async () => { n++; return resp(503); }, { intentos, esperar: async () => {} });
    assert.equal(r.status, 503); assert.equal(n, 1, String(intentos));
  }
});

test('Detener corta la espera entre intentos y se libera el cuerpo de la respuesta', async () => {
  const ctrl = new AbortController();
  let cancelados = 0;
  const r503 = { ...resp(503), body: { cancel: async () => { cancelados++; } } };
  await assert.rejects(pedirConReintento(async () => r503, { signal: ctrl.signal, esperar: async () => { ctrl.abort(); } }), (e) => e.name === 'AbortError');
  assert.equal(cancelados, 1);
});

test('un tiempo agotado durante la espera se informa como tiempo agotado, no como Detener', async () => {
  let n = 0;
  const signal = AbortSignal.timeout(30);
  await assert.rejects(
    pedirConReintento(async () => { n++; return { status: 503, headers: { get: () => null } }; }, { signal }),
    (e) => e.name === 'TimeoutError');
  assert.equal(n, 1, 'no hizo otro intento');
  const ctrl = new AbortController();
  setTimeout(() => ctrl.abort(), 20);
  await assert.rejects(
    pedirConReintento(async () => ({ status: 503, headers: { get: () => null } }), { signal: ctrl.signal }),
    (e) => e.name === 'AbortError');
});
