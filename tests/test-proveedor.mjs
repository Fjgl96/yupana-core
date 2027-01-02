import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizarFin, validarProveedor, urlChat, esHostLocal, esZai, modeloPorDefecto, listo, cabeceras, mensajeHttp, mensajeSinRespuesta, sinSecreto, leerEleccion, camposAvanzados, esDeepSeek, recibeEsfuerzo, pideRazonamiento } from '../src/proveedor.mjs';

test('validarProveedor acepta https y localhost, y rechaza lo demás con un mensaje claro', () => {
  assert.deepEqual(validarProveedor({ baseUrl: 'https://api.z.ai/api/paas/v4/', model: 'glm-5.4', apiKey: 'abc.123' }),
    { baseUrl: 'https://api.z.ai/api/paas/v4', model: 'glm-5.4', apiKey: 'abc.123', host: 'api.z.ai' });
  assert.equal(validarProveedor({ baseUrl: 'http://localhost:11434/v1', model: 'qwen2.5:14b' }).apiKey, 'ollama');
  assert.throws(() => validarProveedor({ baseUrl: 'http://api.z.ai', model: 'x', apiKey: 'k' }), /https/);
  assert.throws(() => validarProveedor({ baseUrl: 'no es url', model: 'x', apiKey: 'k' }), /no es válida/);
  assert.throws(() => validarProveedor({ baseUrl: 'https://a.com', model: 'con espacio', apiKey: 'k' }), /modelo/);
  assert.throws(() => validarProveedor({ baseUrl: 'https://a.com', model: 'm', apiKey: 'con espacio' }), /caracteres/);
  assert.throws(() => validarProveedor({ baseUrl: 'https://a.com', model: 'm' }), /Pega la API key/);
  assert.equal(validarProveedor({ baseUrl: 'https://a.com/v1', model: 'm' }, { apiKey: 'guardada', baseUrl: 'https://a.com/v2' }).apiKey, 'guardada', 'mismo proveedor: se mantiene la key');
  assert.throws(() => validarProveedor({ baseUrl: 'https://otro.com', model: 'm' }, { apiKey: 'guardada', baseUrl: 'https://a.com/v1' }), /Pega/, 'otro proveedor: no se reusa la key');
  assert.throws(() => validarProveedor({ baseUrl: 'https://a.com:8443/v1', model: 'm' }, { apiKey: 'guardada', baseUrl: 'https://a.com/v1' }), /Pega/, 'otro puerto: otro proveedor');
  // En la misma PC, de https a http con el mismo puerto: otro origen. La key guardada no se reusa (queda la de Ollama).
  assert.equal(validarProveedor({ baseUrl: 'http://localhost:8080/v1', model: 'm' }, { apiKey: 'guardada', baseUrl: 'https://localhost:8080/v1' }).apiKey, 'ollama');
  assert.throws(() => validarProveedor({ baseUrl: 'https://a.com/v1', model: 'm' }, { apiKey: 'guardada', host: 'a.com' }), /Pega/, 'sin la URL anterior no se reusa por el host');
});

test('utilidades de URL, host y cabeceras', () => {
  assert.equal(urlChat('https://a.com/v1///'), 'https://a.com/v1/chat/completions');
  assert.ok(esHostLocal('localhost:3000') && esHostLocal('127.0.0.1') && esHostLocal('[::1]') && !esHostLocal('localhost.evil.com'));
  assert.ok(esZai('https://api.z.ai/api/paas/v4') && esZai('https://open.bigmodel.cn/x') && !esZai('https://z.ai.evil.com'));
  assert.equal(modeloPorDefecto('https://api.z.ai/api/paas/v4'), 'glm-5.4');
  assert.equal(modeloPorDefecto('https://api.deepseek.com/v1'), '');
  assert.ok(listo({ baseUrl: 'http://localhost:11434/v1', model: 'q' }) && !listo({ baseUrl: 'https://a.com', model: 'm' }));
  assert.deepEqual(cabeceras('k'), { 'Content-Type': 'application/json', Authorization: 'Bearer k' });
  assert.deepEqual(cabeceras(''), { 'Content-Type': 'application/json' });
});

