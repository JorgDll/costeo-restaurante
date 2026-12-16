# Diseño: HCI, UX y UI

> Cómo se ve y se usa el sistema. El "cómo debe sentirse" viene de [OUTCOME.md](OUTCOME.md); este documento lo convierte en decisiones de interacción y de interfaz. Los agentes que trabajen en la UI usan las skills `impeccable`, `unslop` y `modern-web-guidance` y no contradicen este archivo sin aprobación del coordinador.
>
> Estado: **base v0**. La dirección visual se afina en la tarea `diseno-base` (S0), con capturas, antes de construir las pantallas de S1.

## 1. Principios

1. **La respuesta primero.** Cada pantalla abre con la conclusión (costo, margen, alerta) y deja el detalle debajo. Pirámide invertida.
2. **Hablar como el restaurante.** "Te cuesta", "te deja", "se está acabando". Nada de "COGS" ni de "markup".
3. **Una acción principal por pantalla.** Las secundarias quedan visibles pero calladas.
4. **Números legibles.** Cifras con numerales tabulares, alineadas a la derecha y con formato `es-PA` (`$1,234.56`). El porcentaje de margen siempre va al lado del monto que lo explica.
5. **El estado nunca depende solo del color.** Margen y stock usan color + icono + texto ("Bajo el mínimo").
6. **Honestidad ante datos faltantes.** "Costo incompleto: falta el precio de *Culantro*", con un enlace directo para registrarlo (BR-08).
7. **Velocidad de registro.** Formularios cortos, valores por defecto inteligentes (fecha de hoy, unidad habitual), y Enter para guardar.

### Heurísticas (Nielsen) aplicadas

| Heurística | Cómo se aplica |
|------------|----------------|
| Visibilidad del estado | Contador de alertas en la navegación; el recálculo se nota ("3 platos actualizados"). |
| Coincidencia con el mundo real | Unidades de cocina (g, ml, kg, L, unidades); recetas por porción. |
| Control y libertad | Deshacer en eliminaciones suaves; cancelar líneas de orden mientras no entren a cocina; anular facturas en lugar de borrarlas. |
| Consistencia | Mismo patrón de lista → detalle → editar en todos los módulos. |
| Prevención de errores | Solo se ofrecen las unidades compatibles con el ingrediente (BR-04); se confirma antes de anular una factura y antes de pasar a "En cocina" (avisa que el inventario se descuenta y ya no se puede cancelar). |
| Reconocer antes que recordar | Buscador con autocompletado de ingredientes al armar una receta. |
| Flexibilidad | Atajos de teclado en escritorio (`/` para buscar, `N` para nuevo). |
| Diseño minimalista | Sin decoración que no informe. |
| Ayuda ante errores | Mensajes en español que dicen qué pasó y cómo seguir. |
| Ayuda y documentación | Texto de ayuda en línea junto a los conceptos (merma, margen). La merma muestra su origen ("valor de referencia", "ajustado por tu cocina", "sin definir") y explica cómo medirla con una prueba de rendimiento. |

### Carga cognitiva

- Máximo 5 o 6 cifras clave por vista en el dashboard.
- Divulgación progresiva: el desglose por línea de un plato se abre bajo demanda.
- Agrupar por la tarea del usuario, no por la tabla de la base de datos.

## 2. Personas y sus tareas principales

| Persona | Dispositivo típico | Tareas frecuentes |
|---------|--------------------|-------------------|
| Dueño / admin | Celular entre servicios; laptop para el cierre | Ver el margen de un plato, revisar alertas, ver el dashboard del mes, exportar, ajustar precios |
| Encargado de inventario | Tableta o celular en la cocina o bodega | Registrar compras, armar recetas, registrar merma, ver el stock bajo |
| Encargado de RRHH | Laptop | Registrar horas, mantener empleados y salarios |

## 3. Mapa de pantallas

```mermaid
flowchart TD
  L[Inicio de sesión] --> H{Inicio según rol}
  H -->|ADMIN| D[Dashboard del mes]
  H -->|INVENTARIO| INV[Inventario]
  H -->|RRHH| EMP[Empleados]

  D --> PL[Platos] --> PD[Detalle del plato<br/>costo · margen · receta]
  PD --> PE[Editar receta y precio]
  D --> AL[Alertas]
  D --> REP[Rentabilidad<br/>exportar Excel/PDF]
  D --> ORD[Órdenes] --> ON[Nueva orden]
  ORD --> COC[Vista de cocina<br/>En cocina · pérdida]
  ORD --> FN[Facturar orden]
  INV --> COC
  D --> GF[Gastos fijos]
  D --> CFG[Configuración y usuarios]

  INV --> ING[Ingredientes] --> ID[Detalle del ingrediente<br/>precio · historial · kardex]
  ID --> CO[Registrar compra]
  INV --> MV[Registrar merma o ajuste]
  INV --> PL

  EMP --> ED[Detalle del empleado] --> HR[Registrar horas]
  EMP --> NOM[Costo de personal del mes]
```

