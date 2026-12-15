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
- BR-33 decidida: los costos indirectos no se reparten por plato (incertidumbre #4 cerrada).
- Merma con valores por defecto: tabla de referencia `docs/MERMA.md` (USDA Food Buying Guide, US Foods y estimaciones marcadas), BR-09 aclarada (solo merma en crudo, sin pérdida por cocción), BR-11 reescrita y nueva BR-11b (origen REFERENCIA / PERSONALIZADA / SIN_DEFINIR). Ajustados DATABASE, API (`GET /waste-references`), PRD, ACCEPTANCE_CRITERIA, TESTS, DESIGN, OUTCOME y TASKS.
- Infraestructura al día con el homelab (10 dic): dominio `*.home.tessdra.com` con HTTPS (app en `https://costeo.home.tessdra.com`), Stalwart ya instalado y alcanzable como `stalwart:465` (SMTPS, TLS implícito) en la red `apps`, webmail SnappyMail para leer las alertas, nueva variable `SMTP_TLS_INSECURE`. Mailpit queda solo para la contingencia local. Nuevos criterios AC-INF-06 y MV-INF-02.
- `OUTCOME.md` reorientado a la experiencia ("feel"); los criterios técnicos pasan a `ACCEPTANCE_CRITERIA.md`.