test('mensajes de error en español y sin la key', () => {
  assert.match(mensajeHttp(401), /rechazó la key/);
  assert.match(mensajeHttp(429), /limitando/);
  assert.match(mensajeHttp(503), /problema/);
  assert.match(mensajeSinRespuesta({ name: 'TimeoutError' }), /tardó/);
  assert.match(mensajeSinRespuesta(new Error('x'), 'http://localhost:11434/v1'), /Ollama/);
  const t = sinSecreto('Error: key sk-secreta-123 inválida, Authorization: Bearer sk-secreta-123', 'sk-secreta-123');
  assert.ok(!t.includes('sk-secreta-123'), t);
  assert.ok(sinSecreto('x'.repeat(500)).length <= 241);
  // Keys de cualquier largo: una corta no se reemplaza a medias, se oculta el mensaje.
  for (const key of ['a', 'abc', 'abcd']) {
    assert.equal(sinSecreto(`fallo con ${key} al final`, key), 'fallo con … al final', key);
    assert.equal(sinSecreto(`{"key":"${key}"} (${key})`, key), '{"key":"…"} (…)', key);
  }
  assert.equal(sinSecreto('unknown parameter tool_stream', 'k'), 'unknown parameter tool_stream', 'una key corta no rompe otras palabras');
  // Cualquier largo, antes de un punto final o de un guion, o entre comillas: siempre se tapa.
  for (const key of ['q', 'q7z', 'q7zw', 'q7zwx', 'q7zwxy']) {
    for (const [texto, esperado] of [[`key ${key}.`, 'key ….'], [`key ${key}-fin`, 'key …-fin'], [`"${key}"`, '"…"'], [`${key}`, '…']]) {
      assert.equal(sinSecreto(texto, key), esperado, `${key} en «${texto}»`);
    }
  }
  // Desde 4 caracteres se reemplaza donde aparezca, también dentro de otra palabra.
  assert.equal(sinSecreto('xxq7zwyy', 'q7zw'), 'xx…yy');
  for (const key of ['abcdef', 'clave-larga-123456']) assert.equal(sinSecreto(`fallo con ${key} al final`, key), 'fallo con … al final', key);
  // Se limpia ANTES de recortar: un recorte no deja media key.
  const larga = 'sk-' + 'x'.repeat(60);
  assert.ok(!sinSecreto('y'.repeat(200) + larga, larga, 230).includes('xxxxxxxxxx'));
  // Varias keys a la vez y patrones comunes sin conocer la key.
  assert.equal(sinSecreto('a=clave-uno b=clave-dos', ['clave-uno', 'clave-dos']), 'a=… b=…');
  // Rotación: la key nueva empieza como la vieja. El orden en que lleguen no importa: no queda el final de la larga.
  for (const orden of [['sk-abcd', 'sk-abcd-nueva-9'], ['sk-abcd-nueva-9', 'sk-abcd', 'sk-abcd']]) {
    assert.equal(sinSecreto('vieja sk-abcd y nueva sk-abcd-nueva-9', orden), 'vieja … y nueva …', orden.join(','));
  }
  assert.equal(sinSecreto('{"api_key":"sk-xyz","x":1} token=abc123 password: hunter2'), '{"api_key":"…","x":1} token=… password: …');
  assert.equal(sinSecreto('tokens_entrada: 120'), 'tokens_entrada: 120', 'no tapa campos que solo se parecen');
});

test('leerEleccion y camposAvanzados', () => {
  const j = { choices: [{ message: { content: 'hola', reasoning_content: 'pienso', tool_calls: [{ id: 1 }] }, finish_reason: 'stop' }], usage: { prompt_tokens: 3 } };
  assert.deepEqual(leerEleccion(j), { contenido: 'hola', razonamiento: 'pienso', herramientas: [{ id: 1 }], fin: 'stop', usage: { prompt_tokens: 3 } });
  assert.deepEqual(leerEleccion(null), { contenido: '', razonamiento: '', herramientas: [], fin: '', usage: null });
  assert.deepEqual(camposAvanzados('https://api.z.ai/api/paas/v4', { temperatura: '0.3', maxTokens: '4096', esfuerzo: 'low' }), { temperature: 0.3, max_tokens: 4096, reasoning_effort: 'low' });
  assert.deepEqual(camposAvanzados('https://openrouter.ai/api/v1', { esfuerzo: 'high' }), { reasoning: { effort: 'high' } });
  assert.deepEqual(camposAvanzados('https://a.com', { temperatura: '', maxTokens: 'x', esfuerzo: 'turbo' }), {}, 'vacío o inválido no se manda');
  assert.deepEqual(camposAvanzados('https://a.com', { temperatura: 3 }), {}, 'fuera de rango no se manda');
});

test('normalizarFin deja pasar solo los motivos conocidos', () => {
  for (const f of ['stop', 'length', 'tool_calls', 'content_filter', 'STOP']) assert.equal(normalizarFin(f), f.toLowerCase());
  assert.equal(normalizarFin('sk-secreta en el motivo'), 'otro');
  assert.equal(normalizarFin({ a: 1 }), 'otro');
  assert.equal(normalizarFin(undefined), undefined); assert.equal(normalizarFin(null), undefined); assert.equal(normalizarFin(''), undefined);
});

test('recibeEsfuerzo y pideRazonamiento: por proveedor; uno desconocido queda como antes', () => {
  const casos = [['https://api.z.ai/api/paas/v4', true, false], ['https://openrouter.ai/api/v1', true, true], ['https://api.deepseek.com', true, true], ['http://localhost:11434/v1', false, false], ['https://otro.test/v1', false, false], ['', false, false]];
  for (const [u, esfuerzo, razon] of casos) { assert.equal(recibeEsfuerzo(u), esfuerzo, u); assert.equal(pideRazonamiento(u), razon, u); }
});

test('esDeepSeek: su API o su modelo en OpenRouter, no otros', () => {
  for (const [u, m] of [['https://api.deepseek.com', 'deepseek-flash'], ['https://api.deepseek.com/v1', ''], ['https://openrouter.ai/api/v1', 'deepseek/deepseek-v4.1-flash-1214'], ['https://openrouter.ai/api/v1', '~deepseek/deepseek-flash-latest']]) assert.equal(esDeepSeek(u, m), true, u + ' ' + m);
  for (const [u, m] of [['https://api.z.ai/api/paas/v4', 'glm-5.4'], ['https://openrouter.ai/api/v1', 'z-ai/glm-4.6'], ['https://nodeepseek.com/v1', 'deepseek-flash'], ['http://localhost:11434/v1', 'deepseek-r1'], ['', undefined]]) assert.equal(esDeepSeek(u, m), false, u + ' ' + m);
});
