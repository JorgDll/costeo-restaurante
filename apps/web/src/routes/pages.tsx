import {
  Bell,
  ChefHat,
  DollarSign,
  LayoutDashboard,
  Package,
  Settings,
  ShoppingCart,
  Users,
  UtensilsCrossed,
} from "lucide-react";
import { EmptyState } from "../components";

/**
 * Páginas placeholder para cada módulo.
 *
 * Estas páginas muestran un estado vacío que será reemplazado
 * con contenido real en las siguientes entregas (S1–S4).
 */

export function DashboardPage() {
  return (
    <div>
      <h1>Dashboard</h1>
      <EmptyState
        icon={<LayoutDashboard size={48} />}
        title="Dashboard del mes"
        description="Aquí verás el costo operativo, los platos más rentables y las alertas del mes."
      />
    </div>
  );
}

export function IngredientsPage() {
  return (
    <div>
      <h1>Ingredientes</h1>
      <EmptyState
        icon={<Package size={48} />}
        title="Gestiona tus ingredientes"
        description="Registra los ingredientes que usas en tus platos, sus precios y stock."
        actionLabel="Registrar primer ingrediente"
        onAction={() => console.log("TODO: crear ingrediente")}
      />
    </div>
  );
}

export function DishesPage() {
  return (
    <div>
      <h1>Platos</h1>
      <EmptyState
        icon={<ChefHat size={48} />}
        title="Crea tus platos"
        description="Arma las recetas con ingredientes y cantidades. El costo y el margen se calculan al instante."
        actionLabel="Crear primer plato"
        onAction={() => console.log("TODO: crear plato")}
      />
    </div>
  );
}

export function OrdersPage() {
  return (
    <div>
      <h1>Órdenes</h1>
      <EmptyState
        icon={<ShoppingCart size={48} />}
        title="Toma órdenes"
        description="Registra las órdenes de tus clientes y lleva el control de la cocina."
        actionLabel="Nueva orden"
        onAction={() => console.log("TODO: nueva orden")}
      />
    </div>
  );
}

export function KitchenPage() {
  return (
    <div>
      <h1>Cocina</h1>
      <EmptyState
        icon={<UtensilsCrossed size={48} />}
        title="Vista de cocina"
        description="Ve las órdenes en curso y pasa los platos a cocina cuando estén listos."
      />
    </div>
  );
}

export function AlertsPage() {
  return (
    <div>
      <h1>Alertas</h1>
      <EmptyState
        icon={<Bell size={48} />}
        title="Sin alertas"
        description="Aquí verás las alertas de margen bajo y stock bajo cuando ocurran."
      />
    </div>
  );
}

export function EmployeesPage() {
  return (
    <div>
      <h1>Empleados</h1>
      <EmptyState
        icon={<Users size={48} />}
        title="Gestiona tu equipo"
        description="Registra a tus empleados, sus salarios y las horas trabajadas."
        actionLabel="Registrar primer empleado"
        onAction={() => console.log("TODO: crear empleado")}
      />
    </div>
  );
}

export function ExpensesPage() {
  return (
    <div>
      <h1>Gastos fijos</h1>
      <EmptyState
        icon={<DollarSign size={48} />}
        title="Gastos fijos mensuales"
        description="Registra el alquiler, servicios, internet y otros gastos fijos del restaurante."
        actionLabel="Registrar primer gasto"
        onAction={() => console.log("TODO: crear gasto")}
      />
    </div>
  );
}

export function SettingsPage() {
  return (
    <div>
      <h1>Configuración</h1>
      <EmptyState
        icon={<Settings size={48} />}
        title="Configuración del sistema"
        description="Ajusta el margen mínimo, impuesto, ventas de alcohol y otros parámetros."
      />
    </div>
  );
}
