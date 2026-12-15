import type { SettingsDto, SettingsUpdate } from "@costeo/shared";
import type { PrismaClient } from "../../../generated/prisma/client";

/** Acceso a la fila única de configuración (`settings`, id = 1). Valores decimales como string (BR-02). */
export interface SettingsRepository {
  get(): Promise<SettingsDto>;
  update(data: SettingsUpdate): Promise<SettingsDto>;
}

type SettingRow = {
  minMarginPct: { toFixed(digits: number): string };
  sellsAlcohol: boolean;
  taxRatePct: { toFixed(digits: number): string };
  cssPct: { toFixed(digits: number): string };
  eduInsurancePct: { toFixed(digits: number): string };
  occupationalRiskPct: { toFixed(digits: number): string };
  alertEmailTo: string;
};

function toDto(row: SettingRow): SettingsDto {
  return {
    minMarginPct: row.minMarginPct.toFixed(2),
    sellsAlcohol: row.sellsAlcohol,
    taxRatePct: row.taxRatePct.toFixed(2),
    cssPct: row.cssPct.toFixed(2),
    eduInsurancePct: row.eduInsurancePct.toFixed(2),
    occupationalRiskPct: row.occupationalRiskPct.toFixed(2),
    alertEmailTo: row.alertEmailTo,
  };
}

/**
 * Implementación sobre Prisma. Si la fila no existe (BD sin semilla) la crea
 * con los valores por defecto del esquema y `defaultAlertEmail`.
 */
export function createPrismaSettingsRepository(
  getClient: () => PrismaClient,
  defaultAlertEmail: string,
): SettingsRepository {
  const create = { id: 1, alertEmailTo: defaultAlertEmail };
  return {
    async get() {
      return toDto(await getClient().setting.upsert({ where: { id: 1 }, update: {}, create }));
    },
    async update(data) {
      return toDto(
        await getClient().setting.upsert({
          where: { id: 1 },
          update: data,
          create: { ...create, ...data },
        }),
      );
    },
  };
}