## 4. Flujos clave

1. **Costear un plato nuevo (O1):** Platos → "Nuevo plato" → nombre y precio → agregar ingredientes con el autocompletado (cantidad + unidad base sugerida) → el costo y el margen se actualizan en vivo mientras se escribe → Guardar. Meta: < 3 min sin ayuda.
2. **Registrar una compra con un precio nuevo (O2):** Ingrediente → "Registrar compra" → cantidad, unidad y total pagado → Guardar → aviso: "Precio actualizado. 4 platos recalculados, 1 quedó bajo el margen mínimo" con un enlace a esos platos.
3. **Revisar una alerta (O4):** Badge en la navegación → lista de alertas → acción directa (ir al plato para ajustar el precio o registrar una compra).
4. **Cierre del mes (O3/O5):** Dashboard → selector de mes → desglose de costos → rentabilidad → Exportar.
5. **Registrar una venta (S4):** Órdenes → "Nueva orden" → mesa → tocar los platos (cuadrícula con buscador) → porciones con +/− → Guardar (líneas *Tomada*, se pueden cancelar sin costo). En la **vista de cocina**, "Pasar a cocina" descuenta el inventario; si el cliente se va o cambia de plato después de eso, "Marcar pérdida" con motivo. Al final, "Facturar" → vista imprimible. Cada línea muestra su estado con texto y color: Tomada, En cocina, Facturada, Cancelada, Pérdida.

## 5. Layout y diseño responsivo

- **Mobile-first.** Puntos de quiebre por contenido; se usan *container queries* en tarjetas y tablas.
- **< 768 px:** barra de navegación inferior con 4 o 5 destinos según el rol; las tablas se convierten en listas de tarjetas con la cifra clave a la derecha.
- **≥ 768 px:** barra lateral colapsable; tablas con encabezado fijo.
- **≥ 1200 px:** dashboard en cuadrícula de 12 columnas, con un ancho máximo de lectura en formularios (~640 px).
- Áreas táctiles ≥ 44 × 44 px.

## 6. Dirección visual (base v0)

Concepto: **"libreta de costos de una cocina profesional"**. Sobria, cálida y precisa. Que se sienta una herramienta de trabajo, no un juguete.

- **Color:**
  - neutros cálidos (papel / tinta) como base;
  - **un solo acento** de marca (terracota / achiote) para las acciones principales;
  - colores semánticos reservados para el estado del margen y del stock: verde *bien*, ámbar *cerca del mínimo*, rojo *bajo el mínimo*;
  - modo oscuro con `color-scheme` y tokens.
- **Tipografía:** una sans humanista muy legible para la interfaz, con **numerales tabulares** (`font-variant-numeric: tabular-nums`) en todas las cifras. Escala modular (1.2). La familia exacta se decide en `diseno-base`.
- **Forma:** esquinas suaves y constantes (un solo radio para controles y otro para contenedores); bordes finos en lugar de sombras pesadas.
- **Espaciado:** escala de 4 px (4, 8, 12, 16, 24, 32, 48).
- **Iconos:** una sola familia de línea (p. ej. Lucide), siempre acompañada de texto en la navegación.
- **Gráficas (Chart.js):** pocas series y paleta derivada de los tokens; etiquetas directas en vez de leyendas cuando se pueda; el costo operativo se muestra como barras apiladas o anillo de 3 segmentos (ingredientes, personal, gastos fijos).

### Prohibido (antipatrones de interfaz generada por IA)

Gradientes morados o azules de fondo, texto con gradiente, brillos y *glows*, emojis como iconos o etiquetas, insignias "New ✨", tarjetas idénticas en rejilla sin jerarquía, etiquetas en mayúsculas con mucho tracking, elementos que pulsan sin motivo, sombras exageradas. Antes de cerrar una pantalla se pasa la skill `unslop`.

## 7. Tokens (implementados en `diseno-base`)

Los tokens están definidos en `apps/web/src/styles/tokens.css` y se aplican automáticamente.

### Color

