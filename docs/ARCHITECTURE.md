# Arquitectura

> Stack tecnológico, organización del código, integración entre módulos y con servicios externos, y despliegue. Datos en [DATABASE.md](DATABASE.md); endpoints en [API.md](API.md).

## 1. Diagramas

- **Original** (enviado al profesor): [diagrams/arquitectura-original.png](diagrams/arquitectura-original.png).
- **Diagrama 1, la aplicación:** cómo se organiza el sistema por dentro.
- **Diagrama 2, la aplicación en el homelab:** desarrollo multiagente, GitHub, servidor y contingencia.

Exportados a PNG para las láminas: [diagrams/arquitectura-aplicacion.png](diagrams/arquitectura-aplicacion.png) y [diagrams/arquitectura-homelab.png](diagrams/arquitectura-homelab.png) (mermaid-cli 12.2, tema neutral). Si cambian los Mermaid, se vuelven a exportar.

### Diagrama 1: arquitectura de la aplicación

```mermaid
flowchart LR
  subgraph U[Usuarios]
    A[Dueño / Administrador]
    I[Encargado de cocina<br/>e inventario]
    R[Encargado de RRHH]
  end

  subgraph APP["Contenedor costeo (una imagen)"]
    direction LR
    subgraph WEB["Frontend: React + Vite + Chart.js"]
      SPA[SPA responsiva<br/>servida como estáticos]
    end
    subgraph API["Backend: API REST, Node 24 + Express 5 + TypeScript"]
      MW[Middleware<br/>helmet · CORS · JWT · rol · Zod]
      AUTH[Auth y usuarios]
      ING[Ingredientes y compras]
      REC[Recetas y platos]
      INV[Inventario]
      RH[RRHH]
      GF[Gastos fijos]
      FAC[Órdenes y facturación simulada]
      REP[Dashboard y reportes<br/>Excel / PDF]
      subgraph DOM["Dominio puro (sin E/S)"]
        COST[Motor de costos<br/>unidades · merma · margen]
        OPEX[Costo operativo]
        RULES[Evaluador de alertas]
      end
      NOTI[Notificador<br/>Nodemailer]
    end
  end

  DB[(PostgreSQL 18<br/>Prisma ORM 7)]
  SMTP[[Servidor SMTP<br/>Stalwart · 465 TLS<br/>Mailpit solo en contingencia local]]

  U -->|HTTPS| SPA
  SPA -->|"REST JSON /api/v1"| MW
  MW --> AUTH & ING & REC & INV & RH & GF & FAC & REP
  ING & REC & INV & FAC --> COST
  REP --> COST & OPEX
  ING & REC & INV --> RULES
  RULES --> NOTI
  AUTH & ING & REC & INV & RH & GF & FAC & REP -->|Prisma| DB
  NOTI -->|SMTP| SMTP
```

### Diagrama 2: aplicación + homelab + flujo de desarrollo

```mermaid
flowchart TB
  subgraph DEV["PC de desarrollo (Windows, LeanTsuki)"]
    J([Jorge<br/>director del proyecto])
    CO[Coordinador<br/>Claude Code · Opus 5.5<br/>checkout principal en dev]
    subgraph WT["Worktrees ../proyecto-final-wt/*"]
      W1[Trabajador<br/>OpenCode Go]
      W2[Trabajador<br/>OpenCode gratis]
      W3[Trabajador respaldo<br/>Claude Sonnet / Opus]
    end
    CT["Contingencia<br/>docker / podman compose<br/>app + postgres + mailpit"]
  end

  subgraph GH["GitHub (repo privado)"]
    DEVB[(rama dev)]
    MAINB[(rama main)]
    ISS[Issues de feedback]
    PR[PR dev → main]
  end

  subgraph LAN["Homelab · red local · *.home.tessdra.com (HTTPS)"]
    subgraph DEB["srv-debian · 192.168.87.30"]
      NPM[Nginx Proxy Manager<br/>certificado comodín *.home.tessdra.com<br/>https://costeo.home.tessdra.com]
      KUMA[Uptime Kuma]
      ADG[AdGuard DNS]
    end
    subgraph FED["srv-fedora · 192.168.87.31 · Podman rootless"]
      Q["Quadlet costeo.container<br/>:3006"]
      PG[(PostgreSQL 18<br/>red apps, compartido)]
      STW[[Stalwart · SMTP 465<br/>mail.home.tessdra.com<br/>red apps · host stalwart]]
      WM[SnappyMail webmail<br/>webmail.home.tessdra.com]
      BK[pg-dump 3:10 + Restic 3:30]
    end
  end

  TS{{Tailscale VPN}}
  USR([Usuarios remotos])

  J -->|instrucciones| CO
  CO -->|crea worktree y asigna modelo| W1 & W2 & W3
  W1 & W2 & W3 -->|git push HEAD:dev| DEVB
  CO -->|revisa dev| DEVB
  CO -->|abre| ISS
  ISS -->|feedback al mismo modelo| W1
  CO -->|abre| PR
  J -->|aprueba y mergea| PR
  PR --> MAINB
  MAINB -->|git pull + podman build| Q
  Q --> PG
  Q -->|"SMTPS 465 (alertas@)"| STW
  WM -->|IMAP| STW
  USR -.->|"ve la alerta (admin@)"| WM
  PG --> BK
  ADG -.->|DNS| NPM
  NPM -->|proxy| Q
  KUMA -.->|monitorea| Q
  USR --> TS --> NPM
  MAINB -.->|si el homelab falla| CT
```

