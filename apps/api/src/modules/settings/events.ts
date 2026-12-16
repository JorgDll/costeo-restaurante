/**
 * Punto de extensión de la configuración: se invoca **después** de guardar.
 * `alertas` reevalúa las alertas de margen cuando cambia el margen mínimo
 * (BR-18, BR-22). Un fallo del suscriptor no cambia la respuesta.
 */
export interface SettingsEvents {
  onSettingsUpdated?(event: { minMarginChanged: boolean }): void | Promise<void>;
}
