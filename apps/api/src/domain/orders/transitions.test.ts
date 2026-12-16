import { ORDER_LINE_STATUSES, type OrderLineStatus } from "@costeo/shared";
import { describe, expect, it } from "vitest";
import {
  assertManualLossReason,
  assertTransition,
  canTransition,
  lineStatusLabel,
  OrderRuleError,
  orderStatusFor,
  selectInvoiceLines,
} from "./transitions";

const VALID: Array<[OrderLineStatus, OrderLineStatus]> = [
  ["TOMADA", "EN_COCINA"],
  ["TOMADA", "CANCELADA"],
  ["EN_COCINA", "FACTURADA"],
  ["EN_COCINA", "PERDIDA"],
];

const ALL_PAIRS = ORDER_LINE_STATUSES.flatMap((from) =>
  ORDER_LINE_STATUSES.map((to): [OrderLineStatus, OrderLineStatus] => [from, to]),
);
const INVALID = ALL_PAIRS.filter(
  ([from, to]) => !VALID.some(([vf, vt]) => vf === from && vt === to),
);

describe("UT-ORD-01: ciclo de la línea de orden (BR-21a)", () => {
  it.each(VALID)("BR-21a permite %s → %s", (from, to) => {
    expect(canTransition(from, to)).toBe(true);
    expect(() => assertTransition(from, to)).not.toThrow();
  });

  it.each(INVALID)("BR-21a rechaza %s → %s", (from, to) => {
    expect(canTransition(from, to)).toBe(false);
    expect(() => assertTransition(from, to)).toThrow(OrderRuleError);
    try {
      assertTransition(from, to);
    } catch (error) {
      expect((error as OrderRuleError).rule).toBe("BR-21a");
      expect((error as Error).message).toContain(lineStatusLabel(from));
    }
  });

  it("BR-21a hay exactamente cuatro transiciones válidas", () => {
    expect(ALL_PAIRS.filter(([from, to]) => canTransition(from, to))).toHaveLength(4);
  });

  it("BR-21a cancelar una línea en cocina sugiere marcarla como pérdida", () => {
    expect(() => assertTransition("EN_COCINA", "CANCELADA")).toThrow(/pérdida/);
  });

  it("BR-21a una pérdida exige motivo y FACTURA_ANULADA queda reservado a la anulación (BR-37)", () => {
    expect(() => assertManualLossReason(undefined)).toThrow(/motivo/);
    expect(() => assertManualLossReason(null)).toThrow(OrderRuleError);
    expect(() => assertManualLossReason("FACTURA_ANULADA")).toThrow(/BR-37/);
    expect(assertManualLossReason("NO_PAGO")).toBe("NO_PAGO");
  });

  it("la orden se cierra cuando todas sus líneas son finales", () => {
    expect(orderStatusFor([])).toBe("ABIERTA");
    expect(orderStatusFor([{ status: "TOMADA" }, { status: "FACTURADA" }])).toBe("ABIERTA");
    expect(orderStatusFor([{ status: "EN_COCINA" }])).toBe("ABIERTA");
    expect(
      orderStatusFor([{ status: "FACTURADA" }, { status: "CANCELADA" }, { status: "PERDIDA" }]),
    ).toBe("CERRADA");
  });
});

describe("UT-FAC-02: líneas que se facturan (BR-34)", () => {
  it("BR-34 factura solo las líneas en cocina; las canceladas y perdidas no entran", () => {
    const lines = [
      { id: "a", status: "EN_COCINA" as const },
      { id: "b", status: "CANCELADA" as const },
      { id: "c", status: "PERDIDA" as const },
      { id: "d", status: "EN_COCINA" as const },
    ];
    expect(selectInvoiceLines(lines).map((line) => line.id)).toEqual(["a", "d"]);
  });

  it("BR-34 no factura con líneas tomadas pendientes", () => {
    expect(() =>
      selectInvoiceLines([{ status: "EN_COCINA" as const }, { status: "TOMADA" as const }]),
    ).toThrow(/tomadas/);
  });

  it("BR-34 no factura una orden sin líneas en cocina", () => {
    expect(() => selectInvoiceLines([{ status: "CANCELADA" as const }])).toThrow(
      /no tiene líneas en cocina/,
    );
    try {
      selectInvoiceLines([{ status: "FACTURADA" as const }]);
    } catch (error) {
      expect((error as OrderRuleError).rule).toBe("BR-34");
    }
  });
});
