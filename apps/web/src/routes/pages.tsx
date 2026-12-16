import { Settings } from "lucide-react";
import { EmptyState } from "../components";

/**
 * Páginas placeholder para cada módulo.
 *
 * Estas páginas muestran un estado vacío que será reemplazado
 * con contenido real en las siguientes entregas (S1–S4).
 */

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
