-- BR-26: además de tener el monto de su tipo, un empleado no guarda el del otro
-- (fijo => sin tarifa por hora; por hora => sin salario mensual).
ALTER TABLE "employees" DROP CONSTRAINT "employees_pay_type_amount";
ALTER TABLE "employees" ADD CONSTRAINT "employees_pay_type_amount" CHECK (
  ("pay_type" = 'FIJO' AND "monthly_salary" IS NOT NULL AND "hourly_rate" IS NULL)
  OR ("pay_type" = 'POR_HORA' AND "hourly_rate" IS NOT NULL AND "monthly_salary" IS NULL)
);
