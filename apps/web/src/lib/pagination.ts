import type { Paginated } from "@costeo/shared";
import { apiGet } from "./api";

/** Máximo `pageSize` que acepta la API (docs/API.md). */
export const MAX_PAGE_SIZE = 100;

/**
 * Tope defensivo de páginas: 50 × 100 = 5 000 filas, muy por encima de lo
 * que tiene un restaurante. Evita un bucle infinito si la API devolviera un
 * `total` inconsistente.
 */
export const MAX_PAGES = 50;

/**
 * Pide todas las páginas de un listado y las junta. `path(page)` arma la ruta
 * con `page` y `pageSize=MAX_PAGE_SIZE`.
 */
export async function fetchAllPages<T>(
  path: (page: number) => string,
  signal?: AbortSignal,
): Promise<T[]> {
  const all: T[] = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const res = await apiGet<Paginated<T>>(path(page), signal);
    all.push(...res.data);
    if (all.length >= res.total || res.data.length === 0) break;
  }
  return all;
}
