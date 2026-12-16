import type { PermissionModule, Role } from "@costeo/shared";
import { hasPermission } from "@costeo/shared";
import { Navigate, useLocation } from "react-router";
import { useAuth } from "../lib/auth";
import { defaultRouteForRole } from "../lib/navigation";
import { Skeleton } from "./Skeleton";

interface ProtectedRouteProps {
  children: React.ReactNode;
}

/**
 * Ruta protegida: redirige a /login si no hay sesión.
 * Muestra un skeleton mientras verifica la sesión.
 */
export function ProtectedRoute({ children }: ProtectedRouteProps) {
  const { user, loading, error, refresh } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div style={{ padding: "var(--space-6)" }}>
        <Skeleton width="200px" height="24px" />
        <div style={{ marginTop: "var(--space-4)" }}>
          <Skeleton lines={5} />
        </div>
      </div>
    );
  }

  // Error de red (no 401): mostrar mensaje con botón de reintentar
  if (error && !user) {
    return (
      <div
        style={{
          padding: "var(--space-8)",
          textAlign: "center",
          color: "var(--color-text-secondary)",
        }}
      >
        <p style={{ marginBottom: "var(--space-4)" }}>{error}</p>
        <button
          type="button"
          className="btn btn--secondary btn--md"
          onClick={() => refresh()}
        >
          Reintentar
        </button>
      </div>
    );
  }

  if (!user) {
    // Redirige a login, guardando la ruta original
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <>{children}</>;
}

interface RequireModuleProps {
  /** Módulo que se necesita leer (BR-42). */
  module: PermissionModule;
  children: React.ReactNode;
}

/**
 * Guarda por rol: si el usuario no tiene `read` en el módulo,
 * redirige a la primera ruta legible de su rol.
 */
export function RequireModule({ module: mod, children }: RequireModuleProps) {
  const { user } = useAuth();

  if (!user) {
    // ProtectedRoute se encarga de redirigir a /login
    return null;
  }

  if (!hasPermission(user.role as Role, mod, "read")) {
    const fallback = defaultRouteForRole(user.role as Role);
    return <Navigate to={fallback} replace />;
  }

  return <>{children}</>;
}
