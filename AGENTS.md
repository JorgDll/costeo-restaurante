# AGENTS.md

Punto de entrada para cualquier agente de IA (Claude Code, OpenCode u otros) que trabaje en este repo. Léelo completo antes de actuar. `CLAUDE.md` solo importa este archivo.

## Proyecto

**Sistema de costeo de platos y costo operativo para restaurantes.** Aplicación web responsiva para que el dueño de un restaurante sepa cuánto le cuesta cada plato, qué margen le deja y cuánto le cuesta operar cada mes. Es el proyecto final de Tópicos Especiales II (UTP, 1GS-241). Director del proyecto: **Jorge**. Entrega: **16 dic 2026, 5:30 PM**.

Idioma del proyecto: **español** (código en inglés para identificadores; interfaz, docs, commits, issues y PRs en español).

## Documentación: qué leer y cuándo

| Documento | Léelo cuando… |
|-----------|---------------|
| [docs/OUTCOME.md](docs/OUTCOME.md) | Siempre, la primera vez: qué se busca y cómo debe sentirse. |
| [docs/BUSINESS_RULES.md](docs/BUSINESS_RULES.md) | **Antes de tocar cualquier cálculo o flujo.** Las reglas `BR-xx` son restricciones que no puedes ignorar. |
| [docs/MERMA.md](docs/MERMA.md) | Toques ingredientes, merma, el catálogo `waste-reference` o la semilla. |
| [docs/PRD.md](docs/PRD.md) | Necesites saber qué requisito (RF/RNF) cubre tu tarea. |
| [docs/ACCEPTANCE_CRITERIA.md](docs/ACCEPTANCE_CRITERIA.md) | Antes de empezar y antes de terminar: la DoD y los `AC-…` de tu módulo. |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Toques la estructura, capas, dependencias, despliegue o integraciones. |
| [docs/DATABASE.md](docs/DATABASE.md) | Toques `schema.prisma`, migraciones, consultas o semillas. |
| [docs/API.md](docs/API.md) | Crees o cambies un endpoint (y actualízalo en el mismo commit). |
| [docs/DESIGN.md](docs/DESIGN.md) | Hagas cualquier cosa de UI/UX. |
| [docs/TESTS.md](docs/TESTS.md) | Escribas pruebas (y actualiza la matriz). |
| [docs/TASKS.md](docs/TASKS.md) | Quieras ver el estado y el agente asignado de cada tarea. |
| [docs/AI_LOG.md](docs/AI_LOG.md) · [docs/CHANGELOG.md](docs/CHANGELOG.md) | Historial (solo los edita el coordinador). |

## Stack y comandos

Node 24 + TypeScript, Express 5, Prisma ORM 7, PostgreSQL 18, React 19 + Vite + Chart.js, Zod, Vitest + Supertest, Biome, pnpm workspaces (`apps/api`, `apps/web`, `packages/shared`). Detalle en ARCHITECTURE.md.

| Acción | Comando |
|--------|---------|
| Instalar (configura también el hook) | `pnpm install` |
| Desarrollo | `pnpm dev` (API :3000, web :5173) |
| Pruebas | `pnpm test` · `pnpm test:coverage` |
| Calidad | `pnpm lint` · `pnpm typecheck` · `pnpm format` (aplica las correcciones de Biome) |
| Cliente Prisma | `pnpm --filter api prisma generate` (lo corren antes `dev`, `test`, `test:coverage`, `db:seed` y `typecheck` de la API) |
| Migración | `pnpm --filter api prisma migrate dev --name <cambio>` (requiere Postgres y los modelos de `esquema-bd`) |
| Semilla | `pnpm --filter api db:seed` |
| Primer ADMIN de la demo (idempotente; usa `SEED_ADMIN_EMAIL` y `SEED_ADMIN_PASSWORD`) | `pnpm --filter api db:create-admin` |
| Contenedor | `docker compose up -d --build` o `podman compose up -d --build` → http://localhost:3006 |

Antes de escribir código que use una librería, consulta su documentación vigente (MCP context7).

## Convenciones

