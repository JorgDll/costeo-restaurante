import type { OperatingCostDto, ProfitabilityDto } from "@costeo/shared";
import ExcelJS from "exceljs";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { groupThousands } from "../src/modules/reports/export";
import { crearPlatoActivo } from "./helpers/dishes";
import { crearEmpleado } from "./helpers/hr";
import { ordersScenario } from "./helpers/orders";

type Scenario = Awaited<ReturnType<typeof ordersScenario>>;

const DEC_10 = new Date("2026-12-10T18:00:00.000Z");
const DEC_11 = new Date("2026-12-11T18:00:00.000Z");
const DEC_12 = new Date("2026-12-12T18:00:00.000Z");
const NOV_20 = new Date("2026-11-20T18:00:00.000Z");

/** Toma una orden, la pasa a cocina y devuelve la orden. */
async function inKitchen(s: Scenario, at: Date, lines: { dishId: string; portions: number }[]) {
  s.setNow(at);
  const order = (await s.takeOrder(lines)).body as { number: number; lines: { id: string }[] };
  await request(s.app)
    .post(`/api/v1/orders/${order.number}/send-to-kitchen`)
    .set(s.admin)
    .send({})
    .expect(200);
  return order;
}

const invoice = (s: Scenario, orderNumber: number) =>
  request(s.app)
    .post(`/api/v1/orders/${orderNumber}/invoice`)
    .set(s.admin)
    .expect(201)
    .then((res) => res.body as { number: number });

/**
 * Diciembre 2026 (datos ficticios, BR-46):
 * - 10: 2 ropa vieja + 1 sancocho, facturada. Ingreso 20.00, costo 5.541778.
 * - 11: 1 sancocho, marcada como pérdida (NO_PAGO, costo 0.12).
 * - 12: 1 ropa vieja, facturada y anulada (pérdida FACTURA_ANULADA, 2.710889).
 * Noviembre: 1 sancocho facturado (ingreso 5.00, costo 0.12).
 * Planilla: 1 empleado fijo de 900.00. Gasto fijo mensual: 150.00.
 */
async function escenarioDeReportes() {
  const s = await ordersScenario();
  const first = await inKitchen(s, DEC_10, [
    { dishId: s.ropaVieja, portions: 2 },
    { dishId: s.sancocho, portions: 1 },
  ]);
  await invoice(s, first.number);

  const lost = await inKitchen(s, DEC_11, [{ dishId: s.sancocho, portions: 1 }]);
  await request(s.app)
    .post(`/api/v1/orders/${lost.number}/lines/${lost.lines[0]?.id}/loss`)
    .set(s.admin)
    .send({ reason: "NO_PAGO" })
    .expect(200);

  const voided = await inKitchen(s, DEC_12, [{ dishId: s.ropaVieja, portions: 1 }]);
  const voidedInvoice = await invoice(s, voided.number);
  await request(s.app)
    .post(`/api/v1/invoices/${voidedInvoice.number}/void`)
    .set(s.admin)
    .send({ reason: "Error de mesa" })
    .expect(200);

  const november = await inKitchen(s, NOV_20, [{ dishId: s.sancocho, portions: 1 }]);
  await invoice(s, november.number);

  s.setNow(DEC_12);
  await crearEmpleado(s.app, s.admin, {
    fullName: "Camila Ortega (demo)",
    payType: "FIJO",
    monthlySalary: "900.00",
  }).expect(201);
  await request(s.app)
    .post("/api/v1/fixed-expenses")
    .set(s.admin)
    .send({
      category: "ALQUILER",
      description: "Local (demo)",
      amount: "150.00",
      periodicity: "MENSUAL",
      startsOn: "2026-01-01",
    })
    .expect(201);
  return s;
}

const get = (s: Scenario, path: string) =>
  request(s.app).get(`/api/v1/reports${path}`).set(s.admin);

