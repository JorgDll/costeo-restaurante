import type {
  EmployeeCreateInput,
  EmployeeDto,
  EmployeeUpdateInput,
  PayrollDto,
  WorkLogCreateInput,
  WorkLogDto,
  WorkLogListDto,
} from "@costeo/shared";
import { apiDelete, apiGet, apiSend } from "../../lib/api";
import { fetchAllPages, MAX_PAGE_SIZE } from "../../lib/pagination";

/** Cliente de los endpoints de RRHH (docs/API.md, "RRHH (S3)"). */

/** Todos los empleados, por nombre. La búsqueda y los filtros se hacen en el cliente. */
export function listAllEmployees(signal?: AbortSignal): Promise<EmployeeDto[]> {
  return fetchAllPages<EmployeeDto>(
    (page) => `/employees?page=${page}&pageSize=${MAX_PAGE_SIZE}`,
    signal,
  );
}

export function getEmployee(id: string, signal?: AbortSignal): Promise<EmployeeDto> {
  return apiGet<EmployeeDto>(`/employees/${id}`, signal);
}

export function createEmployee(input: EmployeeCreateInput): Promise<EmployeeDto> {
  return apiSend<EmployeeDto>("POST", "/employees", input);
}

export function updateEmployee(id: string, input: EmployeeUpdateInput): Promise<EmployeeDto> {
  return apiSend<EmployeeDto>("PATCH", `/employees/${id}`, input);
}

export function listWorkLogs(
  employeeId: string,
  month: string,
  signal?: AbortSignal,
): Promise<WorkLogListDto> {
  return apiGet<WorkLogListDto>(`/employees/${employeeId}/work-logs?month=${month}`, signal);
}

export function createWorkLog(employeeId: string, input: WorkLogCreateInput): Promise<WorkLogDto> {
  return apiSend<WorkLogDto>("POST", `/employees/${employeeId}/work-logs`, input);
}

export function deleteWorkLog(id: string): Promise<void> {
  return apiDelete(`/work-logs/${id}`);
}

export function getPayroll(month: string, signal?: AbortSignal): Promise<PayrollDto> {
  return apiGet<PayrollDto>(`/payroll?month=${month}`, signal);
}
