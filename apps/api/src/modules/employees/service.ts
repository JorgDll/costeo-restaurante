import type {
  EmployeeCreateInput,
  EmployeeDto,
  EmployeeListQuery,
  EmployeeUpdateInput,
  Paginated,
  PayrollDto,
  WorkLogCreateInput,
  WorkLogDto,
  WorkLogListDto,
} from "@costeo/shared";
import {
  Decimal,
  serializeMoney,
  serializeQuantity,
  toDecimal,
} from "../../domain/costing/decimal";
import { monthEnd, monthStart } from "../../domain/opex/calendar";
import { calculatePayroll } from "../../domain/opex/payroll";
import { type Clock, dateToDay, dayToDate, todayIso } from "../../lib/clock";
import { ApiError } from "../../middleware/errors";
import type { SettingsRepository } from "../settings/repository";
import {
  type EmployeeRecord,
  type EmployeeRepository,
  WorkLogDuplicateError,
  type WorkLogRecord,
} from "./repository";

export interface EmployeeServiceDeps {
  employees: EmployeeRepository;
  clock: Clock;
}

export interface PayrollServiceDeps extends EmployeeServiceDeps {
  settings: SettingsRepository;
}

const NOT_FOUND = "No existe el empleado.";
const WORK_LOG_NOT_FOUND = "No existe la jornada.";
const INVALID = "Hay datos inválidos en la solicitud.";

function invalid(path: string, message: string): ApiError {
  return new ApiError(400, "VALIDATION_ERROR", INVALID, [{ path, message }]);
}

export function toEmployeeDto(record: EmployeeRecord): EmployeeDto {
  return {
    id: record.id,
    fullName: record.fullName,
    position: record.position,
    payType: record.payType,
    monthlySalary: record.monthlySalary === null ? null : serializeMoney(record.monthlySalary),
    hourlyRate: record.hourlyRate === null ? null : serializeMoney(record.hourlyRate),
    hiredAt: dateToDay(record.hiredAt),
    terminatedAt: record.terminatedAt === null ? null : dateToDay(record.terminatedAt),
    active: record.active,
    createdAt: record.createdAt.toISOString(),
  };
}

function toWorkLogDto(record: WorkLogRecord): WorkLogDto {
  return {
    id: record.id,
    employeeId: record.employeeId,
    workDate: dateToDay(record.workDate),
    hours: serializeQuantity(record.hours),
  };
}

/** Sin tildes ni mayúsculas, para que "cocina" encuentre "Cocína". */
function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

/** GET /employees — por nombre, con filtro de estado y búsqueda por nombre o cargo. */
export async function listEmployees(
  repo: EmployeeRepository,
  query: EmployeeListQuery,
): Promise<Paginated<EmployeeDto>> {
  const q = query.q === undefined ? undefined : fold(query.q);
  const matching = (await repo.list()).filter(
    (employee) =>
      (query.active === undefined || employee.active === query.active) &&
      (q === undefined ||
        fold(employee.fullName).includes(q) ||
        fold(employee.position).includes(q)),
  );
  const start = (query.page - 1) * query.pageSize;
  return {
    data: matching.slice(start, start + query.pageSize).map(toEmployeeDto),
    page: query.page,
    pageSize: query.pageSize,
    total: matching.length,
  };
}

async function requireEmployee(repo: EmployeeRepository, id: string): Promise<EmployeeRecord> {
  const employee = await repo.findById(id);
  if (employee === null) throw new ApiError(404, "NOT_FOUND", NOT_FOUND);
  return employee;
}

export async function getEmployee(repo: EmployeeRepository, id: string): Promise<EmployeeDto> {
  return toEmployeeDto(await requireEmployee(repo, id));
}

export async function createEmployee(
  repo: EmployeeRepository,
  input: EmployeeCreateInput,
): Promise<EmployeeDto> {
  const created = await repo.create({
    fullName: input.fullName,
    position: input.position,
    payType: input.payType,
    monthlySalary: input.monthlySalary ?? null,
    hourlyRate: input.hourlyRate ?? null,
    hiredAt: dayToDate(input.hiredAt),
    terminatedAt: input.terminatedAt === undefined ? null : dayToDate(input.terminatedAt),
  });
  return toEmployeeDto(created);
}

