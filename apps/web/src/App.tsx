import { RouterProvider } from "react-router";
import { ToastProvider } from "./components";
import { AuthProvider } from "./lib/auth";
import { router } from "./router";

/**
 * Componente raíz de la aplicación.
 *
 * - AuthProvider: maneja el estado de autenticación
 * - ToastProvider: maneja las notificaciones
 * - RouterProvider: maneja la navegación
 */
export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </AuthProvider>
  );
}
