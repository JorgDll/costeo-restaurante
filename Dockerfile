# syntax=docker/dockerfile:1
#
# Imagen única del proyecto: la API de Express sirve también el build de la
# SPA (ADR 3 de docs/ARCHITECTURE.md §7). Multi-etapa para que la imagen
# final no lleve las devDependencies.
#
# Compatible con Docker y con Podman: solo instrucciones estándar.
#
# Etapas:
#   deps     → instala las dependencias con el lockfile (pnpm + corepack).
#   build    → genera el cliente de Prisma y compila la API y la web.
#   prod-deps→ reinstala solo las dependencias de producción.
#   runtime  → imagen final: usuario sin privilegios y script de entrada.
#
# OpenSSL: Prisma lo necesita para detectar la versión de libssl (avisa
# "failed to detect the libssl/openssl version" si no lo encuentra) y el
# motor de migraciones lo usa al arrancar. Se instala en las etapas que
# ejecutan Prisma.

# ---------------------------------------------------------------------------
# Etapa 1: dependencias (con las de desarrollo, para poder compilar).
# ---------------------------------------------------------------------------
FROM node:24-bookworm-slim AS deps

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
ENV CI=true

WORKDIR /app

# OpenSSL: el postinstall de @prisma/engines lo busca para detectar la versión
# de libssl. Sin él, Prisma avisa y puede fallar al detectar el motor.
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*

# pnpm por corepack, con la versión fijada en package.json (packageManager).
RUN corepack enable && corepack prepare pnpm@10.15.0 --activate

# Primero solo los manifiestos: la capa de dependencias se reutiliza mientras
# no cambien los package.json ni el lockfile.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY scripts/prepare.mjs ./scripts/prepare.mjs
COPY apps/api/package.json ./apps/api/
COPY apps/web/package.json ./apps/web/
COPY packages/shared/package.json ./packages/shared/

RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile

# ---------------------------------------------------------------------------
# Etapa 2: build (genera el cliente de Prisma y compila API y web).
# ---------------------------------------------------------------------------
FROM node:24-bookworm-slim AS build

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
ENV CI=true

WORKDIR /app

# OpenSSL: `prisma generate` lo necesita para detectar la versión de libssl.
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*

RUN corepack enable && corepack prepare pnpm@10.15.0 --activate

COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=deps /app/apps/web/node_modules ./apps/web/node_modules
COPY --from=deps /app/packages/shared/node_modules ./packages/shared/node_modules

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# Los tres paquetes extienden `tsconfig.base.json`: sin este fichero, Prisma
# y TypeScript no encuentran la configuración base (refs #4).
COPY tsconfig.base.json ./
COPY apps/api ./apps/api
COPY apps/web ./apps/web
COPY packages/shared ./packages/shared

# Cliente de Prisma (el que usa la API y el CLI de migraciones).
RUN pnpm --filter api exec prisma generate

# Build de la API (bundle ESM en apps/api/dist/server.js) y de la SPA
# (apps/web/dist, que la API sirve en producción).
RUN pnpm --filter api build && pnpm --filter web build

# ---------------------------------------------------------------------------
# Etapa 3: dependencias de producción (sin devDependencies).
# ---------------------------------------------------------------------------
FROM node:24-bookworm-slim AS prod-deps

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
ENV CI=true

WORKDIR /app

# OpenSSL: el postinstall de @prisma/engines lo busca para detectar la versión
# de libssl del motor de migraciones.
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*

RUN corepack enable && corepack prepare pnpm@10.15.0 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY scripts/prepare.mjs ./scripts/prepare.mjs
COPY apps/api/package.json ./apps/api/
COPY apps/web/package.json ./apps/web/
COPY packages/shared/package.json ./packages/shared/

# Solo producción. `prisma` (el CLI) es dependencia normal de la API porque
# el contenedor aplica las migraciones al arrancar; `argon2` trae el binario
# nativo (linux-x64) que usa la imagen final.
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --prod --filter api...

# ---------------------------------------------------------------------------
# Etapa 4: imagen final.
# ---------------------------------------------------------------------------
FROM node:24-bookworm-slim AS runtime

ENV NODE_ENV=production
ENV PORT=3000
# Ruta del build de la SPA que sirve Express (apps/api/src/config/env.ts).
ENV WEB_DIST_PATH=/app/apps/web/dist

WORKDIR /app

# OpenSSL: el motor de Prisma (el que aplica las migraciones al arrancar)
# lo necesita para detectar la versión de libssl. Sin él, Prisma avisa
# "failed to detect the libssl/openssl version" y el motor elige un binario
# que puede no funcionar en Debian bookworm (OpenSSL 3).
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*

# Dependencias de producción (con sus enlaces simbólicos dentro de
# node_modules/.pnpm: se copian tal cual para no romperlos). El filtro
# `api...` instala la API y el paquete compartido que usa.
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=prod-deps /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=prod-deps /app/packages/shared/node_modules ./packages/shared/node_modules

# Código y artefactos de build.
COPY --from=build /app/apps/api/package.json ./apps/api/package.json
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/apps/api/prisma ./apps/api/prisma
COPY --from=build /app/apps/api/prisma.config.ts ./apps/api/prisma.config.ts
COPY --from=build /app/apps/web/dist ./apps/web/dist
# El paquete compartido: el bundle de la API ya lo incluye, pero se copia su
# manifiesto para que el enlace simbólico de node_modules no quede colgando.
# Su node_modules es el de producción, que ya viene de la etapa prod-deps.
COPY --from=build /app/packages/shared/package.json ./packages/shared/package.json

# Script de entrada: aplica las migraciones y arranca la API.
COPY docker/entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/entrypoint.sh

# Usuario sin privilegios (la imagen de node ya trae el usuario `node`).
RUN chown -R node:node /app
USER node

EXPOSE 3000

# Healthcheck contra /api/v1/health. Usa el `fetch` que trae Node 24: así la
# imagen no depende de que `wget` o `curl` estén instalados.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
CMD ["node", "apps/api/dist/server.js"]
