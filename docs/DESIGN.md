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

## 7. Tokens (punto de partida)

```css
:root {
  /* Neutros (papel/tinta) */
  --color-bg: oklch(98.5% 0.006 85);
  --color-surface: oklch(100% 0 0);
  --color-text: oklch(24% 0.015 60);
  --color-text-muted: oklch(48% 0.015 60);
  --color-border: oklch(90% 0.01 80);
  /* Acento (achiote) */
  --color-accent: oklch(58% 0.15 45);
  --color-accent-contrast: oklch(99% 0 0);
  /* Estados */
  --color-ok: oklch(55% 0.12 150);
  --color-warn: oklch(72% 0.14 75);
  --color-bad: oklch(55% 0.18 27);
  /* Forma y espacio */
  --radius-control: 8px;
  --radius-container: 14px;
  --space-1: 4px; --space-2: 8px; --space-3: 12px; --space-4: 16px;
  --space-6: 24px; --space-8: 32px; --space-12: 48px;
}
```

Los valores se validan para contraste AA en `diseno-base` y se documentan aquí si cambian.

## 8. Componentes y estados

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

## 9. Accesibilidad (WCAG 2.2 AA)

- Contraste ≥ 4.5:1 para texto y ≥ 3:1 para componentes de interfaz.
- Foco visible propio (`:focus-visible`), orden lógico, *skip link*.
- Formularios con `<label>` explícito, errores asociados con `aria-describedby` y `aria-invalid`.
- Diálogos con `<dialog>` nativo y gestión de foco.
- Gráficas con resumen textual o una tabla alternativa.
- Respetar `prefers-reduced-motion`.

## 10. Revisión de diseño

Cada pantalla se acepta con: capturas a 375 px y 1280 px adjuntas en la revisión, el checklist de esta sección, una pasada de `unslop` y la prueba de la tarea en menos tiempo que la meta del flujo (sección 4).
