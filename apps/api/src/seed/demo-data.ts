import type { BaseUnit, PurchaseUnit } from "@costeo/shared";

/**
 * Datos de la demo "Fonda La Tinaja Demo" (docs/DATABASE.md §7). Todo es
 * ficticio (BR-46): nombres, proveedores y precios en USD de Panamá. Las
 * mermas salen del catálogo `waste-reference` (docs/MERMA.md, BR-11).
 */

export interface DemoPurchase {
  /** Días antes de hoy: da historial de precios con fechas recientes (BR-06, BR-07). */
  daysAgo: number;
  quantity: string;
  unit: PurchaseUnit;
  totalPrice: string;
}

export interface DemoIngredient {
  name: string;
  category: string;
  baseUnit: BaseUnit;
  defaultPurchaseUnit: PurchaseUnit;
  /** Clave del catálogo de merma de referencia; sin ella queda SIN_DEFINIR (BR-11). */
  wasteReferenceKey?: string;
  /** Merma ajustada por la cocina: queda PERSONALIZADA (BR-11). */
  wastePct?: string;
  /** Stock mínimo en unidad base. */
  minStock?: string;
  supplier?: string;
  /** Sin compras: el costo de los platos que lo usan queda INCOMPLETO (BR-08). */
  purchases: readonly DemoPurchase[];
}

const VERDURAS = "Proveedor Demo Verduras";
const CARNES = "Proveedor Demo Carnes";
const MARES = "Proveedor Demo Mariscos";
const ABARROTES = "Proveedor Demo Abarrotes";

/**
 * Las ventas de la demo (seed/sales.ts) consumen unos 600 platos en dos meses: las
 * compras se hacen por lotes de reposición `RESTOCK` veces mayores, con el mismo
 * precio por unidad, para que el stock nunca falte. El camarón y el chile habanero
 * no se reponen a propósito: dan las alertas iniciales de stock.
 */
const RESTOCK = 25;

function scaled(value: string, factor: number): string {
  return String(Math.round(Number(value) * 100 * factor) / 100);
}

/** Dos compras (hace 28 y 6 días) con el precio subiendo un poco. */
function twoPurchases(
  quantity: string,
  unit: PurchaseUnit,
  older: string,
  newer: string,
  restock = RESTOCK,
): DemoPurchase[] {
  return [
    { daysAgo: 28, quantity: scaled(quantity, restock), unit, totalPrice: scaled(older, restock) },
    { daysAgo: 6, quantity: scaled(quantity, restock), unit, totalPrice: scaled(newer, restock) },
  ];
}