```css
:root {
  /* Fondos */
  --color-bg: oklch(98.5% 0.006 85);           /* Papel cálido */
  --color-surface: oklch(100% 0 0);             /* Blanco puro */
  --color-surface-raised: oklch(99.5% 0.003 85);

  /* Texto — tres roles */
  --color-text: oklch(24% 0.015 60);            /* Tinta principal */
  --color-text-secondary: oklch(40% 0.015 60);
  --color-text-muted: oklch(55% 0.012 60);

  /* Bordes */
  --color-border: oklch(88% 0.008 80);
  --color-border-strong: oklch(41% 0.012 75);   /* 3.08:1 sobre surface (WCAG 1.4.11) */

  /* Acento (achiote / terracota) */
  --color-accent: oklch(55% 0.15 45);
  --color-accent-hover: oklch(50% 0.16 45);
  --color-accent-contrast: oklch(99% 0 0);

  /* Semánticos — tono (icono) y texto (badge/toast) */
  --color-ok: oklch(52% 0.14 150);
  --color-ok-text: oklch(30% 0.12 150);         /* 4.54:1 sobre ok-subtle */
  --color-warn: oklch(68% 0.14 75);
  --color-warn-text: oklch(30% 0.12 75);        /* 4.95:1 sobre warn-subtle */
  --color-bad: oklch(52% 0.18 27);
  --color-bad-text: oklch(32% 0.16 27);
}
```

Modo oscuro activado automáticamente con `@media (prefers-color-scheme: dark)`.
Los valores de `-text` también tienen contraste ≥ 4.5:1 en modo oscuro.

### Contraste verificado (WCAG AA)

| Par | Modo claro | Modo oscuro |
|-----|-----------|-------------|
| warn-text sobre warn-subtle | 4.95:1 | 4.52:1 |
| ok-text sobre ok-subtle | 4.54:1 | 4.64:1 |
| border-strong sobre surface | 3.08:1 | 3.07:1 |

### Tipografía

```css
:root {
  /* Fuentes del sistema (sin dependencias externas, sin emojis) */
  --font-sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  --font-mono: ui-monospace, "SF Mono", "Cascadia Code", monospace;

  /* Escala modular 1.2 */
  --text-xs: 0.75rem;    /* 12px */
  --text-sm: 0.8125rem;  /* 13px */
  --text-base: 1rem;     /* 16px */
  --text-md: 1.125rem;   /* 18px */
  --text-lg: 1.2rem;     /* ~19.2px */
  --text-xl: 1.44rem;    /* ~23px */
  --text-2xl: 1.728rem;  /* ~27.6px */
}
```

Cifras con `font-variant-numeric: tabular-nums` y fuente monoespaciada (clase `.tabular`).

### Espaciado (escala de 4px)

```css
:root {
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 20px;
  --space-6: 24px;
  --space-8: 32px;
  --space-10: 40px;
  --space-12: 48px;
}
```

### Forma

```css
:root {
  --radius-control: 8px;    /* Botones, inputs */
  --radius-container: 12px; /* Tarjetas, modales */
  --radius-badge: 6px;
}
```

Los valores se validan para contraste AA en `diseno-base` y se documentan aquí si cambian.

## 8. Componentes (implementados en `diseno-base`)

Los componentes base están en `apps/web/src/components/` y se exportan desde `index.ts`.

### Componentes de UI

| Componente | Ubicación | Descripción |
|------------|-----------|-------------|
| `Button` | `components/Button.tsx` | Botón con variantes (primary, secondary, ghost, danger) y tamaños (sm, md, lg). Soporta loading state. |
| `Field` | `components/Field.tsx` | Input con label, error y hint. Accesible con `aria-describedby` y `aria-invalid`. |
| `Select` | `components/Select.tsx` | Select con label, error y hint. Mismo estilo que Field. |
| `Table` | `components/Table.tsx` | Tabla responsiva: en móvil se convierte en tarjetas. Columnas configurables. |
| `MetricCard` | `components/MetricCard.tsx` | Tarjeta de cifra clave con formato monetario (USD es-PA) y numerales tabulares. |
| `Badge` | `components/Badge.tsx` | Badge de estado con variantes (ok, warn, bad, info, neutral). Siempre incluye texto. |
| `MarginBadge` | `components/Badge.tsx` | Badge específico para margen de platos (usa BR-18). |
| `StockBadge` | `components/Badge.tsx` | Badge específico para stock (usa BR-23). |
| `EmptyState` | `components/EmptyState.tsx` | Estado vacío con icono, título, descripción y acción opcional. |
| `ErrorState` | `components/ErrorState.tsx` | Estado de error con mensaje y opción de reintentar. |
| `Skeleton` | `components/Skeleton.tsx` | Skeleton de carga para textos, tablas y tarjetas. |
| `Toast` | `components/Toast.tsx` | Notificaciones toast con tipos (success, error, warning, info). Auto-dismiss en 5s. |

### Componentes de layout

