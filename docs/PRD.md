# PRD: requisitos del producto

> Qué debe hacer el sistema (requisitos funcionales) y con qué calidad (no funcionales). El "por qué" y el "cómo se siente" están en [OUTCOME.md](OUTCOME.md); las restricciones del negocio en [BUSINESS_RULES.md](BUSINESS_RULES.md); cómo se mide que algo está terminado en [ACCEPTANCE_CRITERIA.md](ACCEPTANCE_CRITERIA.md).
>
> Prioridad (MoSCoW): **M** debe, **S** debería, **C** podría. Todo requisito **M** entra en la demo del 16 de diciembre.

## 1. Resumen

Aplicación web responsiva para que el dueño de un restaurante conozca el costo y el margen de cada plato y el costo operativo mensual del negocio. Usuarios: administrador, encargado de inventario y encargado de RRHH. Corre en el homelab (srv-fedora) y se puede levantar en cualquier PC con Docker o Podman como contingencia.

## 2. Entregas (vertical slices)

Cada entrega funciona de punta a punta (interfaz, API, datos y pruebas).

| Entrega | Contenido | Outcomes | Requisitos |
|---------|-----------|----------|------------|
| **S0** | Scaffold del monorepo, base de datos, CI, contenedor | — | RNF-07 a RNF-10 |
| **Base** | Inicio de sesión y roles | Todas | RF-01 a RF-04 |
| **S1** | Ingredientes con precio, recetas, costo y margen de cada plato | O1, O2 | RF-05 a RF-15 |
| **S2** | Inventario (entradas, salidas, stock mínimo) y alertas | O4 | RF-16 a RF-22 |
| **S3** | RRHH (empleados, salarios, horas) y gastos fijos | O3 | RF-23 a RF-28 |
| **S4** | Órdenes con ciclo de vida, facturación simulada, dashboard de rentabilidad, exportación | O3, O5 | RF-29 a RF-38 |

## 3. Requisitos funcionales

### Autenticación y usuarios (Base)

| ID | Requisito | Prioridad | Reglas |
|----|-----------|:---------:|--------|
| RF-01 | Iniciar y cerrar sesión con correo y contraseña. La sesión usa un JWT de acceso de corta duración. | M | BR-44 |
| RF-02 | El administrador crea, edita y desactiva usuarios y les asigna un rol (ADMIN, INVENTARIO, RRHH). | M | BR-41 |
| RF-03 | Cada pantalla y endpoint respeta la matriz de permisos. | M | BR-42, BR-43 |
| RF-04 | El administrador configura el margen mínimo, si el establecimiento vende bebidas alcohólicas y la tasa de impuesto, y las tres cargas patronales (CSS, seguro educativo, riesgo profesional). | M | BR-18, BR-29, BR-34 |

### Ingredientes y recetas (S1)

| ID | Requisito | Prioridad | Reglas |
|----|-----------|:---------:|--------|
| RF-05 | CRUD de ingredientes: nombre, categoría, unidad base, unidad de compra habitual, % de merma (prellenado desde la tabla de referencia y editable), stock mínimo, activo. | M | BR-03, BR-09, BR-11, BR-45 |
| RF-06 | Registrar una compra (cantidad, unidad de compra, precio pagado, proveedor opcional, fecha). Actualiza el costo vigente y el stock. | M | BR-04 a BR-07, BR-20 |
| RF-07 | Ver el historial de precios de un ingrediente con una gráfica de evolución. | S | BR-07 |
| RF-08 | Señalar los ingredientes sin precio o con "merma sin definir", y mostrar el origen de cada merma (referencia, ajustada por la cocina, sin definir). | M | BR-08, BR-11, BR-11b |
| RF-08b | Consultar la tabla de merma de referencia y elegir un tipo de referencia al crear o editar un ingrediente. | M | BR-11 |
| RF-09 | CRUD de platos: nombre, categoría, precio de venta sin impuesto, activo. | M | BR-16, BR-45 |
| RF-10 | Editar la receta de un plato: agregar, quitar o cambiar ingredientes y cantidades netas por porción. | M | BR-12 |
| RF-11 | Ver el detalle de un plato con su costo total, el costo por línea, la ganancia bruta y el margen. | M | BR-13, BR-17 |
| RF-12 | Lista de platos con costo, precio y margen, ordenable y filtrable, con los platos bajo el margen mínimo resaltados. | M | BR-18, BR-22 |
| RF-13 | Al cambiar un precio, una merma o una receta, se recalculan todos los platos afectados. | M | BR-14, BR-15 |
| RF-14 | Mostrar el costo como "incompleto" cuando falte un precio. | M | BR-08 |
| RF-15 | Sugerir un precio de venta para alcanzar el margen mínimo. | C | BR-19 |

