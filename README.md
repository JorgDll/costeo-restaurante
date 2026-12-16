# Costeo de platos y costo operativo para restaurantes

[![CI](https://github.com/JorgDll/costeo-restaurante/actions/workflows/ci.yml/badge.svg?branch=dev)](https://github.com/JorgDll/costeo-restaurante/actions/workflows/ci.yml)

Aplicación web responsiva para que el dueño de un restaurante sepa **cuánto le cuesta cada plato**, **qué margen le deja** y **cuánto le cuesta operar el negocio cada mes**, sin hojas de cálculo.

> Proyecto final de Tópicos Especiales II, UTP, FISC, grupo 1GS-241 (II semestre 2026). Desarrollado con un equipo de agentes de IA: Claude Code como coordinador y OpenCode como trabajadores, bajo la dirección de Jorge.

**Estado:** 🧱 concepción terminada (specs, flujo multiagente). Siguiente: scaffold (S0). Ver [docs/TASKS.md](docs/TASKS.md).

**CI:** GitHub Actions ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) corre lint, typecheck, pruebas y `prisma migrate deploy` contra un PostgreSQL 18 real en **cada push a `dev`** y en **cada pull request** hacia `main` o `dev` (AC-INF-02).

## Qué resuelve

Muchos restaurantes fijan precios por intuición: los precios de los ingredientes cambian, las recetas no tienen cantidades y la planilla y los gastos fijos se llevan aparte. El sistema reúne todo eso y responde en segundos:

- **Costo y margen de cada plato** a partir de su receta, con conversión de unidades y merma (O1).
- **Recálculo automático** cuando cambia el precio de un ingrediente (O2).
- **Costo operativo mensual** desglosado en ingredientes, personal y gastos fijos (O3).
- **Alertas** de margen bajo y stock mínimo, en la app y por correo (O4).
- **Rentabilidad**: platos que más y menos dejan, exportable a Excel y PDF (O5).

## Arquitectura

![Arquitectura original](docs/diagrams/arquitectura-original.png)

Node 24 + Express 5 + Prisma 7 + PostgreSQL 18 en el backend; React + Vite + Chart.js en el frontend; una sola imagen de contenedor. Producción en el homelab (srv-fedora, Podman/Quadlet) y contingencia con `docker compose` / `podman compose`. Diagramas detallados (la app y la app con el homelab) en [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Levantar el proyecto

> Contenedores: disponibles desde la tarea `contenedor` (S0). Desarrollo local: disponible desde `scaffold`.

### Opción A: contenedores (recomendada para la demo)

```bash
cp .env.example .env                          # 1. copia la configuración
openssl rand -base64 48                       # 2. genera un secreto JWT
#    (edita .env: pega el secreto en JWT_SECRET y pon una contraseña en
#     POSTGRES_PASSWORD; las SEED_*_PASSWORD déjalas vacías o pon las tuyas)
docker compose up -d --build                  # 3. o: podman compose up -d --build
```

El compose **exige** `JWT_SECRET` y `POSTGRES_PASSWORD`:
si falta alguno, se niega a arrancar y dice cuál. No hay secretos de ejemplo
en el repo: el valor de `.env.example` solo vale para desarrollo local y la
app lo rechaza en producción (BR-44).

- App: http://localhost:3006
- **Datos de la demo:** con `SEED_DEMO=true` (así viene en `.env.example`) el contenedor siembra
  al arrancar el restaurante ficticio **"Taberna El Olivar Demo"**: 33 ingredientes con compras recientes
  en USD, 13 platos de tapas con receta (dos bajo el margen mínimo y uno con costo incompleto), 6 empleados
  y los gastos fijos del local. Es idempotente: reiniciar no duplica nada.
- **Con quién entrar:** `admin@demo.local` (ADMIN, ve todo), `inventario@demo.local` e
  `rrhh@demo.local` (para mostrar los permisos por rol, BR-41). Los correos se cambian con
  `SEED_*_EMAIL`. **Las contraseñas no están en el repo (BR-44, BR-46):** si dejas vacías las
  `SEED_*_PASSWORD` (como viene en `.env.example`), el primer arranque genera una aleatoria por usuario y
  la muestra **una sola vez** en el log: `docker compose logs app | grep "contraseña generada"`. También
  puedes definir las tuyas (mínimo 8 caracteres).
- Cambiar `SEED_*_PASSWORD` después del primer arranque **no cambia** la contraseña de un usuario que
  ya existe; para empezar de cero baja el volumen: `docker compose down -v`.
- Las fechas de las compras y de las jornadas se fijan al sembrar (hace 28 y 6 días, mes en curso):
  para la demo, siembra el mismo día o reinicia el volumen.
- **Despliegue real:** `SEED_DEMO=false` y contraseñas propias. Con `NODE_ENV=production` la app
  rechaza las contraseñas de ejemplo y no arranca.
- Arranca **una sola réplica** del contenedor: las compras de la semilla no tienen clave natural
  única, y dos arranques simultáneos podrían duplicarlas.
- Sin `SEED_DEMO=true` el contenedor solo crea el primer ADMIN (si no existe) y deja la base sin datos de ejemplo.
- Bandeja de correo (Mailpit, solo en esta contingencia local): http://localhost:8025

Qué hace el compose:

| Servicio | Qué es | Puerto en el host |
|----------|--------|--------------------|
| `app` | La imagen del `Dockerfile`: la API y el build de la web en el mismo contenedor | 127.0.0.1:3006 → 3000 |
| `db` | PostgreSQL 18 con volumen `costeo-db` | ninguno (5433 si lo descomentas) |
| `mailpit` | Bandeja de correo de la demo | 127.0.0.1:8025 (web) y 127.0.0.1:1025 (SMTP) |

Los puertos se publican solo en `127.0.0.1`: la app no queda expuesta a la red
local, se accede por el proxy (en el homelab) o por el túnel de Tailscale.

Al arrancar, el contenedor aplica las migraciones (`prisma migrate deploy`) y
solo después levanta la API; espera a que PostgreSQL esté sano. Para ver los
registros: `docker compose logs -f app` (o `podman compose logs -f app`).

La imagen es la misma que se despliega en el homelab: una sola, con la API
sirviendo también el build de la web.

### Producción (homelab)

- App: **https://costeo.home.tessdra.com** (red de casa o Tailscale).
- Correo: las alertas salen de `alertas@home.tessdra.com` por el servidor Stalwart del homelab y se leen en el webmail **https://webmail.home.tessdra.com** (buzón `admin@home.tessdra.com`).
- Despliegue y variables de entorno: [docs/ARCHITECTURE.md §6](docs/ARCHITECTURE.md#6-despliegue).

### Opción B: desarrollo local

Requisitos: Node 24, pnpm 10 y un PostgreSQL 18 (el de `docker compose up -d db` sirve).

```bash
cp .env.example .env              # valores ficticios de desarrollo
pnpm install                      # también activa el hook de commits
pnpm --filter api prisma migrate deploy   # aplica las migraciones
pnpm --filter api db:seed         # siembra la demo "Taberna El Olivar" (idempotente)
pnpm dev                          # API :3000 · web :5173
pnpm test                         # pnpm test:coverage para el informe del dominio
pnpm lint && pnpm typecheck
```

> Trabajando en un worktree: cambia `PORT`, `WEB_PORT` y `API_PROXY_TARGET` en tu `.env`
> (p. ej. API :3001, web :5174) para no chocar con el checkout principal.
> `db:seed` usa `SEED_ADMIN_*`, `SEED_INVENTARIO_*` y `SEED_RRHH_*` de tu `.env` (vacías = contraseña generada y mostrada una vez en la consola); `db:create-admin` crea solo el ADMIN.

## Documentación (specs)

| Documento | Contenido |
|-----------|-----------|
| [OUTCOME](docs/OUTCOME.md) | Resultado esperado y cómo debe sentirse la app |
| [PRD](docs/PRD.md) | Requisitos funcionales y no funcionales |
| [BUSINESS_RULES](docs/BUSINESS_RULES.md) | Reglas del negocio (BR-xx) |
| [MERMA](docs/MERMA.md) | Tabla de merma de referencia (valores por defecto) |
| [ARCHITECTURE](docs/ARCHITECTURE.md) | Stack, módulos, integraciones, despliegue, diagramas |
| [DATABASE](docs/DATABASE.md) | Modelo de datos (ER) y diccionario |
| [API](docs/API.md) | Endpoints con ejemplos |
| [DESIGN](docs/DESIGN.md) | HCI, UX/UI, accesibilidad |
| [ACCEPTANCE_CRITERIA](docs/ACCEPTANCE_CRITERIA.md) | Definición de terminado y criterios técnicos |
| [TESTS](docs/TESTS.md) | Estrategia y matriz de pruebas automatizadas |
| [TASKS](docs/TASKS.md) | Tablero de tareas |
| [AI_LOG](docs/AI_LOG.md) | AI Development Log |
| [CHANGELOG](docs/CHANGELOG.md) | Historial de cambios |

## Cómo se desarrolla (multiagente)

- **Ramas:** `main` (producción) y `dev` (integración).
- **Coordinador:** Claude Code (Opus 5.5) divide el trabajo, asigna un modelo según la dificultad, revisa lo que llega a `dev`, abre issues de feedback y abre el PR `dev → main`, que aprueba Jorge.
- **Trabajadores:** OpenCode (OpenCode Go o modelos gratis) en worktrees aislados, con Claude Sonnet/Opus como respaldo.
- **Commits identificables:** los commits de agentes llevan `Co-Authored-By` (lo obliga un hook); los de Jorge no.

Detalle completo en [AGENTS.md](AGENTS.md).

## Estructura

```
apps/api        API REST (Express + Prisma)
apps/web        Frontend (React + Vite)
packages/shared Esquemas Zod y tipos compartidos
deploy/         Quadlet para srv-fedora
docs/           Specs y diagramas
.claude/        Skills compartidas y configuración de Claude Code
.opencode/      Agentes de OpenCode
.githooks/      Hook de firma de commits
```

## Fuera del alcance

App móvil nativa, reservas, pedidos en línea y delivery, facturación electrónica real y punto de venta real (solo se simulan).
