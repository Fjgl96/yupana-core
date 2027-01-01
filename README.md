# yupana-core

**La base común de [Yupana](https://fjgl96.github.io/yupana/)**, la familia de asistentes de IA gratis y open source que trabajan con tu propio modelo: [Excel](https://github.com/Fjgl96/glm-excel), [Word](https://github.com/Fjgl96/glm-word), [PowerPoint](https://github.com/Fjgl96/glm-ppt) y [el navegador](https://github.com/Fjgl96/glm-browser).

Antes, cada app tenía su propia copia de la conexión al modelo, los reintentos y la revisión de cifras. Aquí están una sola vez, con sus pruebas, y cada app las copia en su carpeta `core/`. Una mejora hecha aquí llega a las cuatro.

## Qué trae
- **Cifras:** lee los números de un texto por valor («1,2 millones» = «1.200.000», pero «2,500» no es «25») y avisa si al reescribir o resumir se perdió o apareció una cifra.
- **Reintentos:** si el proveedor limita las llamadas (429) o falla (5xx), espera lo que pide y vuelve a intentar.
- **Proveedor:** valida la URL, el modelo y la key, arma las cabeceras, lee la respuesta y explica los errores en español sin mostrar la key.
- **Configuración:** lee y escribe el `.env`, y hace que Word y PowerPoint usen la key de Excel sin copiarla.
- **Política de confirmación:** la misma regla en las cuatro apps para lo que se hace solo, lo que tiene Deshacer, lo que se pregunta antes y lo que no se hace nunca.
- **Bitácora:** los logs en el mismo formato en todas las apps.

## Para desarrollar
```powershell
npm test                                  # pruebas; con las apps en carpetas hermanas compara también sus copias
node scripts/sincronizar.mjs ..\glm-word  # copia el core a una app (el navegador con --navegador)
```

La guía para agentes de código está en [AGENTS.md](AGENTS.md).

## Licencia
MIT.