export const DEMO_INGREDIENTS: readonly DemoIngredient[] = [
  {
    name: "Cebolla blanca",
    category: "Verduras",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "cebolla",
    minStock: "2000",
    supplier: VERDURAS,
    purchases: twoPurchases("10", "KG", "9.50", "10.50"),
  },
  {
    name: "Tomate perita",
    category: "Verduras",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "tomate",
    minStock: "1500",
    supplier: VERDURAS,
    purchases: twoPurchases("10", "KG", "14.00", "16.00"),
  },
  {
    name: "Ají dulce",
    category: "Verduras",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "pimenton",
    supplier: VERDURAS,
    purchases: twoPurchases("2", "KG", "5.00", "5.60"),
  },
  {
    name: "Culantro",
    category: "Verduras",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "culantro",
    supplier: VERDURAS,
    purchases: twoPurchases("1", "KG", "4.00", "4.50"),
  },
  {
    name: "Zanahoria",
    category: "Verduras",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "zanahoria",
    supplier: VERDURAS,
    purchases: twoPurchases("10", "KG", "8.00", "8.50"),
  },
  {
    name: "Repollo",
    category: "Verduras",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    // Referencia 13 %: la cocina descarta más hojas externas (merma ajustada).
    wasteReferenceKey: "repollo",
    wastePct: "18",
    supplier: VERDURAS,
    purchases: twoPurchases("10", "KG", "6.50", "7.00"),
  },
  {
    name: "Ajo",
    category: "Verduras",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "ajo",
    supplier: VERDURAS,
    purchases: twoPurchases("2", "KG", "7.00", "7.50"),
  },
  {
    name: "Papa",
    category: "Tubérculos",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "papa",
    supplier: VERDURAS,
    purchases: twoPurchases("25", "KG", "17.50", "19.00"),
  },
  {
    name: "Yuca",
    category: "Tubérculos",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "yuca",
    supplier: VERDURAS,
    purchases: twoPurchases("20", "KG", "14.00", "15.00"),
  },
  {
    name: "Ñame",
    category: "Tubérculos",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "name",
    supplier: VERDURAS,
    purchases: twoPurchases("15", "KG", "18.00", "19.50"),
  },
  {
    name: "Plátano verde",
    category: "Tubérculos",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "platano-verde",
    supplier: VERDURAS,
    purchases: twoPurchases("20", "KG", "12.00", "13.00"),
  },
  {
    name: "Plátano maduro",
    category: "Tubérculos",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "platano-maduro",
    supplier: VERDURAS,
    purchases: twoPurchases("15", "KG", "9.00", "9.75"),
  },
  {
    name: "Pollo en presas",
    category: "Carnes",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "pollo-presas",
    minStock: "5000",
    supplier: CARNES,
    purchases: twoPurchases("20", "KG", "52.00", "55.00"),
  },
  {
    name: "Muslo de pollo deshuesado",
    category: "Carnes",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "muslo-deshuesado",
    supplier: CARNES,
    purchases: twoPurchases("10", "KG", "38.00", "40.00"),
  },
  {
    name: "Carne de res para guisar",
    category: "Carnes",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "res-guisar",
    minStock: "3000",
    supplier: CARNES,
    purchases: twoPurchases("15", "KG", "105.00", "112.00"),
  },
  {
    name: "Carne molida",
    category: "Carnes",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "res-molida",
    supplier: CARNES,
    purchases: twoPurchases("10", "KG", "62.00", "66.00"),
  },
  {
    name: "Filete de corvina",
    category: "Pescados y mariscos",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "pescado-filete",
    supplier: MARES,
    purchases: twoPurchases("8", "KG", "88.00", "92.00"),
  },
  {
    name: "Camarón",
    category: "Pescados y mariscos",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "camaron",
    // Stock actual = 10 000 g = mínimo: la demo muestra el ingrediente en alerta (BR-23).
    minStock: "10000",
    supplier: MARES,
    purchases: twoPurchases("5", "KG", "70.00", "75.00", 1),
  },
  {
    name: "Huevos",
    category: "Lácteos y huevos",
    baseUnit: "U",
    defaultPurchaseUnit: "U",
    wasteReferenceKey: "huevo",
    minStock: "60",
    supplier: ABARROTES,
    purchases: twoPurchases("360", "U", "90.00", "96.00"),
  },
  {
    name: "Queso blanco",
    category: "Lácteos y huevos",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    // Sin referencia ni merma indicada: queda SIN_DEFINIR (BR-11b).
    supplier: ABARROTES,
    purchases: twoPurchases("5", "KG", "27.50", "29.00"),
  },
  {
    name: "Arroz blanco",
    category: "Abarrotes",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "sin-merma",
    minStock: "10000",
    supplier: ABARROTES,
    purchases: twoPurchases("45", "KG", "38.00", "40.00"),
  },
  {
    name: "Lentejas",
    category: "Abarrotes",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "sin-merma",
    supplier: ABARROTES,
    purchases: twoPurchases("10", "KG", "14.00", "15.00"),
  },
  {
    name: "Aceite vegetal",
    category: "Abarrotes",
    baseUnit: "ML",
    defaultPurchaseUnit: "L",
    wasteReferenceKey: "sin-merma",
    supplier: ABARROTES,
    purchases: twoPurchases("18", "L", "36.00", "38.00"),
  },
  {
    // Nunca se ha comprado: los platos que lo usan quedan con costo INCOMPLETO (BR-08).
    name: "Chile habanero",
    category: "Verduras",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    purchases: [],
  },
];

export interface DemoDish {
  name: string;
  category: string;
  /** Precio de venta sin impuesto (BR-16). */
  salePrice: string;
  /** Cantidades netas en crudo, por porción, en unidad base (BR-12). */
  recipe: readonly { ingredient: string; netQuantityBase: string }[];
  /** Para qué sirve en la demo (solo documentación). */
  note?: string;
}