### Inventario y alertas (S2)

| ID | Requisito | Prioridad | Reglas |
|----|-----------|:---------:|--------|
| RF-16 | Ver el stock actual de cada ingrediente en su unidad base, con un indicador respecto al mínimo. | M | BR-20, BR-23 |
| RF-17 | Registrar salidas por merma o desperdicio y ajustes por conteo físico (con motivo). | M | BR-20 |
| RF-18 | Ver el kardex (movimientos) de un ingrediente. | S | BR-20 |
| RF-19 | Generar una alerta de stock cuando un ingrediente llega a su mínimo o lo baja. | M | BR-23, BR-24 |
| RF-20 | Generar una alerta de margen cuando un plato queda bajo el margen mínimo. | M | BR-22, BR-24 |
| RF-21 | Centro de alertas: activas e historial, con un contador visible en la navegación. | M | BR-24 |
| RF-22 | Enviar un correo al administrador cuando se activa una alerta (SMTP configurable). | M | BR-25 |

### RRHH y gastos fijos (S3)

| ID | Requisito | Prioridad | Reglas |
|----|-----------|:---------:|--------|
| RF-23 | CRUD de empleados: nombre, puesto, tipo (fijo o por hora), salario o tarifa, fecha de ingreso y de salida. | M | BR-26, BR-45 |
| RF-24 | Registrar las horas trabajadas por día. | M | BR-27 |
| RF-25 | Ver el resumen del costo de personal del mes por empleado. | M | BR-28, BR-29 |
| RF-26 | CRUD de gastos fijos: categoría, monto, periodicidad, vigencia. | M | BR-30 |
| RF-27 | Ver los gastos fijos del mes, con los anuales prorrateados. | M | BR-30 |
| RF-28 | Mostrar el costo operativo del mes desglosado en ingredientes, personal y gastos fijos. | M | BR-31, BR-32 |

### Órdenes, facturación, dashboard y reportes (S4)

| ID | Requisito | Prioridad | Reglas |
|----|-----------|:---------:|--------|
| RF-29 | Tomar una orden eligiendo platos y porciones; cancelar líneas que aún no entran a cocina sin afectar el inventario. | M | BR-21a, BR-36 |
| RF-29b | Vista de cocina: pasar líneas a "En cocina" (descuenta el inventario y congela precio y costo) y marcar como pérdida, con motivo, las preparadas que no se cobrarán. | M | BR-21, BR-21a, BR-35 |
| RF-30 | Emitir la factura simulada desde la orden, con subtotal, impuesto (exento o 7 % según la venta de alcohol) y total; facturar no mueve inventario. | M | BR-34, BR-35 |
| RF-31 | Listar, ver y anular facturas (con motivo); anular deja sus líneas como pérdida. | M | BR-37 |
| RF-31b | Reporte de pérdidas del periodo por motivo y por plato. | S | BR-38b |
| RF-32 | Vista imprimible de la factura con la leyenda "Documento simulado, sin valor fiscal". | S | BR-34 |
| RF-33 | Dashboard del mes: costo operativo desglosado, ventas, ganancia, pérdidas, alertas activas, con gráficas Chart.js. | M | BR-31, BR-38b |
| RF-34 | Reporte de rentabilidad por plato en un periodo, con los más y los menos rentables. | M | BR-38, BR-39 |
| RF-35 | Exportar el reporte de rentabilidad y el de costo operativo a Excel. | M | BR-40 |
| RF-36 | Exportar los mismos reportes a PDF. | M | BR-40 |
| RF-37 | Selector de mes y periodo en el dashboard y los reportes. | S | — |
| RF-38 | Semilla con un restaurante de ejemplo (ingredientes, recetas, empleados, gastos y un mes de órdenes y ventas) para la demo. | M | BR-46 |

