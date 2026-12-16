/**
 * Puntos de extensión del módulo de ingredientes.
 *
 * Esta tarea (S1) persiste compras, costo vigente y stock, pero **no**
 * implementa las alertas ni el recálculo de platos: llegan con las tareas
 * `alertas` y `platos-api` (resultado O2). Estos hooks les dan un punto de
 * enganche claro: `createApp` los recibe en `AppDeps.ingredientEvents` y el
 * servicio los invoca **después** de que la escritura tuvo éxito, dentro de
 * la misma petición (await: quien enganche decide si aísla sus fallos).
 *
 * Hoy no hay ningún consumidor registrado; las respuestas de compra devuelven
 * `affectedDishes: []` y `alertsTriggered: []` hasta que se enganchen.
 */
export interface IngredientEvents {
  /**
   * Se registró una compra: cambió el costo vigente (BR-06) y el stock subió
   * por la ENTRADA (BR-20). Engancha aquí la reevaluación de alertas de stock
   * y de margen de los platos afectados (BR-15, BR-22, BR-23).
   */
  onPurchaseRegistered?(event: { ingredientId: string; purchaseId: string }): void | Promise<void>;
  /**
   * Cambió un dato que afecta costos o umbrales: la merma (BR-10, BR-11) o el
   * stock mínimo (BR-23). El costo de los platos es derivado y se recalcula
   * al consultar (BR-14); lo que toca reevaluar son las alertas (BR-15).
   */
  onIngredientUpdated?(event: { ingredientId: string }): void | Promise<void>;
}