## 2. Stack

Las versiones exactas se fijan en el scaffold (S0), usando la última versión estable de cada paquete y verificando la documentación vigente con context7. Fijadas en S0: Node 24 LTS, TypeScript 7.0, Express 5.3, Zod 4.6, **Prisma 7.10** (la 8 está en RC), Vite 8.4, Vitest 5.1, Biome 2.6, React 19.3.

| Capa | Tecnología | Motivo |
|------|------------|--------|
| Lenguaje | **TypeScript** (estricto) en todo el monorepo | Tipos compartidos entre API y web; menos errores en cálculos. |
| Runtime | **Node.js 24 LTS** | Ya instalado en la PC y disponible como imagen oficial. |
| API | **Express 5** | Es lo que muestra el diagrama original; simple y conocido. |
| Validación | **Zod** (esquemas en `packages/shared`) | Una sola definición para validar en la API y en los formularios. |
| ORM | **Prisma ORM 7** con `prisma.config.ts` y el adaptador `@prisma/adapter-pg` | Migraciones versionadas, cliente tipado. |
| Base de datos | **PostgreSQL 18** | Ya corre en srv-fedora; tipos `numeric` exactos para dinero. |
| Decimales | `Prisma.Decimal` / `decimal.js` | Exactitud monetaria (BR-02). |
| Auth | JWT (`jose`) + hash con **argon2** | Roles en el token; sin estado en el servidor. |
| Correo | **Nodemailer** sobre SMTP | Stalwart en producción; Mailpit en contingencia. |
| Exportación | **ExcelJS** (.xlsx) y **PDFKit** (PDF) | Generación en el servidor con los mismos números de la API. |
| Frontend | **React 19 + Vite**, React Router, TanStack Query | SPA rápida; caché de consultas e invalidación tras cambios de precio. |
| Gráficas | **Chart.js** + `react-chartjs-2` | Es lo que muestra el diagrama original. |
| Estilos | CSS moderno con tokens (custom properties); ver [DESIGN.md](DESIGN.md) | Control total del diseño, sin estética genérica. |
| Pruebas | **Vitest** (unitarias), **Supertest** (integración de la API), Playwright (humo de la UI, opcional) | Ver [TESTS.md](TESTS.md). |
| Calidad | **Biome** (lint + format), `tsc --noEmit` | Una sola herramienta rápida. |
| Paquetes | **pnpm** workspaces | Store compartido entre los worktrees. |
| CI | GitHub Actions: lint + typecheck + tests (con servicio Postgres) en cada push a `dev` y en cada PR | Evidencia automática para revisar. |
| Contenedor | Dockerfile multi-etapa (compatible con Podman) | Una imagen: la API sirve el build del frontend. |

## 3. Estructura del repositorio

