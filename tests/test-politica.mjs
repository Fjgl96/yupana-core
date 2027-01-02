import test from 'node:test';
import assert from 'node:assert/strict';
import { nivelDe, hayQuePreguntar, decidir, NIVELES } from '../src/politica.mjs';

test('cada tipo de acción tiene su nivel', () => {
  const niveles = Object.fromEntries(['leer', 'escribir', 'sobrescribir', 'borrar', 'enviar', 'pagar', 'credencial', 'desconocida'].map((t) => [t, nivelDe({ tipo: t }).nivel]));
  assert.deepEqual(niveles, { leer: 'libre', escribir: 'deshacer', sobrescribir: 'confirmar', borrar: 'confirmar', enviar: 'siempre', pagar: 'bloqueado', credencial: 'bloqueado', desconocida: 'siempre' });
  assert.equal(nivelDe({ tipo: 'escribir', sobreDatos: true }).nivel, 'confirmar', 'escribir sobre datos es sobrescribir');
  assert.equal(nivelDe({ tipo: 'escribir_campo', campo: 'password' }).nivel, 'bloqueado');
  assert.equal(nivelDe({ tipo: 'escribir_campo', campo: 'cc-number' }).nivel, 'bloqueado');
  const proto = nivelDe({ tipo: '__proto__' });
  assert.deepEqual([proto.nivel, typeof proto.motivo], ['siempre', 'string'], 'nada del prototipo se cuela como tipo ni como motivo');
  assert.equal(nivelDe({ tipo: 'toString' }).tipo, 'desconocida');
  // Un clic vale por lo que hace; sin efecto conocido se pregunta siempre.
  assert.deepEqual(['mostrar', 'navegar', 'enviar', 'borrar', 'pagar', 'publicar', undefined, 'raro'].map((efecto) => nivelDe({ tipo: 'clic', efecto }).nivel),
    ['libre', 'libre', 'siempre', 'confirmar', 'bloqueado', 'siempre', 'siempre', 'siempre']);
  assert.equal(nivelDe({ tipo: 'navegar', otroDominio: true }).nivel, 'confirmar');
  assert.ok(NIVELES.includes(nivelDe({}).nivel));
});

test('el modo del panel decide cuándo se pregunta; «siempre» y «bloqueado» no dependen del modo', () => {
  const tabla = {};
  for (const modo of ['riesgosas', 'siempre', 'nunca']) tabla[modo] = NIVELES.map((n) => hayQuePreguntar(n, modo));
  assert.deepEqual(tabla, {
    riesgosas: [false, false, true, true, false],
    siempre: [false, true, true, true, false],
    nunca: [false, false, false, true, false],
  });
  assert.equal(hayQuePreguntar('confirmar', 'raro'), true, 'un modo desconocido se trata como «riesgosas»');
  assert.equal(decidir({ tipo: 'algo-nuevo' }, 'nunca').preguntar, true, 'una acción desconocida se pregunta aunque el modo sea «nunca»');
  assert.equal(decidir({ tipo: 'clic' }, 'nunca').preguntar, true);
  assert.equal(decidir({ tipo: 'pagar' }, 'nunca').permitido, false, 'pagar se bloquea antes de mirar el modo');
});

test('decidir junta todo', () => {
  assert.deepEqual(decidir({ tipo: 'pagar' }), { nivel: 'bloqueado', tipo: 'pagar', motivo: 'Yupana nunca paga ni confirma compras.', permitido: false, preguntar: false, deshacer: false });
  const d = decidir({ tipo: 'ordenar' }, 'riesgosas');
  assert.equal(d.preguntar, true); assert.equal(d.deshacer, true); assert.match(d.motivo, /orden/);
  assert.equal(decidir({ tipo: 'navegar', otroDominio: true }).deshacer, false, 'navegar no se deshace');
  assert.equal(decidir({ tipo: 'enviar' }).deshacer, false);
});
