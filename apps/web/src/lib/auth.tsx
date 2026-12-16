import type { UserDto } from "@costeo/shared";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  ApiRequestError,
  isAuthenticated as checkAuth,
  getMe,
  getToken,
  onUnauthorized,
} from "./api";

interface AuthState {
  user: UserDto | null;
  loading: boolean;
  /** Error de red (no 401). El componente puede mostrar un ErrorState con reintentar. */
  error: string | null;
  setUser: (user: UserDto | null) => void;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

/**
 * Proveedor de autenticación.
 *
 * - Verifica la sesión al montar (GET /auth/me si hay token).
 * - Distingue error de red (muestra ErrorState con reintentar) de 401
 *   (limpia el token y marca usuario como null).
 * - Se suscribe a `onUnauthorized` para limpiar la sesión sin recargar
 *   la página cuando cualquier petición recibe un 401.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserDto | null>(null);
  const [loading, setLoading] = useState(() => checkAuth());
  const [error, setError] = useState<string | null>(null);
  const unsubRef = useRef<(() => void) | null>(null);

  const refresh = useCallback(async () => {
    if (!checkAuth()) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      setError(null);
      const me = await getMe();
      setUser(me);
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 401) {
        // Token inválido/expirado: limpiar y quedar como no autenticado
        setUser(null);
        setError(null);
      } else {
        // Error de red o del servidor: mostrar error para reintentar
        setUser(null);
        setError("No se pudo verificar la sesión. Revisa tu conexión.");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (getToken()) {
      refresh();
    } else {
      setLoading(false);
    }
  }, [refresh]);

  // Suscribirse a 401 de cualquier petición (sin recargar la página)
  useEffect(() => {
    unsubRef.current = onUnauthorized(() => {
      setUser(null);
      setError(null);
    });
    return () => {
      unsubRef.current?.();
    };
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, error, setUser, refresh }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth debe usarse dentro de <AuthProvider>");
  }
  return ctx;
}
