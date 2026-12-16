# AI Development Log

> Registro histórico del uso de herramientas de IA en el proyecto. **Lo más reciente va arriba**: cada entrada nueva se inserta justo debajo de esta nota y empuja las anteriores hacia abajo.
>
> Cada entrada registra el **mensaje recibido del usuario** (resumido fielmente) y la **respuesta del agente o plan propuesto**, sin incluir código. Lo mantiene el coordinador; las tareas de los trabajadores se registran cuando el coordinador las revisa.
>
> Formato de cada entrada:
>
> ```
> ## AAAA-MM-DD · <tarea> · <Agente> – <Modelo> · <rol>
> **Mensaje recibido del usuario:** …
> **Respuesta del agente / plan propuesto:** …
> **Resultado:** … (commits, issues, PRs, decisiones)
> ```

---

## 2026-12-16 · deploy-fedora, pruebas de la demo y cierre de la entrega · Claude Code – Opus 5.5 y Sonnet 5.5 (coordinador)

**Mensaje recibido del usuario:** Jorge pidió tener la app accesible en el homelab, una contingencia en otra laptop, preparar los archivos de la entrega y encargarse de las pruebas necesarias para la demo.

**Respuesta del agente / plan propuesto:**
- Desplegar en srv-fedora con Quadlet y publicar en `https://costeo.home.tessdra.com`.
- Levantar la contingencia con `docker compose`.
- Probar en el homelab, contra la API, el flujo de la demo.

