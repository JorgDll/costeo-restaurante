import { Badge } from "../../components";
import { marginLevel } from "../../lib/decimal";

interface MarginStatusProps {
  margin: string | null | undefined;
  minMargin: string;
  belowMinMargin: boolean;
}

/**
 * Estado del margen con texto + icono, nunca solo color (AC-UX-03):
 * bajo el mínimo (BR-22, lo decide la API), cerca (≤ mínimo + 5 pp) o bien.
 * Sin margen (costo incompleto, BR-08) no inventa un estado.
 */
export function MarginStatus({ margin, minMargin, belowMinMargin }: MarginStatusProps) {
  if (margin === null || margin === undefined) {
    return <Badge variant="warn">Costo incompleto</Badge>;
  }
  const level = marginLevel(margin, minMargin, belowMinMargin);
  if (level === "bad") return <Badge variant="bad">Bajo el mínimo</Badge>;
  if (level === "warn") return <Badge variant="warn">Cerca del mínimo</Badge>;
  return <Badge variant="ok">Buen margen</Badge>;
}
