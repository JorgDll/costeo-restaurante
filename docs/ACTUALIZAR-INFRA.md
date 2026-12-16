> ✅ **Hecho el 15 dic 2026** (coordinador, Claude Code · Opus 5.5). Las correcciones están aplicadas en las specs; se conserva como registro. Pendiente para cuando exista: `.env.example` (tarea `contenedor`).

# Actualizar la documentación al homelab actual (10 dic 2026)

> **Para el agente que retome el proyecto.** El homelab cambió después de escribir las specs. Esta lista
> recoge lo que hay que corregir en la documentación y lo que ya está listo en la infraestructura.
> Es solo documentación y configuración: no cambia ninguna regla de negocio. Al terminar, registra el
> cambio en `docs/CHANGELOG.md` y en `docs/AI_LOG.md`, y borra este archivo o márcalo como hecho.

## Lo que cambió en el homelab

| Antes (en las specs) | Ahora (real) |
|---|---|
| Dominio `*.home.arpa`, por HTTP | **`*.home.tessdra.com` con HTTPS válido** (certificado comodín Let's Encrypt en el Nginx Proxy Manager de Debian). Los `.home.arpa` siguen funcionando unos días, pero se van a retirar. |
| `costeo.home.arpa` | **`https://costeo.home.tessdra.com`**. El proxy todavía no existe: lo crea la tarea `deploy-fedora`. |
| Stalwart «planificado», `mail.home.arpa` | **Stalwart instalado y funcionando** en srv-fedora (v1, panel `https://mail.home.tessdra.com`). |
| SMTP 587 con STARTTLS | **SMTP 465 con TLS implícito** (`SMTP_SECURE=true`). El 587 no está habilitado. |
| Mailpit como contingencia del homelab | En el homelab ya **no hace falta Mailpit**. Se queda solo para `docker compose` en local, en la contingencia de la demo. |
| Ver los correos: no definido | **Webmail SnappyMail** en `https://webmail.home.tessdra.com`. Sirve para enseñar en la demo que llegó la alerta. |

## Correo: lo que ya está creado

- **Dominio de correo:** `home.tessdra.com`.
- **Cuentas** (las contraseñas están en el Bitwarden de Jorge, carpeta «Homelab»; nunca en el repo):
  - `alertas@home.tessdra.com`: remitente del backend (`SMTP_USER` / `SMTP_FROM`).
  - `admin@home.tessdra.com`: dueño o administrador (`ALERT_EMAIL_TO`).
  - `cocina@home.tessdra.com`: encargado de cocina e inventario.
  - `rrhh@home.tessdra.com`: encargado de RRHH.
- **Red interna:** Stalwart está en la red de Podman **`apps`**, la misma que el PostgreSQL compartido y que el futuro `costeo.container`. Desde el contenedor de la app se llega como **`stalwart`**, sin pasar por el firewall.
- **Probado el 10 dic:** correo de `alertas@` a `cocina@` por SMTPS 465 entregado en unos 2 s, y visible en el webmail.

### Variables de entorno para producción (srv-fedora, `~/stacks/costeo/.env`, permisos 600)

```env
SMTP_HOST=stalwart
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=alertas@home.tessdra.com
SMTP_PASS=<desde Bitwarden>
SMTP_FROM="Costeo <alertas@home.tessdra.com>"
ALERT_EMAIL_TO=admin@home.tessdra.com
PUBLIC_URL=https://costeo.home.tessdra.com
CORS_ORIGIN=https://costeo.home.tessdra.com
```

- **Certificado:** dentro de la red `apps`, Stalwart presenta un certificado propio que no coincide con el nombre `stalwart`. Por eso Nodemailer necesita `tls: { rejectUnauthorized: false }` **solo cuando `SMTP_HOST=stalwart`**. Hazlo configurable (p. ej. `SMTP_TLS_INSECURE=true`), no lo dejes fijo en el código.
- **Fuera de la red `apps`**, por ejemplo desde la PC en desarrollo: `SMTP_HOST=192.168.87.31`, puerto 465, con el mismo ajuste de TLS.

## Archivos que hay que corregir

| Archivo | Qué cambiar |
|---|---|
| `docs/ARCHITECTURE.md` | Diagramas mermaid: `home.arpa` → `home.tessdra.com`, NPM `costeo.home.tessdra.com` con HTTPS, `STW[[Stalwart<br/>mail.home.tessdra.com]]` y añadir el webmail. Tabla de integraciones: SMTP **465 TLS** (no 587 STARTTLS). En la sección de despliegue, quitar «planificado» y «mientras no exista»: Stalwart ya existe y está en la red `apps`. Añadir `SMTP_TLS_INSECURE` a la lista de variables. |
| `docs/API.md` | URL del homelab: `https://costeo.home.tessdra.com/api/v1`. |
| `docs/BUSINESS_RULES.md` (BR-25) | «Stalwart en el homelab» se mantiene. Aclarar que el remitente es `alertas@home.tessdra.com` y que Mailpit es solo para la contingencia local. |
| `docs/ACCEPTANCE_CRITERIA.md` | AC-INF-03: añadir que el proxy `https://costeo.home.tessdra.com` responde 200 con certificado válido. Añadir un criterio: la alerta llega al buzón de `admin@` y se ve en el webmail. |
| `docs/PRD.md` | RNF-08: mencionar el acceso por HTTPS con `home.tessdra.com`. |
| `docs/TASKS.md` | Tarea `deploy-fedora`: añadir el proxy en NPM con el certificado comodín existente (`*.home.tessdra.com`), el monitor de Uptime Kuma y la tarjeta en Homepage. Quitar lo de instalar Stalwart: ya está hecho. |
| `README.md` | Nota de producción: URL `https://costeo.home.tessdra.com` y webmail para ver las alertas. Mailpit (`:8025`) queda solo para la contingencia local. |
| `.env.example` (cuando exista) | Valores de ejemplo de la contingencia local (Mailpit `localhost:1025`, `SMTP_SECURE=false`), con un comentario que remita a este documento para producción. |
| `docs/diagrams/arquitectura-original.png` | Es el diagrama original de la entrega: **no lo edites**. Si haces uno nuevo, guárdalo como `arquitectura-final` y usa los nombres nuevos. |

## Lo que sigue igual

- **Puerto de la app:** 3006 en srv-fedora (comprobado libre el 10 dic). La base de datos `costeo` todavía no existe en el PostgreSQL compartido.
- **Fuera de casa:** acceso por **Tailscale**.
- **Homelab:** no lo toques sin que Jorge lo pida (`AGENTS.md`). La tarea `deploy-fedora` la supervisa Jorge.

## Ojo con el plazo

La entrega es el **16 dic 2026** y las 22 tareas de `docs/TASKS.md` siguen en 🟡. Haz estas correcciones de documentación en un solo commit corto y dedica el tiempo al código. El correo es lo único de infraestructura que ya está resuelto.