/**
 * Editar o desactivar (un empleado con horas no se borra, BR-45). El monto
 * editado debe corresponder a su tipo de pago (BR-26). Desactivar sin fecha de
 * salida la fija en hoy, así la planilla de meses pasados no cambia y la de los
 * siguientes ya no lo cuenta; reactivar la borra.
 */
export async function updateEmployee(
  deps: EmployeeServiceDeps,
  id: string,
  input: EmployeeUpdateInput,
): Promise<EmployeeDto> {
  const current = await requireEmployee(deps.employees, id);
  if (current.payType === "FIJO" && input.hourlyRate !== undefined) {
    throw invalid("hourlyRate", "Un empleado de salario fijo no lleva tarifa por hora.");
  }
  if (current.payType === "POR_HORA" && input.monthlySalary !== undefined) {
    throw invalid("monthlySalary", "Un empleado por hora no lleva salario mensual.");
  }

  const hiredAt = input.hiredAt === undefined ? current.hiredAt : dayToDate(input.hiredAt);
  const today = dayToDate(todayIso(deps.clock()));
  let terminatedAt: Date | null;
  if (input.terminatedAt !== undefined) {
    terminatedAt = input.terminatedAt === null ? null : dayToDate(input.terminatedAt);
  } else if (input.active === false && current.active && current.terminatedAt === null) {
    terminatedAt = new Date(Math.max(today.getTime(), hiredAt.getTime()));
  } else if (input.active === true && !current.active) {
    // BR-45: reactivar solo deshace una desactivación reciente; una salida ya
    // pasada no se borra (reescribiría la planilla de los meses intermedios).
    if (current.terminatedAt !== null && current.terminatedAt < today) {
      throw invalid(
        "active",
        `Su salida fue el ${dateToDay(current.terminatedAt)}: no se reactiva, registra un nuevo ingreso (BR-45).`,
      );
    }
    terminatedAt = null;
  } else {
    terminatedAt = current.terminatedAt;
  }
  if (terminatedAt !== null && terminatedAt < hiredAt) {
    throw invalid("terminatedAt", "La salida no puede ser anterior al ingreso.");
  }
  if (input.hiredAt !== undefined || input.terminatedAt !== undefined) {
    // BR-27: las jornadas ya registradas deben seguir dentro del período laboral.
    const span = await deps.employees.workLogSpan(id);
    if (span !== null && span.first < hiredAt) {
      throw invalid(
        "hiredAt",
        `Tiene horas desde el ${dateToDay(span.first)}, antes de ese ingreso: bórralas primero (BR-27).`,
      );
    }
    if (span !== null && terminatedAt !== null && span.last > terminatedAt) {
      throw invalid(
        "terminatedAt",
        `Tiene horas hasta el ${dateToDay(span.last)}, después de esa salida: bórralas primero (BR-27).`,
      );
    }
  }

  const updated = await deps.employees.update(id, {
    ...(input.fullName === undefined ? {} : { fullName: input.fullName }),
    ...(input.position === undefined ? {} : { position: input.position }),
    ...(input.monthlySalary === undefined ? {} : { monthlySalary: input.monthlySalary }),
    ...(input.hourlyRate === undefined ? {} : { hourlyRate: input.hourlyRate }),
    ...(input.active === undefined ? {} : { active: input.active }),
    hiredAt,
    terminatedAt,
  });
  if (updated === null) throw new ApiError(404, "NOT_FOUND", NOT_FOUND);
  return toEmployeeDto(updated);
}

/** GET /employees/:id/work-logs?month= — jornadas del mes con su total de horas. */
export async function listWorkLogs(
  repo: EmployeeRepository,
  employeeId: string,
  month: string,
): Promise<WorkLogListDto> {
  await requireEmployee(repo, employeeId);
  const logs = await repo.listWorkLogs(
    employeeId,
    dayToDate(monthStart(month)),
    dayToDate(monthEnd(month)),
  );
  const total = logs.reduce((sum, log) => sum.plus(toDecimal(log.hours)), new Decimal(0));
  return { employeeId, month, data: logs.map(toWorkLogDto), totalHours: serializeQuantity(total) };
}

