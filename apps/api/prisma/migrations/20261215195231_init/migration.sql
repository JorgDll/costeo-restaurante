-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'INVENTARIO', 'RRHH');

-- CreateEnum
CREATE TYPE "BaseUnit" AS ENUM ('G', 'ML', 'U');

-- CreateEnum
CREATE TYPE "PurchaseUnit" AS ENUM ('KG', 'G', 'L', 'ML', 'U');

-- CreateEnum
CREATE TYPE "MovementType" AS ENUM ('ENTRADA', 'SALIDA_PREPARACION', 'SALIDA_MERMA', 'AJUSTE');

-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('ABIERTA', 'CERRADA');

-- CreateEnum
CREATE TYPE "OrderLineStatus" AS ENUM ('TOMADA', 'EN_COCINA', 'FACTURADA', 'CANCELADA', 'PERDIDA');

-- CreateEnum
CREATE TYPE "LossReason" AS ENUM ('CLIENTE_SE_FUE', 'CAMBIO_DE_PLATO', 'NO_PAGO', 'DEVOLUCION', 'FACTURA_ANULADA', 'OTRO');

-- CreateEnum
CREATE TYPE "AlertType" AS ENUM ('MARGEN_BAJO', 'STOCK_BAJO');

-- CreateEnum
CREATE TYPE "AlertStatus" AS ENUM ('ACTIVA', 'RESUELTA');

-- CreateEnum
CREATE TYPE "WasteOrigin" AS ENUM ('REFERENCIA', 'PERSONALIZADA', 'SIN_DEFINIR');

-- CreateEnum
CREATE TYPE "PayType" AS ENUM ('FIJO', 'POR_HORA');

-- CreateEnum
CREATE TYPE "ExpenseCategory" AS ENUM ('ALQUILER', 'ELECTRICIDAD', 'GAS', 'AGUA', 'INTERNET', 'OTROS');

-- CreateEnum
CREATE TYPE "Periodicity" AS ENUM ('MENSUAL', 'ANUAL');

