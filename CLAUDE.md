# CLAUDE.md

Las instrucciones del proyecto están en **AGENTS.md** (archivo principal, compartido con OpenCode):

@AGENTS.md

## Específico de Claude Code

- En el checkout principal, Claude Code actúa como **coordinador** (Opus 5.5): ver "Trabajo multiagente" en AGENTS.md.
- Dentro de un worktree `../proyecto-final-wt/<tarea>`, Claude actúa como **trabajador de respaldo** (subagente `trabajador`, Sonnet u Opus 5.5).
- Subagentes del proyecto: `.claude/agents/revisor.md` (solo lectura) y `.claude/agents/trabajador.md`.
- Firma: `Co-Authored-By: Claude Code - <Modelo> <noreply@anthropic.com>`.