export const DEMO_DISHES: readonly DemoDish[] = [
  {
    name: "Sancocho panameño",
    category: "Sopas",
    salePrice: "6.50",
    recipe: [
      { ingredient: "Pollo en presas", netQuantityBase: "250" },
      { ingredient: "Ñame", netQuantityBase: "120" },
      { ingredient: "Yuca", netQuantityBase: "100" },
      { ingredient: "Culantro", netQuantityBase: "10" },
      { ingredient: "Cebolla blanca", netQuantityBase: "40" },
      { ingredient: "Ajo", netQuantityBase: "5" },
    ],
  },
  {
    name: "Arroz con pollo",
    category: "Platos fuertes",
    salePrice: "5.50",
    recipe: [
      { ingredient: "Muslo de pollo deshuesado", netQuantityBase: "200" },
      { ingredient: "Arroz blanco", netQuantityBase: "120" },
      { ingredient: "Zanahoria", netQuantityBase: "30" },
      { ingredient: "Ají dulce", netQuantityBase: "15" },
      { ingredient: "Cebolla blanca", netQuantityBase: "40" },
      { ingredient: "Culantro", netQuantityBase: "8" },
      { ingredient: "Aceite vegetal", netQuantityBase: "15" },
    ],
  },
  {
    name: "Ropa vieja",
    category: "Platos fuertes",
    salePrice: "7.00",
    recipe: [
      { ingredient: "Carne de res para guisar", netQuantityBase: "200" },
      { ingredient: "Cebolla blanca", netQuantityBase: "50" },
      { ingredient: "Ají dulce", netQuantityBase: "30" },
      { ingredient: "Tomate perita", netQuantityBase: "50" },
      { ingredient: "Ajo", netQuantityBase: "4" },
      { ingredient: "Arroz blanco", netQuantityBase: "150" },
      { ingredient: "Plátano maduro", netQuantityBase: "100" },
    ],
  },
  {
    name: "Patacones con queso",
    category: "Entradas",
    salePrice: "3.50",
    recipe: [
      { ingredient: "Plátano verde", netQuantityBase: "250" },
      { ingredient: "Aceite vegetal", netQuantityBase: "40" },
      { ingredient: "Queso blanco", netQuantityBase: "60" },
    ],
  },
  {
    name: "Desayuno típico",
    category: "Desayunos",
    salePrice: "4.00",
    recipe: [
      { ingredient: "Huevos", netQuantityBase: "2" },
      { ingredient: "Plátano maduro", netQuantityBase: "100" },
      { ingredient: "Queso blanco", netQuantityBase: "50" },
      { ingredient: "Aceite vegetal", netQuantityBase: "10" },
    ],
  },
  {
    name: "Lentejas guisadas con arroz",
    category: "Platos fuertes",
    salePrice: "3.50",
    recipe: [
      { ingredient: "Lentejas", netQuantityBase: "100" },
      { ingredient: "Arroz blanco", netQuantityBase: "150" },
      { ingredient: "Cebolla blanca", netQuantityBase: "40" },
      { ingredient: "Zanahoria", netQuantityBase: "40" },
      { ingredient: "Culantro", netQuantityBase: "5" },
      { ingredient: "Aceite vegetal", netQuantityBase: "10" },
    ],
  },
  {
    name: "Pollo guisado",
    category: "Platos fuertes",
    salePrice: "5.50",
    recipe: [
      { ingredient: "Pollo en presas", netQuantityBase: "280" },
      { ingredient: "Papa", netQuantityBase: "150" },
      { ingredient: "Zanahoria", netQuantityBase: "60" },
      { ingredient: "Cebolla blanca", netQuantityBase: "50" },
      { ingredient: "Ají dulce", netQuantityBase: "20" },
      { ingredient: "Tomate perita", netQuantityBase: "60" },
      { ingredient: "Arroz blanco", netQuantityBase: "150" },
    ],
  },
  {
    name: "Arroz con camarones",
    category: "Mariscos",
    salePrice: "8.50",
    recipe: [
      { ingredient: "Camarón", netQuantityBase: "120" },
      { ingredient: "Arroz blanco", netQuantityBase: "150" },
      { ingredient: "Ají dulce", netQuantityBase: "20" },
      { ingredient: "Cebolla blanca", netQuantityBase: "40" },
      { ingredient: "Culantro", netQuantityBase: "6" },
      { ingredient: "Aceite vegetal", netQuantityBase: "15" },
    ],
  },
  {
    name: "Picadillo con papas",
    category: "Platos fuertes",
    salePrice: "5.00",
    recipe: [
      { ingredient: "Carne molida", netQuantityBase: "150" },
      { ingredient: "Papa", netQuantityBase: "200" },
      { ingredient: "Cebolla blanca", netQuantityBase: "40" },
      { ingredient: "Ají dulce", netQuantityBase: "20" },
      { ingredient: "Tomate perita", netQuantityBase: "50" },
      { ingredient: "Arroz blanco", netQuantityBase: "150" },
    ],
  },
  {
    name: "Ensalada de repollo",
    category: "Entradas",
    salePrice: "2.00",
    recipe: [
      { ingredient: "Repollo", netQuantityBase: "120" },
      { ingredient: "Zanahoria", netQuantityBase: "40" },
      { ingredient: "Tomate perita", netQuantityBase: "50" },
      { ingredient: "Aceite vegetal", netQuantityBase: "10" },
    ],
  },
  {
    name: "Corvina frita",
    category: "Mariscos",
    salePrice: "8.50",
    note: "Bajo el margen mínimo: el filete de corvina es caro para este precio.",
    recipe: [
      { ingredient: "Filete de corvina", netQuantityBase: "250" },
      { ingredient: "Ajo", netQuantityBase: "10" },
      { ingredient: "Aceite vegetal", netQuantityBase: "20" },
      { ingredient: "Arroz blanco", netQuantityBase: "150" },
    ],
  },
  {
    name: "Camarones al ajillo",
    category: "Mariscos",
    salePrice: "6.00",
    note: "Bajo el margen mínimo: precio de venta por debajo del sugerido.",
    recipe: [
      { ingredient: "Camarón", netQuantityBase: "220" },
      { ingredient: "Ajo", netQuantityBase: "10" },
      { ingredient: "Aceite vegetal", netQuantityBase: "20" },
      { ingredient: "Arroz blanco", netQuantityBase: "150" },
      { ingredient: "Plátano verde", netQuantityBase: "120" },
    ],
  },
  {
    name: "Pollo picante con habanero",
    category: "Platos fuertes",
    salePrice: "6.00",
    note: "Costo INCOMPLETO: el chile habanero no tiene ninguna compra (BR-08).",
    recipe: [
      { ingredient: "Muslo de pollo deshuesado", netQuantityBase: "220" },
      { ingredient: "Chile habanero", netQuantityBase: "15" },
      { ingredient: "Arroz blanco", netQuantityBase: "150" },
    ],
  },
];

