import type { BaseUnit } from "@costeo/shared";
import Decimal from "decimal.js";
import { Link } from "react-router";
import { Notice } from "../../components";
import { ApiRequestError } from "../../lib/api";
import { describeError } from "../../lib/errors";
import { formatQuantity } from "../../lib/format";

interface Problem {
  key: string;
  text: string;
  link?: { to: string; label: string };
}

export interface OrderProblem {
  title: string;
  /** Frase general cuando no hay detalle por plato o ingrediente. */
  message?: string;
  items: Problem[];
}

/**
 * Traduce los 409/422 de órdenes y facturas a lenguaje de cocina, con la
 * salida al lado (DESIGN.md §8, "Stock insuficiente"). Nunca muestra un stock
 * negativo: dice cuánto falta (BR-21b).
 */
export function explainOrderError(error: unknown, action: string): OrderProblem {
  if (error instanceof ApiRequestError && error.status === 422 && error.details) {
    const stock = error.details.filter((d) => d.rule === "BR-21b");
    if (stock.length > 0) {
      return {
        title: `No alcanza el inventario: no se ${action}`,
        message: "Ningún plato pasó a cocina. Registra la compra o cambia las porciones.",
        items: stock.map((d, i) => {
          const unit = d.unit as BaseUnit;
          const missing = new Decimal(String(d.required ?? "0")).minus(
            new Decimal(String(d.available ?? "0")),
          );
          return {
            key: `${String(d.ingredientId ?? i)}`,
            text: `${String(d.ingredient ?? "Un ingrediente")}: faltan ${formatQuantity(missing.toFixed(3), unit)} (hay ${formatQuantity(String(d.available ?? "0"), unit)}).`,
            ...(d.ingredientId
              ? {
                  link: { to: `/ingredients/${String(d.ingredientId)}`, label: "Registrar compra" },
                }
              : {}),
          };
        }),
      };
    }
    const dishes = error.details.filter((d) => d.rule === "BR-36");
    if (dishes.length > 0) {
      return {
        title: `Hay platos que no se pueden vender: no se ${action}`,
        items: dishes.map((d, i) => {
          const missing = Array.isArray(d.missing) ? (d.missing as string[]) : [];
          const name = String(d.dish ?? "Un plato");
          const text =
            d.problem === "INACTIVO"
              ? `${name} está desactivado.`
              : missing.length > 0
                ? `${name} tiene el costo incompleto: falta el precio de ${missing.join(", ")}.`
                : `${name} tiene el costo incompleto.`;
          return {
            key: `${String(d.dishId ?? i)}`,
            text,
            ...(d.dishId
              ? {
                  link: {
                    to: `/dishes/${String(d.dishId)}`,
                    label: d.problem === "INACTIVO" ? "Ver plato" : "Completar receta",
                  },
                }
              : {}),
          };
        }),
      };
    }
  }
  if (error instanceof ApiRequestError && error.status === 409) {
    return {
      title: `No se ${action}`,
      message: "La orden ya está cerrada: todos sus platos se facturaron, cancelaron o perdieron.",
      items: [],
    };
  }
  return { title: `No se ${action}`, message: describeError(error), items: [] };
}

export function OrderErrorNotice({ problem }: { problem: OrderProblem }) {
  return (
    <Notice tone="bad" role="alert" title={problem.title}>
      {problem.message && <p>{problem.message}</p>}
      {problem.items.length > 0 && (
        <ul className="problem-list">
          {problem.items.map((item) => (
            <li key={item.key}>
              {item.text} {item.link && <Link to={item.link.to}>{item.link.label}</Link>}
            </li>
          ))}
        </ul>
      )}
    </Notice>
  );
}
