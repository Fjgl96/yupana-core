# AGENTS.md: guía para agentes de código (Zcode, OpenCode, Claude Code, Codex…)

Este es **yupana-core**: la base común de Yupana, la familia de asistentes de IA gratis y open source que trabajan con el modelo y la key de cada persona. Lo usan [Yupana para Excel](https://github.com/Fjgl96/glm-excel), [Word](https://github.com/Fjgl96/glm-word), [PowerPoint](https://github.com/Fjgl96/glm-ppt) y [el navegador](https://github.com/Fjgl96/glm-browser). Las reglas generales y el ciclo de mejora están en el `AGENTS.md` de glm-excel: **léelo también**.

Todo se escribe en español: mensajes, comentarios y commits. La persona usa Windows con PowerShell.

## Cómo llega a cada app
No es un paquete de npm. Cada app tiene una copia en su carpeta `core/`, hecha con `node scripts/sincronizar.mjs <carpeta-de-la-app>`. La modalidad sale del `package.json` de la app: glm-browser recibe la copia del navegador (sin lo que usa Node, y con extensión `.js`, la que toda versión de Chrome y Edge carga como módulo en una extensión). La copia se arma aparte, se verifica y solo entonces reemplaza a la anterior. La copia lleva `core/VERSION.json` con la versión, el commit y la huella de cada archivo, y `core/verificar.mjs`, que la app corre en sus pruebas para que nadie edite `core/` a mano. Eso solo atrapa errores accidentales; la procedencia se comprueba con `--contra <yupana-core>`, que compara el inventario, cada archivo, el verificador y la versión con el original. Así cada app sigue instalándose sola, sin dependencias, y un cambio del core llega a las cuatro igual.

Clona las apps en carpetas hermanas (`../glm-excel`, `../glm-word`…): las pruebas comparan las copias que todavía tienen. En GitHub, el trabajo `con-las-apps` las clona (la rama `RAMA_APPS` si existe, si no main), falla si alguna prueba se salta, copia este core a cada una y corre sus pruebas.

## Después de unir un cambio del core
1. Sube la versión en `package.json` y `CHANGELOG.md` en el mismo PR.
2. Al unir, crea la etiqueta `v<versión>` sobre el commit de `main`.
3. Vuelve a copiar el core a las cuatro apps desde ese commit (así `VERSION.json` apunta a un commit de `main`, no al de la rama) y abre un PR en cada una.

## Archivos
| Archivo | Qué hace | Dónde corre |
|---|---|---|
| `src/cifras.mjs` | Lee las cifras de un texto por valor (formato regional y escala) y compara antes y después: `numeros`, `cifras`, `faltantes`, `compararCifras`. | Node y navegador |
| `src/reintento.mjs` | `pedirConReintento`: 429, 5xx y fallos de red se reintentan con espera (Retry-After, hasta 20 s); Detener corta la espera. | Node y navegador |
| `src/proveedor.mjs` | Validar la conexión que escribe la persona, URL y cabeceras, leer la respuesta, mensajes de error en español, quitar la key de un texto, temperatura, máximo de salida y esfuerzo según el proveedor. | Node y navegador |
| `src/env.mjs` | Leer y actualizar el texto de un `.env` (BOM, comentarios, comillas), sin tocar el disco. | Node y navegador |
| `src/politica.mjs` | Política de confirmación común: niveles libre, deshacer, confirmar, siempre y bloqueado, y los modos del panel. Una acción desconocida, o un clic sin efecto conocido, se pregunta en cualquier modo. | Node y navegador |
| `src/errores.mjs` | `errorPublico` (texto para el panel: con estado HTTP, el mensaje sale del estado, nunca del cuerpo del proveedor) y `errorDiagnostico` (para la bitácora y la consola), siempre sin la key. | Node y navegador |
| `src/env-node.mjs` | Leer y escribir el `.env` en disco, y de dónde sale la key de cada app (entorno, `.env` propio, `.env` de Excel). La key de Excel solo se hereda con su proveedor; un `.env` que existe y no se puede leer es un error, no una configuración vacía. | Solo Node |
| `src/llavero-node.mjs` | La key fuera del `.env`: en la carpeta de configuración del usuario (`%APPDATA%\Yupana`, `~/.config/yupana`, o `YUPANA_CONFIG_DIR`), cifrada con DPAPI (alcance del usuario) en Windows y con permisos 600 en los demás sistemas. Se guarda con el origen de su URL y solo se entrega a ese origen. Dentro de `node --test` no hay carpeta por defecto. `cargarEntorno` la usa como la key de Excel cuando ningún `.env` trae una; `moverKeyAlLlavero` pasa la del `.env` de Excel al llavero. | Solo Node |
| `src/bitacora.mjs` | Bitácora JSONL común. Hoy es **idéntica** a la `bitacora.mjs` de glm-excel, glm-ppt y glm-word: no la cambies hasta que las tres usen la de `core/`. | Solo Node |
| `src/config-node.mjs` | Probar y guardar el proveedor, el modelo y la key (`.env` y llavero, con vuelta atrás si algo falla) y atender `/api/config` en Word y PowerPoint. | Solo Node |
| `src/panel.css`, `src/panel-config.js`, `src/panel-chat.js` | Interfaz común de los paneles de Office: diseño, formulario de conexión y conversación (el hilo, solo Word y PowerPoint). | Paneles de Office |
| `src/index.mjs` | Exporta todo lo que corre en el navegador. | Node y navegador |
| `scripts/sincronizar.mjs`, `scripts/verificar.mjs` | Copiar el core a una app y comprobar la copia. | Node |

## Reglas
1. `npm test` pasa antes de cada commit, con las apps al lado. Nunca borres ni saltes una prueba para que pase.
2. El código del core que corre en el navegador no importa módulos de Node ni usa `?.` ni `??`, porque también lo carga el navegador de Office de versiones antiguas. `tests/test-estructura.mjs` lo vigila. La regla es del código compartido: cada app decide la suya para sus propios archivos (en Excel, `src/agent.js` y `analisis.js` la siguen; la extensión pide Chrome 116 o posterior).
3. La key nunca aparece en un mensaje, un log ni un error: todo error pasa por `errorPublico` o `errorDiagnostico` (o `sinSecreto`) antes de ir al panel, la consola o la bitácora.
4. Cada pedido conserva hasta terminar el proveedor, el modelo, la key y la configuración con los que empezó, también en sus reintentos y en la limpieza de sus errores. Un cambio de configuración solo afecta a los pedidos nuevos. Vale para cada app y, en la etapa 3, para el servidor único.
5. Un cambio de comportamiento del core es un cambio en las cuatro apps. Escribe la propuesta con la plantilla de glm-excel (`docs/propuestas/`), y después de unirlo, copia el core a cada app en su propio PR con sus pruebas en verde.
6. Los campos de la bitácora solo se agregan: nunca se renombran ni se quitan.
7. Nada aquí reconoce frases de los bancos de escenarios de las apps.
8. Trabaja en una rama `agente/<tema>`, con commits pequeños en español. No hagas push a `main` sin que la persona lo apruebe.
