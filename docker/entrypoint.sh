#!/bin/sh
# Script de entrada del contenedor: aplica las migraciones y arranca la API.
#
# - `prisma migrate deploy` aplica las migraciones pendientes (nunca crea
#   tablas: en producción el esquema solo cambia por una migración versionada,
#   docs/DATABASE.md).
# - Si la base todavía no acepta conexiones, se reintenta unos cuantos veces:
#   en el homelab PostgreSQL puede tardar un poco más que la app.
# - La semilla NO se ejecuta aquí: los datos de ejemplo son de la demo local
#   (BR-46) y se siembran a mano o con `db:seed` en desarrollo.
set -e

APP_DIR="${APP_DIR:-/app}"
API_DIR="$APP_DIR/apps/api"
PRISMA_BIN="$API_DIR/node_modules/.bin/prisma"
ATTEMPTS="${MIGRATE_ATTEMPTS:-10}"
WAIT_SECONDS="${MIGRATE_WAIT_SECONDS:-3}"

cd "$API_DIR"

echo "[entrada] aplicando migraciones (Prisma migrate deploy)…"
attempt=1
until "$PRISMA_BIN" migrate deploy; do
  if [ "$attempt" -ge "$ATTEMPTS" ]; then
    echo "[entrada] la base de datos no está disponible tras $ATTEMPTS intentos; se aborta." >&2
    exit 1
  fi
  echo "[entrada] la migración falló (intento $attempt/$ATTEMPTS); se reintenta en ${WAIT_SECONDS}s…" >&2
  attempt=$((attempt + 1))
  sleep "$WAIT_SECONDS"
done

echo "[entrada] migraciones aplicadas; arrancando la API…"
cd "$APP_DIR"
exec "$@"
