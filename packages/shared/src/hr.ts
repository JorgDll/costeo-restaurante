import { z } from "zod";
import { isPositiveDecimalString } from "./dishes";
import { moneyStringSchema, nombreSchema } from "./ingredients";

/**
 * Empleados, jornadas y planilla (docs/API.md, "RRHH (S3)"). Dinero y horas
 * viajan como string decimal exacto (BR-02). Un empleado es de salario fijo o
 * por hora (BR-26) y el tipo de pago no se edita: cambiarlo reescribiría la
 * planilla de meses ya cerrados.
 */

export const PAY_TYPES = ["FIJO", "POR_HORA"] as const;
export type PayType = (typeof PAY_TYPES)[number];

const isoDate = z.iso.date({ error: "Debe ser una fecha ISO 8601, p. ej. 2026-12-08." });

/** Mes de calendario "2026-12" (docs/API.md, "Fechas"). */
export const monthSchema = z
  .string({ error: 'Envía el mes como texto, p. ej. "2026-12".' })
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, { error: 'Debe ser un mes con la forma "2026-12".' });

/** Dinero mayor que 0 (salario y tarifa). */
const positiveMoneySchema = moneyStringSchema.refine(isPositiveDecimalString, {
  error: "Debe ser mayor que 0.",
});

const payTypeSchema = z.enum(PAY_TYPES, { error: "Debe ser FIJO o POR_HORA (BR-26)." });

/** Crear un empleado: el tipo de pago decide cuál de los dos montos se envía (BR-26). */
export const employeeCreateSchema = z
  .strictObject({
    fullName: nombreSchema,
    position: nombreSchema,
    payType: payTypeSchema,
    monthlySalary: positiveMoneySchema.optional(),
    hourlyRate: positiveMoneySchema.optional(),
    hiredAt: isoDate,
    terminatedAt: isoDate.optional(),
  })
  .superRefine((value, ctx) => {
    if (value.payType === "FIJO") {
      if (value.monthlySalary === undefined) {
        ctx.addIssue({
          code: "custom",
          path: ["monthlySalary"],
          message: "Un empleado de salario fijo necesita su salario mensual (BR-26).",
        });
      }
      if (value.hourlyRate !== undefined) {
        ctx.addIssue({
          code: "custom",
          path: ["hourlyRate"],
          message: "Un empleado de salario fijo no lleva tarifa por hora.",
        });
      }
    } else {
      if (value.hourlyRate === undefined) {
        ctx.addIssue({
          code: "custom",
          path: ["hourlyRate"],
          message: "Un empleado por hora necesita su tarifa por hora (BR-26).",
        });
      }
      if (value.monthlySalary !== undefined) {
        ctx.addIssue({
          code: "custom",
          path: ["monthlySalary"],
          message: "Un empleado por hora no lleva salario mensual.",
        });
      }
    }
    if (value.terminatedAt !== undefined && value.terminatedAt < value.hiredAt) {
      ctx.addIssue({
        code: "custom",
        path: ["terminatedAt"],
        message: "La salida no puede ser anterior al ingreso.",
      });
    }
  });
export type EmployeeCreateInput = z.infer<typeof employeeCreateSchema>;

/**
 * Editar o desactivar un empleado. Que el monto enviado corresponda al tipo de
 * pago guardado lo comprueba el servicio. Desactivar sin fecha de salida la
 * fija en hoy; reactivar la borra (a menos que se envíe una).
 */
export const employeeUpdateSchema = z
  .strictObject({
    fullName: nombreSchema,
    position: nombreSchema,
    monthlySalary: positiveMoneySchema,
    hourlyRate: positiveMoneySchema,
    hiredAt: isoDate,
    terminatedAt: isoDate.nullable(),
    active: z.boolean({ error: "Debe ser verdadero o falso." }),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    error: "Envía al menos un campo para actualizar.",
  });
export type EmployeeUpdateInput = z.infer<typeof employeeUpdateSchema>;

/** Listado de empleados: filtro por estado y búsqueda por nombre o cargo. */
export const employeeListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  active: z
    .enum(["true", "false"], { error: "Debe ser true o false." })
    .transform((value) => value === "true")
    .optional(),
  q: z.string().trim().min(1).max(120).optional(),
});
export type EmployeeListQuery = z.infer<typeof employeeListQuerySchema>;

/** Horas de una jornada: > 0 y <= 24, con hasta 3 decimales (BR-27). */
export const workHoursSchema = z
  .string({ error: 'Envía las horas como texto decimal, p. ej. "8.5".' })
  .regex(/^\d{1,2}(\.\d{1,3})?$/, {
    error: "Debe ser un decimal con hasta 3 decimales y sin signo.",
  })
  .refine(isPositiveDecimalString, { error: "Debe ser mayor que 0 (BR-27)." })
  // Sin convertir a number (BR-02): 24 y 24.000 caben; 24.001 o 25 ya no.
  .refine((value) => !/^(2[5-9]|[3-9]\d)/.test(value) && !/^24\.\d*[1-9]/.test(value), {
    error: "Una jornada no puede pasar de 24 horas (BR-27).",
  });

/** Registrar una jornada (`POST /employees/:id/work-logs`). La fecha futura la rechaza el servicio (BR-27). */
export const workLogCreateSchema = z.strictObject({
  workDate: isoDate,
  hours: workHoursSchema,
});
export type WorkLogCreateInput = z.infer<typeof workLogCreateSchema>;

export const workLogListQuerySchema = z.object({ month: monthSchema });
export const payrollQuerySchema = z.object({ month: monthSchema });

export interface EmployeeDto {
  id: string;
  fullName: string;
  position: string;
  payType: PayType;
  /** Solo si el empleado es de salario fijo. */
  monthlySalary: string | null;
  /** Solo si el empleado es por hora. */
  hourlyRate: string | null;
  hiredAt: string;
  terminatedAt: string | null;
  active: boolean;
  createdAt: string;
}

export interface WorkLogDto {
  id: string;
  employeeId: string;
  workDate: string;
  hours: string;
}

export interface WorkLogListDto {
  employeeId: string;
  month: string;
  data: WorkLogDto[];
  totalHours: string;
}

export interface PayrollLineDto {
  employeeId: string;
  fullName: string;
  position: string;
  payType: PayType;
  monthlySalary: string | null;
  hourlyRate: string | null;
  /** Días del mes en que estuvo activo (ingreso y salida incluidos). */
  activeDays: number;
  /** Horas registradas en el mes. */
  hours: string;
  /** Salario prorrateado o horas × tarifa, sin cargas (BR-28). */
  cost: string;
}

export interface PayrollContributionDto {
  pct: string;
  amount: string;
}

export interface PayrollDto {
  month: string;
  daysInMonth: number;
  employees: PayrollLineDto[];
  /** Planilla del mes antes de cargas (BR-28). */
  subtotal: string;
  contributions: {
    css: PayrollContributionDto;
    eduInsurance: PayrollContributionDto;
    occupationalRisk: PayrollContributionDto;
    total: string;
  };
  /** Planilla + cargas patronales (BR-29). */
  total: string;
}
