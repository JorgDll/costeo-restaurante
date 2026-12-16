import type { AlertCountDto, AlertDto, AlertStatus, AlertType, Paginated } from "@costeo/shared";
import { apiGet } from "../../lib/api";

/** Cliente de los endpoints de alertas (docs/API.md, S2). */

export const ALERTS_PAGE_SIZE = 20;

export interface AlertFilters {
  status?: AlertStatus;
  type?: AlertType;
}

export function listAlerts(
  filters: AlertFilters,
  page: number,
  signal?: AbortSignal,
): Promise<Paginated<AlertDto>> {
  const params = new URLSearchParams({ page: String(page), pageSize: String(ALERTS_PAGE_SIZE) });
  if (filters.status) params.set("status", filters.status);
  if (filters.type) params.set("type", filters.type);
  return apiGet<Paginated<AlertDto>>(`/alerts?${params}`, signal);
}

export function getAlertCount(signal?: AbortSignal): Promise<AlertCountDto> {
  return apiGet<AlertCountDto>("/alerts/count", signal);
}
