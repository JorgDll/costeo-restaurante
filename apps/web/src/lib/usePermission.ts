import { hasPermission, type PermissionAction, type PermissionModule } from "@costeo/shared";
import { useAuth } from "./auth";

/**
 * ¿El usuario actual puede hacer `action` en `module`? Consulta la matriz
 * BR-42 compartida, sin duplicarla. Solo decide qué se **ofrece** en la
 * interfaz: la API vuelve a validar cada petición (BR-43).
 */
export function usePermission(module: PermissionModule, action: PermissionAction): boolean {
  const { user } = useAuth();
  return user ? hasPermission(user.role, module, action) : false;
}
