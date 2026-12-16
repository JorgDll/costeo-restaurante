import type { DashboardDto } from "@costeo/shared";

/** Dashboard ficticio de diciembre de 2026 (BR-46). */
export const dashboard: DashboardDto = {
  month: "2026-12",
  operatingCost: {
    month: "2026-12",
    ingredients: "5.54",
    payroll: {
      base: "900.00",
      burden: {
        cssPct: "13.25",
        eduInsurancePct: "1.50",
        occupationalRiskPct: "2.10",
        totalPct: "16.85",
        amount: "151.65",
      },
      total: "1051.65",
    },
    fixedExpenses: "150.00",
    total: "1207.19",
    breakdownPct: { ingredients: "0.5", payroll: "87.1", fixedExpenses: "12.4" },
    info: { purchasesInMonth: "48.70", salesWithoutTax: "20.00", losses: "2.83" },
  },
  sales: {
    invoices: 1,
    portions: 3,
    revenue: "20.00",
    cost: "5.54",
    profit: "14.46",
    marginPct: "72.3",
    operatingResult: "-1187.19",
  },
  losses: {
    portions: 2,
    total: "2.83",
    byReason: [
      { reason: "FACTURA_ANULADA", portions: 1, cost: "2.71" },
      { reason: "NO_PAGO", portions: 1, cost: "0.12" },
    ],
    byDish: [
      { dishId: "d1", name: "Ropa vieja", portions: 1, cost: "2.71" },
      { dishId: "d2", name: "Sancocho", portions: 1, cost: "0.12" },
    ],
  },
  mostProfitable: [
    {
      dishId: "d1",
      name: "Ropa vieja",
      portions: 2,
      revenue: "15.00",
      cost: "5.42",
      profit: "9.58",
      marginPct: "63.9",
    },
  ],
  leastProfitable: [
    {
      dishId: "d2",
      name: "Sancocho",
      portions: 1,
      revenue: "5.00",
      cost: "0.12",
      profit: "4.88",
      marginPct: "97.6",
    },
  ],
  alerts: {
    active: 1,
    items: [
      {
        id: "a1",
        type: "STOCK_BAJO",
        targetName: "Camarón",
        message: "El stock de «Camarón» está en su mínimo.",
        dishId: null,
        ingredientId: "i1",
      },
    ],
  },
  series: {
    salesByDay: [
      { day: "2026-12-09", revenue: "0.00", cost: "0.00", profit: "0.00" },
      { day: "2026-12-10", revenue: "20.00", cost: "5.54", profit: "14.46" },
    ],
  },
};
