import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { numeros, cifras, valorNumero, faltantes, compararCifras } from '../src/cifras.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('lee cada cifra por valor, con su formato y su escala', () => {
  assert.deepEqual(cifras('S/ 1.200.000,50 en 2026 (+8 %)'), ['1.200.000,50', '2026', '8']);
  assert.deepEqual(cifras('1,2 millones y 1.2 millones y 1.200.000'), ['1,2 millones'], 'las tres son el mismo valor');
  assert.deepEqual(cifras('el 31/12/2026'), ['31', '12', '2026']);
  assert.deepEqual(cifras('sin números'), []);
  assert.deepEqual(cifras(null), []);
  assert.deepEqual(cifras('2026 100 tiendas'), ['2026', '100'], 'un espacio no une dos cifras');
  assert.deepEqual(numeros('US$ 5 MM, 12k y 3 mil').map((n) => n.valor), [5e6, 12000, 3000]);
  assert.deepEqual(numeros('5 m de altura').map((n) => n.valor), [5], 'la m minúscula es un metro, no un millón');
  assert.deepEqual(numeros('S/ 4,8 millones').map((n) => [n.valor, n.base]), [[4.8e6, 4.8]]);
  assert.equal(valorNumero('1.234.567,89'), 1234567.89);
  assert.equal(valorNumero('1,25'), 1.25);
  assert.equal(valorNumero('7\u00a0500'), 7500);
});

test('2,500 no es 25 y 10 % no es 1 %', () => {
  assert.deepEqual(faltantes('Costo 2,500 y 10 %', 'Costo 25 y 1 %'), ['2,500', '10']);
  assert.deepEqual(faltantes('Ventas de 1,2 millones', 'Ventas de 1.200.000'), []);
  assert.deepEqual(compararCifras('Margen 35 % sobre 1.000', 'Margen 35 % sobre 1.000 y 12 tiendas'), { perdidas: [], nuevas: ['12'] });
});

// Mientras Word y el navegador tengan su copia, las tres lecturas tienen que dar lo mismo. En CI se clonan al lado.
const CASOS = ['1,2 millones', '1.200.000', '2,500', '25', '10 %', '1 %', 'S/ 4,8 MM', 'USD 3.5k', '2026 100', '1.234.567,89', '0,25', 'mil millones 3', '7\u00a0500', 'bn 4', '3 bn'];
const HERMANOS = [['glm-word', 'acciones.mjs', 'faltanCifras'], ['glm-browser', 'lib/cifras.js', 'faltantes'], ['glm-word', 'core/cifras.mjs', 'faltantes'], ['glm-browser', 'core/cifras.mjs', 'faltantes']]
  .map(([repo, f, fn]) => [path.join(ROOT, '..', repo, f), fn]).filter(([f]) => fs.existsSync(f));
test('misma lectura que las copias de Word y del navegador', { skip: HERMANOS.length ? false : 'no hay glm-word ni glm-browser al lado' }, async () => {
  for (const [f, fn] of HERMANOS) {
    const m = await import(pathToFileURL(f).href);
    for (const c of CASOS) assert.deepEqual(numeros(c), m.numeros(c), `${c} en ${f}`);
    assert.deepEqual(faltantes('Costo 2,500 y 10 %', 'Costo 25 y 1 %'), m[fn]('Costo 2,500 y 10 %', 'Costo 25 y 1 %'), f);
  }
});
