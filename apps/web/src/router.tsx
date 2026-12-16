import { createBrowserRouter } from "react-router";
import { AppLayout, ProtectedRoute } from "./components";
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
 * Configuración de rutas de la aplicación.
 *
 * - /login: público
 * - Todas las demás rutas están protegidas (requireAuth)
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
        element: <DashboardPage />,
      },
      {
        path: "dashboard",
        element: <DashboardPage />,
      },
      {
        path: "ingredients",
        element: <IngredientsPage />,
      },
      {
        path: "dishes",
        element: <DishesPage />,
      },
      {
        path: "orders",
        element: <OrdersPage />,
      },
      {
        path: "kitchen",
        element: <KitchenPage />,
      },
      {
        path: "alerts",
        element: <AlertsPage />,
      },
      {
        path: "employees",
        element: <EmployeesPage />,
      },
      {
        path: "expenses",
        element: <ExpensesPage />,
      },
      {
        path: "settings",
        element: <SettingsPage />,
      },
    ],
  },
]);