| Componente | Ubicación | Descripción |
|------------|-----------|-------------|
| `AppLayout` | `components/AppLayout.tsx` | Layout principal con sidebar (escritorio) y bottom-nav (móvil). |
| `Sidebar` | `components/Sidebar.tsx` | Barra lateral de navegación (≥768px). Filtra ítems por rol (BR-42). |
| `BottomNav` | `components/BottomNav.tsx` | Navegación inferior para móvil (<768px). Máximo 4 ítems + botón "Más" con hoja accesible (foco atrapado, cierra con Esc). |
| `ProtectedRoute` | `components/ProtectedRoute.tsx` | Ruta protegida: redirige a /login si no hay sesión. Muestra ErrorState con reintentar ante error de red. |
| `RequireModule` | `components/ProtectedRoute.tsx` | Guarda por módulo (BR-42): redirige a la primera ruta legible del rol si no tiene `read`. |

### Utilidades

| Función | Ubicación | Descripción |
|---------|-----------|-------------|
| `formatCurrency(amount)` | `components/MetricCard.tsx` | Formatea números o strings decimales (BR-02) como moneda USD con locale es-PA. |
| `formatPercent(value, decimals)` | `components/MetricCard.tsx` | Formatea números como porcentaje. |
| `filterNavByRole(role)` | `lib/navigation.ts` | Filtra la navegación según el rol (BR-42). Usa PERMISSION_MATRIX de @costeo/shared. |
| `defaultRouteForRole(role)` | `lib/navigation.ts` | Primera ruta legible del rol (ADMIN→/dashboard, INVENTARIO→/ingredients, RRHH→/employees). |

### Agregados en S1 (ingredientes, compras y platos)

| Pieza | Ubicación | Descripción |
|-------|-----------|-------------|
| `Dialog` | `components/Dialog.tsx` | `<dialog>` nativo con `showModal()` (foco contenido y Esc gratis), título `h2`, botón "Cerrar" y pie con acciones. Bajo 480 px se vuelve hoja inferior. **Foco:** al abrir va a `[data-autofocus]` (o al primer control del cuerpo), nunca a "Cerrar"; al cerrar vuelve al disparador. No uses `autoFocus` de React dentro: corre antes de `showModal()`. **`dirty`:** con cambios sin guardar, Esc y la X piden confirmación; "Cancelar" cierra sin preguntar. Sombra `--shadow-lg` y fondo `--color-scrim`. |
| `RefreshError` | `components/RefreshError.tsx` | Aviso con "Reintentar" cuando falla una recarga y la pantalla sigue mostrando datos de antes (cambio de orden, búsqueda, "ver más"): sin él, la tabla vieja parecería la respuesta. |
| `Notice` | `components/Notice.tsx` | Aviso en línea (info, warn, bad) con icono, título, texto y acción. Se usa para explicar los 409/422 en lenguaje llano con la salida al lado ("Reactivar", "Desactivarlo", "Armar receta"). |
| `PageHeader` | `components/PageHeader.tsx` | Título, descripción, acciones, enlace de regreso y metadatos (categoría, estado). |
| `Field` (`suffix`, `ref`) | `components/Field.tsx` | Sufijo de unidad dentro del campo ("g", "ml") y `ref` para mover el foco. La ayuda (`hint`) sigue visible con error y ambos quedan en `aria-describedby`. |
| `Table` (`rowClassName`, `caption`) | `components/Table.tsx` | Resaltar filas (`row--alert`, `row--warn`, `row--inactive`) y título accesible de la tabla. Dentro de `row--alert` y `row--warn` el texto atenuado usa `--color-text-secondary` (contraste medido en `tokens.css`). |
| `IngredientPicker` | `features/dishes/IngredientPicker.tsx` | Combobox ARIA (flechas, Enter, Esc) que solo ofrece ingredientes activos que aún no están en la receta, con su costo por unidad. |
| `MarginStatus` | `features/dishes/MarginStatus.tsx` | Costo incompleto / Bajo el mínimo / Cerca del mínimo (≤ mínimo + 5 pp) / Buen margen. |
| Patrones | `styles/patterns.css` | `.page`, barra de lista con filtros (`filter-chip` con `aria-pressed`), `fact-grid`, `panel`, `form-stack`/`form-grid`, objetivos táctiles de 44 px con puntero grueso. |
| `formatMoney`, `formatUnitCost`, `formatMargin`, `formatQuantity`, `formatDate` | `lib/format.ts` | Intl es-PA en USD con `currencyDisplay: "narrowSymbol"` (Chromium mostraba "USD 3.54"); 2 decimales para montos, 4 para costo por unidad base, 1 para margen (BR-02). Reciben el string decimal de la API sin pasar por `number` cuando se puede. |
| `previewPurchaseUnitCost`, `previewRecipe`, `previewMargin` | `lib/decimal.ts` | Vista previa en el cliente con decimal.js (half-up), nunca con flotantes. Es solo una estimación mientras se edita: el valor oficial siempre es el que devuelve la API al guardar. |
| `useResource`, `usePermission` | `lib/useResource.ts`, `lib/usePermission.ts` | Carga con cancelación y recarga; permiso por módulo y acción (BR-42). Al cambiar de dependencias descarta los datos (un detalle de otro id es otra cosa); las listas pasan `{ keepPrevious: true }` y, si la recarga falla, muestran `RefreshError`. |
| `fetchAllPages` | `lib/pagination.ts` | Junta todas las páginas de un listado (`pageSize` 100) con un tope defensivo de 50 páginas. Lo usan las listas de ingredientes y platos. |
| `describeError`, `fieldErrors`, `splitFieldErrors` | `lib/errors.ts` | Traducen el error de la API a un mensaje llano sin la cita "(BR-xx)" y a errores por campo (`details[].path`). `splitFieldErrors` devuelve aparte los errores de campos que el formulario no muestra, para enseñarlos arriba en vez de perderlos. |

