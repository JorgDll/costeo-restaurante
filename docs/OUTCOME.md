# OUTCOME: cómo debe sentirse el sistema al terminar

> **Enfoque:** ODD (*Organic Driven Development*). Se parte de una intención clara, se explora solo lo necesario, se entrega en rebanadas pequeñas y se verifica con evidencia proporcional al riesgo.
>
> Este documento describe el **resultado para las personas**: qué cambia en su día y cómo se sienten al usar la app. Es el criterio de aceptación desde la experiencia. Lo técnico vive en otros documentos:
> requisitos en [PRD.md](PRD.md), medición técnica en [ACCEPTANCE_CRITERIA.md](ACCEPTANCE_CRITERIA.md), reglas en [BUSINESS_RULES.md](BUSINESS_RULES.md).

---

## 1. Intención

Que el dueño de un restaurante **deje de adivinar**. Que conozca el costo real de cada plato y lo que le cuesta operar su negocio, y decida precios con datos en lugar de intuición.

## 2. El problema, contado desde la cocina

Muchos restaurantes pequeños y medianos fijan precios por intuición o copiando a la competencia. No saben cuánto les cuesta un plato porque:

- los precios de los ingredientes cambian cada semana;
- las recetas viven en la cabeza del cocinero, sin cantidades;
- la planilla y los gastos fijos (alquiler, luz, gas) están en otro Excel o en un cuaderno.

El resultado es un dueño que trabaja mucho y no sabe si gana. Hay platos que se venden muchísimo y apenas dejan ganancia, y nadie se entera hasta que el mes cierra mal.

## 3. Para quién

| Persona | Su día hoy | Lo que quiere sentir |
|---------|------------|----------------------|
| **Dueño / administrador** (principal) | Revisa facturas sueltas y calcula "a ojo". Teme subir precios y perder clientes. | **Control y confianza.** "Sé exactamente qué me deja cada plato y puedo defender mi precio." |
| **Encargado de cocina e inventario** | Anota compras en papel, se entera del faltante cuando ya no hay. | **Orden sin burocracia.** "Registro una compra en lo que tardo en guardar la caja." |
| **Encargado de RRHH** | Lleva planilla y horas en una hoja aparte que nadie más ve. | **Que su trabajo cuente.** "Lo que registro aparece en el costo real del negocio." |

## 4. Cómo debe sentirse

1. **Claro, no contable.** Las cifras hablan el idioma del restaurante: "este plato te cuesta $3.20 y te deja 41 %". Nada de jerga, nada de fórmulas a la vista salvo que se pidan.
2. **Inmediato.** La respuesta a "¿gano con este plato?" está a uno o dos toques, en el celular, de pie en la cocina.
3. **Confiable.** Si cambia un precio, todo lo que depende de él se actualiza solo. El dueño nunca se pregunta si el número está viejo.
4. **Tranquilo.** La app vigila por él: avisa cuando un plato cae bajo el margen mínimo o un ingrediente baja de su stock, sin que tenga que revisar nada.
5. **Ligero.** Registrar algo (una compra, una receta, una venta, unas horas) toma segundos y no exige llenar campos que no aportan.
6. **Honesto.** Cuando falta un dato (una merma sin definir, un precio sin registrar), la app lo dice en lugar de mostrar un número inventado. Cuando un valor es aproximado, como la merma de referencia, la app indica que es un punto de partida que la cocina puede ajustar.

## 5. Momentos que definen la experiencia

| Momento | Lo que pasa | Lo que la persona siente |
|---------|-------------|--------------------------|
| **El primer plato costeado** | El encargado arma la receta con cantidades; el costo y el margen aparecen al instante. | "Por fin sé cuánto me cuesta mi plato estrella." |
| **El día que sube un insumo** | Se registra la nueva compra de carne más cara; todos los platos con carne se recalculan y los que caen bajo el margen se marcan. | "Me enteré hoy, no a fin de mes." |
| **La alerta oportuna** | El aceite baja del mínimo; llega el aviso antes del servicio. | "No me quedé sin aceite un sábado." |
| **El cierre de mes** | El dashboard muestra el costo operativo: ingredientes, personal y gastos fijos, más los platos que más y menos dejan. | "Sé dónde se va el dinero y qué plato empujar." |
| **La conversación con el socio** | Se exporta el reporte a Excel o PDF y se comparte. | "Tengo cifras para respaldar mi decisión." |

## 6. Lo que la app **no** debe ser

- Un Excel con otra cara: tablas infinitas sin una conclusión visible.
- Un ERP: menús profundos, módulos que el restaurante no usa, pantallas que necesitan manual.
- Un sistema que obliga a la perfección: si falta un dato, permite seguir y lo señala.
- Una interfaz "genérica de IA": gradientes morados, emojis decorativos, tarjetas idénticas. (Ver [DESIGN.md](DESIGN.md).)

## 7. Resultados observables (resumen)

Los resultados O1–O5 son el puente entre la experiencia y la verificación técnica. Su definición formal (Dado / Cuando / Entonces + prueba) está en [ACCEPTANCE_CRITERIA.md](ACCEPTANCE_CRITERIA.md#resultados-o1o5).

| ID | En palabras del dueño |
|----|-----------------------|
| **O1** | "Consulto cualquier plato y en menos de un minuto veo su costo, su precio y su margen." |
| **O2** | "Cambio el precio de un ingrediente y todos los platos que lo usan se actualizan solos." |
| **O3** | "Abro el dashboard y veo cuánto me cuesta operar este mes: ingredientes, personal y gastos fijos." |
| **O4** | "Si un plato queda bajo mi margen mínimo o un ingrediente bajo su stock, me entero sin buscarlo." |
| **O5** | "Con las ventas del mes veo qué platos me dejan más y cuáles menos, y puedo exportarlo." |

## 8. Señales de "terminado" desde la experiencia

El sistema está terminado cuando, en la demo con un restaurante de ejemplo:

- una persona que no lo conoce **costea un plato nuevo sin ayuda** en menos de 3 minutos;
- el dueño **responde "¿cuál es mi plato menos rentable?" en menos de 10 segundos** desde que abre la app;
- un cambio de precio **se refleja en todos los platos afectados sin recargar ni recalcular a mano**;
- la app **se usa cómodamente en un celular**, no solo en la computadora;
- ninguna pantalla deja a la persona preguntándose "¿y ahora qué hago?".

## 9. Fuera del alcance

App móvil nativa (es web responsiva), reservas, pedidos en línea y delivery, facturación electrónica real y punto de venta real (solo se simulan para registrar ventas; no se integran con la DGI ni con equipos POS).

---

### Historial de este documento

| Fecha | Cambio |
|-------|--------|
| 2026-12-15 | La merma deja de esperar valores reales: se usan valores por defecto de una tabla de referencia ([MERMA.md](MERMA.md)), editables por cada cocina. |
| 2026-12-08 | Auditoría: se reorienta a experiencia y "feel". Las incertidumbres pasan a [BUSINESS_RULES.md](BUSINESS_RULES.md), las entregas a [PRD.md](PRD.md) y [TASKS.md](TASKS.md), la verificación a [TESTS.md](TESTS.md) y los Dado/Cuando/Entonces a [ACCEPTANCE_CRITERIA.md](ACCEPTANCE_CRITERIA.md). |
| (anterior) | Versión inicial con intención, problema, O1–O5, incertidumbres y entregas. |