/** IT-S4-03: reportes y dashboard con repositorios en memoria (BR-31, BR-32, BR-38, BR-39). */
describe("IT-S4-03: costo operativo, rentabilidad y dashboard", () => {
  it("AC-S3-04 BR-31 BR-32 el costo operativo suma ingredientes, personal y gastos fijos, y cada parte coincide con su endpoint", async () => {
    const s = await escenarioDeReportes();
    const res = await get(s, "/operating-cost?month=2026-12");
    expect(res.status).toBe(200);
    const cost = res.body as OperatingCostDto;

    const payroll = await request(s.app).get("/api/v1/payroll?month=2026-12").set(s.admin);
    const fixed = await request(s.app).get("/api/v1/fixed-expenses?month=2026-12").set(s.admin);
    expect(cost.payroll.total).toBe(payroll.body.total);
    expect(cost.payroll.base).toBe(payroll.body.subtotal);
    expect(cost.payroll.burden.amount).toBe(payroll.body.contributions.total);
    expect(cost.fixedExpenses).toBe(fixed.body.monthTotal);

    // 5.541778 de ingredientes (la factura anulada y la pérdida no cuentan, BR-32).
    expect(cost).toMatchObject({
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
    });
  });

  it("BR-32 las compras del mes son un dato aparte y no cambian el costo", async () => {
    const s = await escenarioDeReportes();
    const before = (await get(s, "/operating-cost?month=2026-12")).body as OperatingCostDto;
    s.setNow(DEC_12);
    await request(s.app)
      .post(`/api/v1/ingredients/${s.cebolla}/purchases`)
      .set(s.admin)
      .send({ purchasedAt: "2026-12-12", quantity: "10", unit: "KG", totalPrice: "100.00" })
      .expect(201);
    const after = (await get(s, "/operating-cost?month=2026-12")).body as OperatingCostDto;
    expect(after.info.purchasesInMonth).toBe("148.70");
    expect(after.total).toBe(before.total);
  });

  it("un mes sin ventas ni compras tiene ingredientes en 0.00 y la planilla y los gastos del mes", async () => {
    const s = await escenarioDeReportes();
    const res = await get(s, "/operating-cost?month=2026-10");
    expect(res.body).toMatchObject({
      ingredients: "0.00",
      info: { purchasesInMonth: "0.00", salesWithoutTax: "0.00", losses: "0.00" },
    });
  });

  it("sin month usa el mes en curso del reloj", async () => {
    const s = await escenarioDeReportes();
    expect((await get(s, "/operating-cost")).body.month).toBe("2026-12");
  });

  it("AC-S4-06 BR-38 BR-39 la rentabilidad ordena por ganancia total y excluye las anuladas", async () => {
    const s = await escenarioDeReportes();
    const res = await get(s, "/profitability?from=2026-12-01&to=2026-12-31&limit=1");
    expect(res.status).toBe(200);
    const report = res.body as ProfitabilityDto;
    expect(report).toMatchObject({
      from: "2026-12-01",
      to: "2026-12-31",
      invoices: 1,
      portions: 3,
      revenue: "20.00",
      cost: "5.54",
      profit: "14.46",
      marginPct: "72.3",
    });
    // Ropa vieja: 15.00 − 5.421778 = 9.578222; sancocho: 5.00 − 0.12 = 4.88. La anulada no suma.
    expect(report.dishes).toEqual([
      {
        dishId: s.ropaVieja,
        name: "Ropa vieja",
        portions: 2,
        revenue: "15.00",
        cost: "5.42",
        profit: "9.58",
        marginPct: "63.9",
      },
      {
        dishId: s.sancocho,
        name: "Sancocho",
        portions: 1,
        revenue: "5.00",
        cost: "0.12",
        profit: "4.88",
        marginPct: "97.6",
      },
    ]);
    expect(report.mostProfitable.map((dish) => dish.name)).toEqual(["Ropa vieja"]);
    expect(report.leastProfitable.map((dish) => dish.name)).toEqual(["Sancocho"]);
  });

  it("la rentabilidad respeta el periodo (días de Panamá, ambos incluidos)", async () => {
    const s = await escenarioDeReportes();
    const nov = await get(s, "/profitability?from=2026-11-01&to=2026-11-30");
    expect(nov.body).toMatchObject({ revenue: "5.00", profit: "4.88", invoices: 1 });
    const oneDay = await get(s, "/profitability?from=2026-12-10&to=2026-12-10");
    expect(oneDay.body).toMatchObject({ revenue: "20.00", portions: 3 });
    const empty = await get(s, "/profitability?from=2026-01-01&to=2026-01-31");
    expect(empty.body).toMatchObject({ revenue: "0.00", marginPct: null, dishes: [] });
  });

  it("valida los parámetros", async () => {
    const s = await escenarioDeReportes();
    expect((await get(s, "/profitability")).status).toBe(400);
    expect((await get(s, "/profitability?from=2026-12-31&to=2026-12-01")).status).toBe(400);
    expect((await get(s, "/profitability?from=2026-12-01&to=2026-12-31&limit=0")).status).toBe(400);
    expect((await get(s, "/operating-cost?month=diciembre")).status).toBe(400);
    expect((await get(s, "/profitability/export?from=2026-12-01&to=2026-12-31")).status).toBe(400);
    expect((await get(s, "/operating-cost/export?format=csv")).status).toBe(400);
  });

  it("el dashboard junta costo operativo, ventas, pérdidas, ranking, alertas y series del mes", async () => {
    const s = await escenarioDeReportes();
    const res = await get(s, "/dashboard?month=2026-12");
    expect(res.status).toBe(200);
    const cost = (await get(s, "/operating-cost?month=2026-12")).body;
    expect(res.body.operatingCost).toEqual(cost);
    expect(res.body.sales).toEqual({
      invoices: 1,
      portions: 3,
      revenue: "20.00",
      cost: "5.54",
      profit: "14.46",
      marginPct: "72.3",
      // 20.00 − 1207.19
      operatingResult: "-1187.19",
    });
    expect(res.body.losses).toMatchObject({ portions: 2, total: "2.83" });
    expect(res.body.losses.byReason.map((r: { reason: string }) => r.reason)).toEqual([
      "FACTURA_ANULADA",
      "NO_PAGO",
    ]);
    expect(res.body.mostProfitable[0].name).toBe("Ropa vieja");
    expect(res.body.alerts).toHaveProperty("active");
    expect(Array.isArray(res.body.alerts.items)).toBe(true);

    const days = res.body.series.salesByDay as { day: string; revenue: string; profit: string }[];
    expect(days).toHaveLength(31);
    expect(days[0]).toEqual({ day: "2026-12-01", revenue: "0.00", cost: "0.00", profit: "0.00" });
    expect(days[9]).toEqual({ day: "2026-12-10", revenue: "20.00", cost: "5.54", profit: "14.46" });
    expect(days[11]?.revenue).toBe("0.00");
  });

  it("AC-S4-07 BR-40 el xlsx de rentabilidad trae los mismos totales que el JSON", async () => {
    const s = await escenarioDeReportes();
    const json = (await get(s, "/profitability?from=2026-12-01&to=2026-12-31"))
      .body as ProfitabilityDto;
    const res = await get(s, "/profitability/export?format=xlsx&from=2026-12-01&to=2026-12-31")
      .buffer(true)
      .parse(binary as never);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    expect(res.headers["content-disposition"]).toBe(
      'attachment; filename="rentabilidad-2026-12.xlsx"',
    );

    const book = new ExcelJS.Workbook();
    await book.xlsx.load(res.body as never);
    const sheet = book.getWorksheet("Rentabilidad");
    const rows = (sheet?.getSheetValues() ?? []).filter(Array.isArray) as unknown[][];
    const find = (label: string) => rows.find((row) => row[1] === label);
    expect(find("Total")?.slice(2)).toEqual([
      json.portions,
      Number(json.revenue),
      Number(json.cost),
      Number(json.profit),
      Number(json.marginPct),
    ]);
    for (const dish of json.dishes) {
      expect(find(dish.name)?.slice(2)).toEqual([
        dish.portions,
        Number(dish.revenue),
        Number(dish.cost),
        Number(dish.profit),
        Number(dish.marginPct),
      ]);
    }
  });

  it("AC-S4-07 BR-40 el pdf de rentabilidad contiene los mismos totales que el JSON", async () => {
    const s = await escenarioDeReportes();
    const json = (await get(s, "/profitability?from=2026-12-01&to=2026-12-31"))
      .body as ProfitabilityDto;
    const res = await get(s, "/profitability/export?format=pdf&from=2026-12-01&to=2026-12-31")
      .buffer(true)
      .parse(binary as never);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("application/pdf");
    expect(res.headers["content-disposition"]).toBe(
      'attachment; filename="rentabilidad-2026-12.pdf"',
    );
    const text = pdfText(res.body as Uint8Array);
    expect(
      Buffer.from(res.body as Uint8Array)
        .subarray(0, 5)
        .toString(),
    ).toBe("%PDF-");
    for (const value of [json.revenue, json.cost, json.profit, `${json.marginPct} %`]) {
      expect(text).toContain(value);
    }
    for (const dish of json.dishes) expect(text).toContain(dish.name);
  });

  it("AC-S4-07 BR-40 el xlsx y el pdf del costo operativo traen los mismos totales que el JSON", async () => {
    const s = await escenarioDeReportes();
    const json = (await get(s, "/operating-cost?month=2026-12")).body as OperatingCostDto;
    const xlsx = await get(s, "/operating-cost/export?format=xlsx&month=2026-12")
      .buffer(true)
      .parse(binary as never);
    expect(xlsx.headers["content-disposition"]).toBe(
      'attachment; filename="costo-operativo-2026-12.xlsx"',
    );
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(xlsx.body as never);
    const rows = (book.getWorksheet("Costo operativo")?.getSheetValues() ?? []).filter(
      Array.isArray,
    ) as unknown[][];
    const amountOf = (label: string) => rows.find((row) => row[1] === label)?.[2];
    expect(amountOf("Ingredientes consumidos (ventas del mes)")).toBe(Number(json.ingredients));
    expect(amountOf("Personal: total")).toBe(Number(json.payroll.total));
    expect(amountOf("Gastos fijos")).toBe(Number(json.fixedExpenses));
    expect(amountOf("Total costo operativo")).toBe(Number(json.total));
    expect(amountOf("Compras del mes")).toBe(Number(json.info.purchasesInMonth));

    const pdf = await get(s, "/operating-cost/export?format=pdf&month=2026-12")
      .buffer(true)
      .parse(binary as never);
    expect(pdf.headers["content-disposition"]).toBe(
      'attachment; filename="costo-operativo-2026-12.pdf"',
    );
    const text = pdfText(pdf.body as Uint8Array);
    for (const value of [
      json.ingredients,
      json.payroll.total,
      json.fixedExpenses,
      json.total,
      json.info.purchasesInMonth,
    ]) {
      expect(text).toContain(groupThousands(value));
    }
  });

  it("un plato llamado =1+1 queda como texto en el xlsx, no como fórmula", async () => {
    const s = await escenarioDeReportes();
    s.setNow(DEC_10);
    const id = await crearPlatoActivo(s.app, s.admin, "=1+1", [
      { ingredientId: s.cebolla, quantity: "10" },
    ]);
    const order = await inKitchen(s, DEC_10, [{ dishId: id, portions: 1 }]);
    await invoice(s, order.number);
    const res = await get(s, "/profitability/export?format=xlsx&from=2026-12-01&to=2026-12-31")
      .buffer(true)
      .parse(binary as never);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(res.body as never);
    const cell = book
      .getWorksheet("Rentabilidad")
      ?.getRows(1, 20)
      ?.flatMap((row) => row.values as unknown[])
      .find(
        (value) => typeof value === "object" && value !== null && "formula" in (value as object),
      );
    expect(cell).toBeUndefined();
    const rows = (book.getWorksheet("Rentabilidad")?.getSheetValues() ?? []).filter(
      Array.isArray,
    ) as unknown[][];
    expect(rows.find((row) => row[1] === "=1+1")?.[2]).toBe(1);
  });

  it("BR-40 ambos archivos explican que los montos se redondean por separado", async () => {
    const s = await escenarioDeReportes();
    const pdf = await get(s, "/operating-cost/export?format=pdf&month=2026-12")
      .buffer(true)
      .parse(binary as never);
    expect(pdfText(pdf.body as Uint8Array)).toContain("redondea");
    const xlsx = await get(s, "/profitability/export?format=xlsx&from=2026-12-01&to=2026-12-31")
      .buffer(true)
      .parse(binary as never);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(xlsx.body as never);
    const rows = (book.getWorksheet("Rentabilidad")?.getSheetValues() ?? []).filter(
      Array.isArray,
    ) as unknown[][];
    expect(rows.some((row) => String(row[1]).includes("redondea"))).toBe(true);
  });

  it("el nombre del archivo usa el rango si no es un mes completo", async () => {
    const s = await escenarioDeReportes();
    const res = await get(s, "/profitability/export?format=xlsx&from=2026-12-05&to=2026-12-20")
      .buffer(true)
      .parse(binary as never);
    expect(res.headers["content-disposition"]).toBe(
      'attachment; filename="rentabilidad-2026-12-05_a_2026-12-20.xlsx"',
    );
  });
});

/** Supertest entrega los binarios como Buffer solo con un parser propio. */
function binary(
  res: NodeJS.ReadableStream,
  callback: (error: Error | null, body: Buffer) => void,
): void {
  const chunks: Buffer[] = [];
  res.on("data", (chunk: Buffer) => chunks.push(chunk));
  res.on("end", () => callback(null, Buffer.concat(chunks)));
}

/** Texto del PDF sin comprimir: PDFKit escribe cada cadena como `<hex>` dentro de `[...] TJ`. */
function pdfText(pdf: Uint8Array): string {
  const source = Buffer.from(pdf).toString("latin1");
  const parts: string[] = [];
  for (const match of source.matchAll(/<([0-9a-fA-F]+)>/g)) {
    parts.push(Buffer.from(match[1] ?? "", "hex").toString("latin1"));
  }
  return parts.join("\n");
}