**Elemento propio: la cuenta del plato.** El detalle de un plato se lee como una cuenta de libreta: "Lo vendes a / Te cuesta − / Te deja", con la doble raya contable bajo el resultado, y debajo el margen grande con su estado y el precio sugerido en una frase. El desglose ordena los ingredientes del que más pesa al que menos, con una barra de participación por línea y el total con doble raya. INVENTARIO ve una variante solo con el costo (BR-42): no queda ningún hueco donde estarían el precio o el margen.

Rutas de S1: `/ingredients`, `/ingredients/:id` (detalle, compras e historial), `/dishes`, `/dishes/:id` (cuenta y desglose) y `/dishes/:id/recipe` (editor con costo estimado en vivo).

### Agregados en S2 (inventario)

| Pieza | Ubicación | Descripción |
|-------|-----------|-------------|
| Lista de inventario | `features/inventory/InventoryPage.tsx` | Tabla (tarjetas en móvil) con stock, mínimo y estado. Las filas sin stock (`row--stock-empty`) y con stock bajo (`row--stock-low`) llevan un tinte suave y siempre un chip con texto (Sin stock, Stock bajo, Suficiente), nunca solo color. Los chips de filtro piden el estado a la API y sus contadores salen del `summary`, así no desaparecen al filtrar. |
| Detalle y kardex | `features/inventory/InventoryDetailPage.tsx` | Dos cifras (Stock y Mínimo) y debajo el kardex: del movimiento más reciente al más antiguo, con "Qué pasó" + motivo, la cantidad con signo explícito (+ / −) y el saldo que dejó cada uno. "Ver movimientos anteriores" carga más. |
| `MovementDialog` | `features/inventory/MovementDialog.tsx` | Diálogo para merma o ajuste. Se elige **qué pasó** en palabras de cocina (merma, el conteo falta, el conteo sobra) y la cantidad se escribe siempre en positivo: el sentido lo da el tipo, así nadie piensa en signos. Muestra "Stock ahora / Quedaría en" antes de guardar (decimal.js) y avisa en rojo "No alcanza: faltarían …". El `422` de BR-21b se explica con las cifras ("Hay 5,000 g de Carne de res y este movimiento sacaría 6,000 g…") y el `409` ofrece "Reactivar". |
| `.stock-preview` | `features/inventory/inventory.css` | Bloque de dos columnas con el stock actual y el estimado, entre filetes como la vista previa de compra. |

| Centro de alertas | `features/alerts/AlertsPage.tsx` | Abre en las **activas**. Cada fila: el nombre del plato o ingrediente (enlace), el mensaje que dice qué pasó, el enlace de acción ("Ajustar el precio", "Registrar una compra"), tipo, desde cuándo, estado y, solo para ADMIN, si salió el correo ("Enviado" o "Sin enviar", neutro: puede estar pendiente, sin SMTP o ser de la semilla). Las resueltas quedan atenuadas con su fecha. Chips de estado (Activas, Resueltas, Todas) y de tipo (solo ADMIN: INVENTARIO solo recibe stock). Vacío: "Sin alertas activas". |
| Contador de alertas | `features/alerts/AlertCountContext.tsx`, `NavCount.tsx` | Número en el ítem Alertas de la barra lateral y de la hoja móvil, y sobre "Más" en la barra inferior cuando Alertas queda en el menú. Un solo pedido a `/alerts/count` se refresca al navegar, al volver a la pestaña y cada 60 s con la pestaña visible; con cero no se muestra, y el texto oculto dice "3 alertas activas". No se muestra a RRHH. |

