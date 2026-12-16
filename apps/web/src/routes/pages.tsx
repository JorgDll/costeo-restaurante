import { LayoutDashboard, Settings } from "lucide-react";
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