- TypeScript estricto; sin `any` sin justificar. Dinero y cantidades con decimal exacto, nunca `number` (BR-02).
- La lógica de negocio va en `apps/api/src/domain` como funciones puras y probadas; los routers solo validan y delegan.
- Validación con Zod (esquemas compartidos en `packages/shared`). Autorización por rol **en la API** (BR-43).
- Cada endpoint nuevo o cambiado → API.md. Cada cambio de esquema → DATABASE.md + migración commiteada.
- Las pruebas de reglas citan su ID: `it("BR-13 …")`.
- UI: usa las skills `impeccable`, `unslop` y `modern-web-guidance` y respeta DESIGN.md (nada de estética genérica de IA).
- Datos de ejemplo siempre ficticios (BR-46). Nunca subas secretos ni `.env`.
- Edita archivos con la herramienta de edición del agente, no con scripts. Si de verdad necesitas Python auxiliar, usa solo `D:\coding\python\py-for-claude\.venv\Scripts\python.exe`; nunca `python`, `python3` ni `py` globales, y nunca instales paquetes globales.

## Commits y firma

- Commits pequeños, en español, en imperativo: `Agrega cálculo de merma al costo efectivo`.
- **Si eres un agente, la última línea del mensaje debe ser tu firma:**
  - `Co-Authored-By: OpenCode - <Modelo> <219766164+opencode-agent[bot]@users.noreply.github.com>`
  - `Co-Authored-By: Claude Code - <Modelo> <noreply@anthropic.com>`
- El hook `.githooks/commit-msg` rechaza los commits de agentes sin firma (los detecta por `CLAUDECODE`, `OPENCODE` o `AI_AGENT`). Los commits de Jorge van sin firma: así se distingue humano de agente.
- **Nunca** uses `--no-verify`, `push --force` ni hagas push a `main`.

## Trabajo multiagente

### Roles

| Rol | Quién | Dónde trabaja | Qué hace |
|-----|-------|---------------|----------|
| **Director** | Jorge | — | Define el rumbo, decide las reglas 🟠, **aprueba y mergea los PR dev→main**. |
| **Coordinador** | Claude Code · Opus 5.5 | Checkout principal, rama `dev` | Divide el trabajo, crea los worktrees, elige el modelo de cada trabajador, revisa lo que llega a `dev`, abre issues de feedback, abre el PR dev→main, mantiene TASKS, AI_LOG y CHANGELOG. |
| **Trabajador** | OpenCode (Go o gratis) o Claude (respaldo) | Su worktree `../proyecto-final-wt/<tarea>` | Desarrolla una tarea, la prueba y la empuja a `dev`; atiende los issues de feedback de su tarea. |
| **Revisor** | Subagente `revisor` (Claude u OpenCode) | Solo lectura | Revisa diffs contra las reglas y los criterios; sus hallazgos alimentan los issues. |

### Ramas

- En GitHub solo existen **`main`** (producción, la mergea Jorge) y **`dev`** (integración).
- Cada worktree usa una rama **local** `wt/<tarea>` creada desde `origin/dev`, que **nunca se sube**.
- Integración: `git fetch origin && git rebase origin/dev` → pruebas en verde → `git push origin HEAD:dev`.

### Ciclo de una tarea

1. **Coordinador:** marca la tarea 🔵 en TASKS.md (con agente/modelo), crea el worktree (skill `worktree`) y lanza al trabajador con instrucciones y los criterios `AC-…` que aplican.
2. **Trabajador:** sigue la skill `tarea`. Commits firmados → rebase contra `origin/dev` → pruebas → `push HEAD:dev` → reporta un resumen y el modelo usado. Si el rebase da conflicto: `git rebase --abort` y avisa; no resuelve conflictos ni toca TASKS o AI_LOG.
3. **Coordinador:** revisa lo que llegó a `dev` (diff, CI, subagente `revisor`) contra ACCEPTANCE_CRITERIA y BUSINESS_RULES.
   - **Si hay problemas o conflictos:** abre un **issue** (plantilla *Feedback para agente*, etiquetas `feedback`, `modelo:<id>` y `conflicto` si aplica) que explica qué falla y cómo arreglarlo, y lo asigna al trabajador. Tarea 🔁.
   - **Si está bien:** tarea 🟨, la registra en AI_LOG.
4. **Trabajador** (el mismo modelo): corrige con commits que digan `refs #<n>`, empuja a `dev` y comenta en el issue. El coordinador verifica y cierra el issue.
5. Cuando una entrega está completa y `dev` está en verde sin issues abiertos de esa entrega, el **coordinador abre el PR `dev → main`** (plantilla con el checklist de criterios). **Jorge lo aprueba y lo mergea.** Las tareas pasan a ✅ y se actualiza CHANGELOG.