Rutas de S2: `/inventory` (lista), `/inventory/:ingredientId` (detalle y kardex) y `/alerts` (centro de alertas), visibles para ADMIN e INVENTARIO (INVENTARIO solo ve alertas de stock).

### Agregados en S3 (RRHH y gastos fijos)

| Pieza | Ubicación | Descripción |
|-------|-----------|-------------|
| `MonthSwitcher` | `components/MonthSwitcher.tsx` | Mes escrito ("diciembre de 2026") con flechas anterior/siguiente y tope en el mes en curso. Evita `<input type="month">`, que no existe en todos los navegadores de escritorio. |
| Libreta de totales | `features/hr/hr.css` (`.ledger`) | Partes sumadas y total con raya simple y doble raya contable, como la cuenta del plato. La usa la planilla (planilla + CSS + seguro educativo + riesgo profesional) y, en Gastos fijos, el total del mes. |
| `lib/months.ts` | `lib/months.ts` | `currentMonth`, `shiftMonth`, `formatMonth`: meses "AAAA-MM" como texto, sin corrimientos de zona. `currentMonth` y `todayIso` (`lib/format.ts`) usan el día de calendario de **America/Panama**, el mismo "hoy" de la API (BR-27). |
| Reactivar y editar montos | `EmployeeDetailPage`, `ExpensesPage`, `EmployeeFormDialog`, `ExpenseFormDialog` | Un empleado o gasto cuya salida/fin ya pasó **no ofrece Reactivar**: se explica y se pide registrar uno nuevo (BR-45). Al editar el monto (o la periodicidad) aparece un aviso «El nuevo monto se aplica también a los meses pasados» (BR-26, BR-30). La planilla atenúa la tabla y marca `aria-busy` mientras llega otro mes. |

Rutas de S3: `/employees` (lista, alta y filtros), `/employees/:id` (detalle, horas del mes y corrección de jornadas), `/payroll` (planilla del mes con su cuenta y el cálculo por empleado) y `/expenses` (gastos fijos y total del mes).

### Agregados en S4 (órdenes, cocina y facturas)

| Pieza | Ubicación | Descripción |
|-------|-----------|-------------|
| Tomar la orden | `features/orders/OrderComposer.tsx` | Comanda en dos columnas: la carta (mosaicos con nombre, categoría y precio; buscador sin tildes) y el ticket con +/− por plato, quitar y el total estimado con doble raya. Solo ofrece platos activos con costo completo (BR-36) y dice cuántos quedaron fuera, con enlace a Platos. En móvil el ticket va debajo y una barra fija sobre la navegación muestra "2 porciones · $9.00" con "Ver orden". La usan `/orders/new` y `/orders/:number/add`. |
| Detalle de la orden | `features/orders/OrderDetailPage.tsx`, `OrderLines.tsx` | Líneas con estado en texto y color (Tomada, En cocina, Facturada, Cancelada, Pérdida) y la acción que corresponde: "Cancelar" en las tomadas (sin confirmación: no cuesta nada) y "Marcar pérdida" en las de cocina. ADMIN ve el importe con el precio congelado (antes de cocina: "Se fija al pasar a cocina"); INVENTARIO ve el costo, nunca el precio (BR-42). "Facturar" aparece solo sin líneas tomadas; si las hay, un aviso explica qué hacer primero (BR-34). |
| `SendToKitchenDialog` | `features/orders/SendToKitchenDialog.tsx` | Confirmación antes de pasar a cocina: lista lo que entra y avisa que se descuenta el inventario y ya no se puede cancelar. |
| `LossDialog` | `features/orders/LossDialog.tsx` | Motivo en palabras de sala (el cliente se fue, cambió de plato, lo devolvió, no pagó, otro); "Otro motivo" exige nota. Recuerda que el inventario no vuelve. |
| `OrderErrorNotice` | `features/orders/OrderErrorNotice.tsx` | Traduce los `422`/`409` de órdenes: `BR-21b` → "Cebolla: faltan 40 g (hay 1,000 g)" con "Registrar compra" (nunca un stock negativo); `BR-36` → plato desactivado o con costo incompleto ("falta el precio de Culantro") con enlace a la receta; `409` → la orden ya está cerrada; lo demás, el mensaje llano de la API. |
| Vista de cocina | `features/orders/KitchenPage.tsx` | Tablero de comandas (filete superior grueso, como el papel de la comanda): órdenes abiertas con algo por preparar, de la más antigua a la más reciente, con "Pasar a cocina (n)" y "Pérdida" por línea. "Actualizar" recarga sin perder la vista. Si el paso a cocina activa alertas de stock, un aviso lo dice ("Cebolla quedó bajo el mínimo", BR-23), igual en el detalle de la orden. Pide todas las órdenes **abiertas** (las del servicio en curso), no el historial. |
| Factura | `features/orders/InvoiceDetailPage.tsx` (`InvoiceSheet`) | Hoja imprimible que se lee como la cuenta del plato: líneas, subtotal, impuesto con su tasa ("Impuesto (7 %)") o "Impuesto: exento" (la factura guarda la tasa, no el porqué), y total con doble raya; leyenda "Documento simulado, sin valor fiscal". "Imprimir" usa `window.print()` y la hoja de estilo de impresión oculta la navegación y los botones. "Anular" pide motivo y explica que no se borra, sale de las ventas y el inventario no vuelve; la anulada lleva **dentro de la hoja** la marca "ANULADA · motivo" (sale también impresa), los totales tachados y el aviso arriba (BR-37). |
| Listas con historial | `features/orders/usePagedList.ts`, `LoadMore.tsx` | Órdenes y facturas se piden de 50 en 50 (paginación del servidor) con "Ver más …" y "n de total" al pie; el encabezado cuenta con el `total` del servidor. Otro filtro o una recarga vuelven a la primera página. |