```
.
├── apps/
│   ├── api/                  # Express + Prisma
│   │   ├── prisma/           # schema.prisma, migrations/, seed.ts
│   │   ├── prisma.config.ts
│   │   └── src/
│   │       ├── app.ts        # arma Express (testeable con Supertest)
│   │       ├── server.ts     # arranque + estáticos del frontend
│   │       ├── config/       # variables de entorno validadas con Zod
│   │       ├── middleware/   # auth, roles, errores, validación
│   │       ├── domain/       # lógica pura: costing/, opex/, alerts/, orders/, invoicing/
│   │       ├── modules/      # <modulo>/{router,service}.ts por módulo
│   │       └── lib/          # prisma, mailer, exportadores
│   └── web/                  # React + Vite
│       └── src/{routes,components,features/<modulo>,lib,styles}
├── packages/
│   └── shared/               # esquemas Zod, tipos, roles, constantes y catálogo de merma (waste-reference.ts)
├── deploy/
│   ├── fedora/               # costeo.container (Quadlet), costeo.env.example
│   └── README.md
├── docker/
│   └── entrypoint.sh         # migraciones y arranque del contenedor
├── docs/                     # specs (este archivo y demás)
├── compose.yaml              # contingencia: app + postgres + mailpit
├── Dockerfile
└── .githooks/ .claude/ .opencode/ AGENTS.md CLAUDE.md README.md
```

## 4. Capas e integración entre módulos

1. **Router** (por módulo): define las rutas, aplica `requireAuth` + `requireRole(...)` y valida `body`, `params` y `query` con Zod.
2. **Service**: orquesta. Lee y escribe con Prisma dentro de transacciones y llama al dominio.
3. **Dominio** (`src/domain`): **funciones puras sin E/S**. Es el núcleo de alto riesgo y lleva cobertura ≥ 90 %.
   - `costing`: conversión de unidades (BR-04/05), costo efectivo con merma (BR-10), costo de línea y de plato (BR-13), margen y precio sugerido (BR-17/19), consumo bruto por venta (BR-21).
   - API pública de `domain/costing/index.ts`: `convertToBaseUnit`, `calculateUnitCostBase`, `findCurrentPurchase`, `getCurrentUnitCost`, `calculateEffectiveUnitCost`, `calculateRecipeLineCost`, `calculateDishCost`, `calculateMargin`, `calculateSuggestedPrice` y `calculateGrossConsumption`. Las entradas monetarias y de cantidad usan `DecimalInput` (`string | Decimal`) y los resultados se mantienen como `Decimal`; `serializeMoney`, `serializeBaseUnitCost` y `serializePercentage` aplican *half-up* solo al presentar (BR-02). `calculateDishCost` devuelve `costStatus`, `cost`, `lines` y `missing`; un precio ausente produce `INCOMPLETO` y `cost: null` (BR-08). Los errores `CostingError` exponen `rule` para su traducción HTTP.
   - `packages/shared/src/waste-reference.ts`: catálogo documentado en MERMA.md y `resolveWaste`, que copia el porcentaje y determina `REFERENCIA` / `PERSONALIZADA` / `SIN_DEFINIR` sin enlazar ingredientes al catálogo (BR-11/11b).
   - `opex`: costo de personal (BR-28/29), gastos fijos prorrateados (BR-30), costo operativo (BR-31/32).
   - `alerts`: decide si una alerta debe activarse o resolverse (BR-22 a BR-24).
   - `orders`: transiciones válidas de una línea de orden (BR-21a) y cálculo de pérdidas (BR-38b).
   - `invoicing`: subtotal, impuesto según la venta de alcohol y total (BR-34).