**Resultado:**
- App desplegada (PR #18) y README actualizado.
- El correo de alertas no salía porque la contraseña SMTP de `alertas@` estaba vacía y luego era incorrecta; se corrigió y el servidor de correo aceptó el acceso.
- Prueba de la demo: una compra más cara activó la alerta de margen y la app envió el correo; al volver al precio normal la alerta quedó resuelta. INVENTARIO no recibe precio ni margen y no accede a empleados.

---

## 2026-12-16 · semilla-taberna + diagramas en draw.io · Claude Code – Sonnet 5.5 y Opus 5.5 (coordinador)

**Mensaje recibido del usuario:** Jorge pidió dos cosas.
- Cambiar la demo "Fonda La Tinaja" por un restaurante ficticio inspirado en la carta de un restaurante español que le gusta, con los ingredientes investigados.
- Rehacer los diagramas en draw.io en lugar de Mermaid, más legibles, con una versión simplificada para presentar y una detallada.

**Respuesta del agente / plan propuesto:**
- **Demo:** "Taberna El Olivar Demo". El nombre y la marca del restaurante real no aparecen en ningún archivo (BR-46). Tiene 13 platos de tapas con recetas típicas, 33 ingredientes con precios de mayorista y la merma del catálogo, y conserva las señales de la demo: 2 platos bajo el margen, 1 con costo incompleto y 4 alertas.
- **Diagramas:** los genera el coordinador en `.drawio` con el estilo del diagrama original y los exporta con draw.io Desktop.

**Resultado:**
- **Demo:** Sonnet ajustó la planilla de noviembre a pedido del coordinador.
  - Noviembre cierra en +$9,409.50 y diciembre, a la fecha, en +$344.73.
  - Las pruebas de la semilla corren contra PostgreSQL y el CI está en verde.
- **Diagramas:** la exportación con una imagen de Docker la bloqueó el modo automático. Jorge instaló draw.io Desktop y con eso se exportaron.
  - Se corrigieron cruces de flechas en la versión detallada.
  - Se retiraron los PNG de Mermaid.
  - La lámina 2 ahora muestra la versión simplificada.

---

## 2026-12-16 · reportes + exportacion · Claude Code – Sonnet 5.5 · trabajador de respaldo (revisó Claude Code – Opus 5.5)

**Mensaje recibido del usuario:** Jorge pidió seguir trabajando sin esperar sus aprobaciones, salvo los PR. Con `facturacion` en `dev`, el coordinador lanzó las dos últimas tareas de S4 juntas, en dos etapas por el plazo de las 5:30 PM.

**Respuesta del agente / plan propuesto:**
- Dominio puro de reportes: ingredientes consumidos = porciones × costo congelado de las ventas, costo operativo que reutiliza planilla y gastos fijos, y rentabilidad por ganancia total sin las facturas anuladas.
- Dashboard con Chart.js accesible, con tablas alternativas.
- Exportación a xlsx (ExcelJS) y pdf (PDFKit) armada desde el mismo DTO que el JSON.
- Ventas ficticias en la semilla, creadas con los servicios reales.

**Resultado:**
- Una sesión se cortó por el límite de uso y se retomó.
- Un commit de la semilla dejó el CI en rojo por el timeout y por la limpieza de IT-DB-04. El trabajador lo corrigió en minutos, antes de que se mergeara.
- El revisor no encontró bloqueantes, pero la demo mostraba −$4,991.85 de resultado: $394 de ventas contra la planilla del mes completo.
- Issue #16, atendido por el mismo modelo:
  - la semilla ahora tiene 15–20 órdenes por día con reposición de stock y conserva las alertas;
  - el mes en curso se muestra como "a la fecha", en tono neutro;
  - el dashboard se carga aparte (de 812 kB a 621 kB en el paquete inicial);
  - AC-S4-08 medido con la semilla: 45 ms;
  - una prueba confirma que un nombre como `=1+1` queda como texto en el xlsx;
  - el PDF repite los encabezados al cambiar de página.
- CI en verde. Issue cerrado y tareas 🟨.

---

## 2026-12-16 · facturacion · Claude Code – Opus 5.5 · trabajador de respaldo (revisó Claude Code – Opus 5.5)

**Mensaje recibido del usuario:** Jorge pidió seguir sin aprobaciones manuales salvo los PR. `facturacion` es la tarea de mayor riesgo, así que se asignó a Opus.

**Respuesta del agente / plan propuesto:**
- Dominio puro de órdenes (transiciones BR-21a), del plan de paso a cocina y de los totales de factura con impuesto half-up.
- `withinTransaction` en el repositorio de inventario, para que el cambio a `EN_COCINA` y la `SALIDA_PREPARACION` se confirmen o se reviertan juntos.
- API de órdenes, cocina, facturas, anulación y pérdidas, y pantallas de toma de orden, comandas y factura imprimible.

**Resultado:**
- Dos sesiones se cortaron por el límite de uso y se retomaron sin perder trabajo.
- El revisor no encontró bloqueantes: rollback completo, sin interbloqueos, congelado, anulación y permisos correctos.
- El coordinador registró las decisiones del trabajador en BR-34 y BR-36, pendientes de que Jorge las ratifique.
- Issue #15, atendido por el mismo modelo:
  - una prueba inestable entre suites de BD;
  - pruebas que fijan BR-34 y BR-36;
  - reloj inyectado y error tipado;
  - listas paginadas;
  - marca "ANULADA" al imprimir y aviso de stock bajo al pasar a cocina.
- CI en verde 3 de 3 veces, con IT-DB-08 e IT-DB-09. Issue cerrado y tarea 🟨.

---

## 2026-12-16 · alertas · Claude Code – Sonnet 5.5 · trabajador de respaldo (revisó Claude Code – Opus 5.5)

**Mensaje recibido del usuario:** antes de dormir, Jorge pidió seguir trabajando sin esperar aprobaciones manuales, salvo los PR.

**Respuesta del agente / plan propuesto:**
- Evaluador puro de alertas de margen (BR-22) y de stock (BR-23) que se activan y se resuelven solas, sin duplicados gracias al índice único parcial (BR-24), y aviso por SMTP con Nodemailer que nunca bloquea la operación (BR-25).
- La evaluación se conecta a los eventos de ingredientes, inventario, platos y configuración. Incluye un centro de alertas y un contador en la navegación, recortados por rol.

**Resultado:**
- Una sesión se cortó por el límite de uso de 5 h y se retomó donde estaba.
- Ante reglas ambiguas, el trabajador eligió la opción más conservadora: el correo solo va al administrador, lo desactivado resuelve su alerta, un costo incompleto no evalúa y un stock 0 con mínimo 0 sí alerta. Quedan anotadas para que Jorge las ratifique.
- El revisor no encontró bloqueantes. En el issue #14 (mismo modelo) se corrigió: el correo se envía en segundo plano con timeouts de 3 s y un resumen único en las evaluaciones masivas; las altas de ingredientes y platos ahora evalúan; se eliminó un N+1; y el filtro por rol se aplica también en inventario.
- 995 pruebas locales y el CI en verde, con IT-DB-09 (12 activaciones simultáneas, una sola ganadora). Issue cerrado, tarea 🟨.

---

## 2026-12-16 · rrhh + gastos-fijos · Claude Code – Sonnet 5.5 · trabajador de respaldo (revisó Claude Code – Opus 5.5)

**Mensaje recibido del usuario:** Jorge pidió seguir repartiendo el trabajo entre Sonnet y Opus; el coordinador lanzó las dos tareas de S3 en un mismo worktree.

**Respuesta del agente / plan propuesto:**
- Dominio puro de planilla (prorrateo por días activos, horas × tarifa, cargas CSS, SE y RP desde configuración) y de gastos fijos (anual ÷ 12, vigencia), con decimal exacto y "hoy" en America/Panama.
- API y pantallas de empleados, jornadas, planilla del mes y gastos fijos, con `MonthSwitcher`.

**Resultado:**
- El rebase chocó con `inventario` en los puntos de conexión; el coordinador autorizó resolverlo y renumerar las pruebas de BD (IT-DB-06/07).
- El trabajador propuso tres reglas nuevas. Jorge las aprobó y cambió una: **se aceptan horas dentro del período laboral aunque el empleado esté desactivado**, porque así se paga la última quincena.
- La revisión no encontró bloqueantes, pero sí que reactivar volvía a cobrar meses pasados. Jorge decidió rechazarlo si la salida ya pasó, documentar que editar montos recalcula el historial y prohibir horas a empleados fijos (BR-26, BR-27, BR-30, BR-45).
- Issue #12 (mismo modelo): esas reglas, `AppDeps` obligatorios, migración que endurece el monto del empleado, pruebas de febrero y bordes. CI en verde con IT-DB-06/07. Issue cerrado, tareas 🟨.

---

## 2026-12-16 · inventario · Claude Code – Sonnet 5.5 · trabajador de respaldo (revisó Claude Code – Opus 5.5)

**Mensaje recibido del usuario:** con el cupo de Go agotado, Jorge pidió repartir el trabajo entre Sonnet y Opus; el coordinador lanzó `inventario` en paralelo con la corrección de `s1-ui`.

**Respuesta del agente / plan propuesto:**
- API de stock y kardex con saldo acumulado (función de ventana), merma y ajuste con motivo, y una función transaccional reutilizable para que facturación registre salidas por preparación.
- Stock nunca negativo (BR-21b) también con solicitudes simultáneas: bloqueo de filas en orden de id antes de leer el stock, todo o nada. Pantalla de inventario con detalle y diálogo "¿qué pasó?".

**Resultado:**
- El rebase chocó solo en `TESTS.md`; el coordinador autorizó resolverlo conservando ambos lados.
- El revisor no encontró bloqueantes. Issue #11 (mismo modelo): redondeo a 3 decimales antes de comparar (dos salidas de −0.0005 podían dejar el stock en −0.001), validación de la función reutilizable, listener de alertas protegido tras el commit, recargas sin perder datos y `FOR NO KEY UPDATE`. Prueba de carrera real en PostgreSQL (IT-DB-05, 6 casos) y CI en verde. Issue cerrado, tarea 🟨.

---

## 2026-12-16 · s1-ui · Claude Code – Opus 5.5 · trabajador de respaldo (revisó Claude Code – Opus 5.5)

**Mensaje recibido del usuario:** Jorge pidió repartir el trabajo entre Sonnet y Opus mientras el cupo de Go está agotado.

**Respuesta del agente / plan propuesto:**
- `s1-ui` es la pantalla central de la demo, así que se asignó a Opus: ingredientes, compras con vista previa del costo, platos ordenados por margen, detalle tipo "cuenta" y editor de receta con costo estimado en vivo (decimal.js, sin aritmética de punto flotante). Revisión visual con Playwright en 1280 y 375 px.

**Resultado:**
- El revisor confirmó el contrato con la API, BR-02 y AC-AUTH-04 (nada de precio ni margen en el DOM de INVENTARIO), sin bloqueantes.
- Issue #10 (mismo modelo): foco inicial y retorno en `Dialog`, aviso de errores de recarga con datos en pantalla, errores 400 de campos no visibles, contraste medido en filas resaltadas (de 4.3:1 a más de 7.7:1), lista de platos sin truncar y pruebas de diálogo, recursos, errores y combobox; de paso corrigió un bug real en `fieldErrors`. 576 pruebas locales y CI en verde. Issue cerrado, tarea 🟨.

---

## 2026-12-16 · semilla-demo · Claude Code – Sonnet 5.5 · trabajador de respaldo (revisó Claude Code – Opus 5.5)

**Mensaje recibido del usuario:** Jorge mergeó el PR #8 (v0.1.0) y, con el cupo semanal de OpenCode Go agotado, pidió repartir el trabajo entre Sonnet y Opus.

**Respuesta del agente / plan propuesto:**
- `semilla-demo` (Sonnet) y `s1-ui` (Opus) en paralelo. La semilla debía cerrar el hueco detectado al preparar el PR: la imagen no creaba el primer ADMIN.

**Resultado:**
- "Fonda La Tinaja Demo": 24 ingredientes, 46 compras registradas por el servicio (BR-05, BR-20), 13 platos (2 bajo el margen y 1 INCOMPLETO), empleados, jornadas y gastos fijos; idempotente. La imagen compila un `bootstrap` con esbuild que crea los usuarios y siembra la demo con `SEED_DEMO=true`; el CI inicia sesión con los tres roles.
- Issue #9: contraseñas de ejemplo rechazadas en producción y, si faltan, generadas al azar y mostradas una vez en el log; semilla reanudable tras un fallo a medias. De paso se corrigió el volumen de PostgreSQL 18 en `compose.yaml`, que impedía arrancar la contingencia local. Issue cerrado, tarea 🟨.

---

## 2026-12-16 · platos-api · OpenCode – GLM 5.4 → Claude Code – Sonnet 5.5 · trabajadores (revisó Claude Code – Opus 5.5)

**Mensaje recibido del usuario:** Jorge decidió que una compra de un ingrediente desactivado se rechaza con `409` (BR-45, AC-S1-11) y pidió lanzar `platos-api`.

**Respuesta del agente / plan propuesto:**
- El coordinador escribió la regla en BUSINESS_RULES, ACCEPTANCE_CRITERIA, API y CHANGELOG, y la incluyó como primer paso de `platos-api` porque toca el mismo módulo.
- GLM 5.4 hizo el 409, los esquemas y el costo con margen del dominio y se quedó sin el **cupo semanal** de OpenCode Go a mitad. Según AGENTS.md, el coordinador pasó la tarea al trabajador de respaldo de Claude (Sonnet 5.5) en el mismo worktree, que conservó esos commits y terminó el resto.

**Resultado:**
- Platos y recetas con costo derivado (BR-14), INCOMPLETO (BR-08), margen y precio sugerido (BR-17, BR-19), lista ordenada por margen sin filtrar el margen a INVENTARIO (AC-AUTH-04), receta en transacción, `affectedDishes` en compras y mermas (BR-15) y detalle < 300 ms (O1). IT-DB-03 corre contra Postgres en CI.
- El revisor no encontró bloqueantes. Issue #7 (mismo modelo): prueba fuerte del orden para INVENTARIO, suscriptores de eventos aislados con `allSettled` y revalidación de ingredientes inactivos con `FOR SHARE` dentro de la transacción. 476 pruebas locales, lint sin avisos y CI en verde. Issue cerrado, tarea 🟨.

---

## 2026-12-15 · ingredientes-api · OpenCode – GLM 5.3 · trabajador (revisó Claude Code – Opus 5.5)

**Mensaje recibido del usuario:** Jorge pidió lanzar `ingredientes-api` al terminar la revisión de `diseno-base`.

**Respuesta del agente / plan propuesto:**
- CRUD de ingredientes, catálogo `/waste-references`, compras con historial y movimiento ENTRADA en la misma transacción, autorización por la matriz BR-42 y pruebas de integración con repositorios en memoria. Alertas y recálculo de platos fuera de alcance, con un punto de extensión (`IngredientEvents`).

**Resultado:**
- El revisor no encontró bloqueantes, pero sí tres entradas que pasaban Zod y reventaban en PostgreSQL con 500 (merma con más de 2 decimales, costo unitario con más de 6 o redondeado a 0, cantidades que desbordan `numeric(12,3)`), invisibles para el repositorio en memoria. Se confirmó que los 4 decimales del costo unitario en las respuestas son de presentación (BR-02).
- Issue #6: el mismo modelo lo corrigió en 8 commits y agregó IT-DB-02, una prueba del repositorio Prisma que corre contra el Postgres 18 del CI (6 pruebas ejecutadas, se omite en local sin BD). 409 pruebas locales, lint sin avisos y CI en verde. Issue cerrado, tarea 🟨.
- Queda para Jorge decidir si se aceptan compras de ingredientes desactivados (hoy se permiten).

---

## 2026-12-15 · diseno-base · OpenCode – Qwen 3.7 Plus · trabajador (revisó Claude Code – Opus 5.5)

**Mensaje recibido del usuario:** Jorge pidió lanzar `diseno-base` junto con `contenedor` y, al terminar la revisión, seguir con `ingredientes-api`.

**Respuesta del agente / plan propuesto:**
- Tokens CSS (oklch, modo claro y oscuro), layout responsivo con barra lateral y navegación inferior, navegación filtrada con la matriz BR-42 de `shared`, login contra la API, componentes base y páginas vacías por módulo, con las skills `impeccable`, `unslop` y `modern-web-guidance`.

**Resultado:**
- Primera entrega en un solo commit grande. El revisor confirmó el contrato con la API y la estética, pero encontró contraste por debajo de WCAG AA en las alertas (2.62:1) y en los bordes (2.0:1), rutas sin guarda por rol, logout con recarga completa, un enlace muerto, 5 avisos de lint y la navegación móvil recortada a 5 módulos.
- Issue #5: el mismo modelo lo corrigió en 9 commits (`--color-warn-text`, bordes ≥ 3:1, `RequireModule`, `onUnauthorized`, hoja "Más" en móvil, pruebas). Lint sin avisos, 329 pruebas (55 de la web) y CI en verde. Issue cerrado, tarea 🟨. Con esto S0 queda completa.

---

## 2026-12-15 · contenedor · OpenCode – MiniMax M3 · trabajador (revisó Claude Code – Opus 5.5)

**Mensaje recibido del usuario:** Jorge pidió lanzar `contenedor` y `diseno-base`; cuando el sistema detuvo las shells por falta de memoria, pidió relanzarlos de uno en uno.

**Respuesta del agente / plan propuesto:**
- Imagen única (Express sirve el build de la web), `compose.yaml` de contingencia con Postgres 18 y Mailpit, `TRUST_PROXY` para el límite de login detrás de NPM, y un job de CI que construye la imagen porque en la PC no había daemon de Docker.
- No hizo falta relanzar: los trabajadores corren dentro del servicio `opencode serve`, así que siguieron y terminaron aunque se cortaron las shells que los lanzaron.

**Resultado:**
- Primera entrega: el job de la imagen falló (faltaba `tsconfig.base.json` en la etapa de build y OpenSSL para Prisma). El revisor encontró además una bandera `ALLOW_EXAMPLE_JWT_SECRET` que reabría el agujero cerrado en #3 y un job de CI que no llegaba a Postgres.
- Issue #4: el mismo modelo quitó la bandera, exigió los secretos en el compose, publicó los puertos solo en 127.0.0.1, arregló el job (arranca, migra, responde `/health`, carga argon2, usuario no root), 404 para archivos inexistentes y endureció `TRUST_PROXY`. CI en verde y 290 pruebas locales. Issue cerrado, tarea 🟨.

---

## 2026-12-15 · matriz-platos (BR-42 y BR-45) · OpenCode – DeepSeek V4.1 Flash (gratis) · trabajador (revisó Claude Code – Opus 5.5)

**Mensaje recibido del usuario:** Jorge aprobó dividir la fila de platos de la matriz BR-42 y escribir en BR-45 que un ADMIN no puede desactivarse a sí mismo; pidió lanzar `contenedor` y `diseno-base`.

**Respuesta del agente / plan propuesto:**
- El coordinador actualizó BUSINESS_RULES (BR-42 con las filas "Costo de platos" y "Precio de venta, margen y ganancia bruta"; BR-45 con la regla del ADMIN), TESTS y CHANGELOG.
- El cambio en el código es pequeño y mecánico (dificultad B): se asignó a un modelo gratis en paralelo con `contenedor` (MiniMax M3) y `diseno-base` (Qwen 3.7 Plus).

**Resultado:**
- `dish_pricing` se dividió en `dish_cost` (INVENTARIO lee) y `sale_pricing` (INVENTARIO sin acceso); `canSeeSalePricing` usa `sale_pricing`. Pruebas nuevas para los dos módulos y para `redactSalePricing` con RRHH.
- Revisión directa del coordinador (diff de 4 archivos): sin hallazgos. 245 pruebas en verde local y en CI. Tarea 🟨.

---

## 2026-12-15 · auth-roles · Claude Code – Sonnet 5.5 · trabajador de respaldo (revisó Claude Code – Opus 5.5)

**Mensaje recibido del usuario:** Jorge pidió lanzar `ci` y `auth-roles` en paralelo.

**Respuesta del agente / plan propuesto:**
- `auth-roles` es de dificultad alta y el cupo de Go estaba agotado, así que se asignó al trabajador de respaldo de Claude (Sonnet 5.5).
- Como no hay Postgres local, los repositorios se inyectan: las pruebas usan repositorios en memoria con argon2 y JWT reales, y el CI corre contra Postgres 18.

**Resultado:**
- La entrega incluye login JWT, argon2id, middleware de rol, usuarios (sin borrado, BR-45), settings validados (BR-18, BR-29, BR-34) y la matriz BR-42 en `shared` con una prueba parametrizada.
- El subagente `revisor` no encontró bloqueantes. Sí encontró 4 problemas de seguridad importantes:
  - `JWT_SECRET` corto;
  - `exp`/`sub` no obligatorios;
  - login sin límite de intentos;
  - el hash podía quedar en los logs.
- Se abrió el issue #3 y el mismo modelo lo corrigió en 8 commits. Ahora hay 241 pruebas en verde local y en CI, y el issue se cerró.
- Quedan dos decisiones para Jorge: dividir `dish_pricing` en la matriz (contradicción BR-42 / AC-AUTH-04) y escribir la regla de que un ADMIN no se desactiva a sí mismo.
- `TRUST_PROXY` quedó anotado para el despliegue.
- Tarea 🟨.

---

## 2026-12-15 · ci · OpenCode – DeepSeek V4.1 Flash (gratis) · trabajador (revisó Claude Code – Opus 5.5)

**Mensaje recibido del usuario:** Jorge pidió lanzar `ci` y `auth-roles` en paralelo.

**Respuesta del agente / plan propuesto:** `ci` es de dificultad baja, así que se asignó a un modelo gratis. Su encargo fue un workflow de GitHub Actions con un servicio Postgres 18 y estos pasos: lint, typecheck, `prisma migrate deploy`, pruebas, cobertura y build. Al modelo gratis no se le pasaron secretos, solo credenciales ficticias que existen únicamente dentro del runner.

**Resultado:**
- Un commit firmado.
- La primera corrida en GitHub pasó en verde en 1 min. Con eso, la migración inicial de `esquema-bd` quedó aplicada por primera vez en un PostgreSQL 18 real.
- La insignia de CI se agregó al README.
- Tarea 🟨.

---

## 2026-12-15 · motor-costos y esquema-bd · OpenCode (Kimi K3.1 Pro, GLM 5.4) y Claude Code (Sonnet 5.5) · trabajadores (revisó Claude Code – Opus 5.5)

**Mensaje recibido del usuario:** Jorge pidió lanzar `esquema-bd` en paralelo con `motor-costos`. Durante la revisión aprobó dos reglas: BR-05 (precio de compra mayor que 0) y BR-18 (margen mínimo menor que 100 %). También activó los modelos alojados en China.

**Respuesta del agente / plan propuesto:**
- `motor-costos` se asignó a `kimi-k3.1-pro`. `esquema-bd` se asignó primero a `deepseek-v4-pro`, que estaba bloqueado por región, y después a `glm-5.4`.
- No hay Postgres local, así que la migración se genera sin base de datos con `prisma migrate diff`.
- Cuando se agotó el cupo de 5 h de Go, `esquema-bd` pasó al trabajador de respaldo de Claude (Sonnet 5.5), según AGENTS.md.

**Resultado:**
- **motor-costos:**
  - Fórmulas BR-04 a BR-21 con decimal exacto, catálogo de merma y 100 % de cobertura.
  - El issue #2 (validar la merma explícita, errores tipados y Decimal aislado) lo resolvió el mismo modelo y se cerró.
  - Queda 🟨.
- **esquema-bd:**
  - 15 tablas, 14 enums y una migración con restricciones CHECK comentadas por regla, vistas e índices.
  - Sonnet revisó lo que hizo glm-5.4, arregló la prueba que fallaba y añadió BR-05 y BR-18.
  - El coordinador detectó que los costos congelados a 2 decimales violaban BR-02. Ahora se guardan como `numeric(14,6)`.
  - 123 pruebas en verde. Queda 🟨.
  - Falta aplicar la migración en un Postgres real, que llegará con `ci` o `contenedor`.

---

## 2026-12-15 · br-05-br-18 · Claude Code – Opus 5.5 · coordinador

**Mensaje recibido del usuario:** Jorge aprobó que el margen mínimo esté entre 0 y menos de 100 % y que el precio de una compra sea mayor que 0. Además activó en OpenCode los modelos alojados en China.

**Respuesta del agente / plan propuesto:** La revisión de `motor-costos` dejó dos dudas de reglas. La primera era que con un margen mínimo de 100 % o más el precio sugerido no tiene solución. La segunda, que una compra a $0 aparentaba un costo completo. Se propuso acotar BR-18 y BR-05 y registrar lo recibido gratis como ajuste de inventario.

**Resultado:** BR-05 y BR-18 actualizadas y AC-S1-02 ampliado con los casos `400`. En AGENTS.md, `deepseek-v4-pro` vuelve a estar disponible.

---

## 2026-12-15 · scaffold · OpenCode – GLM 5.3 · trabajador (revisó Claude Code – Opus 5.5)

**Mensaje recibido del usuario:** "Iniciemos con el scaffold". Más tarde preguntó cómo dar context7 a OpenCode sin abrirlo a mano.

**Respuesta del agente / plan propuesto:**
- El coordinador creó el worktree `wt/scaffold` y lanzó a OpenCode con `glm-5.3` (dificultad M).
- Alcance: monorepo pnpm, TS estricto, Biome, Vitest, Express 5 con `/health`, entorno validado con Zod y Prisma 7 sin modelos.
- Problemas de herramientas resueltos en el camino:
  - `opencode run` en segundo plano necesita stdin cerrado;
  - el agente `trabajador` no podía editar archivos en modo no interactivo; se le dio un permiso base y las prohibiciones siguen encima;
  - context7 se agregó como MCP remoto en `opencode.jsonc`.

**Resultado:**
- 6 commits firmados en `dev`.
- El subagente `revisor` y las pruebas del coordinador encontraron 3 problemas importantes:
  - el bundle dejaba `@costeo/shared` sin compilar;
  - un JSON mal formado respondía 500;
  - faltaba `prisma generate` antes de `dev` y de las pruebas.
- También hubo 4 hallazgos menores.
- Se abrió el issue #1 y el mismo modelo lo corrigió en 5 commits `refs #1`.
- El coordinador lo verificó: 20 pruebas, build y arranque real.
- Issue cerrado; tarea 🟨.

---

## 2026-12-15 · br-21b · Claude Code – Opus 5.5 · coordinador

**Mensaje recibido del usuario:** BR-21b: el stock nunca puede ser negativo; de un ingrediente se tiene o no se tiene. Por eso importan las notificaciones de stock bajo; quedarse corto es un tema de planificación que no nos compete por ahora. Las pérdidas se mantienen aparte.

**Respuesta del agente / plan propuesto:** Rechazar con `422 BR-21b` cualquier paso a cocina, merma o ajuste que deje un stock negativo, sin cambios parciales y con bloqueo de filas para solicitudes simultáneas. Quitar la alerta `STOCK_NEGATIVO` y dejar las pérdidas fuera del costo operativo.

**Resultado:** BR-21b ✅ y todas las reglas de negocio decididas, salvo la merma real de cada cocina, que se afina con la prueba de rendimiento. Ajustados DATABASE, API, ACCEPTANCE_CRITERIA (AC-S2-08), TESTS, DESIGN y CHANGELOG.

---

## 2026-12-15 · reglas-pendientes · Claude Code – Opus 5.5 · coordinador

**Mensaje recibido del usuario:**
Jorge decidió las reglas que estaban como propuesta:
- **BR-19** (precio sugerido) se queda.
- **BR-28:** sí se prorratea.
- **BR-29:** sí hay cargas patronales: CSS 13.25 %, seguro educativo 1.50 % y riesgo profesional 2.10 %, como valores de referencia del rubro.
- **BR-32** se queda igual.
- **BR-34:** el impuesto es configurable; la comida está exenta salvo que el establecimiento venda bebidas alcohólicas, y entonces aplica el 7 %.
- **BR-39:** de acuerdo, ranking por ganancia total.
- **BR-21:** explicó los tres puntos donde puede estar la comida:
  - *toma de la orden*: los ingredientes pueden volver al inventario si no se prepararon;
  - *en preparación o al salir de cocina*: ya son una salida, se cobren o no, porque legalmente no se pueden revender;
  - *al facturar*: es lo más fácil, pero oculta el *dine and dash* y los platos no consumidos.
  Pidió replicar ese punto óptimo para registrar la salida.

**Respuesta del agente / plan propuesto:**
- Modelar la orden (comanda) con un ciclo por línea: TOMADA → EN_COCINA → FACTURADA, con salidas a CANCELADA (solo desde TOMADA, sin movimiento) y PERDIDA (solo desde EN_COCINA, con motivo, sin devolver inventario).
- El inventario sale y el precio y el costo se congelan **al pasar a "En cocina"**, que es el punto sin retorno. Facturar no mueve inventario.
- Anular una factura deja sus líneas como pérdida.
- Las pérdidas se reportan aparte, sin entrar al costo operativo, para respetar BR-32 tal como está.

**Resultado:**
- BR-19, BR-21, BR-21a (nueva), BR-28, BR-29, BR-32, BR-34, BR-35, BR-36, BR-37, BR-38b (nueva) y BR-39 actualizadas; incertidumbres 7 y 8 cerradas. Solo queda pendiente BR-21b (stock negativo).
- DATABASE (orders, order_lines, enums, settings de impuesto y cargas, semilla), API (`/orders`, factura desde la orden, `/reports/losses`, ejemplos con exento y cargas), ACCEPTANCE_CRITERIA (AC-S3-02, AC-S4-01 a 05, 09 y 10), TESTS (UT-ORD-01/02, IT-S4-01/02), PRD (RF-29 a RF-31b), ARCHITECTURE (flujo y ADR 7), DESIGN (vista de cocina) y TASKS (`facturacion`).

---

## 2026-12-15 · br-33 · Claude Code – Opus 5.5 · coordinador

**Mensaje recibido del usuario:** Por simplicidad, BR-33 queda como que no se reparten los costos indirectos.

**Respuesta del agente / plan propuesto:** Marcar BR-33 como decidida, aclarar que el costo y el margen del plato solo incluyen ingredientes y cerrar la incertidumbre #4.

**Resultado:** BR-33 ✅ en BUSINESS_RULES, incertidumbre #4 cerrada, PRD (fuera de alcance) y CHANGELOG actualizados.

---

## 2026-12-15 · merma-referencia · Claude Code – Opus 5.5 · coordinador

**Mensaje recibido del usuario:**
Jorge contó que alguien con estudios de costeo en gastronomía le recomendó investigar las "tablas de merma en gastronomía" para tener porcentajes aproximados por ingrediente. Pidió mantener la merma configurable, pero con valores por defecto, para que cada cocina tenga un valor inicial y lo cambie si lo necesita. Pidió ajustar las reglas de negocio y corregir todas las menciones.

**Respuesta del agente / plan propuesto:**
- Se investigaron tablas de rendimiento. Los porcentajes de verduras se extrajeron de las tablas oficiales de USDA (Food Buying Guide): el PDF se convirtió a texto y se leyó la columna "1 lb AP = x lb ready-to-cook". Se usaron también datos de US Foods. Donde no hubo una fuente directa en crudo (carnes, camarón, ajo, ñame, pescado), los valores van marcados como estimación. Las tablas de carne de USDA solo dan rendimientos ya cocidos, así que no se usaron como merma en crudo.
- Se aclara que la merma es solo de limpieza en crudo y no incluye la pérdida por cocción, para que la receta use peso neto en crudo.
- Diseño: un catálogo de referencia copia su valor al ingrediente; la merma tiene un origen visible (REFERENCIA / PERSONALIZADA / SIN_DEFINIR); cambiar el catálogo no altera los ingredientes existentes.

**Resultado:**
- Nuevo `docs/MERMA.md` con unos 30 valores, su origen y sus fuentes.
- BR-09 aclarada, BR-11 reescrita, BR-11b nueva y la incertidumbre #2 cerrada.
- Ajustados DATABASE (`waste_origin`, `waste_reference_key`), API (`GET /waste-references`, ejemplos), PRD (RF-05, RF-08, RF-08b), ACCEPTANCE_CRITERIA (AC-S1-04), TESTS (UT-COST-08), DESIGN, OUTCOME, TASKS, AGENTS y README.

---

## 2026-12-15 · actualizar-infra · Claude Code – Opus 5.5 · coordinador

**Mensaje recibido del usuario:**
Jorge pidió un primer cambio solo de documentación. Stalwart sigue siendo el servidor de correo, pero en la configuración se vio que solo ofrece el servidor y no una forma de abrir los buzones, así que instaló el webmail SnappyMail. Los cambios del homelab que afectan la infraestructura decidida los dejó listados en `docs/ACTUALIZAR-INFRA.md`.

**Respuesta del agente / plan propuesto:**
Aplicar la lista en un solo commit, sin tocar reglas de negocio:
- dominio `*.home.arpa` → `*.home.tessdra.com` con HTTPS y certificado comodín;
- Stalwart pasa de "planificado" a instalado, en la red `apps`, SMTP 465 con TLS implícito (no 587);
- webmail SnappyMail para la demo;
- variable configurable `SMTP_TLS_INSECURE` en lugar de desactivar TLS en el código;
- Mailpit solo para la contingencia local.
El diagrama original no se toca.

**Resultado:**
- Actualizados ARCHITECTURE (diagramas, integraciones, variables, despliegue con el `.env` de producción), API, BUSINESS_RULES (BR-25, sin cambiar la regla), ACCEPTANCE_CRITERIA (AC-INF-03 y nuevo AC-INF-06), PRD (RNF-08), TASKS (`deploy-fedora`, `contenedor`, `scaffold`), TESTS (MV-INF-02), README y CHANGELOG.
- `docs/ACTUALIZAR-INFRA.md` marcado como hecho.

---

## 2026-12-08 · concepcion · Claude Code – Opus 5.5 · coordinador

**Mensaje recibido del usuario:**
Jorge compartió la guía del proyecto final (PDF del curso), el `OUTCOME.md` y el diagrama de arquitectura de alto nivel. Pidió:

1. que el sistema viva en uno de sus servidores del homelab, consultando la página *Homelab* de Notion por MCP (sugirió srv-fedora), pero que sea dockerizable/podman como contingencia para levantarlo en la PC de la presentación;
2. la presentación mostrará Specs, AI Development Log, dos diagramas de arquitectura (la app y la app con el homelab) y README;
3. como primera tarea, la concepción: auditar OUTCOME.md (debe describir el "feel" y la experiencia) y crear ARCHITECTURE, DATABASE, BUSINESS_RULES, API, AI_LOG (lo más reciente arriba, sin código), DESIGN, AGENTS (principal) y CLAUDE (lo referencia), TASKS, PRD, ACCEPTANCE_CRITERIA y TESTS;
4. skills solo de este proyecto: unslop, impeccable, modern-web-guidance, más sus skills de multiagente `tarea` y `worktree`, ordenando `.agents`/`.claude` de forma compatible con OpenCode;
5. flujo multiagente: ramas `main` y `dev`; trabajadores en worktrees hacen push a `dev`; el coordinador (Claude Opus 5.5) revisa, abre issues con feedback y abre el PR a `main`, que aprueba Jorge; el coordinador elige el modelo del trabajador según la dificultad, priorizando OpenCode Go, los modelos gratis para tareas simples y Claude Sonnet/Opus como respaldo; un issue lo atiende el mismo modelo que hizo la tarea;
6. un hook que exija la firma `Co-Authored-By` en los commits de agentes.

**Respuesta del agente / plan propuesto:**

- *Investigación:* se leyeron la guía, el diagrama y la página Homelab y el roadmap de Fedora en Notion; los skills, el hook y la configuración de OpenCode del proyecto tessdra-web; la documentación de OpenCode (skills, reglas, agentes, plan Go); y la lista real de modelos con `opencode models`.
- *Recomendación de servidor:* **srv-fedora**, porque es el servidor de cargas pesadas y desarrollo y ya tiene PostgreSQL 18 en la red `apps` con backups, Quadlets y Tailscale. Debian se reserva para lo crítico de la casa. Como Fedora va por Wi-Fi y fuera del circuito solar, se justifica el `compose.yaml` de contingencia.
- *Preguntas resueltas con Jorge:*
  - ramas locales `wt/<tarea>` en los worktrees con `git push origin HEAD:dev` (en el remoto solo `main` y `dev`);
  - el hook exige la firma solo a los agentes (los commits humanos pasan sin firma, así se distinguen);
  - repo privado en GitHub;
  - Stalwart estará en Fedora (aún no instalado): se agrega a la tabla de puertos y se usa Mailpit en contingencia.
- *Carpetas:* una sola copia de los skills en `.claude/skills` (Claude Code solo lee ahí y OpenCode también la lee); `.opencode/agents` y `opencode.jsonc` para OpenCode; `.claude/agents` y `.claude/settings.json` para Claude; sin `.agents/` para evitar copias duplicadas.
- *Elección de modelo:* tabla por dificultad con los modelos de OpenCode Go con límite primero, los gratis para tareas bajas y Claude como respaldo.
- *Documentación:* OUTCOME reorientado a experiencia; reglas de negocio numeradas (BR-xx) con las propuestas marcadas para validar; criterios AC-xx y pruebas trazables.

**Resultado:**

- Repo privado creado en GitHub (`JorgDll/costeo-restaurante`) con `main` y `dev`, etiquetas del flujo (`feedback`, `conflicto`, `agente:*`, `modelo:*`, `S0`–`S4`) y plantillas. Sin colaboradores por ahora: Jorge lo hará público para la entrega.
- Página *Homelab* de Notion: filas nuevas en los puertos de srv-fedora para la app (3006, `costeo.home.arpa`) y Stalwart (25/587/993, panel 3007).
- Verificado que OpenCode carga los skills de `.claude/skills`, el agente `trabajador` y AGENTS.md, y que Claude Code detecta los skills del proyecto.
- Hook `commit-msg` probado (rechaza el commit de agente sin firma, acepta el humano).
- Skills instaladas con el CLI `skills` (impeccable, unslop, modern-web-guidance) y `tarea`/`worktree` reescritas para este flujo.
- 12 documentos de specs más README, AGENTS y CLAUDE. Backlog de 22 tareas en TASKS.md.
- Decisiones pendientes para Jorge: reglas 🟠 de BUSINESS_RULES (ITBMS 7 %, cargas patronales, consumo por venta, stock negativo, criterio de ranking) y el valor real de la merma.
