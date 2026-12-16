#!/bin/sh
# Script de entrada del contenedor: aplica las migraciones y arranca la API.
#
# - `prisma migrate deploy` aplica las migraciones pendientes (nunca crea
#   tablas: en producción el esquema solo cambia por una migración versionada,
#   docs/DATABASE.md).
# - Si la base todavía no acepta conexiones, se reintenta unos cuantos veces:
#   en el homelab PostgreSQL puede tardar un poco más que la app.
# - Después de migrar, `dist/bootstrap.js` (compilado con esbuild: la imagen no
#   lleva tsx) crea el primer ADMIN si hay SEED_ADMIN_EMAIL y SEED_ADMIN_PASSWORD
#   y no existe, y siembra la demo "Fonda La Tinaja Demo" solo si SEED_DEMO=true
#   (datos ficticios, BR-46). Ambos pasos son idempotentes. Si fallan, la API
#   arranca igual y el error queda en el log.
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

echo "[entrada] migraciones aplicadas."

BOOTSTRAP="$API_DIR/dist/bootstrap.js"
if [ -f "$BOOTSTRAP" ] && { [ -n "${SEED_ADMIN_PASSWORD:-}" ] || [ "${SEED_DEMO:-false}" = "true" ]; }; then
  echo "[entrada] preparando el administrador (SEED_DEMO=${SEED_DEMO:-false})…"
  if ! (cd "$APP_DIR" && node "$BOOTSTRAP"); then
    echo "[entrada] el arranque de datos falló; la API arranca igual (revisa el log de arriba)." >&2
  fi
fi

echo "[entrada] arrancando la API…"
cd "$APP_DIR"
exec "$@"
