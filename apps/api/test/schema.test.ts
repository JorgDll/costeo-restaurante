import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Pruebas del modelo de datos sin base de datos (DoD 6, AC-INF-02): leen
 * `prisma/schema.prisma` y la migración inicial y comprueban que coinciden con
 * docs/DATABASE.md y con las reglas que la base de datos debe exigir sola.
 * Esas restricciones se ejercitan de verdad en las pruebas de integración.
 */

const prismaDir = fileURLToPath(new URL("../prisma/", import.meta.url));
const schema = readFileSync(`${prismaDir}schema.prisma`, "utf8");

const migrationsDir = `${prismaDir}migrations`;
const initMigration = readdirSync(migrationsDir).find((name) => name.endsWith("_init"));
if (initMigration === undefined) {
  throw new Error("Falta la migración inicial (*_init) en apps/api/prisma/migrations");
}
const migration = readFileSync(`${migrationsDir}/${initMigration}/migration.sql`, "utf8");
/** La migración con los comentarios fuera y el espacio sobrante normalizado, para comparar fragmentos. */
const compactSql = migration
  .split("\n")
  .filter((line) => !line.trimStart().startsWith("--"))
  .join("\n")
  .replaceAll(/\s+/g, " ")
  .replaceAll(/\(\s+/g, "(")
  .replaceAll(/\s+\)/g, ")");

interface Block {
  readonly kind: "model" | "enum";
  readonly name: string;
  readonly body: string;
}

const blocks: Block[] = [...schema.matchAll(/^(model|enum) (\w+) \{([^}]*)\}/gm)].map((match) => ({
  kind: match[1] === "enum" ? "enum" : "model",
  name: match[2] ?? "",
  body: match[3] ?? "",
}));

function modelBody(name: string): string {
  const block = blocks.find((candidate) => candidate.kind === "model" && candidate.name === name);
  if (block === undefined) {
    throw new Error(`Falta el modelo ${name} en schema.prisma`);
  }
  return block.body;
}

/** Línea de un campo (escalar o de relación), tal como está en el esquema. */
function field(model: string, fieldName: string): string {
  const line = modelBody(model)
    .split("\n")
    .map((candidate) => candidate.trim())
    .find((candidate) => candidate.startsWith(`${fieldName} `));
  if (line === undefined) {
    throw new Error(`Falta el campo ${model}.${fieldName} en schema.prisma`);
  }
  return line;
}

function tableName(model: string): string {
  const match = /@@map\("([^"]+)"\)/.exec(modelBody(model));
  return match?.[1] ?? "";
}

function enumValues(name: string): string[] {
  const block = blocks.find((candidate) => candidate.kind === "enum" && candidate.name === name);
  return (block?.body ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => /^[A-Z][A-Z0-9_]*$/.test(line));
}

/** Campos Decimal del esquema como "Modelo.campo". */
function decimalFields(): string[] {
  return blocks.flatMap((block) => {
    if (block.kind !== "model") {
      return [];
    }
    return block.body.split("\n").flatMap((line) => {
      const match = /^\s*(\w+)\s+Decimal\??\s/.exec(line);
      return match?.[1] === undefined ? [] : [`${block.name}.${match[1]}`];
    });
  });
}

function decimalAttribute(model: string, fieldName: string): string {
  const match = /@db\.Decimal\(\s*\d+\s*,\s*\d+\s*\)/.exec(field(model, fieldName));
  return match?.[0].replaceAll(/\s/g, "") ?? "";
}

/** Sentencias SQL sin las líneas de comentario. */
function sqlStatements(sql: string): string[] {
  return sql
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("--"))
    .join("\n")
    .split(";")
    .map((statement) => statement.trim())
    .filter((statement) => statement.length > 0);
}

function isBalanced(statement: string): boolean {
  let depth = 0;
  let inIdentifier = false;
  for (const char of statement) {
    if (char === '"') {
      inIdentifier = !inIdentifier;
    } else if (!inIdentifier && char === "(") {
      depth += 1;
    } else if (!inIdentifier && char === ")") {
      depth -= 1;
    }
    if (depth < 0) {
      return false;
    }
  }
  return depth === 0 && !inIdentifier;
}

