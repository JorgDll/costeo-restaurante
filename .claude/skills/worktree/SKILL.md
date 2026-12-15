---
name: worktree
description: Montar, usar y desmontar worktrees del proyecto costeo de restaurantes en Windows; ramas locales wt/<tarea> que se empujan a dev con push HEAD:dev, puertos de desarrollo y limpieza.
---

# Worktrees (proyecto costeo)

Convención:

- Carpeta: `../proyecto-final-wt/<tarea>` (hermana del checkout principal).
- Rama **local**: `wt/<tarea>`. Nunca se sube al remoto; en GitHub solo existen `main` y `dev`.
- Base: `origin/dev`. Destino: `git push origin HEAD:dev`.
- Solo el coordinador crea y borra worktrees.

## Montar (coordinador, desde el checkout principal)

```sh
git fetch origin
git worktree add ../proyecto-final-wt/<tarea> -b wt/<tarea> origin/dev
cd ../proyecto-final-wt/<tarea>
git config core.longpaths true
pnpm install            # store compartido; también ejecuta "prepare" (core.hooksPath)
```

La herramienta nativa de worktrees de OpenCode ya apunta a esa carpeta (`worktree.directory` en `opencode.jsonc`).

## Lanzar al trabajador

```sh
cd ../proyecto-final-wt/<tarea>
opencode run --agent trabajador --model <id-del-modelo> "Tarea <tarea>: <instrucciones>. Lee AGENTS.md y la skill tarea."
```

Si lo lanzas en segundo plano o desde un script, cierra la entrada estándar (`< /dev/null`): sin terminal, `opencode run` espera leer de stdin y se queda colgado sin crear sesión.

El trabajador tiene context7 (MCP remoto configurado en `opencode.jsonc`) para consultar la documentación vigente de las librerías.

Respaldo con Claude Code: `claude --model claude-sonnet-5-5` dentro del worktree, usando el subagente `trabajador`.

## Puertos sin choques

| Worktree | API | Web (Vite) |
|---|---|---|
| Checkout principal | 3000 | 5173 |
| 1.º worktree | 3001 | 5174 |
| 2.º worktree | 3002 | 5175 |

Anota el puerto en la fila de la tarea si hay más de un worktree activo. Cada worktree usa su propia base de pruebas (`DATABASE_URL` con sufijo `_<tarea>`) para no pisarse.

## Al terminar una sesión de desarrollo (Windows)

Node/Vite pueden quedar vivos y bloquear el puerto:

```powershell
$p = (Get-NetTCPConnection -LocalPort <puerto> -State Listen -ErrorAction SilentlyContinue).OwningProcess
if ($p) { Get-CimInstance Win32_Process | Where-Object { $_.ParentProcessId -in $p } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }; Stop-Process -Id $p -Force }
```

## Desmontar (coordinador)

Solo cuando los commits de la tarea ya están en `origin/dev`:

```sh
git branch -r --contains wt/<tarea>   # debe listar origin/dev
git worktree remove ../proyecto-final-wt/<tarea>
git branch -D wt/<tarea>               # -D: la rama local nunca se mergea localmente
git worktree prune
```

Si aparece "Filename too long" o queda un `node_modules` huérfano (apaga antes su servidor de desarrollo):

```powershell
Remove-Item -LiteralPath "\?\D:\coding\node-js\UNIVERSIDAD\TE-IA\proyecto-final-wt\<tarea>" -Recurse -Force
```
