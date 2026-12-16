import { Navigate, useLocation } from "react-router";
import { useAuth } from "../lib/auth";
import { Skeleton } from "./Skeleton";

interface ProtectedRouteProps {
  children: React.ReactNode;
}

/**
 * Ruta protegida: redirige a /login si no hay sesión.
 * Muestra un skeleton mientras verifica la sesión.
 */
export function ProtectedRoute({ children }: ProtectedRouteProps) {
  const { user, loading } = useAuth();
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

  if (!user) {
    // Redirige a login, guardando la ruta original
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <>{children}</>;
}
