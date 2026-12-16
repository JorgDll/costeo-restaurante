import type { OperatingCostDto, ProfitabilityDto } from "@costeo/shared";
import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";

/**
 * Exportación a Excel y PDF (BR-40). Los archivos se arman **desde los mismos
 * DTO** que devuelve el JSON del reporte: ningún total se recalcula aquí, por
 * eso las cifras coinciden con la pantalla (AC-S4-07).
 */

export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const PDF_MIME = "application/pdf";

const RESTAURANT = "Taberna El Olivar Demo";
const MONEY_FORMAT = "#,##0.00";
const PCT_FORMAT = '0.0"%"';
const HEADER_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFE9E4D8" },
};

/** "1234.5" → "1,234.50" para el PDF (ya viene redondeado: solo se agrupan los miles). */
export function groupThousands(value: string): string {
  const [integer = "0", decimals] = value.split(".");
  const sign = integer.startsWith("-") ? "-" : "";
  const digits = sign === "" ? integer : integer.slice(1);
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return decimals === undefined ? `${sign}${grouped}` : `${sign}${grouped}.${decimals}`;
}

const MONTHS = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

/** "2026-12" → "diciembre de 2026". */
export function monthLabel(month: string): string {
  const [year = "", number = "1"] = month.split("-");
  return `${MONTHS[Number(number) - 1] ?? month} de ${year}`;
}

/**
 * Excepción documentada a BR-02: el xlsx guarda los montos como número de Excel
 * (IEEE 754) para que se puedan sumar y dar formato. El valor ya viene redondeado
 * a 2 decimales (1 en porcentajes) por la API, así que `Number()` no pierde nada
 * dentro de ese rango; ningún cálculo se hace aquí (los totales salen del DTO).
 */
const num = (value: string) => Number(value);

export const ROUNDING_NOTE =
  "Cada monto se redondea a centavos por separado, así que una suma de filas puede diferir un centavo del total.";
const pctOrDash = (value: string | null) => (value === null ? "—" : `${value} %`);

// ---------------------------------------------------------------------------
// Excel
// ---------------------------------------------------------------------------

function newWorkbook(): ExcelJS.Workbook {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = RESTAURANT;
  return workbook;
}

function styleHeader(row: ExcelJS.Row): void {
  row.font = { bold: true };
  row.eachCell((cell) => {
    cell.fill = HEADER_FILL;
    cell.border = { bottom: { style: "thin" } };
  });
}

