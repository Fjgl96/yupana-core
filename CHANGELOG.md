# Cambios

## 0.5.0 (en revisión)
- `vista.mjs`: la revisión visual común: qué modelo mira, con qué instrucciones y cómo se leen los defectos. Una lista de defectos que no se entiende, o cuyos defectos no son texto, cuenta como respuesta inválida, no como «sin defectos».
- `esDeepSeek(url, modelo)`: reconoce DeepSeek en su API o en OpenRouter, para mandarle el esfuerzo y devolverle el razonamiento que exige.
- El formulario propone `deepseek-flash` (V4.1 Flash, hoy la versión 1214) en lugar de `deepseek-chat`, ya retirado; en OpenRouter, `deepseek/deepseek-v4.1-flash-1214`.
- `recibeEsfuerzo(url)` y `pideRazonamiento(url)`: a Z.ai, OpenRouter y DeepSeek se les dice cuánto razonar, y a los dos últimos se les devuelve su razonamiento.

## 0.4.0 (en revisión)
- `config-node.mjs`: probar y guardar el proveedor, el modelo y la key, sacado de Excel. Word y PowerPoint ya pueden cambiar de proveedor, y el cambio vale para las tres apps.
- `panel.css`, `panel-config.js` y `panel-chat.js`: el diseño, el formulario de conexión y la conversación de los paneles de Office, en un solo lugar. El navegador no los recibe.
- `cargarEntorno`: sin Yupana para Excel al lado, la key del llavero va con la URL propia de la app.

## 0.3.0 (en revisión)
- La revisión de cifras distingue moneda, signo, unidad, repeticiones y cambios de sentido en español. Una reescritura conserva las cifras y un resumen puede seleccionar datos. La revisión de citas usa solo las visibles.
- El lector trata 0,125 y 0.125 como decimales. La lista pública de números sigue sin repetir valores.
- Word y PowerPoint comparten las reglas de dirección de una afirmación. Son señales para revisar un borrador y no sustituyen la lectura del documento.

## 0.2.0 (próxima)
- Llavero (`llavero-node.mjs`): la key sale del `.env` y se guarda en la carpeta de configuración del usuario, cifrada con la protección de datos de Windows (DPAPI, solo ese usuario en esa PC). En otros sistemas, con permisos 600. La key se guarda con el origen de su URL y solo se entrega a ese origen. La key nunca pasa por la línea de comandos de PowerShell.
- `cargarEntorno` usa la key del llavero cuando ningún `.env` ni el entorno traen una: para Excel como su key, para Word y PowerPoint como la de Excel. Nuevas propiedades `keyProtegida` y `llaveroError` para el arranque.
- `moverKeyAlLlavero` pasa la key del `.env` de Excel al llavero y borra la línea solo después de leerla de vuelta.
- Tras la revisión de Astra (2 de enero de 2027):
  - `guardar` escribe un temporal con nombre único, lo lee y lo descifra completo, y solo entonces reemplaza el archivo: si algo falla, la key anterior queda intacta (L2).
  - Lo cifrado es la key junto con su origen; al leer, el origen de afuera tiene que coincidir con el de adentro (L6).
  - Los errores de `guardar` y de `moverKeyAlLlavero` nunca traen la key (L1).
  - `respaldo()` y `restaurar()` para que la app vuelva atrás si otro paso del guardado falla (L4).
  - Excel con la key del llavero guardada para otro proveedor queda marcado con `sinKeyPorProveedor` (L5).
  - PowerShell tiene 60 segundos en vez de 20: la primera vez puede tardar más.
- Tras la comprobación puntual de Astra (2 de enero de 2027):
  - `moverKeyAlLlavero` copia el llavero antes de migrar: si después no puede quitar la key del `.env` (un `.env` de solo lectura), deja el llavero como estaba, avisa sin mostrar la key y la configuración anterior sigue funcionando (L4).
  - `escribirEnv` no deja el temporal cuando el reemplazo del archivo falla.

## 0.1.0 (1 de enero de 2027)
- Primera versión: cifras, reintentos, proveedor, `.env`, política de confirmación y bitácora, tomados de lo que ya tenían copiado Excel, PowerPoint, Word y el navegador.
- `parseEnv` acepta la marca BOM del Bloc de notas (el lector de Excel no la quitaba).
- `sincronizar.mjs` y `verificar.mjs` para copiar el core a cada app y comprobar que nadie lo edite a mano.
- Tras la revisión de Astra (1 de enero de 2027):
  - La key de Excel solo se hereda con su proveedor: si Word o PowerPoint apuntan a otra URL sin key propia, quedan sin key en lugar de mandarle la de Excel a otro proveedor. Las claves vacías del `.env` cuentan como no puestas.
  - Un `.env` que existe y no se puede leer es un error, no una configuración vacía.
  - `sinSecreto` oculta keys de cualquier largo y limpia antes de recortar; tapa también `api_key=`, `token:`, `password` y `authorization`. `errores.mjs` nuevo con `errorPublico` y `errorDiagnostico`.
  - `actualizarEnv` deja una sola línea por clave: leer después de guardar devuelve lo guardado.
  - Detener corta la espera del reintento en el acto y no hace otro intento; `intentos: 0` vuelve a hacer un solo intento.
  - Política: una acción desconocida y un clic sin efecto conocido se preguntan en cualquier modo; navegar a otro dominio se confirma; «deshacer» solo en acciones que se pueden deshacer.
  - `sincronizar.mjs` valida que el destino sea una app de Yupana, elige la modalidad por su `package.json` y arma la copia aparte antes de reemplazar. `verificar.mjs --contra` compara el inventario, el verificador y la versión con el original.
  - CI: `pipefail`, detecta pruebas saltadas en los dos formatos de Node, y copia este core a las apps (rama del cambio) y corre sus pruebas.
- Tras la segunda revisión de Astra (1 de enero de 2027):
  - La key viaja solo al origen completo (protocolo, host y puerto) de la URL con la que vino, y cada key va con la URL de su misma capa. Una URL inválida, o http fuera de la PC, no hereda nada (`urlInvalida`). Nuevo `origenProveedor`.
  - `sinSecreto`: desde 4 caracteres se reemplaza donde aparezca; de 1 a 3, cuando no está pegada a letras, números o «_», también antes de un punto o un guion.
  - `sincronizar.mjs`: si falla el segundo paso del reemplazo, `core/` vuelve a su lugar.
  - Un tiempo agotado durante la espera de un reintento sale como `TimeoutError`, no como Detener.
  - CI: verifica la copia que cada app trae en su rama antes de copiar este core.
- Tras la tercera revisión de Astra (1 de enero de 2027):
  - `validarProveedor` mantiene la key guardada solo con el mismo origen (protocolo, host y puerto), la misma regla que `cargarEntorno`.
  - `sinSecreto` quita repetidas y tapa primero las keys más largas: al rotar una key que empieza como la anterior, no queda su final a la vista.
  - Nuevo `normalizarFin`: solo los motivos conocidos de `finish_reason` van a la bitácora y la consola; cualquier otro queda como «otro».
  - `verificar.mjs --procedencia`: el commit que declara `VERSION.json` existe en yupana-core y la copia es la de ese commit. La CI lo comprueba con el historial completo.
