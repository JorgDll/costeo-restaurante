# Tareas

> Tablero del proyecto. **Solo lo edita el coordinador** (commits propios en `dev`). Protocolo en la skill `tarea` y en [AGENTS.md](../AGENTS.md#trabajo-multiagente).
>
> Estados: 🟡 libre · 🔵 en curso · 🟨 en revisión · 🔁 con feedback (issue abierto) · ✅ en main · ⛔ bloqueada
>
> Dificultad → modelo sugerido (ver [AGENTS.md §Elección de modelo](../AGENTS.md#elección-de-modelo-para-trabajadores)): **B** baja (gratis) · **M** media (Go de volumen) · **A** alta (Go de gama alta) · **C** crítica (Claude).

**Fecha límite:** entrega en Teams el 16 dic 2026 a las 5:30 PM · presentación ese día a las 6:30 PM.

## En curso / recientes

| Tarea (rama `wt/…`) | Entrega | Dif. | Estado | Agente / modelo | Issue | Notas |
|---------------------|---------|:----:|:------:|-----------------|-------|-------|
| `concepcion` | — | A | ✅ | Claude Code · Opus 5.5 (coordinador) | — | Repo, specs, agentes, skills, hook. En main con el PR #8 |
| `scaffold` | S0 | M | ✅ | OpenCode · `opencode-go/glm-5.3` | [#1](https://github.com/JorgDll/costeo-restaurante/issues/1) (cerrado) | Monorepo pnpm, TS estricto, Biome, Vitest, Prisma 7, Express 5 + `/health`, env validado. Pasa a ✅ con el PR a main |
| `motor-costos` | S1 | A | ✅ | OpenCode · `opencode-go/kimi-k3.1-pro` | [#2](https://github.com/JorgDll/costeo-restaurante/issues/2) (cerrado) | Worktree `../proyecto-final-wt/motor-costos`, API :3002 · web :5175. `domain/costing` puro + catálogo `waste-reference.ts` + UT-COST-01 a 08 |
| `esquema-bd` | S0 | A | ✅ | OpenCode · `opencode-go/glm-5.4` → Claude Code · Sonnet 5.5 (cupo de Go agotado) | — | 15 tablas, 14 enums, migración init con CHECK por regla (incluye BR-05 y BR-18), vistas e índices; costos congelados en `numeric(14,6)`. Aplicación real contra Postgres pendiente de `ci`/`contenedor` |
| `ci` | S0 | B | ✅ | OpenCode · `opencode/deepseek-v4.1-flash-free` | — | `.github/workflows/ci.yml`: lint, typecheck, `prisma migrate deploy` en Postgres 18, pruebas, cobertura y build. Primera corrida en verde (1 min) |
| `auth-roles` | Base | A | ✅ | Claude Code · Sonnet 5.5 (cupo de Go agotado) | [#3](https://github.com/JorgDll/costeo-restaurante/issues/3) (cerrado) | Login JWT (HS256, `exp`/`sub` obligatorios), argon2id, límite de intentos, middleware de rol, usuarios, settings, matriz BR-42 en `shared`. Jorge aprobó dividir `dish_pricing` (ver `matriz-platos`) y la regla de auto-desactivación del ADMIN (BR-45) |
| `matriz-platos` | Base | B | ✅ | OpenCode · `opencode/deepseek-v4.1-flash-free` | — | Divide `dish_pricing` en `dish_cost` (INVENTARIO lee) y `sale_pricing` (INVENTARIO sin acceso) según BR-42; `canSeeSalePricing` usa `sale_pricing`. 245 pruebas y CI en verde |
| `contenedor` | S0 | M | ✅ | OpenCode · `opencode-go/minimax-m3` | [#4](https://github.com/JorgDll/costeo-restaurante/issues/4) (cerrado) | Dockerfile multi-etapa, `compose.yaml` (app, db, mailpit solo para la contingencia local), migraciones al arrancar, `TRUST_PROXY` (Express `trust proxy`) para que el límite de login cuente la IP real detrás de NPM. Secretos obligatorios en `.env`, puertos en 127.0.0.1; el CI construye, arranca y migra la imagen y comprueba argon2 y usuario no root |
| `diseno-base` | S0 | M | ✅ | OpenCode · `opencode-go/qwen3.7-plus` + skills UI | [#5](https://github.com/JorgDll/costeo-restaurante/issues/5) (cerrado) | Contraste AA verificado, guarda por rol en rutas (`RequireModule`), sesión sin recarga, 55 pruebas de la web. Tokens, tipografía, layout responsivo, navegación por rol, login, componentes base. Actualiza DESIGN.md |
| `ingredientes-api` | S1 | M | ✅ | OpenCode · `opencode-go/glm-5.3` | [#6](https://github.com/JorgDll/costeo-restaurante/issues/6) (cerrado) | IT-DB-02 contra Postgres en CI. Jorge decidió rechazar con 409 las compras de ingredientes desactivados (lo implementa `platos-api`). CRUD de ingredientes, `/waste-references`, compras con historial y entrada de stock (BR-04 a BR-11b, BR-45) |
| `platos-api` | S1 | A | ✅ | OpenCode · `opencode-go/glm-5.4` → Claude Code · Sonnet 5.5 (cupo semanal de Go agotado) | [#7](https://github.com/JorgDll/costeo-restaurante/issues/7) (cerrado) | CRUD de platos, receta, detalle con desglose, costo derivado y recálculo (BR-12 a BR-19, AC-S1-05 a 08 y 10, AC-AUTH-04). Incluye AC-S1-11 (compra de ingrediente desactivado → 409) |
| `semilla-demo` | S4 | B | ✅ | Claude Code · Sonnet 5.5 (cupo semanal de Go agotado) | [#9](https://github.com/JorgDll/costeo-restaurante/issues/9) (cerrado) | Contraseñas generadas al azar si faltan (se leen en el log del primer arranque). "Fonda La Tinaja Demo" según DATABASE §7; la imagen crea el primer ADMIN con `SEED_ADMIN_EMAIL`/`SEED_ADMIN_PASSWORD` al arrancar y siembra la demo de forma opcional e idempotente |
| `semilla-taberna` | Entrega | M | Claude Code · Sonnet 5.5 (worktree `../proyecto-final-wt/semilla-taberna`, API :3010 · web :5181) | semilla-demo, reportes | ✅ | Por pedido de Jorge: reemplazar "Fonda La Tinaja" por un restaurante ficticio de cocina española (Taberna El Olivar Demo) con platos inspirados en una carta real, ingredientes investigados y las mismas señales de la demo |
| `s1-ui` | S1 | M | ✅ | Claude Code · Opus 5.5 (cupo semanal de Go agotado; pantalla central de la demo) | [#10](https://github.com/JorgDll/costeo-restaurante/issues/10) (cerrado) | Pantallas de ingredientes, compras, platos y receta con costo en vivo |
| `inventario` | S2 | M | ✅ | Claude Code · Sonnet 5.5 (cupo semanal de Go agotado) | [#11](https://github.com/JorgDll/costeo-restaurante/issues/11) (cerrado) | Worktree `../proyecto-final-wt/inventario`, API :3003 · web :5176. `/inventory`, kardex, merma y ajuste con stock nunca negativo (BR-20, BR-21b), pantalla de inventario |
| `rrhh` | S3 | M | ✅ | Claude Code · Sonnet 5.5 (cupo semanal de Go agotado) | [#12](https://github.com/JorgDll/costeo-restaurante/issues/12) (cerrado) | Worktree `../proyecto-final-wt/rrhh-gastos` (junto con `gastos-fijos`), API :3004 · web :5177. Empleados, jornadas, costo de personal con prorrateo y cargas (BR-26 a BR-29) + UI |
| `gastos-fijos` | S3 | B | ✅ | Claude Code · Sonnet 5.5 (mismo trabajador que `rrhh`) | [#12](https://github.com/JorgDll/costeo-restaurante/issues/12) (cerrado) | CRUD + prorrateo de anuales y vigencia (BR-30) + UI |

## Backlog

| Tarea (rama `wt/…`) | Entrega | Dif. | Modelo sugerido | Depende de | Estado | Notas |
|---------------------|---------|:----:|-----------------|------------|:------:|-------|
| `alertas` | S2 | A | Claude Code · Sonnet 5.5 (cupo de Go agotado; worktree `../proyecto-final-wt/alertas`, API :3008 · web :5179) | inventario, platos-api | ✅ [#14](https://github.com/JorgDll/costeo-restaurante/issues/14) (cerrado) | `domain/alerts`, persistencia, notificador SMTP, centro de alertas y badge |
| `facturacion` | S4 | A | Claude Code · Opus 5.5 (cupo de Go agotado; crítica; worktree `../proyecto-final-wt/facturacion`, API :3005 · web :5178) | platos-api, inventario | ✅ [#15](https://github.com/JorgDll/costeo-restaurante/issues/15) (cerrado) | Órdenes con ciclo de vida (BR-21a): tomar, cancelar, pasar a cocina (salida de inventario + congelado), pérdidas; factura desde la orden con impuesto según alcohol; anulación → pérdida; vista de cocina; reporte de pérdidas |
| `reportes` | S4 | A | Claude Code · Sonnet 5.5 (cupo de Go agotado; worktree `../proyecto-final-wt/reportes` junto con `exportacion`, API :3009 · web :5180) | facturacion, rrhh, gastos-fijos | ✅ [#16](https://github.com/JorgDll/costeo-restaurante/issues/16) (cerrado) | Costo operativo, rentabilidad, dashboard con Chart.js |
| `exportacion` | S4 | M | Claude Code · Sonnet 5.5 (mismo trabajador que `reportes`) | reportes | ✅ [#16](https://github.com/JorgDll/costeo-restaurante/issues/16) (cerrado) | Excel (ExcelJS) y PDF (PDFKit), prueba de totales |
| `deploy-fedora` | Infra | M | Claude Code · Opus 5.5 (coordinador, con SSH autorizado por Jorge) | contenedor | 🔵 | Quadlet en red `apps`, rol/BD `costeo` en Postgres, `.env` con SMTP de Stalwart (ver ARCHITECTURE §6), proxy `https://costeo.home.tessdra.com` en NPM con el certificado comodín `*.home.tessdra.com` existente, monitor en Uptime Kuma y tarjeta en Homepage. Stalwart y el webmail ya están instalados. Requiere SSH: lo supervisa Jorge. Variable `TRUST_PROXY` (Express `trust proxy`) para que el límite de login cuente la IP real detrás de NPM |
| `diagramas-finales` | Entrega | B | coordinador | todas | ✅ | Rehechos en draw.io por pedido de Jorge: final simplificada (la que se presenta) y final detallada, `.drawio` + `.png` en docs/diagrams |
| `presentacion` | Entrega | M | coordinador | todas | 🔵 | Borrador en `docs/presentacion/costeo-presentacion.pptx` (5 láminas con notas) y versión web; falta revisión de Jorge |
| `evidencias` | Entrega | B | coordinador | reportes | 🟡 | Hoja de cálculo manual O3, capturas, cronometraje O1 |

## Hecho

| Tarea | Fecha | Agente / modelo | PR |
|-------|-------|-----------------|----|
| — | — | — | — |