async function toBuffer(workbook: ExcelJS.Workbook): Promise<Buffer> {
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

export async function profitabilityXlsx(report: ProfitabilityDto): Promise<Buffer> {
  const workbook = newWorkbook();
  const sheet = workbook.addWorksheet("Rentabilidad");
  sheet.columns = [
    { width: 32 },
    { width: 12 },
    { width: 16 },
    { width: 16 },
    { width: 16 },
    { width: 12 },
  ];
  sheet.addRow([`${RESTAURANT} · Rentabilidad por plato`]).font = { bold: true, size: 14 };
  sheet.addRow([`Periodo: ${report.from} a ${report.to}. Facturas emitidas, sin impuesto.`]);
  sheet.addRow([]);
  styleHeader(sheet.addRow(["Plato", "Porciones", "Ingreso", "Costo", "Ganancia", "Margen"]));
  for (const dish of report.dishes) {
    const row = sheet.addRow([
      dish.name,
      dish.portions,
      num(dish.revenue),
      num(dish.cost),
      num(dish.profit),
      dish.marginPct === null ? null : num(dish.marginPct),
    ]);
    row.getCell(3).numFmt = MONEY_FORMAT;
    row.getCell(4).numFmt = MONEY_FORMAT;
    row.getCell(5).numFmt = MONEY_FORMAT;
    row.getCell(6).numFmt = PCT_FORMAT;
  }
  const total = sheet.addRow([
    "Total",
    report.portions,
    num(report.revenue),
    num(report.cost),
    num(report.profit),
    report.marginPct === null ? null : num(report.marginPct),
  ]);
  total.font = { bold: true };
  total.getCell(3).numFmt = MONEY_FORMAT;
  total.getCell(4).numFmt = MONEY_FORMAT;
  total.getCell(5).numFmt = MONEY_FORMAT;
  total.getCell(6).numFmt = PCT_FORMAT;
  sheet.addRow([]);
  sheet.addRow([`Facturas emitidas: ${report.invoices}`]);
  sheet.addRow([ROUNDING_NOTE]);
  return toBuffer(workbook);
}

export async function operatingCostXlsx(report: OperatingCostDto): Promise<Buffer> {
  const workbook = newWorkbook();
  const sheet = workbook.addWorksheet("Costo operativo");
  sheet.columns = [{ width: 44 }, { width: 16 }, { width: 14 }];
  sheet.addRow([`${RESTAURANT} · Costo operativo de ${monthLabel(report.month)}`]).font = {
    bold: true,
    size: 14,
  };
  sheet.addRow([]);
  styleHeader(sheet.addRow(["Concepto", "Monto", "Peso"]));
  const money = (label: string, amount: string, weight?: string, bold = false) => {
    const row = sheet.addRow([label, num(amount), weight === undefined ? null : num(weight)]);
    row.getCell(2).numFmt = MONEY_FORMAT;
    row.getCell(3).numFmt = PCT_FORMAT;
    if (bold) row.font = { bold: true };
  };
  const burden = report.payroll.burden;
  money(
    "Ingredientes consumidos (ventas del mes)",
    report.ingredients,
    report.breakdownPct.ingredients,
  );
  money("Personal: planilla base", report.payroll.base);
  money(`Personal: cargas patronales (${burden.totalPct} %)`, burden.amount);
  money("Personal: total", report.payroll.total, report.breakdownPct.payroll);
  money("Gastos fijos", report.fixedExpenses, report.breakdownPct.fixedExpenses);
  money("Total costo operativo", report.total, undefined, true);
  sheet.addRow([]);
  styleHeader(sheet.addRow(["Datos aparte (no son costo operativo)", "Monto", ""]));
  money("Compras del mes", report.info.purchasesInMonth);
  money("Ventas sin impuesto", report.info.salesWithoutTax);
  money("Pérdidas del mes", report.info.losses);
  sheet.addRow([]);
  sheet.addRow([ROUNDING_NOTE]);
  return toBuffer(workbook);
}

// ---------------------------------------------------------------------------
// PDF
// ---------------------------------------------------------------------------

interface Column {
  header: string;
  width: number;
  align: "left" | "right";
}

/**
 * `compress: false` deja el contenido legible: el archivo es chico y así la
 * prueba de totales puede comprobar los textos sin una librería de lectura.
 */
function newPdf(): PDFKit.PDFDocument {
  return new PDFDocument({
    size: "LETTER",
    margin: 48,
    compress: false,
    info: { Author: RESTAURANT },
  });
}

function collect(doc: PDFKit.PDFDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc.end();
  });
}

function pdfTitle(doc: PDFKit.PDFDocument, title: string, subtitle: string): void {
  doc.font("Helvetica-Bold").fontSize(16).text(title);
  doc.font("Helvetica").fontSize(10).fillColor("#555555").text(subtitle);
  doc.fillColor("#000000").moveDown();
}

function pdfRow(
  doc: PDFKit.PDFDocument,
  columns: readonly Column[],
  cells: readonly string[],
  bold = false,
  repeatHeader = false,
): void {
  const startX = doc.page.margins.left;
  if (doc.y > doc.page.height - doc.page.margins.bottom - 24) {
    doc.addPage();
    // La tabla sigue en la página nueva: se repite el encabezado para no perder las columnas.
    if (repeatHeader) {
      pdfRow(
        doc,
        columns,
        columns.map((column) => column.header),
        true,
      );
    }
  }
  const y = doc.y;
  doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(10);
  let x = startX;
  let height = 0;
  columns.forEach((column, index) => {
    const text = cells[index] ?? "";
    doc.text(text, x, y, { width: column.width - 6, align: column.align });
    height = Math.max(height, doc.y - y);
    x += column.width;
  });
  doc.y = y + height + 4;
  doc.x = startX;
}

