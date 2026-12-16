import type { BaseUnit, PurchaseUnit } from "@costeo/shared";

/**
 * Datos de la demo "Taberna El Olivar Demo" (docs/DATABASE.md §7). Todo es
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
const LACTEOS = "Proveedor Demo Lácteos y Embutidos";
const ABARROTES = "Proveedor Demo Abarrotes";

/**
 * Las ventas de la demo (seed/sales.ts) consumen unos mil platos en dos meses: las
 * compras se hacen por lotes de reposición `RESTOCK` veces mayores, con el mismo
 * precio por unidad, para que el stock nunca falte. El pulpo no se repone a
 * propósito (queda en su mínimo) y la tinta de calamar nunca se compra: dan las
 * dos alertas iniciales de stock.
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
    name: "Papa",
    category: "Verduras y frutas",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "papa",
    supplier: VERDURAS,
    purchases: twoPurchases("25", "KG", "19.00", "20.50"),
  },
  {
    name: "Cebolla blanca",
    category: "Verduras y frutas",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "cebolla",
    minStock: "2000",
    supplier: VERDURAS,
    purchases: twoPurchases("10", "KG", "9.50", "10.50"),
  },
  {
    name: "Ajo",
    category: "Verduras y frutas",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "ajo",
    supplier: VERDURAS,
    purchases: twoPurchases("2", "KG", "7.00", "7.50"),
  },
  {
    name: "Tomate perita",
    category: "Verduras y frutas",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "tomate",
    minStock: "1500",
    supplier: VERDURAS,
    purchases: twoPurchases("10", "KG", "14.00", "16.00"),
  },
  {
    name: "Lechuga romana",
    category: "Verduras y frutas",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "lechuga",
    supplier: VERDURAS,
    purchases: twoPurchases("6", "KG", "15.00", "16.50"),
  },
  {
    name: "Manzana verde",
    category: "Verduras y frutas",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    // Referencia de verdura en cubos (2 %) ajustada: el corazón y las semillas pesan más (merma ajustada).
    wasteReferenceKey: "pepino",
    wastePct: "22",
    supplier: VERDURAS,
    purchases: twoPurchases("5", "KG", "12.00", "13.00"),
  },
  {
    // Sin referencia ni merma indicada: queda SIN_DEFINIR (BR-11b); se compra y usa por unidad.
    name: "Limón",
    category: "Verduras y frutas",
    baseUnit: "U",
    defaultPurchaseUnit: "U",
    supplier: VERDURAS,
    purchases: twoPurchases("200", "U", "14.00", "15.00"),
  },
  {
    name: "Cilantro",
    category: "Verduras y frutas",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "culantro",
    supplier: VERDURAS,
    purchases: twoPurchases("1", "KG", "5.00", "5.50"),
  },
  {
    // Pechuga sin piel: se recorta menos que el muslo (referencia 12 %, merma ajustada).
    name: "Pechuga de pollo deshuesada",
    category: "Carnes y embutidos",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "muslo-deshuesado",
    wastePct: "8",
    minStock: "5000",
    supplier: CARNES,
    purchases: twoPurchases("10", "KG", "48.00", "51.00"),
  },
  {
    name: "Lomo fino de res",
    category: "Carnes y embutidos",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "res-guisar",
    minStock: "3000",
    supplier: CARNES,
    purchases: twoPurchases("10", "KG", "168.00", "178.00"),
  },
  {
    name: "Jamón ibérico",
    category: "Carnes y embutidos",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "sin-merma",
    supplier: LACTEOS,
    purchases: twoPurchases("2", "KG", "140.00", "150.00"),
  },
  {
    name: "Chorizo ibérico",
    category: "Carnes y embutidos",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "sin-merma",
    supplier: LACTEOS,
    purchases: twoPurchases("3", "KG", "54.00", "58.00"),
  },
  {
    name: "Camarón jumbo",
    category: "Pescados y mariscos",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "camaron",
    minStock: "3000",
    supplier: MARES,
    purchases: twoPurchases("5", "KG", "195.00", "210.00"),
  },
  {
    // Sin reposición: el stock actual (10 000 g) es igual al mínimo y la demo muestra el ingrediente en alerta (BR-23).
    name: "Pulpo",
    category: "Pescados y mariscos",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "sin-merma",
    minStock: "10000",
    supplier: MARES,
    purchases: twoPurchases("5", "KG", "180.00", "190.00", 1),
  },
  {
    name: "Calamar",
    category: "Pescados y mariscos",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "pescado-eviscerado",
    minStock: "2000",
    supplier: MARES,
    purchases: twoPurchases("5", "KG", "55.00", "60.00"),
  },
  {
    name: "Corvina entera",
    category: "Pescados y mariscos",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    // Pescado entero → filete con piel: la merma es alta (56 %) y es la de referencia.
    wasteReferenceKey: "pescado-filete",
    minStock: "2000",
    supplier: MARES,
    purchases: twoPurchases("8", "KG", "60.00", "64.00"),
  },
  {
    // Nunca se ha comprado: los platos que lo usan quedan con costo INCOMPLETO (BR-08).
    name: "Tinta de calamar",
    category: "Pescados y mariscos",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    purchases: [],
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
    name: "Leche entera",
    category: "Lácteos y huevos",
    baseUnit: "ML",
    defaultPurchaseUnit: "L",
    wasteReferenceKey: "sin-merma",
    supplier: ABARROTES,
    purchases: twoPurchases("12", "L", "14.00", "15.00"),
  },
  {
    name: "Crema de leche",
    category: "Lácteos y huevos",
    baseUnit: "ML",
    defaultPurchaseUnit: "L",
    wasteReferenceKey: "sin-merma",
    supplier: LACTEOS,
    purchases: twoPurchases("6", "L", "24.00", "25.50"),
  },
  {
    name: "Queso manchego",
    category: "Lácteos y huevos",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "sin-merma",
    supplier: LACTEOS,
    purchases: twoPurchases("2", "KG", "56.00", "60.00"),
  },
  {
    name: "Aceite de oliva",
    category: "Abarrotes",
    baseUnit: "ML",
    defaultPurchaseUnit: "L",
    wasteReferenceKey: "sin-merma",
    supplier: ABARROTES,
    purchases: twoPurchases("5", "L", "45.00", "48.00"),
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
    name: "Harina de trigo",
    category: "Abarrotes",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "sin-merma",
    supplier: ABARROTES,
    purchases: twoPurchases("25", "KG", "22.00", "23.50"),
  },
  {
    name: "Pan rústico",
    category: "Abarrotes",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "sin-merma",
    supplier: ABARROTES,
    purchases: twoPurchases("10", "KG", "40.00", "42.00"),
  },
  {
    name: "Arroz bomba",
    category: "Abarrotes",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "sin-merma",
    minStock: "5000",
    supplier: ABARROTES,
    purchases: twoPurchases("10", "KG", "38.00", "41.00"),
  },
  {
    name: "Rigatoni",
    category: "Abarrotes",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "sin-merma",
    supplier: ABARROTES,
    purchases: twoPurchases("10", "KG", "17.00", "18.00"),
  },
  {
    name: "Quinoa",
    category: "Abarrotes",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "sin-merma",
    supplier: ABARROTES,
    purchases: twoPurchases("5", "KG", "26.00", "28.00"),
  },
  {
    name: "Miel de abeja",
    category: "Abarrotes",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "sin-merma",
    supplier: ABARROTES,
    purchases: twoPurchases("2", "KG", "12.00", "13.00"),
  },
  {
    name: "Mostaza Dijon",
    category: "Abarrotes",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "sin-merma",
    supplier: ABARROTES,
    purchases: twoPurchases("2", "KG", "11.00", "12.00"),
  },
  {
    name: "Pimentón ahumado",
    category: "Abarrotes",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "sin-merma",
    supplier: ABARROTES,
    purchases: twoPurchases("1", "KG", "14.00", "15.00"),
  },
  {
    name: "Vino blanco de cocina",
    category: "Abarrotes",
    baseUnit: "ML",
    defaultPurchaseUnit: "L",
    wasteReferenceKey: "sin-merma",
    supplier: ABARROTES,
    purchases: twoPurchases("12", "L", "60.00", "64.00"),
  },
  {
    name: "Hoja de laurel",
    category: "Abarrotes",
    baseUnit: "G",
    defaultPurchaseUnit: "KG",
    wasteReferenceKey: "sin-merma",
    supplier: ABARROTES,
    purchases: twoPurchases("1", "KG", "24.00", "26.00"),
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
    name: "Patatas bravas",
    category: "Para compartir",
    salePrice: "8.50",
    recipe: [
      { ingredient: "Papa", netQuantityBase: "300" },
      { ingredient: "Aceite vegetal", netQuantityBase: "60" },
      { ingredient: "Tomate perita", netQuantityBase: "60" },
      { ingredient: "Cebolla blanca", netQuantityBase: "30" },
      { ingredient: "Pimentón ahumado", netQuantityBase: "4" },
      { ingredient: "Ajo", netQuantityBase: "4" },
      { ingredient: "Aceite de oliva", netQuantityBase: "25" },
    ],
  },
  {
    name: "Pan con tomate",
    category: "Para compartir",
    salePrice: "3.95",
    recipe: [
      { ingredient: "Pan rústico", netQuantityBase: "90" },
      { ingredient: "Tomate perita", netQuantityBase: "80" },
      { ingredient: "Ajo", netQuantityBase: "3" },
      { ingredient: "Aceite de oliva", netQuantityBase: "15" },
    ],
  },
  {
    name: "Croquetas de jamón ibérico (6 u)",
    category: "Para compartir",
    salePrice: "8.25",
    recipe: [
      { ingredient: "Jamón ibérico", netQuantityBase: "30" },
      { ingredient: "Leche entera", netQuantityBase: "150" },
      { ingredient: "Harina de trigo", netQuantityBase: "30" },
      { ingredient: "Cebolla blanca", netQuantityBase: "20" },
      { ingredient: "Aceite de oliva", netQuantityBase: "15" },
      { ingredient: "Huevos", netQuantityBase: "1" },
      { ingredient: "Pan rústico", netQuantityBase: "30" },
      { ingredient: "Aceite vegetal", netQuantityBase: "40" },
    ],
  },
  {
    name: "Camarones al ajillo",
    category: "Para compartir",
    salePrice: "15.50",
    note: "Bajo el margen mínimo: el camarón jumbo es caro para este precio.",
    recipe: [
      { ingredient: "Camarón jumbo", netQuantityBase: "200" },
      { ingredient: "Ajo", netQuantityBase: "12" },
      { ingredient: "Aceite de oliva", netQuantityBase: "50" },
      { ingredient: "Pimentón ahumado", netQuantityBase: "2" },
      { ingredient: "Pan rústico", netQuantityBase: "40" },
      { ingredient: "Cilantro", netQuantityBase: "3" },
    ],
  },
  {
    name: "Calamares a la andaluza",
    category: "Para compartir",
    salePrice: "16.00",
    recipe: [
      { ingredient: "Calamar", netQuantityBase: "200" },
      { ingredient: "Harina de trigo", netQuantityBase: "40" },
      { ingredient: "Aceite vegetal", netQuantityBase: "80" },
      { ingredient: "Limón", netQuantityBase: "1" },
      { ingredient: "Aceite de oliva", netQuantityBase: "15" },
      { ingredient: "Ajo", netQuantityBase: "4" },
    ],
  },
  {
    name: "Tortilla española de patata y cebolla",
    category: "Con huevos",
    salePrice: "9.50",
    recipe: [
      { ingredient: "Huevos", netQuantityBase: "4" },
      { ingredient: "Papa", netQuantityBase: "250" },
      { ingredient: "Cebolla blanca", netQuantityBase: "70" },
      { ingredient: "Aceite de oliva", netQuantityBase: "50" },
    ],
  },
  {
    name: "Ensalada de la casa con quinoa y vinagreta de miel y mostaza",
    category: "Ensaladas",
    salePrice: "9.80",
    recipe: [
      { ingredient: "Lechuga romana", netQuantityBase: "120" },
      { ingredient: "Tomate perita", netQuantityBase: "60" },
      { ingredient: "Quinoa", netQuantityBase: "40" },
      { ingredient: "Manzana verde", netQuantityBase: "50" },
      { ingredient: "Miel de abeja", netQuantityBase: "12" },
      { ingredient: "Mostaza Dijon", netQuantityBase: "6" },
      { ingredient: "Aceite de oliva", netQuantityBase: "20" },
    ],
  },
  {
    name: "Ceviche de corvina",
    category: "Pescados y mariscos",
    salePrice: "12.00",
    recipe: [
      { ingredient: "Corvina entera", netQuantityBase: "140" },
      { ingredient: "Limón", netQuantityBase: "4" },
      { ingredient: "Cebolla blanca", netQuantityBase: "40" },
      { ingredient: "Cilantro", netQuantityBase: "8" },
    ],
  },
  {
    name: "Pulpo a la gallega",
    category: "Pescados y mariscos",
    salePrice: "23.00",
    note: "Bajo el margen mínimo: un plato de pulpo gasta 450 g crudos (rinde la mitad al cocinarse).",
    recipe: [
      { ingredient: "Pulpo", netQuantityBase: "450" },
      { ingredient: "Papa", netQuantityBase: "150" },
      { ingredient: "Aceite de oliva", netQuantityBase: "30" },
      { ingredient: "Pimentón ahumado", netQuantityBase: "3" },
    ],
  },
  {
    name: "Pechuga de pollo al vino blanco y laurel",
    category: "Carnes",
    salePrice: "15.00",
    recipe: [
      { ingredient: "Pechuga de pollo deshuesada", netQuantityBase: "220" },
      { ingredient: "Vino blanco de cocina", netQuantityBase: "100" },
      { ingredient: "Cebolla blanca", netQuantityBase: "40" },
      { ingredient: "Ajo", netQuantityBase: "4" },
      { ingredient: "Hoja de laurel", netQuantityBase: "1" },
      { ingredient: "Aceite de oliva", netQuantityBase: "15" },
      { ingredient: "Papa", netQuantityBase: "150" },
      { ingredient: "Aceite vegetal", netQuantityBase: "30" },
    ],
  },
  {
    name: "Filete de res 220 g",
    category: "Carnes",
    salePrice: "23.00",
    recipe: [
      { ingredient: "Lomo fino de res", netQuantityBase: "220" },
      { ingredient: "Papa", netQuantityBase: "200" },
      { ingredient: "Aceite vegetal", netQuantityBase: "40" },
      { ingredient: "Ajo", netQuantityBase: "3" },
      { ingredient: "Aceite de oliva", netQuantityBase: "10" },
    ],
  },
  {
    name: "Arroz negro de marisco con alioli",
    category: "Arroces y pastas",
    salePrice: "17.50",
    note: "Costo INCOMPLETO: la tinta de calamar no tiene ninguna compra (BR-08).",
    recipe: [
      { ingredient: "Arroz bomba", netQuantityBase: "100" },
      { ingredient: "Tinta de calamar", netQuantityBase: "4" },
      { ingredient: "Camarón jumbo", netQuantityBase: "60" },
      { ingredient: "Calamar", netQuantityBase: "80" },
      { ingredient: "Tomate perita", netQuantityBase: "50" },
      { ingredient: "Cebolla blanca", netQuantityBase: "40" },
      { ingredient: "Ajo", netQuantityBase: "6" },
      { ingredient: "Pimentón ahumado", netQuantityBase: "2" },
      { ingredient: "Aceite de oliva", netQuantityBase: "40" },
    ],
  },
  {
    name: "Rigatoni con chorizo ibérico y crema de manchego",
    category: "Arroces y pastas",
    salePrice: "16.00",
    recipe: [
      { ingredient: "Rigatoni", netQuantityBase: "120" },
      { ingredient: "Chorizo ibérico", netQuantityBase: "60" },
      { ingredient: "Queso manchego", netQuantityBase: "35" },
      { ingredient: "Crema de leche", netQuantityBase: "100" },
      { ingredient: "Cebolla blanca", netQuantityBase: "30" },
      { ingredient: "Ajo", netQuantityBase: "3" },
      { ingredient: "Aceite de oliva", netQuantityBase: "10" },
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
    monthlySalary: "1400.00",
    hiredAt: "2025-03-01",
  },
  {
    fullName: "Ricardo Pinto (demo)",
    position: "Cocinero",
    payType: "FIJO",
    monthlySalary: "950.00",
    hiredAt: "2025-06-16",
  },
  {
    fullName: "Lucía Barrios (demo)",
    position: "Anfitriona y caja",
    payType: "FIJO",
    monthlySalary: "800.00",
    hiredAt: "2025-04-01",
  },
  {
    fullName: "Andrés Quintero (demo)",
    position: "Mesero",
    payType: "POR_HORA",
    hourlyRate: "4.25",
    hiredAt: "2025-09-01",
  },
  {
    fullName: "Camila Rojas (demo)",
    position: "Mesera",
    payType: "POR_HORA",
    hourlyRate: "4.25",
    hiredAt: "2025-10-15",
  },
  {
    fullName: "Tomás Villalba (demo)",
    position: "Bartender",
    payType: "POR_HORA",
    hourlyRate: "4.75",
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
    amount: "3200.00",
    periodicity: "MENSUAL",
    startsOn: "2026-01-01",
  },
  {
    category: "ELECTRICIDAD",
    description: "Electricidad",
    amount: "520.00",
    periodicity: "MENSUAL",
    startsOn: "2026-01-01",
  },
  {
    category: "GAS",
    description: "Gas de cocina",
    amount: "130.00",
    periodicity: "MENSUAL",
    startsOn: "2026-01-01",
  },
  {
    category: "AGUA",
    description: "Agua",
    amount: "70.00",
    periodicity: "MENSUAL",
    startsOn: "2026-01-01",
  },
  {
    category: "INTERNET",
    description: "Internet y teléfono",
    amount: "75.00",
    periodicity: "MENSUAL",
    startsOn: "2026-01-01",
  },
  {
    category: "OTROS",
    description: "Licencia anual del sistema de caja (ficticia)",
    amount: "360.00",
    periodicity: "ANUAL",
    startsOn: "2026-01-01",
  },
];
