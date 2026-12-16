import { createBrowserRouter, Navigate } from "react-router";
import { AppLayout, ProtectedRoute, RequireModule } from "./components";
import { useAuth } from "./lib/auth";
import { defaultRouteForRole } from "./lib/navigation";
import LoginPage from "./routes/LoginPage";
import {
  AlertsPage,
  DashboardPage,
  DishesPage,
  EmployeesPage,
  ExpensesPage,
  IngredientsPage,
  KitchenPage,
  OrdersPage,
  SettingsPage,
} from "./routes/pages";

/**
 * Redirige a la primera ruta legible del rol del usuario.
 * ADMIN → /dashboard, INVENTARIO → /ingredients, RRHH → /employees.
 */
function SmartRedirect() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={defaultRouteForRole(user.role)} replace />;
}

/**
 * Configuración de rutas de la aplicación.
 *
 * - /login: público
 * - Todas las demás rutas están protegidas (requireAuth)
 * - Cada ruta verifica el módulo de permisos (BR-42) con RequireModule
 * - La ruta índice redirige según el rol
 * - AppLayout provee el sidebar/bottom-nav
 */
export const router = createBrowserRouter([
  {
    path: "/login",
    element: <LoginPage />,
  },
  {
    path: "/",
    element: (
      <ProtectedRoute>
        <AppLayout />
      </ProtectedRoute>
    ),
    children: [
      {
        index: true,
        element: <SmartRedirect />,
      },
      {
        path: "dashboard",
        element: (
          <RequireModule module="dashboard_reports">
            <DashboardPage />
          </RequireModule>
        ),
      },
      {
        path: "ingredients",
        element: (
          <RequireModule module="ingredients_inventory">
            <IngredientsPage />
          </RequireModule>
        ),
      },
      {
        path: "dishes",
        element: (
          <RequireModule module="recipes">
            <DishesPage />
          </RequireModule>
        ),
      },
      {
        path: "orders",
        element: (
          <RequireModule module="orders">
            <OrdersPage />
          </RequireModule>
        ),
      },
      {
        path: "kitchen",
        element: (
          <RequireModule module="kitchen">
            <KitchenPage />
          </RequireModule>
        ),
      },
      {
        path: "alerts",
        element: (
          <RequireModule module="alerts">
            <AlertsPage />
          </RequireModule>
        ),
      },
      {
        path: "employees",
        element: (
          <RequireModule module="hr">
            <EmployeesPage />
          </RequireModule>
        ),
      },
      {
        path: "expenses",
        element: (
          <RequireModule module="fixed_expenses">
            <ExpensesPage />
          </RequireModule>
        ),
      },
      {
        path: "settings",
        element: (
          <RequireModule module="users_settings">
            <SettingsPage />
          </RequireModule>
        ),
      },
    ],
  },
]);