### Elección de modelo para trabajadores

El coordinador elige según la dificultad. Prioridad: **los modelos de OpenCode Go con límite primero**; **modelos gratis solo para tareas de dificultad baja**; **Claude** cuando se agota el cupo de Go o la tarea es demasiado compleja. Un issue de feedback lo atiende **el mismo modelo** que hizo la tarea, salvo que los límites lo impidan; en ese caso el coordinador lo anota en el issue.

| Dificultad | Ejemplos | Modelos (en orden de preferencia) |
|------------|----------|-----------------------------------|
| **B · baja** | Docs menores, renombres, CRUD trivial, semillas, configuración simple de CI | `opencode/deepseek-v4.1-flash-free`, `opencode/mimo-v2.6-flash-free`, `opencode-go/subq-savant-1.4-free` |
| **M · media** | CRUD con validación, pantallas, endpoints, pruebas de integración, contenedor | `opencode-go/glm-5.3`, `opencode-go/minimax-m3`, `opencode-go/qwen3.7-plus` |
| **A · alta** | Motor de costos, auth/roles, esquema de BD, alertas, facturación, reportes | `opencode-go/kimi-k3.1-pro`, `opencode-go/deepseek-v4-pro`, `opencode-go/glm-5.4` |
| **C · respaldo/crítica** | Cupo de Go agotado o la tarea falló dos veces con Go | Claude Code `claude-sonnet-5-5`; `claude-opus-5-5` si es crítica |

**Disponibilidad:** el 2026-12-16 se agotó el cupo semanal de OpenCode Go (reinicia el lunes 00:00 UTC); por decisión de Jorge, mientras tanto el trabajo se reparte entre Claude Sonnet 5.5 y Opus 5.5. el 2026-12-15 Jorge activó *Allow models hosted in China* en la consola de OpenCode, así que `opencode-go/deepseek-v4-pro` y los demás modelos alojados en China ya están disponibles. Si un modelo falla con "hosted outside Europe and the United States", ese ajuste se volvió a apagar: avisa a Jorge y usa el siguiente de la fila.

Sobre los límites de OpenCode Go ($10/mes): los modelos de pago comparten un cupo. El límite de 5 h equivale al 20 % del cupo mensual y el semanal al 50 % (reinicia los lunes a las 00:00 UTC). Las solicitudes estimadas por cada 5 h varían mucho entre modelos (p. ej. ~2 640 en `glm-5.3` frente a ~590 en `kimi-k3.1-pro`). Antes de una tarea larga de dificultad A, el coordinador revisa el consumo en la consola de OpenCode. Los modelos gratis tienen un límite diario y algunos usan las solicitudes para entrenar: nunca les pases secretos.

Lanzar un trabajador:

```sh
cd ../proyecto-final-wt/<tarea>
opencode run --agent trabajador --model <id> "Tarea <tarea>: … Criterios: AC-… Lee AGENTS.md y la skill tarea."
```

### Archivos de los agentes

| Ruta | Para | Contenido |
|------|------|-----------|
| `.claude/skills/` | Claude Code **y** OpenCode (ambos leen esta carpeta) | `impeccable`, `unslop`, `modern-web-guidance`, `tarea`, `worktree` |
| `skills-lock.json` | Ambos | Origen y commit de las skills externas (`npx skills update` para actualizarlas) |
| `.claude/settings.json` · `.claude/agents/` | Claude Code | Permisos; subagentes `revisor` y `trabajador` |
| `.opencode/agents/` · `opencode.jsonc` | OpenCode | Agentes `trabajador` y `revisor`; permisos y carpeta de worktrees |
| `.githooks/` | Git | `commit-msg` (firma de agentes) |

No hay carpeta `.agents/`: la única copia de las skills es `.claude/skills/`.

## Prohibido

- Cambiar o "simplificar" una regla `BR-xx` sin aprobación de Jorge.
- Push a `main`, merges a `main`, `--no-verify`, `push --force`, reescribir historia de `dev`.
- Que un trabajador edite TASKS.md, AI_LOG.md o CHANGELOG.md, o trabaje fuera de su worktree.
- Tocar el homelab (SSH, Quadlets, NPM, Notion) sin que Jorge lo pida explícitamente.
- Subir secretos, `.env`, datos reales o dependencias de pago.
