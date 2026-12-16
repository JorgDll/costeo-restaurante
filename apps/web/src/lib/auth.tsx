import type { UserDto } from "@costeo/shared";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { isAuthenticated as checkAuth, getMe, getToken } from "./api";

interface AuthState {
  user: UserDto | null;
  loading: boolean;
  error: string | null;
  setUser: (user: UserDto | null) => void;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

/**
 * Proveedor de autenticación. Verifica la sesión al montar
 * (si hay token guardado, hace GET /auth/me). Los hijos consumen
 * el hook `useAuth()`.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserDto | null>(null);
  const [loading, setLoading] = useState(() => checkAuth());
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!checkAuth()) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      const me = await getMe();
      setUser(me);
      setError(null);
    } catch {
      setUser(null);
      setError("No se pudo verificar la sesión.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Solo intentar /me si hay token
    if (getToken()) {
      refresh();
    } else {
      setLoading(false);
    }
  }, [refresh]);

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
