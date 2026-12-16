import { type DependencyList, useCallback, useEffect, useRef, useState } from "react";

export interface Resource<T> {
  data: T | undefined;
  error: unknown;
  loading: boolean;
  /** Vuelve a pedir los datos (p. ej. tras guardar o con "Reintentar"). */
  reload: () => void;
  /** Reemplaza los datos en memoria con la respuesta de una escritura. */
  setData: (value: T) => void;
}

export interface ResourceOptions {
  /**
   * Conservar los datos anteriores mientras se cargan los de otras
   * dependencias (listas que cambian de orden o de búsqueda). Por defecto se
   * descartan: en un detalle, los datos de otro id serían de otra cosa.
   * Con `reload()` siempre se conservan.
   *
   * Si la carga falla y hay datos conservados, `error` y `data` llegan juntos:
   * la pantalla debe avisar que lo que muestra puede estar desactualizado.
   */
  keepPrevious?: boolean;
}

/**
 * Carga de datos con sus cuatro estados (DESIGN.md §8: vacío, cargando,
 * error y con datos). Cancela la petición anterior si cambian las
 * dependencias o se desmonta el componente.
 */
export function useResource<T>(
  load: (signal: AbortSignal) => Promise<T>,
  deps: DependencyList,
  options: ResourceOptions = {},
): Resource<T> {
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const lastVersion = useRef(version);
  const keepPrevious = options.keepPrevious ?? false;

  // biome-ignore lint/correctness/useExhaustiveDependencies: las dependencias las declara quien llama.
  useEffect(() => {
    const controller = new AbortController();
    const isReload = version !== lastVersion.current;
    lastVersion.current = version;
    if (!isReload && !keepPrevious) setData(undefined);
    setLoading(true);
    setError(null);
    load(controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setData(value);
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) setError(err);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [...deps, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);

  return { data, error, loading, reload, setData };
}