## 4. Requisitos no funcionales

| ID | Categoría | Requisito |
|----|-----------|-----------|
| RNF-01 | Usabilidad | Responsiva (mobile-first): usable desde 360 px de ancho hasta escritorio. Ver [DESIGN.md](DESIGN.md). |
| RNF-02 | Usabilidad | Se llega al costo y margen de un plato en ≤ 2 interacciones desde la pantalla de inicio (O1: < 1 min). |
| RNF-03 | Accesibilidad | WCAG 2.2 AA: contraste, foco visible, navegación con teclado, etiquetas en los formularios, estados que no dependen solo del color. |
| RNF-04 | Rendimiento | API p95 < 300 ms con los datos de ejemplo; recálculo de todos los platos afectados por un cambio de precio < 1 s con 200 platos. |
| RNF-05 | Seguridad | JWT firmado con secreto de entorno, contraseñas con hash, validación de toda entrada (Zod), autorización por rol en la API, CORS restringido, cabeceras de seguridad (helmet), sin secretos en el repo. |
| RNF-06 | Exactitud | Cálculos con decimal exacto (BR-02); pruebas automatizadas del motor de costos con cobertura ≥ 90 % de líneas. |
| RNF-07 | Portabilidad | Una sola imagen de contenedor (API + frontend). Se levanta con `docker compose up` o `podman compose up` sin cambios. |
| RNF-08 | Despliegue | Producción en srv-fedora con Quadlet de Podman, usando el PostgreSQL 18 compartido y Stalwart (SMTPS 465) en la red `apps`. Acceso por HTTPS en `https://costeo.home.tessdra.com` (certificado comodín `*.home.tessdra.com`); fuera de casa, por Tailscale. |
| RNF-09 | Mantenibilidad | TypeScript estricto, monorepo pnpm, lint y format automáticos, CI en GitHub Actions (lint + tests). |
| RNF-10 | Trazabilidad | Commits identificables (humano o agente con `Co-Authored-By`), issues, PRs y [AI_LOG.md](AI_LOG.md) al día. |
| RNF-11 | Idioma | Interfaz, mensajes de error y documentación en español (Panamá). |
| RNF-12 | Disponibilidad | Si el homelab no responde, la demo se levanta en la PC de la presentación en < 5 min con datos de ejemplo. |

## 5. Fuera del alcance

App móvil nativa, reservas, pedidos en línea y delivery, facturación electrónica real (DGI) y punto de venta real, múltiples sucursales, multimoneda, reparto de costos indirectos por plato (decidido no hacerlo, BR-33).

## 6. Trazabilidad con los outcomes

| Outcome | Requisitos |
|---------|------------|
| O1: costo, precio y margen de un plato en < 1 min | RF-09 a RF-12, RF-14, RNF-02 |
| O2: recálculo automático al cambiar un precio | RF-06, RF-13 |
| O3: costo operativo del mes desglosado | RF-23 a RF-28, RF-33 |
| O4: alertas de margen y de stock | RF-19 a RF-22 |
| O5: platos más y menos rentables, exportables | RF-29 a RF-31b, RF-34 a RF-36 |
