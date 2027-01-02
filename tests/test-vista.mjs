import test from 'node:test';
import assert from 'node:assert/strict';
import { modelosVision, sinRazonar, leerDefectos, leerObjeto, VISION_ZAI, MAX_DEFECTOS } from '../src/vista.mjs';

test('modelosVision: el fijado por la persona manda; si no, los que se conocen del proveedor', () => {
  assert.deepEqual(modelosVision('https://api.z.ai/api/paas/v4', 'glm-5.4', ' a , b '), ['a', 'b']);
  assert.deepEqual(modelosVision('https://api.z.ai/api/paas/v4', 'glm-5.4'), VISION_ZAI);
  assert.deepEqual(modelosVision('https://api.deepseek.com', 'deepseek-v4-pro'), ['deepseek-flash']);
  assert.deepEqual(modelosVision('https://openrouter.ai/api/v1', 'deepseek/deepseek-v4.1-flash-1214'), ['deepseek/deepseek-v4.1-flash-1214']);
  assert.deepEqual(modelosVision('https://x.pe/v1', ''), []);
});

test('sinRazonar: solo donde el parámetro está documentado', () => {
  assert.deepEqual(sinRazonar('https://openrouter.ai/api/v1'), { reasoning: { effort: 'none' } });
  assert.deepEqual(sinRazonar('https://api.z.ai/api/paas/v4'), { thinking: { type: 'disabled' } });
  assert.deepEqual(sinRazonar('https://api.deepseek.com'), { thinking: { type: 'disabled' } });
  assert.deepEqual(sinRazonar('http://localhost:11434/v1'), {});
  assert.deepEqual(sinRazonar('https://deepseek.com.otro.pe/v1'), {});
});

test('leerDefectos: sin defectos no es lo mismo que una respuesta que no se entiende', () => {
  assert.deepEqual(leerDefectos('{"defectos":[]}'), []);
  assert.equal(leerDefectos('Se ve bien.'), null);
  assert.equal(leerDefectos('{"ok":true}'), null);
  assert.equal(leerDefectos('{"defectos":"ninguno"}'), null);
  for (const raro of ['[{"problema":"texto cortado"}]', '[null]', '[{"que":""}]', '[false]', '[{"que":{}}]', '[{"que":7}]', '[["x"]]']) assert.equal(leerDefectos('{"defectos":' + raro + '}'), null, raro);
  assert.deepEqual(leerDefectos('{"defectos":[{"que":"Texto cortado","donde":{"x":1}},false]}'), [{ que: 'Texto cortado', donde: '', arreglo: '' }]);
  assert.equal(leerObjeto('[1]'), null);
});

test('leerDefectos: acepta texto alrededor, quita repetidos y acota', () => {
  const r = leerDefectos('Claro:\n```json\n{"defectos":[{"que":"#### en Ventas","donde":"B2:B7","arreglo":"ensanchar B"},{"que":"#### en ventas","donde":"b2:b7"},"Título cortado",{"que":""},null]}\n```');
  assert.deepEqual(r, [{ que: '#### en Ventas', donde: 'B2:B7', arreglo: 'ensanchar B' }, { que: 'Título cortado', donde: '', arreglo: '' }]);
  const muchos = leerDefectos(JSON.stringify({ defectos: Array.from({ length: 30 }, (_, i) => ({ que: 'x'.repeat(900) + i, donde: String(i) })) }));
  assert.equal(muchos.length, MAX_DEFECTOS);
  assert.ok(muchos[0].que.length <= 200);
});
