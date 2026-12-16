import { existsSync } from "node:fs";
import { join, normalize, resolve, sep } from "node:path";
import express, { type Express, type Request, type Response } from "express";

/**
 * serving del frontend (SPA) desde Express: una sola imagen para la API y la
 * web (docs/ARCHITECTURE.md §2 y §6, ADR 3).
 *
 * Reglas:
 * - Las rutas que empiezan por `/api` o `/health` nunca devuelven el
 *   `index.html`: son de la API y deben responder JSON (o 404 con el formato
 *   de errores de docs/API.md).
 * - Las rutas con extensión de archivo que no existe (un asset roto)
 *   tampoco reciben el `index.html`: responden 404. Si no, el navegador
 *   interpretaría el HTML como el asset pedido (refs #4).
 * - Las demás rutas que no corresponden a un archivo del build devuelven el
 *   `index.html`, para que el enrutador del cliente (React Router) resuelva.
 * - Si el build no existe, la app responde un mensaje claro en vez de un 500
 *   silencioso: en desarrollo se usa el dev server de Vite.
 */

/** Prefijos que pertenecen a la API: nunca reciben el `index.html`. */
const API_PREFIXES = ["/api", "/health"];

/**
 * Extensiones que delatan un archivo: si la ruta termina en una de ellas, es
 * un archivo (un asset, un `.json`, un `.txt`…), no una ruta del enrutador
 * del cliente. Un archivo que no existe debe responder 404, no el
 * `index.html`: si no, un asset roto devuelve HTML y el navegador lo
 * interpreta como JavaScript (refs #4).
 */
const FILE_EXTENSIONS = [
  ".js",
  ".mjs",
  ".cjs",
  ".css",
  ".map",
  ".json",
  ".txt",
  ".xml",
  ".webmanifest",
  ".svg",
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".avif",
  ".ico",
  ".woff",
  ".woff2",
  ".ttf",
  ".eot",
  ".otf",
  ".pdf",
  ".wasm",
  ".html",
];

/** ¿La ruta parece la de un archivo (tiene extensión de archivo)? */
export function looksLikeFilePath(path: string): boolean {
  const lastSegment = path.slice(path.lastIndexOf("/") + 1);
  const dot = lastSegment.lastIndexOf(".");
  if (dot <= 0) return false;
  return FILE_EXTENSIONS.includes(lastSegment.slice(dot).toLowerCase());
}

/** ¿La ruta es de la API (y por tanto no debe caer en la SPA)? */
export function isApiPath(path: string): boolean {
  const normalized = path === "/" ? "/" : path.replace(/\/+$/, "");
  return API_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`),
  );
}

/** Evita que `..` salga de la raíz del build al resolver un archivo estático. */
function safeJoin(root: string, requestPath: string): string | null {
  const decoded = (() => {
    try {
      return decodeURIComponent(requestPath);
    } catch {
      return null;
    }
  })();
  if (decoded === null || decoded.includes("\0")) return null;
  const target = resolve(root, `.${normalize(decoded)}`);
  const rootWithSep = resolve(root) + sep;
  if (target !== resolve(root) && !target.startsWith(rootWithSep)) return null;
  return target;
}

export interface StaticWebOptions {
  /** Ruta del build de la SPA (`apps/web/dist` en el contenedor). */
  distPath: string;
}

/**
 * Monta el build de la SPA en la app. Devuelve el middleware para poder
 * probarlo con Supertest, o `null` si el build no existe (la API sigue
 * funcionando sola, como en desarrollo).
 */
export function mountStaticWeb(app: Express, options: StaticWebOptions): Express | null {
  const root = resolve(options.distPath);
  if (!existsSync(join(root, "index.html"))) return null;

  // Los assets con hash en el nombre se pueden cachear para siempre; el
  // `index.html` no, para que un despliegue nuevo se vea de inmediato.
  app.use(
    express.static(root, {
      index: false,
      maxAge: "1h",
      setHeaders: (res, filePath) => {
        if (filePath.includes(`${sep}assets${sep}`)) {
          res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        } else {
          res.setHeader("Cache-Control", "no-cache");
        }
      },
    }),
  );

  // Fallback de la SPA: cualquier ruta que no sea de la API y no exista como
  // archivo recibe el `index.html` (React Router resuelve del lado del cliente).
  app.use((req: Request, res: Response, next) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      next();
      return;
    }
    if (isApiPath(req.path)) {
      next();
      return;
    }
    const target = safeJoin(root, req.path);
    if (target !== null && existsSync(target) && !existsSync(join(target, "index.html"))) {
      // Es un archivo que existe pero no es el index: lo sirve express.static
      // (este middleware corre después), así que no lo interceptamos.
      next();
      return;
    }
    // Un archivo que no existe (un asset roto) no debe devolver el
    // `index.html`: el navegador lo interpretaría como el asset pedido.
    if (looksLikeFilePath(req.path)) {
      next();
      return;
    }
    res.sendFile(join(root, "index.html"), (error) => {
      if (error) next(error);
    });
  });

  return app;
}
