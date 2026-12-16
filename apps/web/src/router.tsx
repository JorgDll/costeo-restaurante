import { lazy, Suspense } from "react";
import { createBrowserRouter, Navigate } from "react-router";
import { AppLayout, ProtectedRoute, RequireModule, Skeleton } from "./components";
import { AlertsPage } from "./features/alerts/AlertsPage";
import { DishDetailPage } from "./features/dishes/DishDetailPage";
import { DishesPage } from "./features/dishes/DishesPage";
import { RecipeEditorPage } from "./features/dishes/RecipeEditorPage";
import { ExpensesPage } from "./features/expenses/ExpensesPage";
import { EmployeeDetailPage } from "./features/hr/EmployeeDetailPage";
import { EmployeesPage } from "./features/hr/EmployeesPage";
import { PayrollPage } from "./features/hr/PayrollPage";
import { IngredientDetailPage } from "./features/ingredients/IngredientDetailPage";
import { IngredientsPage } from "./features/ingredients/IngredientsPage";
import { InventoryDetailPage } from "./features/inventory/InventoryDetailPage";
import { InventoryPage } from "./features/inventory/InventoryPage";
import { InvoiceDetailPage } from "./features/orders/InvoiceDetailPage";
import { InvoicesPage } from "./features/orders/InvoicesPage";
import { KitchenPage } from "./features/orders/KitchenPage";
import { AddLinesPage, NewOrderPage } from "./features/orders/NewOrderPage";
import { OrderDetailPage } from "./features/orders/OrderDetailPage";
import { OrdersPage } from "./features/orders/OrdersPage";
import { useAuth } from "./lib/auth";
import { defaultRouteForRole } from "./lib/navigation";
import LoginPage from "./routes/LoginPage";
import { SettingsPage } from "./routes/pages";

// Chart.js solo se descarga al abrir el dashboard: fuera del paquete inicial (refs #16).
const DashboardPage = lazy(() =>
  import("./features/reports/DashboardPage").then((module) => ({ default: module.DashboardPage })),
);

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
            <Suspense fallback={<Skeleton height="320px" />}>
              <DashboardPage />
            </Suspense>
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
        path: "ingredients/:id",
        element: (
          <RequireModule module="ingredients_inventory">
            <IngredientDetailPage />
          </RequireModule>
        ),
      },
      {
        path: "inventory",
        element: (
          <RequireModule module="ingredients_inventory">
            <InventoryPage />
          </RequireModule>
        ),
      },
      {
        path: "inventory/:ingredientId",
        element: (
          <RequireModule module="ingredients_inventory">
            <InventoryDetailPage />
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
        path: "dishes/:id",
        element: (
          <RequireModule module="dish_cost">
            <DishDetailPage />
          </RequireModule>
        ),
      },
      {
        path: "dishes/:id/recipe",
        element: (
          <RequireModule module="recipes">
            <RecipeEditorPage />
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
        path: "orders/new",
        element: (
          <RequireModule module="orders">
            <NewOrderPage />
          </RequireModule>
        ),
      },
      {
        // El detalle se rige por `kitchen`: INVENTARIO lo abre desde la cocina (BR-42).
        path: "orders/:number",
        element: (
          <RequireModule module="kitchen">
            <OrderDetailPage />
          </RequireModule>
        ),
      },
      {
        path: "orders/:number/add",
        element: (
          <RequireModule module="orders">
            <AddLinesPage />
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
        path: "invoices",
        element: (
          <RequireModule module="invoicing">
            <InvoicesPage />
          </RequireModule>
        ),
      },
      {
        path: "invoices/:number",
        element: (
          <RequireModule module="invoicing">
            <InvoiceDetailPage />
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
        path: "employees/:id",
        element: (
          <RequireModule module="hr">
            <EmployeeDetailPage />
          </RequireModule>
        ),
      },
      {
        path: "payroll",
        element: (
          <RequireModule module="hr">
            <PayrollPage />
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