/** [modelo, tabla] según DATABASE.md §2. */
const TABLES: ReadonlyArray<readonly [model: string, table: string]> = [
  ["User", "users"],
  ["Setting", "settings"],
  ["Ingredient", "ingredients"],
  ["Purchase", "purchases"],
  ["InventoryMovement", "inventory_movements"],
  ["Dish", "dishes"],
  ["RecipeItem", "recipe_items"],
  ["Alert", "alerts"],
  ["Employee", "employees"],
  ["WorkLog", "work_logs"],
  ["FixedExpense", "fixed_expenses"],
  ["Order", "orders"],
  ["OrderLine", "order_lines"],
  ["Invoice", "invoices"],
  ["InvoiceLine", "invoice_lines"],
];

/** [modelo, campo, "precisión, escala"] según DATABASE.md §1. */
const DECIMAL_FIELDS: ReadonlyArray<readonly [model: string, field: string, precision: string]> = [
  // Dinero: numeric(12,2).
  ["Dish", "salePrice", "12,2"],
  ["Purchase", "totalPrice", "12,2"],
  ["Employee", "monthlySalary", "12,2"],
  ["Employee", "hourlyRate", "12,2"],
  ["FixedExpense", "amount", "12,2"],
  ["OrderLine", "unitPrice", "12,2"],
  ["OrderLine", "unitCost", "14,6"],
  ["Invoice", "subtotal", "12,2"],
  ["Invoice", "taxAmount", "12,2"],
  ["Invoice", "total", "12,2"],
  ["InvoiceLine", "unitPrice", "12,2"],
  ["InvoiceLine", "unitCost", "14,6"],
  ["InvoiceLine", "lineSubtotal", "12,2"],
  ["InvoiceLine", "lineCost", "14,6"],
  // Costos congelados (BR-02, BR-35), costo por unidad base y valores de alertas: numeric(14,6).
  ["Purchase", "unitCostBase", "14,6"],
  ["Alert", "observedValue", "14,6"],
  ["Alert", "threshold", "14,6"],
  // Cantidades: numeric(12,3).
  ["Purchase", "quantity", "12,3"],
  ["InventoryMovement", "quantityBase", "12,3"],
  ["Ingredient", "minStock", "12,3"],
  ["RecipeItem", "netQuantityBase", "12,3"],
  ["WorkLog", "hours", "12,3"],
  // Porcentajes: numeric(5,2).
  ["Ingredient", "wastePct", "5,2"],
  ["Setting", "minMarginPct", "5,2"],
  ["Setting", "taxRatePct", "5,2"],
  ["Setting", "cssPct", "5,2"],
  ["Setting", "eduInsurancePct", "5,2"],
  ["Setting", "occupationalRiskPct", "5,2"],
  ["Invoice", "taxRatePct", "5,2"],
];

