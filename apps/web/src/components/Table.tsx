import type { ReactNode } from "react";
import "./table.css";

interface Column<T> {
  /** Clave para identificar la columna */
  key: string;
  /** Encabezado visible */
  header: string;
  /** Render del contenido de la celda */
  render: (row: T) => ReactNode;
  /** Alineación: 'right' para cifras */
  align?: "left" | "right" | "center";
  /** Ancho mínimo (CSS) */
  width?: string;
}

interface TableProps<T> {
  columns: Column<T>[];
  data: T[];
  /** Clave única de cada fila (para React key) */
  rowKey: (row: T) => string;
  /** Texto cuando no hay datos */
  emptyMessage?: string;
  /** Acción al hacer clic en una fila (opcional) */
  onRowClick?: (row: T) => void;
  /** Clase extra por fila (p. ej. resaltar las que están bajo el mínimo) */
  rowClassName?: (row: T) => string | undefined;
  /** Título accesible de la tabla (se lee, no se ve) */
  caption?: string;
}

/**
 * Tabla responsiva. En escritorio muestra columnas normales;
 * en móvil (<768px) cada fila se convierte en una tarjeta.
 *
 * Accesibilidad:
 * - th con scope="col" para encabezados
 * - Filas clickeables con role="button" y tabindex
 */
export function Table<T>({
  columns,
  data,
  rowKey,
  emptyMessage = "Sin datos",
  onRowClick,
  rowClassName,
  caption,
}: TableProps<T>) {
  if (data.length === 0) {
    return <p className="table__empty">{emptyMessage}</p>;
  }

  return (
    <div className="table-container">
      <table className="table">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr>
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                className={`table__th table__th--${col.align || "left"}`}
                style={{ width: col.width }}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map((row) => (
            <tr
              key={rowKey(row)}
              className={
                [onRowClick ? "table__row--clickable" : "", rowClassName?.(row) ?? ""]
                  .join(" ")
                  .trim() || undefined
              }
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              onKeyDown={
                onRowClick
                  ? (e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onRowClick(row);
                      }
                    }
                  : undefined
              }
              tabIndex={onRowClick ? 0 : undefined}
              role={onRowClick ? "button" : undefined}
            >
              {columns.map((col) => (
                <td
                  key={col.key}
                  className={`table__td table__td--${col.align || "left"}`}
                  data-label={col.header}
                >
                  {col.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