export interface DemoEmployee {
  fullName: string;
  position: string;
  payType: "FIJO" | "POR_HORA";
  monthlySalary?: string;
  hourlyRate?: string;
  /** Fecha de ingreso (día de calendario). */
  hiredAt: string;
}

export const DEMO_EMPLOYEES: readonly DemoEmployee[] = [
  {
    fullName: "Marcela Ortega (demo)",
    position: "Jefa de cocina",
    payType: "FIJO",
    monthlySalary: "900.00",
    hiredAt: "2025-03-01",
  },
  {
    fullName: "Ricardo Pinto (demo)",
    position: "Ayudante de cocina",
    payType: "FIJO",
    monthlySalary: "650.00",
    hiredAt: "2025-06-16",
  },
  {
    fullName: "Lucía Barrios (demo)",
    position: "Cajera",
    payType: "FIJO",
    monthlySalary: "700.00",
    hiredAt: "2025-04-01",
  },
  {
    fullName: "Andrés Quintero (demo)",
    position: "Mesero",
    payType: "POR_HORA",
    hourlyRate: "3.25",
    hiredAt: "2025-09-01",
  },
  {
    fullName: "Camila Rojas (demo)",
    position: "Mesera",
    payType: "POR_HORA",
    hourlyRate: "3.25",
    hiredAt: "2025-10-15",
  },
  {
    fullName: "Tomás Villalba (demo)",
    position: "Auxiliar de limpieza",
    payType: "POR_HORA",
    hourlyRate: "2.75",
    hiredAt: "2026-01-10",
  },
];

export interface DemoFixedExpense {
  category: "ALQUILER" | "ELECTRICIDAD" | "GAS" | "AGUA" | "INTERNET" | "OTROS";
  description: string;
  amount: string;
  periodicity: "MENSUAL" | "ANUAL";
  startsOn: string;
}

export const DEMO_FIXED_EXPENSES: readonly DemoFixedExpense[] = [
  {
    category: "ALQUILER",
    description: "Alquiler del local",
    amount: "1200.00",
    periodicity: "MENSUAL",
    startsOn: "2026-01-01",
  },
  {
    category: "ELECTRICIDAD",
    description: "Electricidad",
    amount: "280.00",
    periodicity: "MENSUAL",
    startsOn: "2026-01-01",
  },
  {
    category: "GAS",
    description: "Gas de cocina",
    amount: "90.00",
    periodicity: "MENSUAL",
    startsOn: "2026-01-01",
  },
  {
    category: "AGUA",
    description: "Agua",
    amount: "45.00",
    periodicity: "MENSUAL",
    startsOn: "2026-01-01",
  },
  {
    category: "INTERNET",
    description: "Internet y teléfono",
    amount: "55.00",
    periodicity: "MENSUAL",
    startsOn: "2026-01-01",
  },
  {
    category: "OTROS",
    description: "Licencia anual del sistema de caja (ficticia)",
    amount: "240.00",
    periodicity: "ANUAL",
    startsOn: "2026-01-01",
  },
];
