---
name: Feedback para agente
about: El coordinador devuelve una tarea a su trabajador con lo que debe corregir
title: "[feedback] <tarea>: <resumen>"
labels: feedback
---

**Tarea:** `wt/<tarea>` · **Entrega:** S? · **Commits revisados:** `<sha>..<sha>`
**Trabajador asignado:** <OpenCode | Claude Code> · **Modelo:** `<id>` (el mismo que hizo la tarea, salvo límites)

## Qué falla

| Severidad | Archivo:línea | Problema | Regla / criterio |
|-----------|---------------|----------|------------------|
| bloqueante | | | BR-xx / AC-xx |

## Cómo arreglarlo

1. …

## Conflictos (si aplica)

Archivos en conflicto al rebasear contra `origin/dev` y cómo resolverlos.

## Para cerrar

- [ ] Commits con `refs #<este issue>` y firma `Co-Authored-By`
- [ ] `pnpm test` en verde y docs actualizadas
- [ ] `git push origin HEAD:dev` y comentario en este issue con lo que cambió
