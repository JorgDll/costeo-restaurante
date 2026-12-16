import { hasPermission } from "@costeo/shared";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useLocation } from "react-router";
import { useAuth } from "../../lib/auth";
import { getAlertCount } from "./api";

/**
 * Cuántas alertas activas ve el usuario, para el contador de la navegación
 * (DESIGN.md, "visibilidad del estado"). Un solo pedido compartido por la barra
 * lateral y la inferior. Se refresca al navegar, al volver a la pestaña y cada
 * minuto mientras está visible; sin la pestaña a la vista no consulta.
 */

/** Cada cuánto se vuelve a preguntar con la pestaña visible. */
export const ALERT_COUNT_POLL_MS = 60_000;

interface AlertCountState {
  /** `null` mientras no se sabe (primera carga, sin permiso o error): no se muestra nada. */
  count: number | null;
  /** Vuelve a preguntar ya (p. ej. tras abrir el centro de alertas). */
  refresh: () => void;
}

const AlertCountContext = createContext<AlertCountState>({ count: null, refresh: () => {} });

export function AlertCountProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const canRead = user !== null && hasPermission(user.role, "alerts", "read");
  const [count, setCount] = useState<number | null>(null);
  const controller = useRef<AbortController | null>(null);

  const refresh = useCallback(() => {
    if (!canRead) return;
    controller.current?.abort();
    const next = new AbortController();
    controller.current = next;
    getAlertCount(next.signal)
      .then((res) => {
        if (!next.signal.aborted) setCount(res.active);
      })
      .catch(() => {
        // Un fallo del contador no debe estorbar: se queda con el último valor.
      });
  }, [canRead]);

  // Al navegar (y al iniciar sesión) se actualiza; `pathname` solo dispara el efecto.
  // biome-ignore lint/correctness/useExhaustiveDependencies: pathname es el disparador.
  useEffect(() => {
    refresh();
  }, [refresh, pathname]);

  useEffect(() => {
    if (!canRead) return;
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    const timer = window.setInterval(onVisible, ALERT_COUNT_POLL_MS);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      controller.current?.abort();
    };
  }, [canRead, refresh]);

  const value = useMemo(
    () => ({ count: canRead ? count : null, refresh }),
    [canRead, count, refresh],
  );
  return <AlertCountContext.Provider value={value}>{children}</AlertCountContext.Provider>;
}

export function useAlertCount(): AlertCountState {
  return useContext(AlertCountContext);
}