function pdfTable(
  doc: PDFKit.PDFDocument,
  columns: readonly Column[],
  rows: readonly (readonly string[])[],
  total?: readonly string[],
): void {
  pdfRow(
    doc,
    columns,
    columns.map((column) => column.header),
    true,
  );
  doc
    .moveTo(doc.page.margins.left, doc.y - 2)
    .lineTo(doc.page.margins.left + columns.reduce((sum, c) => sum + c.width, 0), doc.y - 2)
    .stroke("#999999");
  for (const row of rows) pdfRow(doc, columns, row, false, true);
  if (total !== undefined) pdfRow(doc, columns, total, true, true);
}

export function profitabilityPdf(report: ProfitabilityDto): Promise<Buffer> {
  const doc = newPdf();
  pdfTitle(
    doc,
    `${RESTAURANT} · Rentabilidad por plato`,
    `Periodo: ${report.from} a ${report.to}. Facturas emitidas, sin impuesto (${report.invoices} facturas).`,
  );
  const columns: Column[] = [
    { header: "Plato", width: 188, align: "left" },
    { header: "Porciones", width: 62, align: "right" },
    { header: "Ingreso", width: 74, align: "right" },
    { header: "Costo", width: 74, align: "right" },
    { header: "Ganancia", width: 74, align: "right" },
    { header: "Margen", width: 52, align: "right" },
  ];
  pdfTable(
    doc,
    columns,
    report.dishes.map((dish) => [
      dish.name,
      String(dish.portions),
      groupThousands(dish.revenue),
      groupThousands(dish.cost),
      groupThousands(dish.profit),
      pctOrDash(dish.marginPct),
    ]),
    [
      "Total",
      String(report.portions),
      groupThousands(report.revenue),
      groupThousands(report.cost),
      groupThousands(report.profit),
      pctOrDash(report.marginPct),
    ],
  );
  doc.moveDown();
  doc.font("Helvetica").fontSize(8).fillColor("#555555").text(ROUNDING_NOTE);
  return collect(doc);
}

export function operatingCostPdf(report: OperatingCostDto): Promise<Buffer> {
  const doc = newPdf();
  pdfTitle(
    doc,
    `${RESTAURANT} · Costo operativo`,
    `${monthLabel(report.month)}. Ingredientes + personal + gastos fijos.`,
  );
  const columns: Column[] = [
    { header: "Concepto", width: 340, align: "left" },
    { header: "Monto", width: 100, align: "right" },
    { header: "Peso", width: 64, align: "right" },
  ];
  const burden = report.payroll.burden;
  pdfTable(
    doc,
    columns,
    [
      [
        "Ingredientes consumidos (ventas del mes)",
        groupThousands(report.ingredients),
        `${report.breakdownPct.ingredients} %`,
      ],
      ["Personal: planilla base", groupThousands(report.payroll.base), ""],
      [`Personal: cargas patronales (${burden.totalPct} %)`, groupThousands(burden.amount), ""],
      ["Personal: total", groupThousands(report.payroll.total), `${report.breakdownPct.payroll} %`],
      [
        "Gastos fijos",
        groupThousands(report.fixedExpenses),
        `${report.breakdownPct.fixedExpenses} %`,
      ],
    ],
    ["Total costo operativo", groupThousands(report.total), ""],
  );
  doc.moveDown();
  doc.font("Helvetica-Bold").fontSize(11).text("Datos aparte (no son costo operativo)");
  doc.moveDown(0.3);
  pdfTable(doc, columns.slice(0, 2), [
    ["Compras del mes", groupThousands(report.info.purchasesInMonth)],
    ["Ventas sin impuesto", groupThousands(report.info.salesWithoutTax)],
    ["Pérdidas del mes", groupThousands(report.info.losses)],
  ]);
  doc.moveDown();
  doc.font("Helvetica").fontSize(8).fillColor("#555555").text(ROUNDING_NOTE);
  return collect(doc);
}
