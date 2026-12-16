import type {
  FixedExpenseCreateInput,
  FixedExpenseDto,
  FixedExpenseListDto,
  FixedExpenseUpdateInput,
} from "@costeo/shared";
import { apiGet, apiSend } from "../../lib/api";
import { MAX_PAGE_SIZE } from "../../lib/pagination";

/** Cliente de los endpoints de gastos fijos (docs/API.md, "Gastos fijos (S3)"). */

/**
 * Los gastos fijos de un mes con su total. Un restaurante tiene unas decenas
 * de gastos, así que se piden en una sola página (`pageSize` 100); el total del
 * mes lo calcula la API sobre todos, no sobre la página.
 */
export function listFixedExpenses(
  month: string,
  signal?: AbortSignal,
): Promise<FixedExpenseListDto> {
  return apiGet<FixedExpenseListDto>(
    `/fixed-expenses?month=${month}&page=1&pageSize=${MAX_PAGE_SIZE}`,
    signal,
  );
}

export function createFixedExpense(input: FixedExpenseCreateInput): Promise<FixedExpenseDto> {
  return apiSend<FixedExpenseDto>("POST", "/fixed-expenses", input);
}

export function updateFixedExpense(
  id: string,
  input: FixedExpenseUpdateInput,
): Promise<FixedExpenseDto> {
  return apiSend<FixedExpenseDto>("PATCH", `/fixed-expenses/${id}`, input);
}
