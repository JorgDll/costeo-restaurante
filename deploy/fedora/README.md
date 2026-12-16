# Despliegue en srv-fedora (homelab)

Producción del sistema de costeo en el homelab. Corre en `srv-fedora` (192.168.87.31) con Podman sin root, usuario `admin-lean`, como un Quadlet en la red `apps`. Comparte el PostgreSQL 18 y el Stalwart que ya existen y se publica en **https://costeo.home.tessdra.com** a través del Nginx Proxy Manager de `srv-debian`. Decisiones y contexto en [ARCHITECTURE.md §6](../../docs/ARCHITECTURE.md#6-despliegue).

| Pieza | Dónde |
|-------|-------|
| Quadlet | `~/.config/containers/systemd/costeo.container` (copia de [costeo.container](costeo.container)) |
| Secretos | `~/stacks/costeo/.env`, `chmod 600`, plantilla en [costeo.env.example](costeo.env.example) |
| Imagen | `localhost/costeo:<versión>`, construida en la PC desde `main` (el servidor no tiene `git` y el repo es privado) |
| Base | rol y base `costeo` en el contenedor `postgres`, incluida en el `pg_dumpall` diario |
| Puerto | `3006` en el host → `3000` en el contenedor |

## 1. Construir y copiar la imagen (en la PC)

```sh
git checkout main && git pull
docker build -t localhost/costeo:0.2.1 .
docker save localhost/costeo:0.2.1 | ssh admin-lean@192.168.87.31 podman load
```

## 2. Base de datos (una sola vez)

En el servidor se genera la contraseña del rol y se guarda directamente en el `.env`, sin mostrarla:

```sh
mkdir -p ~/stacks/costeo && chmod 700 ~/stacks/costeo
PGPASS=$(openssl rand -hex 24)
podman exec -i postgres psql -U postgres -v ON_ERROR_STOP=1 <<SQL
CREATE ROLE costeo LOGIN PASSWORD '$PGPASS';
CREATE DATABASE costeo OWNER costeo;
REVOKE ALL ON DATABASE costeo FROM PUBLIC;
SQL
```

## 3. Secretos (`~/stacks/costeo/.env`)

Se copia [costeo.env.example](costeo.env.example) y se reemplaza cada `<…>`:

- `DATABASE_URL` lleva `$PGPASS`.
- `JWT_SECRET` sale de `openssl rand -base64 48`.
- Las contraseñas `SEED_*` salen de `openssl rand -base64 18`.
- `SMTP_PASS` es la de `alertas@home.tessdra.com`, del Bitwarden de Jorge.

```sh
chmod 600 ~/stacks/costeo/.env
```

Para leer después la contraseña del ADMIN de la demo: `grep ^SEED_ADMIN_PASSWORD ~/stacks/costeo/.env`.

## 4. Instalar y arrancar el Quadlet

```sh
cp costeo.container ~/.config/containers/systemd/
systemctl --user daemon-reload
systemctl --user start costeo
journalctl --user -u costeo -f        # migraciones, semilla y "escuchando"
curl -fsS http://127.0.0.1:3006/api/v1/health
```

Al arrancar, el contenedor aplica `prisma migrate deploy`, crea el primer ADMIN y, con `SEED_DEMO=true`, siembra la demo. Todo es idempotente.

## 5. Firewall (una sola vez, con sudo)

firewalld de srv-fedora no deja pasar el 3006 desde la LAN hasta que se abre:

```sh
sudo firewall-cmd --permanent --add-port=3006/tcp && sudo firewall-cmd --reload
```

## 6. Proxy y monitoreo

- **Nginx Proxy Manager** (srv-debian): Proxy Host `costeo.home.tessdra.com` → `http://192.168.87.31:3006`, con el certificado comodín `*.home.tessdra.com`, *Force SSL* y *Block Common Exploits*. Activa también *Websockets Support*; no hace falta, pero no estorba.
- **Uptime Kuma**: monitor HTTP sobre `https://costeo.home.tessdra.com/api/v1/health` cada 60 s.
- **Notion · Homelab**: el puerto 3006 pasa a ✅.

## Actualizar a una versión nueva

1. Repite el paso 1 con la etiqueta nueva.
2. Cambia `Image=` en el Quadlet.
3. Ejecuta `systemctl --user daemon-reload && systemctl --user restart costeo`. Las migraciones nuevas se aplican solas.

**Volver atrás:** restaura la etiqueta anterior en `Image=` y reinicia. Antes de una migración que cambie el esquema, conviene tener a mano el volcado del día (`pg_dumpall` de las 3:10).
