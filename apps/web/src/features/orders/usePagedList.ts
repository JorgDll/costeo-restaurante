import type { Paginated } from "@costeo/shared";
import { type DependencyList, useState } from "react";
import { useResource } from "../../lib/useResource";

export interface PagedList<T> {
  /** Lo cargado hasta ahora (primera página y las que se pidieron con "Ver más"). */
  items: T[] | undefined;
  total: number;
  loading: boolean;
  error: unknown;
  reload: () => void;
  hasMore: boolean;
  loadingMore: boolean;
  moreError: unknown;
  loadMore: () => void;
}

/**
 * Lista paginada en el servidor: pide solo la primera página y las siguientes
 * a demanda. El historial de órdenes y facturas crece todos los días; bajarlo
 * entero en cada visita no escala. Al cambiar las dependencias (el filtro)
 * vuelve a la primera página.
 */
export function usePagedList<T>(
  load: (page: number, signal?: AbortSignal) => Promise<Paginated<T>>,
  deps: DependencyList,
): PagedList<T> {
  const first = useResource((signal) => load(1, signal), deps, { keepPrevious: true });
  // Las páginas agregadas valen solo para la primera página de la que salieron:
  // otro filtro o una recarga traen otra `first.data` y se descartan solas.
  const [more, setMore] = useState<{ base: Paginated<T>; items: T[] } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<unknown>(null);

  const base = first.data;
  const extra = more !== null && more.base === base ? more.items : [];
  const items = base ? [...base.data, ...extra] : undefined;
  const total = base?.total ?? 0;

  const loadMore = () => {
    if (!base) return;
    const page = 2 + Math.ceil(extra.length / Math.max(base.pageSize, 1));
    setLoadingMore(true);
    setMoreError(null);
    load(page)
      .then((res) => setMore({ base, items: [...extra, ...res.data] }))
      .catch((error: unknown) => setMoreError(error))
      .finally(() => setLoadingMore(false));
  };

  return {
    items,
    total,
    loading: first.loading,
    error: first.error,
    reload: first.reload,
    hasMore: items !== undefined && items.length < total,
    loadingMore,
    moreError,
    loadMore,
  };
}
