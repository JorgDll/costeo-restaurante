import type {
  DashboardDto,
  ExportFormat,
  OperatingCostDto,
  ProfitabilityDto,
} from "@costeo/shared";
import { apiDownload, apiGet } from "../../lib/api";
import { monthEnd, monthStart } from "../../lib/months";

/** Cliente de los reportes (docs/API.md, "Dashboard y reportes"). */

export const getDashboard = (month: string, signal?: AbortSignal) =>
  apiGet<DashboardDto>(`/reports/dashboard?month=${month}`, signal);

export const getOperatingCost = (month: string, signal?: AbortSignal) =>
  apiGet<OperatingCostDto>(`/reports/operating-cost?month=${month}`, signal);

export const getProfitability = (month: string, limit: number, signal?: AbortSignal) =>
  apiGet<ProfitabilityDto>(
    `/reports/profitability?from=${monthStart(month)}&to=${monthEnd(month)}&limit=${limit}`,
    signal,
  );

export const downloadProfitability = (month: string, format: ExportFormat) =>
  apiDownload(
    `/reports/profitability/export?format=${format}&from=${monthStart(month)}&to=${monthEnd(month)}`,
  );

export const downloadOperatingCost = (month: string, format: ExportFormat) =>
  apiDownload(`/reports/operating-cost/export?format=${format}&month=${month}`);
