import "./skeleton.css";

interface SkeletonProps {
  /** Ancho (CSS) */
  width?: string;
  /** Alto (CSS) */
  height?: string;
  /** Si es true, renderiza un círculo */
  circle?: boolean;
  /** Número de líneas (para simular texto) */
  lines?: number;
}

/**
 * Skeleton de carga.
 * Según DESIGN.md §8: se muestra en cargas de más de 300ms.
 *
 * Nota: Se usa el índice como key porque los elementos son estáticos
 * y no se reordenan. Esto es seguro para placeholders de carga.
 */
export function Skeleton({ width, height, circle, lines = 1 }: SkeletonProps) {
  if (lines > 1) {
    return (
      <div className="skeleton-lines">
        {Array.from({ length: lines }, (_, i) => (
          <div
            key={i}
            className="skeleton"
            style={{
              width: i === lines - 1 ? "70%" : width || "100%",
              height: height || "16px",
            }}
          />
        ))}
      </div>
    );
  }

  return (
    <div
      className={`skeleton ${circle ? "skeleton--circle" : ""}`}
      style={{ width, height }}
      aria-hidden="true"
    />
  );
}

/** Skeleton para una tabla. */
export function TableSkeleton({ rows = 5, cols = 4 }: { rows?: number; cols?: number }) {
  return (
    <div className="table-skeleton">
      <div className="table-skeleton__header">
        {Array.from({ length: cols }, (_, i) => (
          <Skeleton key={i} height="16px" />
        ))}
      </div>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="table-skeleton__row">
          {Array.from({ length: cols }, (_, j) => (
            <Skeleton key={j} height="14px" />
          ))}
        </div>
      ))}
    </div>
  );
}

/** Skeleton para tarjetas de métricas. */
export function MetricCardSkeleton() {
  return (
    <div className="metric-card-skeleton">
      <Skeleton width="60%" height="14px" />
      <Skeleton width="40%" height="28px" />
      <Skeleton width="50%" height="12px" />
    </div>
  );
}
