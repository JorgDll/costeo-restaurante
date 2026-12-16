import type {
  FixedExpenseCreateInput,
  FixedExpenseDto,
  FixedExpenseListDto,
  FixedExpenseListQuery,
  FixedExpenseUpdateInput,
} from "@costeo/shared";
import { serializeMoney } from "../../domain/costing/decimal";
import { calculateFixedExpenses } from "../../domain/opex/fixed-expenses";
import { type Clock, dateToDay, dayToDate, todayIso } from "../../lib/clock";
import { ApiError } from "../../middleware/errors";
import type { FixedExpenseRecord, FixedExpenseRepository } from "./repository";

export interface FixedExpenseServiceDeps {
  fixedExpenses: FixedExpenseRepository;
  clock: Clock;
}

const NOT_FOUND = "No existe el gasto fijo.";

function toInput(record: FixedExpenseRecord) {
  return {
    id: record.id,
    amount: record.amount,
    periodicity: record.periodicity,
    startsOn: dateToDay(record.startsOn),
    endsOn: record.endsOn === null ? null : dateToDay(record.endsOn),
    active: record.active,
  };
}

function toDto(
  record: FixedExpenseRecord,
  line: { inForce: boolean; amount: { toString(): string } },
): FixedExpenseDto {
  return {
    id: record.id,
    category: record.category,
    description: record.description,
    amount: serializeMoney(record.amount),
    periodicity: record.periodicity,
    startsOn: dateToDay(record.startsOn),
    endsOn: record.endsOn === null ? null : dateToDay(record.endsOn),
    active: record.active,
    monthAmount: serializeMoney(line.amount.toString()),
    inForce: line.inForce,
  };
}

function currentMonth(clock: Clock): string {
  return todayIso(clock()).slice(0, 7);
}

/**
 * GET /fixed-expenses?month= — lista con lo que cada gasto aporta al mes y el
 * total del mes sobre **todos** los gastos, no solo la página (BR-30).
 */
export async function listFixedExpenses(
  deps: FixedExpenseServiceDeps,
  query: FixedExpenseListQuery,
): Promise<FixedExpenseListDto> {
  const month = query.month ?? currentMonth(deps.clock);
  const all = await deps.fixedExpenses.list();
  const result = calculateFixedExpenses(month, all.map(toInput));
  const lineOf = new Map(result.lines.map((line) => [line.id, line]));
  const matching = all.filter(
    (record) => query.active === undefined || record.active === query.active,
  );
  const start = (query.page - 1) * query.pageSize;
  return {
    data: matching.slice(start, start + query.pageSize).flatMap((record) => {
      const line = lineOf.get(record.id);
      return line === undefined ? [] : [toDto(record, line)];
    }),
    page: query.page,
    pageSize: query.pageSize,
    total: matching.length,
    month,
    monthTotal: serializeMoney(result.total),
  };
}

/** Un gasto recién guardado, con su aporte al mes en curso. */
function present(record: FixedExpenseRecord, clock: Clock): FixedExpenseDto {
  const [line] = calculateFixedExpenses(currentMonth(clock), [toInput(record)]).lines;
  return toDto(record, line ?? { inForce: false, amount: "0" });
}

export async function createFixedExpense(
  deps: FixedExpenseServiceDeps,
  input: FixedExpenseCreateInput,
): Promise<FixedExpenseDto> {
  const created = await deps.fixedExpenses.create({
    category: input.category,
    description: input.description,
    amount: input.amount,
    periodicity: input.periodicity,
    startsOn: dayToDate(input.startsOn),
    endsOn: input.endsOn === undefined ? null : dayToDate(input.endsOn),
  });
  return present(created, deps.clock);
}

/**
 * Editar o desactivar. Desactivar sin fecha de fin la fija en hoy (o en el
 * inicio, si es posterior): los meses pasados siguen contando y los siguientes
 * no. Reactivar la borra, a menos que se envíe una.
 */
export async function updateFixedExpense(
  deps: FixedExpenseServiceDeps,
  id: string,
  input: FixedExpenseUpdateInput,
): Promise<FixedExpenseDto> {
  const current = await deps.fixedExpenses.findById(id);
  if (current === null) throw new ApiError(404, "NOT_FOUND", NOT_FOUND);

  const startsOn = input.startsOn === undefined ? current.startsOn : dayToDate(input.startsOn);
  const today = dayToDate(todayIso(deps.clock()));
  let endsOn: Date | null;
  if (input.endsOn !== undefined) {
    endsOn = input.endsOn === null ? null : dayToDate(input.endsOn);
  } else if (input.active === false && current.active && current.endsOn === null) {
    endsOn = new Date(Math.max(today.getTime(), startsOn.getTime()));
  } else if (input.active === true && !current.active) {
    // BR-45: un fin ya pasado no se borra al reactivar (reescribiría meses pasados).
    if (current.endsOn !== null && current.endsOn < today) {
      throw new ApiError(400, "VALIDATION_ERROR", "Hay datos inválidos en la solicitud.", [
        {
          path: "active",
          message: `Terminó el ${dateToDay(current.endsOn)}: no se reactiva, registra un nuevo gasto (BR-45).`,
        },
      ]);
    }
    endsOn = null;
  } else {
    endsOn = current.endsOn;
  }
  if (endsOn !== null && endsOn < startsOn) {
    throw new ApiError(400, "VALIDATION_ERROR", "Hay datos inválidos en la solicitud.", [
      { path: "endsOn", message: "El fin no puede ser anterior al inicio." },
    ]);
  }

  const updated = await deps.fixedExpenses.update(id, {
    ...(input.category === undefined ? {} : { category: input.category }),
    ...(input.description === undefined ? {} : { description: input.description }),
    ...(input.amount === undefined ? {} : { amount: input.amount }),
    ...(input.periodicity === undefined ? {} : { periodicity: input.periodicity }),
    ...(input.active === undefined ? {} : { active: input.active }),
    startsOn,
    endsOn,
  });
  if (updated === null) throw new ApiError(404, "NOT_FOUND", NOT_FOUND);
  return present(updated, deps.clock);
}
