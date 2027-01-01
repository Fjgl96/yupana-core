# AGENTS.md: guía para agentes de código (Zcode, OpenCode, Claude Code, Codex…)

Este es **yupana-core**: la base común de Yupana, la familia de asistentes de IA gratis y open source que trabajan con el modelo y la key de cada persona. Lo usan [Yupana para Excel](https://github.com/Fjgl96/glm-excel), [Word](https://github.com/Fjgl96/glm-word), [PowerPoint](https://github.com/Fjgl96/glm-ppt) y [el navegador](https://github.com/Fjgl96/glm-browser). Las reglas generales y el ciclo de mejora están en el `AGENTS.md` de glm-excel: **léelo también**.

Todo se escribe en español: mensajes, comentarios y commits. La persona usa Windows con PowerShell.

## Cómo llega a cada app
No es un paquete de npm. Cada app tiene una copia en su carpeta `core/`, hecha con `node scripts/sincronizar.mjs <carpeta-de-la-app>` (el navegador con `--navegador`, que deja fuera lo que usa Node y copia los archivos con extensión `.js`, la que toda versión de Chrome y Edge carga como módulo en una extensión). La copia lleva `core/VERSION.json` con la versión, el commit y la huella de cada archivo, y `core/verificar.mjs`, que la app corre en sus pruebas para que nadie edite `core/` a mano. Así cada app sigue instalándose sola, sin dependencias, y un cambio del core llega a las cuatro igual.

Clona las apps en carpetas hermanas (`../glm-excel`, `../glm-word`…): las pruebas comparan las copias que todavía tienen. En GitHub, el trabajo `con-las-apps` las clona y falla si alguna prueba se salta.

## Archivos
| Archivo | Qué hace | Dónde corre |
|---|---|---|
| `src/cifras.mjs` | Lee las cifras de un texto por valor (formato regional y escala) y compara antes y después: `numeros`, `cifras`, `faltantes`, `compararCifras`. | Node y navegador |
| `src/reintento.mjs` | `pedirConReintento`: 429, 5xx y fallos de red se reintentan con espera (Retry-After, hasta 20 s); Detener corta la espera. | Node y navegador |
| `src/proveedor.mjs` | Validar la conexión que escribe la persona, URL y cabeceras, leer la respuesta, mensajes de error en español, quitar la key de un texto, temperatura, máximo de salida y esfuerzo según el proveedor. | Node y navegador |
| `src/env.mjs` | Leer y actualizar el texto de un `.env` (BOM, comentarios, comillas), sin tocar el disco. | Node y navegador |
| `src/politica.mjs` | Política de confirmación común: niveles libre, deshacer, confirmar, siempre y bloqueado, y los modos del panel. | Node y navegador |
| `src/env-node.mjs` | Leer y escribir el `.env` en disco, y de dónde sale la key de cada app (entorno, `.env` propio, `.env` de Excel). | Solo Node |
| `src/bitacora.mjs` | Bitácora JSONL común. Hoy es **idéntica** a la `bitacora.mjs` de glm-excel, glm-ppt y glm-word: no la cambies hasta que las tres usen la de `core/`. | Solo Node |
| `src/index.mjs` | Exporta todo lo que corre en el navegador. | Node y navegador |
| `scripts/sincronizar.mjs`, `scripts/verificar.mjs` | Copiar el core a una app y comprobar la copia. | Node |

## Reglas
1. `npm test` pasa antes de cada commit, con las apps al lado. Nunca borres ni saltes una prueba para que pase.
2. Lo que corre en el navegador no importa módulos de Node ni usa `?.` ni `??` (Excel corre en el navegador de Office). `tests/test-estructura.mjs` lo vigila.
3. La key nunca aparece en un mensaje, un log ni un error: usa `sinSecreto` antes de mostrar texto del proveedor.
4. Un cambio de comportamiento del core es un cambio en las cuatro apps. Escribe la propuesta con la plantilla de glm-excel (`docs/propuestas/`), y después de unirlo, copia el core a cada app en su propio PR con sus pruebas en verde.
5. Los campos de la bitácora solo se agregan: nunca se renombran ni se quitan.
6. Nada aquí reconoce frases de los bancos de escenarios de las apps.
7. Trabaja en una rama `agente/<tema>`, con commits pequeños en español. No hagas push a `main` sin que la persona lo apruebe.
