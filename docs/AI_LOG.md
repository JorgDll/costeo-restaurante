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