Rutas de S4: `/orders` (lista con chips Abiertas, Cerradas y Todas), `/orders/new`, `/orders/:number` (módulo `kitchen`: INVENTARIO llega desde la cocina), `/orders/:number/add`, `/kitchen`, `/invoices` y `/invoices/:number` (módulo `invoicing`, solo ADMIN; "Facturas" en la navegación).

### Agregados en S4 (dashboard, reportes y exportación)

| Pieza | Ubicación | Descripción |
|-------|-----------|-------------|
| Dashboard | `features/reports/DashboardPage.tsx` | Pantalla de inicio del ADMIN (`/dashboard`, módulo `dashboard_reports`). Una sola lectura de `/reports/dashboard`: cuatro tarjetas (`MetricCard`: ventas sin impuesto, ganancia de los platos, costo operativo y resultado del mes), aviso de alertas activas con enlace para actuar, costo operativo desglosado como libreta (ingredientes + personal con cargas + gastos fijos = total, con las compras y las pérdidas aparte), ventas por día, más y menos rentables (ordenados por ganancia total) y pérdidas por motivo y por plato. `MonthSwitcher` con `keepPrevious` (el mes anterior queda atenuado y `aria-busy` mientras llega el otro), `RefreshError` si falla la recarga y estado vacío si el mes no tiene ventas. |
| Gráficas | `features/reports/charts.tsx` | Chart.js (`react-chartjs-2`, solo los elementos usados): anillo del costo operativo y barras de ventas y ganancia por día. Cada una lleva `role="img"` con un texto alternativo que repite las cifras, la de ventas trae además una tabla de datos en `<details>`, y el desglose del costo es la libreta de al lado. Colores en hex (el canvas no lee variables CSS) con los mismos tonos de `tokens.css`; las series se distinguen también por la leyenda y la tabla, no solo por color. |
| Descargas | `DashboardPage.tsx` (`ExportButtons`), `lib/api.ts` (`apiDownload`) | Botones Excel y PDF junto al costo operativo y a la rentabilidad, con el nombre accesible completo ("Descargar la rentabilidad en Excel") y estado de carga; descargan el mes elegido con la sesión actual y un error sale como toast. |

En el mes en curso la tarjeta se rotula "Resultado a la fecha" con tono neutro y una nota explica que la planilla y los gastos fijos cuentan el mes completo; en meses cerrados es "Resultado del mes" (positivo o negativo). `DashboardPage` se carga con `React.lazy` desde el router: Chart.js queda fuera del paquete inicial.

Cifras en `es-PA` (`formatMoney`, `formatMargin`). A 375 px las columnas se apilan y no hay desbordamiento horizontal.

### Uso

```tsx
import { Button, Field, MetricCard, formatCurrency } from "./components";

function Ejemplo() {
  return (
    <>
      <Field label="Correo" type="email" error="Correo inválido" />
      <Button variant="primary">Guardar</Button>
      <MetricCard label="Costo total" value={formatCurrency(1234.56)} />
    </>
  );
}
```

