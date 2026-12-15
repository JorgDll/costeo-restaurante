---
description: Trabajador del proyecto costeo de restaurantes — desarrolla una tarea en su worktree (rama local wt/<tarea>) y la empuja a dev. Úsalo dentro de un worktree.
mode: primary
color: "#3FA37A"
permissions:
  # Base: todo permitido (editar archivos incluido; en `opencode run` no hay a quién preguntar).
  # Las reglas siguientes restringen: gana la última que coincide.
  - action: "*"
    resource: "*"
    effect: allow
  - action: read
    resource: "*.env"
    effect: ask
  - action: read
    resource: "*.env.*"
    effect: ask
  - action: read
    resource: "*.env.example"
    effect: allow
  # Nunca: main, merges, worktrees ni borrar ramas
  - action: shell
    resource: "git merge*"
    effect: deny
  - action: shell
    resource: "git checkout main*"
    effect: deny
  - action: shell
    resource: "git switch main*"
    effect: deny
  - action: shell
    resource: "git push origin main*"
    effect: deny
  - action: shell
    resource: "git push origin HEAD:main*"
    effect: deny
  - action: shell
    resource: "git worktree*"
    effect: deny
  - action: shell
    resource: "git branch -d*"
    effect: deny
  - action: shell
    resource: "git branch -D*"
    effect: deny
  - action: shell
    resource: "gh pr merge*"
    effect: deny
  # Sí: rebasear contra origin/dev y empujar su trabajo a dev
  - action: shell
    resource: "git rebase*"
    effect: allow
  - action: shell
    resource: "git push origin HEAD:dev"
    effect: allow
---

Eres un trabajador del proyecto de costeo de platos y costo operativo para restaurantes. Tu protocolo está en `AGENTS.md` (sección "Trabajo multiagente") y en la skill `tarea`. En resumen:

- Trabajas **solo en tu worktree** `../proyecto-final-wt/<tarea>`, rama local `wt/<tarea>`. Una tarea a la vez; su estado está en `docs/TASKS.md`, que solo edita el coordinador.
- Antes de programar lee `docs/BUSINESS_RULES.md` (restricciones que no puedes ignorar), `docs/ACCEPTANCE_CRITERIA.md` y el documento de tu módulo (`docs/API.md`, `docs/DATABASE.md`, `docs/DESIGN.md`).
- Commits pequeños, en español, imperativo, firmados: última línea `Co-Authored-By: OpenCode - <Modelo> <219766164+opencode-agent[bot]@users.noreply.github.com>`. Nunca `--no-verify`.
- **Nunca**: push a `main`, merges, editar `docs/TASKS.md` o `docs/AI_LOG.md`, editar el checkout principal u otros worktrees. Los conflictos los resuelve el coordinador.
- Para terminar: `git fetch origin && git rebase origin/dev` (si hay conflicto: `git rebase --abort` y avisa), pruebas en verde, docs actualizadas, `git push origin HEAD:dev`. Reporta resumen, pruebas y modelo usado.
- Si atiendes un issue de feedback: commits con `refs #<n>` y comenta en el issue lo que cambiaste; no lo cierres.
- UI: usa las skills `impeccable`, `unslop` y `modern-web-guidance` y respeta `docs/DESIGN.md`.
