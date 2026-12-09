---
name: tarea
description: Consultar y reportar el estado de una tarea de docs/TASKS.md (proyecto costeo de restaurantes) al empezar o terminar trabajo; incluye cómo atender un issue de feedback del coordinador.
---

# Gestión de tareas (docs/TASKS.md)

Estados: 🟡 libre · 🔵 en curso (agente) · 🟨 en revisión (coordinador) · 🔁 con feedback (issue abierto) · ✅ en main · ⛔ bloqueada

`docs/TASKS.md` y `docs/AI_LOG.md` los mantiene **solo el coordinador**, con commits propios en `dev`. Los trabajadores no los editan: cualquier edición choca con la del coordinador al rebasear contra `origin/dev`.

## Coordinador

- Al crear el worktree: marca la fila 🔵 con agente/modelo y la dificultad (baja/media/alta), commitea y empuja a `dev`.
- Cuando el trabajador empuja a `dev`: 🟨 y revisión contra `docs/ACCEPTANCE_CRITERIA.md`.
- Si hay problemas: abre un issue (plantilla *Feedback para agente*), etiquetas `feedback` + `modelo:<id>` (+ `conflicto` si aplica), fila 🔁 con el número de issue.
- Al aprobar: deja la fila 🟨→✅ cuando el PR dev→main sea mergeado por Jorge.
- Agrega la entrada correspondiente arriba del todo en `docs/AI_LOG.md`.

## Trabajador

### Al empezar

1. Lee tu fila en `docs/TASKS.md` (la tarea coincide con tu rama `wt/<tarea>`). Debe estar 🔵 a nombre de tu agente/modelo.
2. Si está a nombre de otro agente, no empieces: avisa al coordinador.
3. Lee los documentos que la fila indique (siempre `docs/BUSINESS_RULES.md` y `docs/ACCEPTANCE_CRITERIA.md`).

### Al terminar

1. `git fetch origin && git rebase origin/dev`.
2. Si el rebase da conflicto: `git rebase --abort` y avisa al coordinador con los archivos en conflicto. No los resuelvas por tu cuenta.
3. Pruebas en verde (`pnpm test`, y `pnpm lint` cuando exista) y docs afectadas actualizadas (API.md, DATABASE.md, TESTS.md…).
4. `git push origin HEAD:dev`. Si el push es rechazado (non-fast-forward), repite desde el paso 1.
5. Responde al coordinador: resumen del cambio, commits, pruebas ejecutadas y modelo usado.

### Atender un issue de feedback

1. Lee el issue completo (`gh issue view <n>`). Lo atiende **el mismo modelo** que hizo la tarea, salvo que el coordinador indique otro por límites.
2. Corrige en tu worktree, commits firmados que mencionen el issue (`refs #<n>`).
3. Mismo cierre que "Al terminar". Comenta en el issue qué cambiaste (`gh issue comment <n>`). No lo cierres: lo cierra el coordinador tras verificar.

### Proponer una tarea nueva

Descríbela al coordinador (nombre corto en kebab-case, dificultad estimada y motivo); él agrega la fila 🟡.
