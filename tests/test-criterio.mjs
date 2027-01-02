import test from 'node:test';
import assert from 'node:assert/strict';
import { apariciones, numeros, valorNumero, cambioDeSentido, direccionDeclarada, sinSustento } from '../src/index.mjs';

test('cuenta repeticiones sin cambiar el contrato de numeros', () => {
  const t = 'De 1,2 MM a 1.200.000';
  assert.deepEqual(apariciones(t).map(r => [r.inicio, r.fin, r.valor]), [[3, 6, 1200000], [12, 21, 1200000]]);
  assert.deepEqual(numeros(t), [{ texto: '1,2 MM', valor: 1200000, base: 1.2 }]);
  assert.equal(valorNumero('0.123'), 0.123);
  assert.equal(valorNumero('0,123'), 0.123);
  assert.equal(valorNumero('1,234'), 1234);
});

test('acepta cambios de escala, orden y abreviatura de moneda o unidad', () => {
  for (const [a, b] of [
    ['US$ 1,5 MM', 'USD 1.500.000'], ['S/. 90 mil', '90,000 PEN'],
    ['La tasa bajó 15 pb', 'La tasa disminuyó 15 puntos básicos'],
    ['Margen 3 % y caja S/ 4', 'Caja S/ 4 y margen 3 por ciento'],
  ]) assert.equal(cambioDeSentido(a, b), false, a);
});

test('advierte sobre el contexto de una cifra y las repeticiones', () => {
  for (const [a, b] of [
    ['Ventas 45, costos 30', 'Ventas 30, costos 45'], ['USD 7', 'PEN 7'],
    ['Enero 33 y marzo 40', 'Enero 40 y marzo 33'], ['Caja -8', 'Caja 8'],
    ['Cupón 3 %', 'Cupón 3 pb'], ['Deuda 45 y deuda 45', 'Deuda 45'],
    ['El saldo no cambia', 'El saldo cambia'], ['El margen bajó 5 %', 'El margen subió 5 %'],
  ]) assert.equal(cambioDeSentido(a, b), true, a);
  assert.equal(cambioDeSentido('Ventas 80 y deuda 30', 'Ventas 80', true), false);
  assert.equal(cambioDeSentido('Pago 70 y pago 70', 'Pago 70', true), true);
});

test('no confunde mejora con crecimiento de deuda ni fuerza un sentido ambiguo', () => {
  assert.equal(direccionDeclarada('Se recupera el margen'), 1);
  assert.equal(direccionDeclarada('La deuda mejora', false), 0);
  assert.equal(direccionDeclarada('Sube la caja y cae la deuda'), 0);
  assert.equal(direccionDeclarada('Sigue bajo presión'), 0);
});

test('la moneda y la unidad deben coincidir con las de las citas', () => {
  assert.equal(sinSustento('USD 50', 'Se pagaron US$ 50.'), false);
  assert.equal(sinSustento('USD 50', 'Se pagaron S/ 50.'), true);
  assert.equal(sinSustento('5 %', 'Plazo de 5 días.'), true);
});

test('dos cláusulas pueden compartir la misma tasa', () => {
  assert.equal(sinSustento('La penalidad es 2 %', 'El interés es 2 %'), true);
  assert.equal(sinSustento('La penalidad es 2 %', 'El interés es 2 %\nLa penalidad es 2 %'), false);
});