/**
 * POST /employees/:id/work-logs — una jornada por empleado y día (BR-27): fecha
 * futura o fuera del período laboral (ingreso a salida, inclusive) → 400, día repetido → 409. "Hoy" es el día de calendario de Panamá.
 */
export async function createWorkLog(
  deps: EmployeeServiceDeps,
  employeeId: string,
  input: WorkLogCreateInput,
): Promise<WorkLogDto> {
  const employee = await requireEmployee(deps.employees, employeeId);
  if (employee.payType !== "POR_HORA") {
    throw invalid("employeeId", "Un empleado de salario fijo no registra horas (BR-26).");
  }
  if (input.workDate > todayIso(deps.clock())) {
    throw invalid("workDate", "No se puede registrar una jornada en el futuro (BR-27).");
  }
  const hired = dateToDay(employee.hiredAt);
  const terminated = employee.terminatedAt === null ? null : dateToDay(employee.terminatedAt);
  if (input.workDate < hired) {
    throw invalid(
      "workDate",
      `La jornada es anterior al ingreso del empleado (${hired}); solo se registran horas dentro de su período laboral (BR-27).`,
    );
  }
  if (terminated !== null && input.workDate > terminated) {
    throw invalid(
      "workDate",
      `La jornada es posterior a la salida del empleado (${terminated}); solo se registran horas dentro de su período laboral (BR-27).`,
    );
  }
  try {
    const created = await deps.employees.createWorkLog({
      employeeId,
      workDate: dayToDate(input.workDate),
      hours: input.hours,
    });
    return toWorkLogDto(created);
  } catch (error) {
    if (error instanceof WorkLogDuplicateError) {
      throw new ApiError(409, "CONFLICT", "Ese empleado ya tiene horas registradas ese día.");
    }
    throw error;
  }
}

export async function deleteWorkLog(repo: EmployeeRepository, id: string): Promise<void> {
  if (!(await repo.deleteWorkLog(id))) {
    throw new ApiError(404, "NOT_FOUND", WORK_LOG_NOT_FOUND);
  }
}

/** GET /payroll?month= — costo de personal por empleado, cargas y total (BR-28, BR-29). */
export async function getPayroll(deps: PayrollServiceDeps, month: string): Promise<PayrollDto> {
  const [employees, hours, settings] = await Promise.all([
    deps.employees.list(),
    deps.employees.hoursByEmployee(dayToDate(monthStart(month)), dayToDate(monthEnd(month))),
    deps.settings.get(),
  ]);
  const result = calculatePayroll(
    month,
    employees.map((employee) => ({
      id: employee.id,
      payType: employee.payType,
      monthlySalary: employee.monthlySalary,
      hourlyRate: employee.hourlyRate,
      hiredAt: dateToDay(employee.hiredAt),
      terminatedAt: employee.terminatedAt === null ? null : dateToDay(employee.terminatedAt),
      active: employee.active,
      hours: hours.get(employee.id) ?? "0",
    })),
    settings,
  );
  const byId = new Map(employees.map((employee) => [employee.id, employee]));
  const contribution = (entry: { pct: Decimal; amount: Decimal }) => ({
    pct: entry.pct.toFixed(2),
    amount: serializeMoney(entry.amount),
  });
  return {
    month,
    daysInMonth: result.daysInMonth,
    employees: result.lines.flatMap((line) => {
      const employee = byId.get(line.id);
      if (employee === undefined) return [];
      return [
        {
          employeeId: employee.id,
          fullName: employee.fullName,
          position: employee.position,
          payType: employee.payType,
          monthlySalary:
            employee.monthlySalary === null ? null : serializeMoney(employee.monthlySalary),
          hourlyRate: employee.hourlyRate === null ? null : serializeMoney(employee.hourlyRate),
          activeDays: line.activeDays,
          hours: serializeQuantity(line.hours),
          cost: serializeMoney(line.cost),
        },
      ];
    }),
    subtotal: serializeMoney(result.subtotal),
    contributions: {
      css: contribution(result.contributions.css),
      eduInsurance: contribution(result.contributions.eduInsurance),
      occupationalRisk: contribution(result.contributions.occupationalRisk),
      total: serializeMoney(result.contributions.total),
    },
    total: serializeMoney(result.total),
  };
}
