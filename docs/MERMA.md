# Tabla de merma de referencia

> Valores **por defecto** de merma que la app propone al crear un ingrediente (BR-11). Son **aproximaciones**: cada cocina puede usarlos como punto de partida y cambiarlos cuando pese sus propios productos. Reglas en [BUSINESS_RULES.md §4](BUSINESS_RULES.md#4-merma-rendimiento).
>
> En código, este catálogo vive en `packages/shared/src/waste-reference.ts` (clave, nombre, unidad base sugerida, % de merma, origen). Si cambia un valor aquí, cambia allí en el mismo commit.

## 1. Qué mide la merma aquí

- **Merma de limpieza o preparación en crudo:** lo que se descarta entre lo comprado (*peso bruto*, AP) y lo que entra a la receta (*peso neto*, EP): cáscaras, semillas, tallos, huesos, piel, vísceras, recortes de grasa.
- **No incluye la pérdida por cocción** (agua o grasa que se pierden al cocinar). Por eso las cantidades de las recetas son **peso neto en crudo**, ya limpio.
- Fórmulas: **merma % = (peso bruto − peso neto) ÷ peso bruto × 100** y **rendimiento % = 100 − merma %**.
- Cómo afinarla en una cocina real (*prueba de rendimiento*): se pesa un lote tal como se compró, se limpia, se pesa lo aprovechable y se aplica la fórmula. Conviene repetirla con 2 o 3 lotes, porque la merma varía con el tamaño, la calidad y la temporada.

## 2. Tabla

**Origen del valor:**

> Si se indica un % explícito junto a una referencia, ese valor prevalece con origen `PERSONALIZADA` y la clave de referencia se conserva como metadato. `limon` no tiene un % en el catálogo: elegir esa referencia exige indicar un % explícito; nunca se copia 0 automáticamente (BR-11).

- **USDA FBG:** *USDA Food Buying Guide for Child Nutrition Programs*, columna "1 lb AP = x lb ready-to-cook/serve". La merma es 100 − x × 100.
- **US Foods:** guía de rendimientos de productos frescos.
- **Estimación:** valor aproximado sin una fuente directa en crudo. Es el primero que conviene reemplazar con una prueba de rendimiento.

### Verduras, raíces y hierbas

| Clave | Ingrediente (forma de compra → forma de uso) | Unidad base | Merma % | Origen |
|-------|---------------------------------------------|:-----------:|--------:|--------|
| `cebolla` | Cebolla seca entera → pelada | g | 12 | USDA FBG (0.88) |
| `cebolla-verde` | Cebollina con tallo → limpia | g | 17 | USDA FBG (0.83) |
| `pimenton` | Pimentón / ají dulce entero → sin semillas ni tallo | g | 20 | USDA FBG (0.80) |
| `tomate` | Tomate entero → sin tallo ni base | g | 10 | US Foods (90 % de rendimiento) |
| `zanahoria` | Zanahoria sin hojas → pelada y cortada | g | 30 | USDA FBG (0.70) |
| `apio` | Apio en rama → limpio | g | 17 | USDA FBG (0.83) |
| `culantro` | Culantro / cilantro en manojo → hojas limpias | g | 16 | USDA FBG, cilantro (0.84) |
| `repollo` | Repollo verde entero → limpio | g | 13 | USDA FBG (0.87) |
| `lechuga` | Lechuga romana sin limpiar → lista para servir | g | 36 | USDA FBG (0.64) |
| `pepino` | Pepino entero sin pelar → en cubos | g | 2 | USDA FBG (0.98) |
| `zapallo` | Zapallo entero → pelado y sin semillas | g | 30 | USDA FBG, *pumpkin* (0.70) |
| `mazorca` | Maíz en mazorca sin hojas → granos | g | 46 | USDA FBG (0.54) |
| `brocoli` | Brócoli sin recortar → listo para cocinar | g | 19 | USDA FBG (0.81) |
| `papa` | Papa entera → pelada | g | 19 | USDA FBG (0.81) |
| `yuca` | Yuca entera → pelada | g | 24 | USDA FBG, *cassava* (0.76) |
| `otoe` | Otoe / malanga entero → pelado | g | 11 | USDA FBG, *malanga* (0.89) |
| `name` | Ñame entero → pelado | g | 20 | Estimación (similar a yuca) |
| `platano-verde` | Plátano verde → pelado | g | 38 | USDA FBG (0.62) |
| `platano-maduro` | Plátano maduro → pelado | g | 35 | USDA FBG (0.65) |
| `ajo` | Ajo en cabeza → dientes pelados | g | 13 | Estimación |

### Frutas

| Clave | Ingrediente | Unidad base | Merma % | Origen |
|-------|-------------|:-----------:|--------:|--------|
| `sandia` | Sandía entera → pulpa sin cáscara ni semillas | g | 48 | US Foods (52 %) |
| `limon` | Limón entero → jugo | ml | — | No aplica: se compra en `u` y la receta usa `u` (merma 0) o se registra el jugo como ingrediente aparte |

### Proteínas

| Clave | Ingrediente | Unidad base | Merma % | Origen |
|-------|-------------|:-----------:|--------:|--------|
| `pollo-presas` | Pollo entero en presas, con hueso → limpio (grasa, piel suelta, menudos) | g | 5 | Estimación |
| `muslo-deshuesado` | Muslo de pollo deshuesado sin piel → recortado | g | 12 | USDA FBG (0.88 en crudo) |
| `res-guisar` | Res para guisar o deshilachar (falda, aguja) → sin grasa ni nervios | g | 10 | Estimación (USDA solo da rendimientos ya cocidos) |
| `res-molida` | Carne molida | g | 0 | Sin limpieza en crudo |
| `pescado-eviscerado` | Pescado entero → eviscerado | g | 14 | Estimación (orden de magnitud de estudios de rendimiento en canal; fuente no verificada) |
| `pescado-filete` | Pescado entero → filete con piel | g | 56 | Estimación (orden de magnitud de estudios de rendimiento en filete; fuente no verificada) |
| `camaron` | Camarón con cáscara, sin cabeza → pelado y desvenado | g | 20 | Estimación |
| `huevo` | Huevo con cáscara → contenido | u | 0 | Se compra y usa por unidad (la cáscara no cuenta) |

### Secos y procesados

| Clave | Ingredientes | Merma % | Origen |
|-------|--------------|--------:|--------|
| `sin-merma` | Arroz, frijoles y lentejas secos, harina, azúcar, sal, aceite, leche, condimentos envasados | 0 | Nada se descarta en la preparación |

## 3. Fuentes

- USDA FNS, *Food Buying Guide for Child Nutrition Programs*:
  - [Sección 2, Verduras](https://foodbuyingguide.fns.usda.gov/files/Reports/USDA_FBG_Section2_VegetablesYieldTable.pdf);
  - [Sección 1, Carnes](https://foodbuyingguide.fns.usda.gov/files/Reports/USDA_FBG_Section1_MeatsAndMeatAlternates_YieldTable.pdf).
- US Foods, [Produce Yields](https://www.usfoods.com/content/dam/usf/pdf/produce/Produce-Yields-sp.pdf), consultada a través de un resumen de búsqueda: el PDF no se pudo descargar.
- Método de cálculo:
  - [Qamarero: cómo calcular la merma](https://qamarero.com/blog/fundamentos-de-la-merma-en-productos/);
  - [Basic Kitchen and Food Service Management: Yield testing](https://opentextbc.ca/basickitchenandfoodservicemanagement/chapter/yield-testing).
- Clasificación general (mariscos con merma alta, ≥ 30 %; cárnicos y algunas frutas y verduras, 15–20 %): [Revista de Gastronomía y Cocina](https://academiaculinaria.org/index.php/gastronomia-cocina/article/download/62/86/458).

> Las tablas de USDA miden productos de EE. UU. y pesos de servicio escolar. Sirven como orden de magnitud. El valor definitivo de cada cocina sale de su propia prueba de rendimiento.