describe("esquema de datos (prisma/schema.prisma)", () => {
  it("BR-41 Role tiene un único rol por usuario: ADMIN, INVENTARIO y RRHH", () => {
    expect(enumValues("Role")).toEqual(["ADMIN", "INVENTARIO", "RRHH"]);
  });

  it("BR-03 y BR-04 las unidades base y de compra son las del sistema métrico", () => {
    expect(enumValues("BaseUnit")).toEqual(["G", "ML", "U"]);
    expect(enumValues("PurchaseUnit")).toEqual(["KG", "G", "L", "ML", "U"]);
  });

  it("BR-20 y BR-21 MovementType no incluye SALIDA_VENTA ni REVERSO_ANULACION", () => {
    // El inventario sale al pasar a "En cocina" (BR-21) y anular una factura no lo devuelve (BR-37).
    expect(enumValues("MovementType")).toEqual([
      "ENTRADA",
      "SALIDA_PREPARACION",
      "SALIDA_MERMA",
      "AJUSTE",
    ]);
  });

  it("BR-21a OrderLineStatus cubre el ciclo completo de la línea de orden", () => {
    expect(enumValues("OrderLineStatus")).toEqual([
      "TOMADA",
      "EN_COCINA",
      "FACTURADA",
      "CANCELADA",
      "PERDIDA",
    ]);
    expect(enumValues("OrderStatus")).toEqual(["ABIERTA", "CERRADA"]);
  });

  it("BR-21a y BR-37 LossReason tiene los motivos de pérdida, incluida la factura anulada", () => {
    expect(enumValues("LossReason")).toEqual([
      "CLIENTE_SE_FUE",
      "CAMBIO_DE_PLATO",
      "NO_PAGO",
      "DEVOLUCION",
      "FACTURA_ANULADA",
      "OTRO",
    ]);
  });

  it("BR-22 y BR-23 AlertType no incluye STOCK_NEGATIVO", () => {
    // El stock nunca queda negativo (BR-21b): la alerta es de stock bajo, no negativo.
    expect(enumValues("AlertType")).toEqual(["MARGEN_BAJO", "STOCK_BAJO"]);
    expect(enumValues("AlertStatus")).toEqual(["ACTIVA", "RESUELTA"]);
  });

  it("BR-11, BR-26, BR-30 y BR-37 los enums de merma, personal, gastos y facturas son los definidos", () => {
    expect(enumValues("WasteOrigin")).toEqual(["REFERENCIA", "PERSONALIZADA", "SIN_DEFINIR"]);
    expect(enumValues("PayType")).toEqual(["FIJO", "POR_HORA"]);
    expect(enumValues("ExpenseCategory")).toEqual([
      "ALQUILER",
      "ELECTRICIDAD",
      "GAS",
      "AGUA",
      "INTERNET",
      "OTROS",
    ]);
    expect(enumValues("Periodicity")).toEqual(["MENSUAL", "ANUAL"]);
    expect(enumValues("InvoiceStatus")).toEqual(["EMITIDA", "ANULADA"]);
  });

  it("BR-45 las quince tablas de DATABASE.md existen y sus nombres van en snake_case", () => {
    for (const [model, table] of TABLES) {
      expect(tableName(model), `tabla del modelo ${model}`).toBe(table);
    }
    expect(blocks.filter((block) => block.kind === "model")).toHaveLength(TABLES.length);
  });

  it("BR-02 ningún campo usa Float y todos los decimales están en la lista de precisión", () => {
    const code = schema
      .split("\n")
      .filter((line) => !line.trimStart().startsWith("//"))
      .join("\n");
    expect(code).not.toMatch(/\bFloat\b/);
    const declared = DECIMAL_FIELDS.map(([model, fieldName]) => `${model}.${fieldName}`).sort();
    expect(decimalFields().sort()).toEqual(declared);
  });

  it.each(DECIMAL_FIELDS)("BR-02 %s.%s es numeric(%s)", (model, fieldName, precision) => {
    expect(decimalAttribute(model, fieldName)).toBe(`@db.Decimal(${precision})`);
  });

  it("los ids son uuid, salvo órdenes y facturas (consecutivo) y la configuración (fila 1)", () => {
    for (const [model] of TABLES) {
      if (model === "Order" || model === "Invoice") {
        expect(field(model, "number")).toMatch(
          /^number\s+Int\s+@id\s+@default\(autoincrement\(\)\)$/,
        );
      } else if (model === "Setting") {
        expect(field("Setting", "id")).toMatch(/^id\s+Int\s+@id\s+@default\(1\)$/);
      } else {
        expect(field(model, "id")).toMatch(
          /^id\s+String\s+@id\s+@default\(uuid\(\)\)\s+@db\.Uuid$/,
        );
      }
    }
  });

  it("BR-45 todas las claves foráneas bloquean el borrado del registro al que apuntan", () => {
    const relations = schema.match(/@relation\(fields:/g) ?? [];
    expect(relations).toHaveLength(19);
    expect(schema.match(/onDelete: Restrict\)/g) ?? []).toHaveLength(relations.length);
  });

  it("BR-12 y BR-27 no se duplican líneas de receta ni jornadas del mismo día", () => {
    expect(modelBody("RecipeItem")).toMatch(/@@unique\(\[dishId, ingredientId\]\)/);
    expect(modelBody("WorkLog")).toMatch(/@@unique\(\[employeeId, workDate\]\)/);
    expect(field("InvoiceLine", "orderLineId")).toMatch(/@unique/);
    for (const [model, fieldName] of [
      ["User", "email"],
      ["Ingredient", "name"],
      ["Dish", "name"],
    ] as const) {
      expect(field(model, fieldName)).toMatch(/@unique/);
    }
  });

  it("BR-18, BR-29 y BR-34 la configuración trae los valores por defecto de las reglas", () => {
    expect(field("Setting", "minMarginPct")).toMatch(/@default\(30\.00\)/);
    expect(field("Setting", "sellsAlcohol")).toMatch(/@default\(false\)/);
    expect(field("Setting", "taxRatePct")).toMatch(/@default\(7\.00\)/);
    expect(field("Setting", "cssPct")).toMatch(/@default\(13\.25\)/);
    expect(field("Setting", "eduInsurancePct")).toMatch(/@default\(1\.50\)/);
    expect(field("Setting", "occupationalRiskPct")).toMatch(/@default\(2\.10\)/);
  });

  it("BR-11 la merma por defecto es 0 %, su origen es sin definir y la referencia es opcional", () => {
    expect(field("Ingredient", "wastePct")).toMatch(/@default\(0\)/);
    expect(field("Ingredient", "wasteOrigin")).toMatch(/@default\(SIN_DEFINIR\)/);
    expect(field("Ingredient", "wasteReferenceKey")).toMatch(/^wasteReferenceKey\s+String\?/);
  });
});