4. **Errores**: un middleware central traduce los errores de dominio, validación y Prisma al formato estándar de [API.md](API.md#errores).

### Flujos clave entre módulos

- **Cambio de precio (O2):** `POST /ingredients/:id/purchases` → el servicio de compras registra la compra y el movimiento `ENTRADA` en una sola transacción → el evaluador de alertas recorre los platos que usan el ingrediente, recalcula su margen (el costo es derivado, BR-14) y activa o resuelve alertas → el notificador envía correo por las alertas nuevas, fuera de la transacción. En la web, TanStack Query invalida las consultas de platos y alertas.
- **Orden y venta (S4):** `POST /orders` toma la orden (líneas `TOMADA`, sin inventario) → `POST /orders/:n/send-to-kitchen`, en una transacción: congela precio y costo (BR-35) + movimientos `SALIDA_PREPARACION` (BR-21) → se evalúan las alertas de stock → correo. Luego `POST /orders/:n/invoice` emite la factura sin mover inventario. Si el cliente se va antes de la cocina, la línea se cancela sin movimiento; si se va después, se marca `PERDIDA` (BR-21a). La máquina de estados de la línea vive en `domain/orders`.
- **Dashboard (O3/O5):** `GET /reports/operating-cost?month=` y `GET /reports/profitability?from=&to=` usan `opex` y agregaciones SQL sobre las líneas de factura. Los exportadores reciben exactamente el mismo DTO.

### Integraciones externas

| Sistema | Protocolo | Uso | Configuración |
|---------|-----------|-----|---------------|
| PostgreSQL | TCP 5432 (red interna) | Persistencia | `DATABASE_URL` |
| SMTP: Stalwart (homelab) | **SMTPS 465, TLS implícito** (`SMTP_SECURE=true`); el 587 no está habilitado. Dentro de la red `apps` el host es `stalwart` | Correos de alertas, remitente `alertas@home.tessdra.com` | `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_TLS_INSECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `ALERT_EMAIL_TO` |
| SMTP: Mailpit (solo contingencia local) | SMTP 1025 sin TLS (`SMTP_SECURE=false`), bandeja web 8025 | Ver los correos de la demo sin homelab | mismas variables |
| Webmail SnappyMail (homelab) | HTTPS, `https://webmail.home.tessdra.com` | Stalwart solo es servidor; el webmail sirve para abrir el buzón `admin@` y mostrar en la demo que llegó la alerta | ninguna (no lo usa la app) |
| Navegador | HTTPS / HTTP | SPA + API en el mismo origen | `PUBLIC_URL`, `CORS_ORIGIN` |

### Variables de entorno (`.env.example`)

`NODE_ENV`, `PORT` (3000 dentro del contenedor), `DATABASE_URL`, `JWT_SECRET` (mínimo 32 caracteres; en producción no puede ser el valor de ejemplo de `.env.example` y no hay ninguna bandera que lo permita), `JWT_EXPIRES_IN` (número + `s`, `m`, `h` o `d`, p. ej. `8h`), `CORS_ORIGIN`, `PUBLIC_URL`, `TRUST_PROXY` (opcional: `'false'` por defecto, `'true'`, `'0'` (igual que `false`), un número de saltos como `1`, o una lista de IP/CIDR como `loopback, 10.0.0.0/8`; le dice a Express qué proxy de reenvío es de fiar para calcular `req.ip`), `WEB_DIST_PATH` (opcional: ruta del build de la SPA que sirve Express; por defecto `/app/apps/web/dist`, que es donde lo deja la imagen), `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_TLS_INSECURE` (`true` solo con `SMTP_HOST=stalwart` o la IP de Fedora: Stalwart presenta un certificado que no coincide con ese nombre; Nodemailer usa entonces `tls.rejectUnauthorized=false`; por defecto `false`; en ambos booleanos la cadena vacía, típica de compose con `${X:-}`, cuenta como variable ausente: `SMTP_SECURE` falla nombrándose y `SMTP_TLS_INSECURE` cae en su valor por defecto), `SMTP_USER` y `SMTP_PASS` (opcionales: vacías o ausentes = SMTP sin autenticación, como el Mailpit local; Stalwart sí las necesita), `SMTP_FROM`, `ALERT_EMAIL_TO`, `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` (opcional: vacía = contraseña generada; en producción no puede ser una de ejemplo), `SEED_INVENTARIO_PASSWORD` y `SEED_RRHH_PASSWORD` (igual). Variables que solo usa el compose de la contingencia: `POSTGRES_USER`, `POSTGRES_PASSWORD` y `POSTGRES_DB`. Opcionales y solo para el dev server de Vite: `API_PROXY_TARGET` (destino del proxy `/api`, por defecto `http://localhost:3000`) y `WEB_PORT` (por defecto 5173). Se validan con Zod al arrancar: si falta una requerida, la app no arranca y dice cuál falta.

### Una sola imagen: la API sirve la web

La imagen del `Dockerfile` lleva la API y el build de la SPA (ADR 3). En producción (`NODE_ENV=production`) Express monta el contenido de `WEB_DIST_PATH`:

- los archivos del build (`/assets/…`) se sirven como estáticos; los que tienen hash en el nombre se cachean un año (`immutable`), el `index.html` no, para que un despliegue nuevo se vea de inmediato;
- cualquier ruta que **no** empiece por `/api` ni por `/health` y no exista como archivo recibe el `index.html`, para que React Router resuelva del lado del cliente;
- una ruta **con extensión de archivo** que no exista (un asset roto) responde `404` en vez de devolver el `index.html`: si no, el navegador interpretaría el HTML como el asset pedido;
- las rutas de la API nunca reciben el `index.html`: `/api/v1/health` sigue siendo JSON y una ruta inexistente de la API responde `404` con el formato de errores de [API.md](API.md).

En desarrollo la web la sirve el dev server de Vite (`:5173`) y el contenedor no monta nada: `WEB_DIST_PATH` solo aplica cuando el build existe.

## 5. Herramientas de IA y MCP en el desarrollo

| Herramienta | Rol |
|-------------|-----|
| Claude Code (Opus 5.5) | **Coordinador**: planifica, crea los worktrees, asigna modelos, revisa, abre issues y PRs, mantiene TASKS y AI_LOG. |
| OpenCode (suscripción Go + modelos gratis) | **Trabajadores** principales en worktrees. |
| Claude Code (Sonnet / Opus 5.5) | Trabajador de respaldo. |
| MCP **Notion** | Consultar la documentación del homelab (puertos, servicios, runbook). |
| MCP **context7** | Documentación vigente de las librerías antes de escribir código. |
| `gh` CLI | Issues, PRs, etiquetas. |
| Skills del proyecto (`.claude/skills`) | `impeccable`, `unslop`, `modern-web-guidance` (UI); `tarea`, `worktree` (protocolo multiagente). |

Las reglas del flujo están en [AGENTS.md](../AGENTS.md#trabajo-multiagente).

## 6. Despliegue

### Producción: srv-fedora (homelab)

**Por qué Fedora:** es el servidor para cargas pesadas y desarrollo. Ya tiene PostgreSQL 18 en la red de Podman `apps` (con volcado diario y backup Restic), Quadlets, Tailscale y vigilancia cruzada desde Debian. Debian queda para los servicios críticos de la casa (circuito solar, 8 GB de RAM).

- **Imagen:** se construye en el servidor desde `main` (`git pull && podman build -t localhost/costeo:<versión> .`). El repo es privado, así que no se publica la imagen en ningún registro.
- **Quadlet** `deploy/fedora/costeo.container`: `Network=apps.network`, `Wants=/After=postgres.service`, `PublishPort=3006:3000`, `EnvironmentFile=%h/stacks/costeo/.env` (con permisos 600), `HealthCmd` sobre `GET /api/v1/health`.
- **Base de datos:** rol y base `costeo` en el PostgreSQL compartido (mismo patrón que n8n: `CREATE ROLE costeo LOGIN`, `CREATE DATABASE costeo OWNER costeo`, `REVOKE ALL ... FROM PUBLIC`). Las migraciones se aplican con `prisma migrate deploy` al arrancar el contenedor. Entra en el `pg_dumpall` de las 3:10.
- **Acceso:** **`https://costeo.home.tessdra.com`**, proxy en el Nginx Proxy Manager de Debian con el certificado comodín Let's Encrypt `*.home.tessdra.com` que ya existe (el proxy lo crea la tarea `deploy-fedora`). El puerto 3006 queda abierto en la LAN detrás de ese proxy. Los nombres `*.home.arpa` se están retirando: no se usan. Fuera de casa se entra por **Tailscale** (`srv-fedora:3006`). Uptime Kuma de Debian vigila `/api/v1/health`.
- **Correo:** **Stalwart** ya funciona en srv-fedora (panel `https://mail.home.tessdra.com`), en la misma red de Podman `apps` que la app y PostgreSQL: el contenedor lo alcanza como `stalwart:465` sin pasar por el firewall. Dominio de correo `home.tessdra.com`; cuentas `alertas@` (remitente), `admin@` (destino de alertas), `cocina@` y `rrhh@`. Las contraseñas están en el Bitwarden de Jorge, nunca en el repo. Stalwart solo ofrece el servidor, así que para **leer** el correo se instaló el webmail **SnappyMail** (`https://webmail.home.tessdra.com`). Probado el 10 dic: `alertas@` → `cocina@` por SMTPS 465 en unos 2 s, visible en el webmail. En el homelab no se usa Mailpit.
- **`.env` de producción** (`~/stacks/costeo/.env`, permisos 600):

  ```env
  SMTP_HOST=stalwart
  SMTP_PORT=465
  SMTP_SECURE=true
  SMTP_TLS_INSECURE=true
  SMTP_USER=alertas@home.tessdra.com
  SMTP_PASS=<desde Bitwarden>
  SMTP_FROM="Costeo <alertas@home.tessdra.com>"
  ALERT_EMAIL_TO=admin@home.tessdra.com
  PUBLIC_URL=https://costeo.home.tessdra.com
  CORS_ORIGIN=https://costeo.home.tessdra.com
  ```

  Fuera de la red `apps` (por ejemplo, desde la PC en desarrollo): `SMTP_HOST=192.168.87.31`, puerto 465, mismo ajuste de TLS.
- Los puertos quedan registrados en la página *Homelab* de Notion: app 3006 (comprobado libre el 10 dic). La base `costeo` todavía no existe en el PostgreSQL compartido: la crea `deploy-fedora`.

### Contingencia: PC de la presentación

`compose.yaml` en la raíz, compatible con `docker compose` y `podman compose`:

| Servicio | Imagen | Puerto local |
|----------|--------|--------------|
| `app` | build del `Dockerfile` | 3006 → 3000 |
| `db` | `postgres:18` | sin publicar (o 5433 para depurar) |
| `mail` | `axllent/mailpit` (solo contingencia local; en el homelab se usa Stalwart) | 8025 (bandeja web) |

`docker compose up -d --build` → migraciones + semilla del restaurante de ejemplo → `http://localhost:3006`. Objetivo: menos de 5 minutos (RNF-12). Llevar la imagen precargada (`docker save`) por si no hay internet.

Detalles del compose:

- **Orden de arranque:** `app` declara `depends_on: db: condition: service_healthy`, así que espera a que PostgreSQL acepte conexiones antes de empezar. El `entrypoint.sh` del contenedor aplica las migraciones (`prisma migrate deploy`, con reintentos si la base todavía no responde) y solo después arranca la API con `node apps/api/dist/server.js`.
- **Semilla:** tras migrar, `entrypoint.sh` ejecuta `apps/api/dist/bootstrap.js` (compilado con esbuild junto al servidor: la imagen no lleva `tsx`). Crea el primer ADMIN con `SEED_ADMIN_EMAIL`/`SEED_ADMIN_PASSWORD` si no existe (sin contraseña, genera una aleatoria y la muestra una sola vez en el log; con `NODE_ENV=production` rechaza las contraseñas de ejemplo, también en `env.ts`) y, solo con `SEED_DEMO=true`, siembra "Taberna El Olivar Demo" (DATABASE.md §7). Ambos pasos son idempotentes; si fallan, la API arranca igual y el error queda en el log. El CI comprueba el login del ADMIN y `GET /dishes` sobre la imagen sembrada.
- **Secretos:** todos vienen de `.env` (fichero no versionado, valores ficticios de ejemplo en `.env.example`). `JWT_SECRET` en producción no puede ser el valor de ejemplo (`apps/api/src/config/env.ts` lo rechaza) y no hay bandera que lo permita: el compose **exige** `JWT_SECRET` y `POSTGRES_PASSWORD` (sintaxis `:?` de compose), así que se niega a arrancar si falta alguno. Genera el secreto con `openssl rand -base64 48`.
- **Puertos:** se publican solo en `127.0.0.1` (`127.0.0.1:3006:3000`, `127.0.0.1:8025:8025`, `127.0.0.1:1025:1025`): la app y la bandeja de correo no quedan expuestas a la red local. En el homelab el proxy publica el 3006.
- **Correo:** el compose apunta al Mailpit (`SMTP_HOST=mailpit`, puerto 1025, sin TLS ni autenticación). En el homelab se cambia a Stalwart por SMTPS 465.
- **Proxy de reenvío:** `TRUST_PROXY` va en `false` (en local no hay proxy delante). En el homelab, detrás del Nginx Proxy Manager, va en `1` (un solo salto): sin eso, `req.ip` sería la IP del proxy y el límite de intentos de login (BR-44) bloquearía a todos los usuarios a la vez.

#### La imagen (`Dockerfile`)

Multi-etapa, sobre `node:24-bookworm-slim`:

| Etapa | Qué hace |
|-------|----------|
| `deps` | `corepack` activa pnpm 10.15.0 y `pnpm install --frozen-lockfile` (instalación con las devDependencies, para poder compilar). |
| `build` | `prisma generate`, build de la API (bundle ESM en `apps/api/dist/server.js`) y build de la SPA (`apps/web/dist`). |
| `prod-deps` | `pnpm install --frozen-lockfile --prod --filter api...`: solo dependencias de producción. |
| `runtime` | Copia las dependencias de producción y los artefactos de build, corre como el usuario `node` (sin privilegios) y define el `HEALTHCHECK` contra `/api/v1/health`. |

Detalles que importan:

- **`argon2` es un módulo nativo**: el paquete trae el binario precompilado (`prebuilds/linux-x64`) y la etapa final lo instala desde el mismo lockfile, así que carga sin herramientas de compilación en la imagen final.
- **`prisma` es dependencia normal de la API** (no de desarrollo): el contenedor necesita el CLI para aplicar las migraciones al arrancar.
- **`openssl` está instalado** en las etapas que ejecutan Prisma (`deps`, `build`, `prod-deps` y `runtime`): sin él, Prisma avisa `failed to detect the libssl/openssl version` y puede elegir un binario de motor que no funciona en Debian bookworm (OpenSSL 3).
- **`tsconfig.base.json` se copia a la etapa `build`**: los tres paquetes lo extienden y, sin él, `prisma generate` falla con `File '../../tsconfig.base.json' not found`.
- **`prisma.config.ts`** viaja a la imagen: el CLI lo carga para ubicar el esquema y las migraciones. La URL de la base sale de `DATABASE_URL` (no de un `.env` dentro de la imagen).
- **El cliente de Prisma va dentro del bundle**: esbuild empaqueta `apps/api/generated/prisma`, así que la imagen final no necesita copiar esa carpeta.
- **Healthcheck** con el `fetch` que trae Node 24: la imagen no necesita `wget` ni `curl` instalados.
- **`.dockerignore`** deja fuera `node_modules`, `dist`, `coverage`, `.git`, `.env*`, `docs` y las carpetas de los agentes: al contexto de build solo va lo que hace falta, y ningún secreto entra en la imagen.

El CI (`.github/workflows/ci.yml`, job `contenedor`) construye la imagen en cada push a `dev` y en cada PR, y comprueba que arranca, aplica las migraciones contra el PostgreSQL del runner (con `--add-host=host.docker.internal:host-gateway`, porque el runner no resuelve ese nombre), responde en `/api/v1/health`, carga `argon2` y corre como usuario no root. No publica la imagen en ningún registro.

## 7. Decisiones de arquitectura (ADR breves)

| # | Decisión | Alternativa descartada | Motivo |
|---|----------|------------------------|--------|
| 1 | El costo del plato es derivado (se calcula al leer) | Guardar el costo y recalcularlo con disparadores | Nunca queda desactualizado (O2); el volumen es pequeño. |
| 2 | Las líneas de orden congelan precio y costo al pasar a cocina, y la factura los copia | Recalcular el histórico | Los reportes históricos no cambian (BR-35). |
| 3 | Una sola imagen (la API sirve la SPA) | Dos contenedores (nginx + api) | Despliegue y contingencia más simples. |
| 4 | Dominio puro separado de Express y Prisma | Lógica dentro de los controladores | El riesgo alto se prueba sin base de datos. |
| 5 | PostgreSQL compartido en Fedora | Un Postgres propio en el Quadlet | Reutiliza los backups y el monitoreo; ahorra RAM (12 GB). |
| 6 | Correo fuera de la transacción | Enviar dentro de la transacción | Si el SMTP falla, la operación no se cae (BR-25). |
| 7 | El inventario sale al pasar a "En cocina", no al facturar | Descontar al facturar | Replica el punto sin retorno de una cocina real: lo preparado no vuelve al inventario aunque no se cobre (BR-21); las pérdidas quedan visibles. |
