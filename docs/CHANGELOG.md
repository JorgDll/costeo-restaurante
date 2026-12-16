# Historial de cambios

> Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/). Versionado [SemVer](https://semver.org/lang/es/). Cada PR `dev → main` agrega su sección; lo mantiene el coordinador.

## [Sin publicar]

### Agregado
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