-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('EMITIDA', 'ANULADA');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "full_name" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "min_margin_pct" DECIMAL(5,2) NOT NULL DEFAULT 30.00,
    "sells_alcohol" BOOLEAN NOT NULL DEFAULT false,
    "tax_rate_pct" DECIMAL(5,2) NOT NULL DEFAULT 7.00,
    "css_pct" DECIMAL(5,2) NOT NULL DEFAULT 13.25,
    "edu_insurance_pct" DECIMAL(5,2) NOT NULL DEFAULT 1.50,
    "occupational_risk_pct" DECIMAL(5,2) NOT NULL DEFAULT 2.10,
    "alert_email_to" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ingredients" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "base_unit" "BaseUnit" NOT NULL,
    "default_purchase_unit" "PurchaseUnit" NOT NULL,
    "waste_pct" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "waste_origin" "WasteOrigin" NOT NULL DEFAULT 'SIN_DEFINIR',
    "waste_reference_key" TEXT,
    "min_stock" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ingredients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchases" (
    "id" UUID NOT NULL,
    "ingredient_id" UUID NOT NULL,
    "purchased_at" DATE NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,
    "unit" "PurchaseUnit" NOT NULL,
    "total_price" DECIMAL(12,2) NOT NULL,
    "unit_cost_base" DECIMAL(14,6) NOT NULL,
    "supplier" TEXT,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_movements" (
    "id" UUID NOT NULL,
    "ingredient_id" UUID NOT NULL,
    "type" "MovementType" NOT NULL,
    "quantity_base" DECIMAL(12,3) NOT NULL,
    "reason" TEXT NOT NULL,
    "purchase_id" UUID,
    "order_line_id" UUID,
    "created_by" UUID NOT NULL,
    "occurred_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dishes" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "sale_price" DECIMAL(12,2) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "dishes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recipe_items" (
    "id" UUID NOT NULL,
    "dish_id" UUID NOT NULL,
    "ingredient_id" UUID NOT NULL,
    "net_quantity_base" DECIMAL(12,3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recipe_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "alerts" (
    "id" UUID NOT NULL,
    "type" "AlertType" NOT NULL,
    "ingredient_id" UUID,
    "dish_id" UUID,
    "status" "AlertStatus" NOT NULL DEFAULT 'ACTIVA',
    "message" TEXT NOT NULL,
    "observed_value" DECIMAL(14,6) NOT NULL,
    "threshold" DECIMAL(14,6) NOT NULL,
    "triggered_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMP(3),
    "email_sent" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "alerts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employees" (
    "id" UUID NOT NULL,
    "full_name" TEXT NOT NULL,
    "position" TEXT NOT NULL,
    "pay_type" "PayType" NOT NULL,
    "monthly_salary" DECIMAL(12,2),
    "hourly_rate" DECIMAL(12,2),
    "hired_at" DATE NOT NULL,
    "terminated_at" DATE,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "employees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_logs" (
    "id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "work_date" DATE NOT NULL,
    "hours" DECIMAL(12,3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "work_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fixed_expenses" (
    "id" UUID NOT NULL,
    "category" "ExpenseCategory" NOT NULL,
    "description" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "periodicity" "Periodicity" NOT NULL,
    "starts_on" DATE NOT NULL,
    "ends_on" DATE,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fixed_expenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orders" (
    "number" SERIAL NOT NULL,
    "table_label" TEXT NOT NULL,
    "status" "OrderStatus" NOT NULL DEFAULT 'ABIERTA',
    "opened_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_at" TIMESTAMP(3),
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "orders_pkey" PRIMARY KEY ("number")
);

-- CreateTable
CREATE TABLE "order_lines" (
    "id" UUID NOT NULL,
    "order_number" INTEGER NOT NULL,
    "dish_id" UUID NOT NULL,
    "portions" INTEGER NOT NULL,
    "status" "OrderLineStatus" NOT NULL DEFAULT 'TOMADA',
    "unit_price" DECIMAL(12,2),
    "unit_cost" DECIMAL(12,2),
    "sent_to_kitchen_at" TIMESTAMP(3),
    "loss_reason" "LossReason",
    "loss_note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "order_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoices" (
    "number" SERIAL NOT NULL,
    "order_number" INTEGER NOT NULL,
    "issued_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "subtotal" DECIMAL(12,2) NOT NULL,
    "tax_rate_pct" DECIMAL(5,2) NOT NULL,
    "tax_amount" DECIMAL(12,2) NOT NULL,
    "total" DECIMAL(12,2) NOT NULL,
    "status" "InvoiceStatus" NOT NULL DEFAULT 'EMITIDA',
    "void_reason" TEXT,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "invoices_pkey" PRIMARY KEY ("number")
);

-- CreateTable
CREATE TABLE "invoice_lines" (
    "id" UUID NOT NULL,
    "invoice_number" INTEGER NOT NULL,
    "order_line_id" UUID NOT NULL,
    "dish_id" UUID NOT NULL,
    "portions" INTEGER NOT NULL,
    "unit_price" DECIMAL(12,2) NOT NULL,
    "unit_cost" DECIMAL(12,2) NOT NULL,
    "line_subtotal" DECIMAL(12,2) NOT NULL,
    "line_cost" DECIMAL(12,2) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invoice_lines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "ingredients_name_key" ON "ingredients"("name");

-- CreateIndex
CREATE INDEX "purchases_ingredient_id_purchased_at_idx" ON "purchases"("ingredient_id", "purchased_at" DESC);

-- CreateIndex
CREATE INDEX "inventory_movements_ingredient_id_idx" ON "inventory_movements"("ingredient_id");

-- CreateIndex
CREATE UNIQUE INDEX "dishes_name_key" ON "dishes"("name");

-- CreateIndex
CREATE INDEX "recipe_items_ingredient_id_idx" ON "recipe_items"("ingredient_id");

-- CreateIndex
CREATE UNIQUE INDEX "recipe_items_dish_id_ingredient_id_key" ON "recipe_items"("dish_id", "ingredient_id");

-- CreateIndex
CREATE INDEX "work_logs_work_date_idx" ON "work_logs"("work_date");

-- CreateIndex
CREATE UNIQUE INDEX "work_logs_employee_id_work_date_key" ON "work_logs"("employee_id", "work_date");

-- CreateIndex
CREATE INDEX "order_lines_order_number_idx" ON "order_lines"("order_number");

-- CreateIndex
CREATE INDEX "order_lines_status_sent_to_kitchen_at_idx" ON "order_lines"("status", "sent_to_kitchen_at");

-- CreateIndex
CREATE INDEX "invoices_issued_at_idx" ON "invoices"("issued_at");

-- CreateIndex
CREATE UNIQUE INDEX "invoice_lines_order_line_id_key" ON "invoice_lines"("order_line_id");

-- CreateIndex
CREATE INDEX "invoice_lines_invoice_number_idx" ON "invoice_lines"("invoice_number");

-- AddForeignKey
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_ingredient_id_fkey" FOREIGN KEY ("ingredient_id") REFERENCES "ingredients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_ingredient_id_fkey" FOREIGN KEY ("ingredient_id") REFERENCES "ingredients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "purchases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_order_line_id_fkey" FOREIGN KEY ("order_line_id") REFERENCES "order_lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_items" ADD CONSTRAINT "recipe_items_dish_id_fkey" FOREIGN KEY ("dish_id") REFERENCES "dishes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_items" ADD CONSTRAINT "recipe_items_ingredient_id_fkey" FOREIGN KEY ("ingredient_id") REFERENCES "ingredients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_ingredient_id_fkey" FOREIGN KEY ("ingredient_id") REFERENCES "ingredients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_dish_id_fkey" FOREIGN KEY ("dish_id") REFERENCES "dishes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_logs" ADD CONSTRAINT "work_logs_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_lines" ADD CONSTRAINT "order_lines_order_number_fkey" FOREIGN KEY ("order_number") REFERENCES "orders"("number") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_lines" ADD CONSTRAINT "order_lines_dish_id_fkey" FOREIGN KEY ("dish_id") REFERENCES "dishes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_order_number_fkey" FOREIGN KEY ("order_number") REFERENCES "orders"("number") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_invoice_number_fkey" FOREIGN KEY ("invoice_number") REFERENCES "invoices"("number") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_order_line_id_fkey" FOREIGN KEY ("order_line_id") REFERENCES "order_lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_dish_id_fkey" FOREIGN KEY ("dish_id") REFERENCES "dishes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Restricciones que Prisma no expresa (docs/DATABASE.md §4 y §5).
-- Añadidas a mano sobre el SQL que genera `prisma migrate diff`.
-- ---------------------------------------------------------------------------

-- Configuración: una sola fila, con id = 1. La fila la crea la semilla.
ALTER TABLE "settings" ADD CONSTRAINT "settings_single_row" CHECK ("id" = 1);
-- BR-18: margen mínimo 0 <= x < 100; con 100 % o más el precio sugerido (BR-19) no tiene solución.
ALTER TABLE "settings" ADD CONSTRAINT "settings_min_margin_pct_range" CHECK ("min_margin_pct" >= 0 AND "min_margin_pct" < 100);

-- BR-09: la merma es un porcentaje, 0 <= merma < 100.
ALTER TABLE "ingredients" ADD CONSTRAINT "ingredients_waste_pct_range" CHECK ("waste_pct" >= 0 AND "waste_pct" < 100);
-- El stock mínimo no puede ser negativo.
ALTER TABLE "ingredients" ADD CONSTRAINT "ingredients_min_stock_nonnegative" CHECK ("min_stock" >= 0);

-- BR-05: una compra tiene cantidad y precio pagado mayores que 0 (lo recibido sin costo entra como AJUSTE);
-- el costo por unidad base derivado nunca es negativo.
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_quantity_positive" CHECK ("quantity" > 0);
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_total_price_positive" CHECK ("total_price" > 0);
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_unit_cost_base_nonnegative" CHECK ("unit_cost_base" >= 0);

-- BR-20: signo de la cantidad según el tipo de movimiento.
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_quantity_sign" CHECK (
  ("type" = 'ENTRADA' AND "quantity_base" > 0)
  OR ("type" IN ('SALIDA_PREPARACION', 'SALIDA_MERMA') AND "quantity_base" < 0)
  OR ("type" = 'AJUSTE' AND "quantity_base" <> 0)
);
-- BR-20: un AJUSTE lleva motivo; una cadena vacía no cuenta.
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_ajuste_reason" CHECK (
  "type" <> 'AJUSTE' OR length(btrim("reason")) > 0
);
-- BR-20: toda ENTRADA viene de una compra.
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_entrada_from_purchase" CHECK (
  "type" <> 'ENTRADA' OR "purchase_id" IS NOT NULL
);
-- BR-21: toda SALIDA_PREPARACION viene de una línea de orden.
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_salida_from_order_line" CHECK (
  "type" <> 'SALIDA_PREPARACION' OR "order_line_id" IS NOT NULL
);

-- BR-12: la cantidad neta de una línea de receta es positiva.
ALTER TABLE "recipe_items" ADD CONSTRAINT "recipe_items_net_quantity_positive" CHECK ("net_quantity_base" > 0);

-- BR-16: el precio de venta sin impuesto es mayor que 0.
ALTER TABLE "dishes" ADD CONSTRAINT "dishes_sale_price_positive" CHECK ("sale_price" > 0);

-- BR-22 y BR-23: una alerta de margen apunta a un plato y una de stock a un ingrediente.
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_type_target" CHECK (
  ("type" = 'MARGEN_BAJO' AND "dish_id" IS NOT NULL AND "ingredient_id" IS NULL)
  OR ("type" = 'STOCK_BAJO' AND "ingredient_id" IS NOT NULL AND "dish_id" IS NULL)
);
-- BR-24: una sola alerta ACTIVA por objeto y tipo. Cada índice cubre un tipo de
-- alerta; en el otro, la columna indexada es NULL y PostgreSQL no la compara.
CREATE UNIQUE INDEX "alerts_active_type_ingredient_key" ON "alerts" ("type", "ingredient_id") WHERE "status" = 'ACTIVA';
CREATE UNIQUE INDEX "alerts_active_type_dish_key" ON "alerts" ("type", "dish_id") WHERE "status" = 'ACTIVA';

-- BR-26: un empleado fijo tiene salario mensual y uno por hora tiene tarifa.
ALTER TABLE "employees" ADD CONSTRAINT "employees_pay_type_amount" CHECK (
  ("pay_type" = 'FIJO' AND "monthly_salary" IS NOT NULL)
  OR ("pay_type" = 'POR_HORA' AND "hourly_rate" IS NOT NULL)
);
-- BR-28: la fecha de salida no es anterior a la de ingreso.
ALTER TABLE "employees" ADD CONSTRAINT "employees_terminated_after_hired" CHECK (
  "terminated_at" IS NULL OR "terminated_at" >= "hired_at"
);

-- BR-27: una jornada es de más de 0 y hasta 24 horas.
ALTER TABLE "work_logs" ADD CONSTRAINT "work_logs_hours_range" CHECK ("hours" > 0 AND "hours" <= 24);
-- BR-27: las horas no se registran en el futuro.
ALTER TABLE "work_logs" ADD CONSTRAINT "work_logs_not_future" CHECK ("work_date" <= CURRENT_DATE);

-- BR-30: el monto del gasto es positivo y la vigencia no termina antes de empezar.
ALTER TABLE "fixed_expenses" ADD CONSTRAINT "fixed_expenses_amount_positive" CHECK ("amount" > 0);
ALTER TABLE "fixed_expenses" ADD CONSTRAINT "fixed_expenses_period" CHECK (
  "ends_on" IS NULL OR "ends_on" >= "starts_on"
);

-- BR-21a: una línea de orden tiene al menos una porción.
ALTER TABLE "order_lines" ADD CONSTRAINT "order_lines_portions_positive" CHECK ("portions" > 0);
-- BR-35: desde EN_COCINA la línea conserva el precio y el costo congelados.
ALTER TABLE "order_lines" ADD CONSTRAINT "order_lines_frozen_not_null" CHECK (
  "status" NOT IN ('EN_COCINA', 'FACTURADA', 'PERDIDA')
  OR ("unit_price" IS NOT NULL AND "unit_cost" IS NOT NULL)
);
-- BR-21a: solo se factura o se pierde lo que ya pasó por cocina; BR-38b usa esa fecha.
ALTER TABLE "order_lines" ADD CONSTRAINT "order_lines_sent_to_kitchen_not_null" CHECK (
  "status" NOT IN ('EN_COCINA', 'FACTURADA', 'PERDIDA') OR "sent_to_kitchen_at" IS NOT NULL
);
-- BR-21a: una línea PERDIDA lleva motivo.
ALTER TABLE "order_lines" ADD CONSTRAINT "order_lines_loss_reason_not_null" CHECK (
  "status" <> 'PERDIDA' OR "loss_reason" IS NOT NULL
);

-- BR-34: una orden tiene a lo sumo una factura EMITIDA; las anuladas no cuentan.
CREATE UNIQUE INDEX "invoices_order_number_emitted_key" ON "invoices" ("order_number") WHERE "status" = 'EMITIDA';
-- BR-37: anular una factura exige el motivo.
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_void_reason_not_null" CHECK (
  "status" <> 'ANULADA' OR "void_reason" IS NOT NULL
);

-- BR-34: una línea de factura tiene al menos una porción.
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_portions_positive" CHECK ("portions" > 0);

-- ---------------------------------------------------------------------------
-- Vistas de solo lectura para las consultas de docs/DATABASE.md §5 ($queryRaw).
-- ---------------------------------------------------------------------------

-- BR-06: costo vigente de cada ingrediente = el de su compra más reciente
-- (por fecha de compra; si hay empate, la última registrada).
CREATE VIEW "v_ingredient_current_cost" AS
SELECT DISTINCT ON ("ingredient_id")
  "ingredient_id",
  "id" AS "purchase_id",
  "purchased_at",
  "unit_cost_base"
FROM "purchases"
ORDER BY "ingredient_id", "purchased_at" DESC, "created_at" DESC;

-- BR-20: stock actual = suma de movimientos en unidad base. Los ingredientes sin
-- movimientos aparecen con stock 0.
CREATE VIEW "v_ingredient_stock" AS
SELECT "ingredients"."id" AS "ingredient_id", COALESCE(SUM("quantity_base"), 0) AS "stock"
FROM "ingredients"
LEFT JOIN "inventory_movements" ON "inventory_movements"."ingredient_id" = "ingredients"."id"
GROUP BY "ingredients"."id";