describe("migración inicial (prisma/migrations/*_init/migration.sql)", () => {
  it("es SQL consistente: cada sentencia cierra sus paréntesis e identificadores", () => {
    const statements = sqlStatements(migration);
    expect(statements.length).toBeGreaterThan(30);
    for (const statement of statements) {
      expect(isBalanced(statement), statement).toBe(true);
    }
  });

  it("crea las mismas tablas y los mismos enums que schema.prisma", () => {
    for (const [, table] of TABLES) {
      expect(migration).toContain(`CREATE TABLE "${table}" (`);
    }
    for (const block of blocks.filter((candidate) => candidate.kind === "enum")) {
      const values = enumValues(block.name)
        .map((value) => `'${value}'`)
        .join(", ");
      expect(migration).toContain(`CREATE TYPE "${block.name}" AS ENUM (${values});`);
    }
  });

  it("BR-02 no crea columnas de punto flotante", () => {
    expect(compactSql).not.toMatch(/DOUBLE PRECISION|\bREAL\b|\bFLOAT\d?\b/i);
  });

  it("DATABASE.md §5 crea los índices de las consultas importantes", () => {
    expect(migration).toContain('ON "purchases"("ingredient_id", "purchased_at" DESC)');
    expect(migration).toContain('ON "inventory_movements"("ingredient_id")');
    expect(migration).toContain('ON "invoices"("issued_at")');
    expect(migration).toContain('ON "order_lines"("status", "sent_to_kitchen_at")');
    expect(migration).toContain('ON "work_logs"("work_date")');
  });

  it("BR-06 y BR-20 crea las vistas de costo vigente y de stock", () => {
    expect(compactSql).toContain(
      'CREATE VIEW "v_ingredient_current_cost" AS SELECT DISTINCT ON ("ingredient_id")',
    );
    expect(compactSql).toContain(
      'FROM "purchases" ORDER BY "ingredient_id", "purchased_at" DESC, "created_at" DESC;',
    );
    expect(compactSql).toContain('CREATE VIEW "v_ingredient_stock" AS');
    expect(compactSql).toContain('COALESCE(SUM("quantity_base"), 0) AS "stock"');
  });

  it("BR-09 la merma queda entre 0 % (incluido) y 100 % (excluido)", () => {
    expect(compactSql).toContain('CHECK ("waste_pct" >= 0 AND "waste_pct" < 100)');
  });

  it("BR-05 una compra exige cantidad y precio pagado mayores que 0", () => {
    expect(compactSql).toContain(
      'ALTER TABLE "purchases" ADD CONSTRAINT "purchases_quantity_positive" CHECK ("quantity" > 0)',
    );
    expect(compactSql).toContain(
      'ALTER TABLE "purchases" ADD CONSTRAINT "purchases_total_price_positive" CHECK ("total_price" > 0)',
    );
    expect(compactSql).not.toContain('"total_price" >= 0');
  });

  it("BR-18 el margen mínimo va de 0 % (incluido) a 100 % (excluido)", () => {
    expect(compactSql).toContain(
      'ALTER TABLE "settings" ADD CONSTRAINT "settings_min_margin_pct_range" CHECK ("min_margin_pct" >= 0 AND "min_margin_pct" < 100)',
    );
  });

  it("BR-21b el stock nunca negativo no es un CHECK: es una suma y lo exige el servicio", () => {
    expect(compactSql).not.toMatch(/CHECK \("stock"/);
    expect(compactSql).not.toMatch(/"quantity_base" >= 0\)/);
  });

  it("BR-16 y BR-12 el precio de venta y la cantidad neta de la receta son positivos", () => {
    expect(compactSql).toContain('CHECK ("sale_price" > 0)');
    expect(compactSql).toContain('CHECK ("net_quantity_base" > 0)');
  });

  it("BR-20 el signo del movimiento depende del tipo y el ajuste exige motivo", () => {
    expect(compactSql).toContain(
      '("type" = \'ENTRADA\' AND "quantity_base" > 0) OR ("type" IN (\'SALIDA_PREPARACION\', \'SALIDA_MERMA\') AND "quantity_base" < 0) OR ("type" = \'AJUSTE\' AND "quantity_base" <> 0)',
    );
    expect(compactSql).toContain('CHECK ("type" <> \'AJUSTE\' OR length(btrim("reason")) > 0)');
  });

  it("BR-21a y BR-35 la línea perdida exige motivo y desde En cocina conserva precio y costo", () => {
    expect(compactSql).toContain('CHECK ("status" <> \'PERDIDA\' OR "loss_reason" IS NOT NULL)');
    expect(compactSql).toContain(
      "CHECK (\"status\" NOT IN ('EN_COCINA', 'FACTURADA', 'PERDIDA') OR (\"unit_price\" IS NOT NULL AND \"unit_cost\" IS NOT NULL))",
    );
    expect(compactSql).toContain(
      "CHECK (\"status\" NOT IN ('EN_COCINA', 'FACTURADA', 'PERDIDA') OR \"sent_to_kitchen_at\" IS NOT NULL)",
    );
  });

  it("BR-24 una sola alerta activa por objeto y tipo (índices únicos parciales)", () => {
    expect(compactSql).toContain(
      'CREATE UNIQUE INDEX "alerts_active_type_ingredient_key" ON "alerts" ("type", "ingredient_id") WHERE "status" = \'ACTIVA\';',
    );
    expect(compactSql).toContain(
      'CREATE UNIQUE INDEX "alerts_active_type_dish_key" ON "alerts" ("type", "dish_id") WHERE "status" = \'ACTIVA\';',
    );
  });

  it("BR-26 el pago del empleado es coherente con su tipo", () => {
    expect(compactSql).toContain(
      'CHECK (("pay_type" = \'FIJO\' AND "monthly_salary" IS NOT NULL) OR ("pay_type" = \'POR_HORA\' AND "hourly_rate" IS NOT NULL))',
    );
  });

  it("BR-27 una jornada va de 0 (excluido) a 24 horas y nunca en el futuro", () => {
    expect(compactSql).toContain('CHECK ("hours" > 0 AND "hours" <= 24)');
    expect(compactSql).toContain('CHECK ("work_date" <= CURRENT_DATE)');
  });

  it("BR-34 y BR-37 a lo sumo una factura emitida por orden, y anularla exige motivo", () => {
    expect(compactSql).toContain(
      'CREATE UNIQUE INDEX "invoices_order_number_emitted_key" ON "invoices" ("order_number") WHERE "status" = \'EMITIDA\';',
    );
    expect(compactSql).toContain('CHECK ("status" <> \'ANULADA\' OR "void_reason" IS NOT NULL)');
  });

  it("la configuración admite una sola fila (id = 1) y la migración no la crea: la crea la semilla", () => {
    expect(compactSql).toContain(
      'ALTER TABLE "settings" ADD CONSTRAINT "settings_single_row" CHECK ("id" = 1)',
    );
    expect(compactSql).not.toMatch(/\bINSERT\s+INTO\b/i);
  });
});
