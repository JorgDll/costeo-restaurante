# Dominio (lógica pura, sin E/S)

Núcleo de alto riesgo del sistema: funciones puras probadas sin base de datos.

- `costing/` — motor de costos: unidades (BR-04/05), merma (BR-10), costo de
  línea y de plato (BR-13), margen y precio sugerido (BR-17/19), consumo bruto (BR-21).
- `opex/` — costo de personal (BR-28/29), gastos fijos (BR-30), costo operativo (BR-31/32).
- `alerts/` — evaluador de alertas de margen y stock (BR-22 a BR-24).
- `orders/` — ciclo de la línea de orden (BR-21a) y pérdidas (BR-38b).
- `invoicing/` — totales de la factura simulada (BR-34).

Reglas de esta carpeta (docs/TESTS.md): funciones puras sin E/S, montos con
decimal exacto (BR-02) y cobertura >= 90 % de líneas (`pnpm --filter api test:coverage`).
Cada módulo llega con su tarea de docs/TASKS.md (`motor-costos`, etc.).
