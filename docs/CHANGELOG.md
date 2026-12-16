# Historial de cambios

> Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/). Versionado [SemVer](https://semver.org/lang/es/). Cada PR `dev → main` agrega su sección; lo mantiene el coordinador.

## [Sin publicar]

## [0.2.1] - 2026-12-16 · Demo Taberna El Olivar, diagramas en draw.io y formato de alertas

### Cambiado

- La demo ahora es "Taberna El Olivar Demo": tapas españolas ficticias con 13 platos, 33 ingredientes con precio y merma, 6 empleados, gastos fijos de zona turística y jornadas de noviembre y diciembre (`semilla-taberna`).
- Diagramas de arquitectura rehechos en draw.io: versión final simplificada, que es la que se presenta, y versión detallada. Se retiran los PNG de Mermaid (`diagramas-finales`).

### Corregido

- El texto de las alertas de stock muestra la cantidad como "10,000 g" en vez de "10000.000 G" (miles, sin ceros de relleno, unidad en minúscula).

## [0.2.0] - 2026-12-16 · S1 a S4

### Agregado
- Semilla "Fonda La Tinaja Demo" con datos ficticios (13 platos, dos bajo el margen y uno con costo incompleto), usuarios de los tres roles y contraseñas generadas en el primer arranque si no se definen (`semilla-demo`).
- Pantallas de ingredientes, compras con vista previa del costo, platos ordenados por margen, detalle tipo cuenta y editor de receta con costo estimado en vivo; INVENTARIO no ve precio ni margen (`s1-ui`).
- Inventario: stock por ingrediente, kardex con saldo, merma y ajuste con motivo; el stock nunca queda negativo, también con solicitudes simultáneas (`inventario`).
- Empleados, jornadas y planilla del mes con prorrateo y cargas patronales (`rrhh`); gastos fijos con prorrateo anual y vigencia (`gastos-fijos`).
- Alertas de margen y de stock que se activan y se resuelven solas, sin duplicados, con aviso por correo en segundo plano, centro de alertas y contador en la navegación (`alertas`).
- Órdenes con ciclo de vida, vista de cocina, paso a cocina atómico con salida de inventario y precio y costo congelados, facturas con impuesto según alcohol, anulación y reporte de pérdidas (`facturacion`).
- Dashboard del mes con costo operativo desglosado, ventas por día, platos más y menos rentables y pérdidas; exportación a Excel y PDF con los mismos totales; ventas ficticias en la semilla (`reportes`, `exportacion`).
- Diagramas de arquitectura exportados a PNG y borrador de la presentación (`diagramas-finales`, `presentacion`).

### Cambiado

- BR-34 y BR-36: no se factura con líneas `TOMADA`, una factura por orden; un plato desactivado tras cocina sí se factura (decisión del coordinador, pendiente de ratificar por Jorge).
- BR-26: el tipo de pago de un empleado no se cambia después de crearlo (aprobado por Jorge).
- BR-27: se aceptan horas dentro del período laboral aunque el empleado esté desactivado; fuera de ese período, `400` (aprobado por Jorge).
- BR-30: un gasto fijo cuenta el mes completo si su vigencia toca algún día del mes (aprobado por Jorge).
- BR-45: reactivar un empleado o gasto fijo solo deshace una desactivación con fecha de hoy o futura; con fecha pasada, `400` (aprobado por Jorge).
- BR-26 y BR-27: sin horas para empleados de salario fijo; no se cambian fechas que dejen jornadas fuera del período; editar montos recalcula meses pasados (limitación documentada) (aprobado por Jorge).

## [0.1.0] - 2026-12-16 · S0 completa y backend de S1

### Agregado
- Monorepo pnpm (`apps/api`, `apps/web`, `packages/shared`) con TypeScript estricto, Biome, Vitest y Prisma 7; `/health` y variables de entorno validadas (`scaffold`).
- Modelo de datos: 15 tablas, 14 enums y migración inicial con `CHECK` por regla, vistas de costo vigente y stock (`esquema-bd`).
- Motor de costos puro con decimal exacto: unidades, costo por unidad base, costo vigente, merma, costo de plato, margen y consumo; catálogo de merma de referencia (`motor-costos`).
- CI en GitHub Actions: lint, typecheck, migraciones sobre PostgreSQL 18, pruebas, cobertura, build y construcción y arranque de la imagen (`ci`, `contenedor`).
- Autenticación JWT con argon2id y límite de intentos, usuarios, configuración y matriz de permisos BR-42 compartida (`auth-roles`, `matriz-platos`).
- Imagen Docker única (API + web), `compose.yaml` de contingencia con Postgres 18 y Mailpit, y `TRUST_PROXY` (`contenedor`).
- Interfaz base: tokens con contraste WCAG AA, layout responsivo, navegación y rutas por rol, login y componentes base (`diseno-base`).
- API de ingredientes, catálogo de merma y compras con entrada de stock en transacción (`ingredientes-api`).
- API de platos y recetas con costo derivado, margen, precio sugerido, desglose por línea y platos afectados al cambiar un costo (`platos-api`).
- Pruebas de integración contra PostgreSQL en el CI para los repositorios de ingredientes y platos.
- Concepción del proyecto: specs en `docs/` (OUTCOME, PRD, ARCHITECTURE, DATABASE, BUSINESS_RULES, API, DESIGN, ACCEPTANCE_CRITERIA, TESTS, TASKS, AI_LOG, CHANGELOG).
- `AGENTS.md` (punto de entrada para agentes) y `CLAUDE.md`.
- Configuración multiagente: `.claude/` (settings, subagentes `revisor` y `trabajador`), `.opencode/agents/`, `opencode.jsonc`.
- Skills del proyecto: `impeccable`, `unslop`, `modern-web-guidance`, `tarea`, `worktree`.
- Hook `commit-msg` que exige `Co-Authored-By` en los commits de agentes.
- Plantillas de GitHub: issue de feedback para agentes y PR.

### Cambiado
- BR-45: un ingrediente desactivado no recibe compras (`409`); hay que reactivarlo antes (AC-S1-11).
- BR-42: la fila de platos se divide en "Costo de platos" (INVENTARIO lee) y "Precio de venta, margen y ganancia bruta" (INVENTARIO sin acceso), coherente con AC-AUTH-04.
- BR-45: los usuarios se desactivan, no se borran, y un ADMIN no puede desactivarse ni quitarse el rol a sí mismo (`409`).
- BR-21b: el stock nunca puede ser negativo; pasar a cocina, la merma o el ajuste se rechazan si no alcanza. Se elimina la alerta `STOCK_NEGATIVO`; las pérdidas se mantienen aparte del costo operativo.
- Reglas decididas por Jorge: BR-19 (precio sugerido), BR-28 (prorrateo por días), BR-29 (CSS 13.25 %, seguro educativo 1.50 %, riesgo profesional 2.10 %), BR-32, BR-34 (comida exenta salvo que se venda alcohol: 7 %), BR-39.
- Inventario: la salida se registra al pasar una línea de orden a "En cocina" (BR-21) con el ciclo TOMADA → EN_COCINA → FACTURADA / CANCELADA / PERDIDA (BR-21a). Nuevas tablas `orders` y `order_lines`, endpoints `/orders`, reporte de pérdidas (BR-38b); anular una factura ya no devuelve inventario (BR-37).
- BR-33 decidida: los costos indirectos no se reparten por plato (incertidumbre #4 cerrada).
- Merma con valores por defecto: tabla de referencia `docs/MERMA.md` (USDA Food Buying Guide, US Foods y estimaciones marcadas), BR-09 aclarada (solo merma en crudo, sin pérdida por cocción), BR-11 reescrita y nueva BR-11b (origen REFERENCIA / PERSONALIZADA / SIN_DEFINIR). Ajustados DATABASE, API (`GET /waste-references`), PRD, ACCEPTANCE_CRITERIA, TESTS, DESIGN, OUTCOME y TASKS.
- Infraestructura al día con el homelab (10 dic): dominio `*.home.tessdra.com` con HTTPS (app en `https://costeo.home.tessdra.com`), Stalwart ya instalado y alcanzable como `stalwart:465` (SMTPS, TLS implícito) en la red `apps`, webmail SnappyMail para leer las alertas, nueva variable `SMTP_TLS_INSECURE`. Mailpit queda solo para la contingencia local. Nuevos criterios AC-INF-06 y MV-INF-02.
- `OUTCOME.md` reorientado a la experiencia ("feel"); los criterios técnicos pasan a `ACCEPTANCE_CRITERIA.md`.