| Componente | Notas |
|------------|-------|
| `MoneyCell` / `PercentCell` | Alineados a la derecha, con numerales tabulares; el porcentaje lleva el chip de estado. |
| `MarginBadge` | Bien / Cerca del mínimo (≤ mínimo + 5 pp) / Bajo el mínimo, con icono y texto. |
| `StockMeter` | Barra frente al mínimo, con el texto "Quedan 1.2 kg (mín. 2 kg)". |
| Stock insuficiente | En la vista de cocina, si un plato no alcanza, "Pasar a cocina" se bloquea con el mensaje "No alcanza: Cebolla, faltan 40 g" y un enlace para registrar la compra. Nunca se muestra un stock negativo (BR-21b). |
| `IngredientPicker` | Combobox accesible con autocompletado. |
| `EmptyState` | Explica qué va aquí y ofrece la acción para empezar ("Registra tu primer ingrediente"). |
| `InlineError` | Junto al campo; resumen arriba del formulario si hay varios errores. |
| `Skeleton` | En cargas de más de 300 ms; nunca se muestran spinners de pantalla completa. |
| `Toast` | Confirmaciones breves con resultado ("Precio actualizado · 4 platos recalculados"). |

Cada vista define cuatro estados: **vacío, cargando, error y con datos**.

## 9. Autenticación y rutas (implementado en `diseno-base`)

### Cliente API (`lib/api.ts`)

El cliente HTTP maneja:
- Token en memoria + sessionStorage (no localStorage por seguridad)
- Header `Authorization: Bearer <token>` automático
- `onUnauthorized(cb)` para notificar a los suscriptores ante un 401 (sin recargar la página)
- Distinción entre errores de red (status 0) y errores HTTP
- Manejo de errores con códigos de la API (ERROR_CODES)

```tsx
import { login, getMe, logout, ApiRequestError } from "./lib/api";

// Login
try {
  const response = await login({ email: "admin@demo.local", password: "AdminDemo1234" });
  // response.user contiene el UserDto
  // response.token se guarda automáticamente
} catch (err) {
  if (err instanceof ApiRequestError) {
    console.log(err.code, err.status, err.message);
  }
}

// Logout
logout(); // Limpia token y redirige a /login
```

### Contexto de autenticación (`lib/auth.tsx`)

```tsx
import { AuthProvider, useAuth } from "./lib/auth";

// En App.tsx
<AuthProvider>
  <App />
</AuthProvider>

// En cualquier componente
function MiComponente() {
  const { user, loading, error, setUser, refresh } = useAuth();
  
  if (loading) return <Skeleton />;
  if (error) return <ErrorState message={error} onRetry={refresh} />;
  if (!user) return <Navigate to="/login" />;
  
  return <p>Hola, {user.fullName}</p>;
}
```

El AuthProvider se suscribe a `onUnauthorized` para limpiar la sesión sin recargar cuando cualquier petición recibe un 401. Distingue error de red (muestra ErrorState con reintentar) de 401 (limpia el token).

### Router (`router.tsx`)

React Router v7 con rutas protegidas y guarda por módulo:

```tsx
import { router } from "./router";

<RouterProvider router={router} />
```

Rutas principales:
- `/login` — público
- `/` — `SmartRedirect` según el rol (ADMIN→/dashboard, INVENTARIO→/ingredients, RRHH→/employees)
- `/dashboard`, `/ingredients`, `/dishes`, etc. — `RequireModule` verifica `read` en el módulo (BR-42)

### Navegación filtrada por rol (BR-42)

La navegación se filtra automáticamente según el rol del usuario usando `PERMISSION_MATRIX` de `@costeo/shared`:

```tsx
import { filterNavByRole, defaultRouteForRole } from "./lib/navigation";

const navItems = filterNavByRole(user.role);
const home = defaultRouteForRole(user.role);
// ADMIN ve todos los módulos → /dashboard
// INVENTARIO ve: ingredientes, platos (L), cocina, alertas (L_STOCK) → /ingredients
// RRHH ve: empleados → /employees
```

"Platos" acepta `modules: PermissionModule[]` porque el costo se rige por `dish_cost` y el precio por `sale_pricing` (BR-42).

**Nota:** Ocultar botones en la interfaz no es control (BR-43). La API valida en cada endpoint.

## 10. Accesibilidad (WCAG 2.2 AA)

- Contraste ≥ 4.5:1 para texto y ≥ 3:1 para componentes de interfaz (WCAG 1.4.11).
- Foco visible con `:focus-visible` (no `outline: none`), orden lógico, *skip link*.
- Formularios con `<label>` explícito, errores asociados con `aria-describedby` y `aria-invalid`.
- Diálogos con `<dialog>` nativo y gestión de foco (la hoja "Más" del BottomNav usa `role="dialog"` con `aria-modal` y cierra con Escape).
- Toast: `role="status"` para info/success/warning, `role="alert"` para errores.
- Gráficas con resumen textual o una tabla alternativa.
- Respetar `prefers-reduced-motion`.

## 11. Revisión de diseño

Cada pantalla se acepta con: capturas a 375 px y 1280 px adjuntas en la revisión, el checklist de esta sección, una pasada de `unslop` y la prueba de la tarea en menos tiempo que la meta del flujo (sección 4).
