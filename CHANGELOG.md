# Cambios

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
