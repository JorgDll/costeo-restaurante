import type { IngredientCreateInput, IngredientUpdateInput } from "@costeo/shared";
import type { Express } from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import type { IngredientEvents } from "../src/modules/ingredients/events";
import { createIngredient, updateIngredient } from "../src/modules/ingredients/service";
import { buildTestApp, createMemoryIngredientRepository } from "./helpers/memory";

/**
 * IT-S1-03/04/05: ingredientes, catálogo de merma y compras (docs/TESTS.md),
 * sobre repositorios en memoria (docs/TESTS.md, "Sin base de datos").
 */

const BASE = { name: "Carne de res", category: "Carnes", baseUnit: "G", defaultPurchaseUnit: "KG" };

async function admin() {
  const ctx = await buildTestApp();
  const token = await ctx.tokenFor(ctx.seeded.admin);
  return { ...ctx, auth: { Authorization: `Bearer ${token}` } };
}

function crearIngrediente(
  app: Express,
  auth: { Authorization: string },
  overrides: Record<string, unknown> = {},
) {
  return request(app)
    .post("/api/v1/ingredients")
    .set(auth)
    .send({ ...BASE, ...overrides });
}

describe("IT-S1-04: ingredientes y merma (AC-S1-04)", () => {
  it("BR-11/BR-11b crea con referencia y copia la merma con origen REFERENCIA", async () => {
    const { app, auth } = await admin();
    const res = await crearIngrediente(app, auth, {
      wasteReferenceKey: "cebolla",
      name: "Cebolla",
    }).expect(201);

    // BR-11b: el valor se copió; cambiar el catálogo después no lo altera.
    expect(res.body).toMatchObject({
      name: "Cebolla",
      baseUnit: "G",
      defaultPurchaseUnit: "KG",
      wastePct: "12.00",
      wasteOrigin: "REFERENCIA",
      wasteReferenceKey: "cebolla",
      active: true,
      // Nuevo, sin compras ni movimientos (BR-08, BR-20).
      currentUnitCost: null,
      effectiveUnitCost: null,
      stock: "0.000",
      missingPrice: true,
      belowMinStock: true,
    });
  });

  it("BR-11 un % explícito prevalece y queda PERSONALIZADA con la clave como metadato", async () => {
    const { app, auth } = await admin();
    const res = await crearIngrediente(app, auth, {
      wasteReferenceKey: "cebolla",
      wastePct: "15",
      name: "Cebolla morada",
    }).expect(201);

    expect(res.body).toMatchObject({
      wastePct: "15.00",
      wasteOrigin: "PERSONALIZADA",
      wasteReferenceKey: "cebolla",
    });
  });

  it("BR-11 sin referencia ni valor queda 0 % y SIN_DEFINIR", async () => {
    const { app, auth } = await admin();
    const res = await crearIngrediente(app, auth).expect(201);

    expect(res.body).toMatchObject({
      wastePct: "0.00",
      wasteOrigin: "SIN_DEFINIR",
      wasteReferenceKey: null,
    });
  });

  it("BR-11 la referencia limon exige un % explícito (400 con la regla citada)", async () => {
    const { app, auth } = await admin();
    const res = await crearIngrediente(app, auth, {
      wasteReferenceKey: "limon",
      baseUnit: "ML",
      defaultPurchaseUnit: "L",
    }).expect(400);

    expect(res.body.error.details[0].rule).toBe("BR-11");
  });

  it("BR-11 una referencia inexistente responde 400", async () => {
    const { app, auth } = await admin();
    const res = await crearIngrediente(app, auth, { wasteReferenceKey: "no-existe" }).expect(400);

    expect(res.body.error.details[0].rule).toBe("BR-11");
  });

  it("BR-09 un wastePct de 100 o negativo responde 400", async () => {
    const { app, auth } = await admin();
    await crearIngrediente(app, auth, { wastePct: "100", name: "A" }).expect(400);
    await crearIngrediente(app, auth, { wastePct: "-5", name: "B" }).expect(400);
  });

  it("BR-09 un wastePct con más de 2 decimales responde 400 al crear y al editar", async () => {
    const { app, auth } = await admin();
    // "99.999" pasaba Zod y la BD lo redondeaba a 100: el CHECK reventaba con
    // 500. Ahora se rechaza antes, citando BR-09 (refs #6).
    const noventaYNueve = await crearIngrediente(app, auth, { wastePct: "99.999", name: "C" });
    expect(noventaYNueve.status).toBe(400);
    expect(noventaYNueve.body.error.details[0].path).toBe("wastePct");

    await crearIngrediente(app, auth, { wastePct: "10.123", name: "D" }).expect(400);

    // El máximo válido cabe en numeric(5,2) y pasa el CHECK < 100.
    const limite = await crearIngrediente(app, auth, { wastePct: "99.99", name: "E" }).expect(201);
    expect(limite.body.wastePct).toBe("99.99");

    await request(app)
      .patch(`/api/v1/ingredients/${limite.body.id}`)
      .set(auth)
      .send({ wastePct: "99.999" })
      .expect(400);
  });

  it("BR-11 al editar: un % explícito pasa a PERSONALIZADA y elegir referencia copia de nuevo", async () => {
    const { app, auth } = await admin();
    const created = await crearIngrediente(app, auth, { wasteReferenceKey: "cebolla" });
    const id = created.body.id;

    // Sin enviar la clave, el % explícito deja la merma PERSONALIZADA.
    const edited = await request(app)
      .patch(`/api/v1/ingredients/${id}`)
      .set(auth)
      .send({ wastePct: "20" })
      .expect(200);
    expect(edited.body).toMatchObject({ wastePct: "20.00", wasteOrigin: "PERSONALIZADA" });

    // Elegir otra referencia vuelve a copiar su valor (BR-11b).
    const reselected = await request(app)
      .patch(`/api/v1/ingredients/${id}`)
      .set(auth)
      .send({ wasteReferenceKey: "tomate" })
      .expect(200);
    expect(reselected.body).toMatchObject({
      wastePct: "10.00",
      wasteOrigin: "REFERENCIA",
      wasteReferenceKey: "tomate",
    });
  });

  it("BR-04 rechaza la unidad de compra de otra familia al crear y al editar", async () => {
    const { app, auth } = await admin();
    const createRes = await crearIngrediente(app, auth, { defaultPurchaseUnit: "L" }).expect(400);
    expect(createRes.body.error.details[0].path).toBe("defaultPurchaseUnit");

    const created = await crearIngrediente(app, auth, { name: "Otra" });
    const patchRes = await request(app)
      .patch(`/api/v1/ingredients/${created.body.id}`)
      .set(auth)
      .send({ defaultPurchaseUnit: "L" })
      .expect(400);
    expect(patchRes.body.error.details[0].rule).toBe("BR-04");
  });

  it("BR-11 una referencia de otra unidad base responde 400 al crear y al editar", async () => {
    const { app, auth } = await admin();
    // huevo mide su merma en u: no aplica al ingrediente con base g (refs #6).
    const huevoEnGramos = await crearIngrediente(app, auth, { wasteReferenceKey: "huevo" });
    expect(huevoEnGramos.status).toBe(400);
    expect(huevoEnGramos.body.error.details[0].rule).toBe("BR-11");

    // Con % explícito la clave queda como metadato: la unidad también se valida.
    const explicito = await crearIngrediente(app, auth, {
      wasteReferenceKey: "huevo",
      wastePct: "5",
    });
    expect(explicito.status).toBe(400);

    // sin-merma no declara unidad: vale para cualquier ingrediente.
    const arroz = await crearIngrediente(app, auth, { wasteReferenceKey: "sin-merma" }).expect(201);
    expect(arroz.body).toMatchObject({ wasteReferenceKey: "sin-merma", wastePct: "0.00" });

    // Al editar, la unidad base ya no cambia: la referencia debe corresponderle.
    const created = await crearIngrediente(app, auth, { name: "Jugo" }).expect(201);
    await request(app)
      .patch(`/api/v1/ingredients/${created.body.id}`)
      .set(auth)
      .send({ wasteReferenceKey: "limon" }) // limon es ML; el ingrediente es G
      .expect(400);
  });

  it("responde 409 por nombre repetido al crear y al editar", async () => {
    const { app, auth } = await admin();
    await crearIngrediente(app, auth).expect(201);
    const res = await crearIngrediente(app, auth).expect(409);
    expect(res.body.error.code).toBe("CONFLICT");

    const other = await crearIngrediente(app, auth, { name: "Pollo" });
    await request(app)
      .patch(`/api/v1/ingredients/${other.body.id}`)
      .set(auth)
      .send({ name: BASE.name })
      .expect(409);
  });

  it("BR-11 expone el catálogo de merma en /waste-references", async () => {
    const { app, auth } = await admin();
    const res = await request(app).get("/api/v1/waste-references").set(auth).expect(200);

    expect(res.body.data).toHaveLength(31);
    expect(res.body.data).toContainEqual(
      expect.objectContaining({ key: "cebolla", baseUnit: "G", wastePct: "12" }),
    );
    // limon no define %: el formulario debe exigir uno (BR-11).
    expect(res.body.data).toContainEqual(expect.objectContaining({ key: "limon", wastePct: null }));
  });

  it("GET /ingredients lista con costo, stock y banderas, paginada y por nombre", async () => {
    const { app, auth } = await admin();
    const cebolla = await crearIngrediente(app, auth, {
      name: "Cebolla",
      wasteReferenceKey: "cebolla",
    });
    const zanahoria = await crearIngrediente(app, auth, { name: "Zanahoria" });

    // Una compra para que Cebolla tenga costo y stock.
    await request(app)
      .post(`/api/v1/ingredients/${cebolla.body.id}/purchases`)
      .set(auth)
      .send({ purchasedAt: "2026-12-08", quantity: "2", unit: "KG", totalPrice: "4.80" })
      .expect(201);

    const res = await request(app).get("/api/v1/ingredients").set(auth).expect(200);
    expect(res.body).toMatchObject({ page: 1, pageSize: 20, total: 2 });
    expect(res.body.data.map((item: { name: string }) => item.name)).toEqual([
      "Cebolla",
      "Zanahoria",
    ]);

    const withPrice = res.body.data[0];
    expect(withPrice).toMatchObject({
      currentUnitCost: "0.0024",
      effectiveUnitCost: "0.0027", // 0.0024 ÷ (1 − 12/100) (BR-10)
      stock: "2000.000",
      missingPrice: false,
      belowMinStock: false,
    });
    expect(res.body.data[1]).toMatchObject({
      currentUnitCost: null,
      stock: "0.000",
      missingPrice: true,
    });

    const page = await request(app).get("/api/v1/ingredients?page=1&pageSize=1").set(auth);
    expect(page.status).toBe(200);
    expect(page.body.data).toHaveLength(1);
    expect(page.body.total).toBe(2);

    // pageSize por encima del máximo: 400 (convención de docs/API.md).
    await request(app).get("/api/v1/ingredients?pageSize=101").set(auth).expect(400);
    expect(zanahoria.body.id).toBeDefined();
  });

  it("GET /ingredients/:id da el detalle; 404 o 400 cuando toca", async () => {
    const { app, auth } = await admin();
    const created = await crearIngrediente(app, auth);
    const res = await request(app).get(`/api/v1/ingredients/${created.body.id}`).set(auth);
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(created.body.id);

    await request(app)
      .get("/api/v1/ingredients/00000000-0000-4000-8000-000000000000")
      .set(auth)
      .expect(404);
    await request(app).get("/api/v1/ingredients/no-soy-uuid").set(auth).expect(400);
  });

  it("PATCH edita y desactiva sin borrar (BR-45)", async () => {
    const { app, auth } = await admin();
    const created = await crearIngrediente(app, auth);

    const edited = await request(app)
      .patch(`/api/v1/ingredients/${created.body.id}`)
      .set(auth)
      .send({ name: "Carne molida", category: "Carnes molidas", minStock: "500" })
      .expect(200);
    expect(edited.body).toMatchObject({
      name: "Carne molida",
      category: "Carnes molidas",
      minStock: "500.000",
    });

    const off = await request(app)
      .patch(`/api/v1/ingredients/${created.body.id}`)
      .set(auth)
      .send({ active: false })
      .expect(200);
    expect(off.body.active).toBe(false);

    // Desactivado sigue en la lista: no se borra (BR-45).
    const list = await request(app).get("/api/v1/ingredients").set(auth).expect(200);
    expect(list.body.data.some((item: { id: string }) => item.id === created.body.id)).toBe(true);
  });

  it("PATCH sin campos responde 400", async () => {
    const { app, auth } = await admin();
    const created = await crearIngrediente(app, auth);
    await request(app)
      .patch(`/api/v1/ingredients/${created.body.id}`)
      .set(auth)
      .send({})
      .expect(400);
  });
});

describe("IT-S1-05: compras (AC-S1-01, AC-S1-02, AC-S1-03)", () => {
  async function conCarne(waste: Record<string, unknown> = {}) {
    const ctx = await admin();
    const created = await crearIngrediente(ctx.app, ctx.auth, waste);
    return { ...ctx, id: created.body.id as string };
  }

  it("BR-05 calcula unitCostBase = totalPrice ÷ (quantity × factor) y responde 201", async () => {
    const { app, auth, id } = await conCarne();
    const res = await request(app)
      .post(`/api/v1/ingredients/${id}/purchases`)
      .set(auth)
      .send({
        purchasedAt: "2026-12-08",
        quantity: "5",
        unit: "KG",
        totalPrice: "47.50",
        supplier: "Mercado de Abastos",
      })
      .expect(201);

    // Caso de referencia de BR-05: $47.50 por 5 kg → $0.0095/g.
    expect(res.body.purchase).toMatchObject({
      ingredientId: id,
      purchasedAt: "2026-12-08",
      quantity: "5.000",
      unit: "KG",
      totalPrice: "47.50",
      unitCostBase: "0.0095",
      supplier: "Mercado de Abastos",
    });
    expect(res.body.ingredient).toMatchObject({
      id,
      currentUnitCost: "0.0095",
      stock: "5000.000",
      missingPrice: false,
    });
    // Puntos de extensión documentados: llegan vacíos hasta las tareas O2.
    expect(res.body.affectedDishes).toEqual([]);
    expect(res.body.alertsTriggered).toEqual([]);
  });

  it("BR-05 una compra con cantidad o precio en 0 responde 400 con la regla citada", async () => {
    const { app, auth, id } = await conCarne();
    const sinCantidad = await request(app)
      .post(`/api/v1/ingredients/${id}/purchases`)
      .set(auth)
      .send({ purchasedAt: "2026-12-08", quantity: "0", unit: "KG", totalPrice: "10.00" })
      .expect(400);
    expect(sinCantidad.body.error.details[0].rule).toBe("BR-05");

    const sinPrecio = await request(app)
      .post(`/api/v1/ingredients/${id}/purchases`)
      .set(auth)
      .send({ purchasedAt: "2026-12-08", quantity: "1", unit: "KG", totalPrice: "0" })
      .expect(400);
    expect(sinPrecio.body.error.details[0].rule).toBe("BR-05");

    // Lo recibido sin costo no es compra: entra como AJUSTE (BR-05).
    await request(app)
      .post(`/api/v1/ingredients/${id}/purchases`)
      .set(auth)
      .send({ purchasedAt: "2026-12-08", quantity: "1", unit: "KG", totalPrice: "-3" })
      .expect(400);
  });

  it("BR-04 una unidad incompatible con la unidad base responde 400 con la regla citada", async () => {
    const { app, auth, id } = await conCarne();
    const res = await request(app)
      .post(`/api/v1/ingredients/${id}/purchases`)
      .set(auth)
      .send({ purchasedAt: "2026-12-08", quantity: "2", unit: "L", totalPrice: "10.00" })
      .expect(400);

    expect(res.body.error.details[0].rule).toBe("BR-04");
  });

  it("BR-20 la compra registra la ENTRADA de inventario y el stock sube por la suma de movimientos", async () => {
    const { app, auth, id, ingredients } = await conCarne();
    await request(app)
      .post(`/api/v1/ingredients/${id}/purchases`)
      .set(auth)
      .send({ purchasedAt: "2026-12-08", quantity: "5", unit: "KG", totalPrice: "47.50" })
      .expect(201);
    await request(app)
      .post(`/api/v1/ingredients/${id}/purchases`)
      .set(auth)
      .send({ purchasedAt: "2026-12-09", quantity: "1", unit: "KG", totalPrice: "9.50" })
      .expect(201);

    // BR-20: el stock es la suma de los movimientos, nunca un campo editable.
    const detail = await request(app).get(`/api/v1/ingredients/${id}`).set(auth).expect(200);
    expect(detail.body.stock).toBe("6000.000");

    const entradas = ingredients.allMovements().filter((m) => m.ingredientId === id);
    expect(entradas).toHaveLength(2);
    for (const movement of entradas) {
      expect(movement.type).toBe("ENTRADA");
      expect(movement.purchaseId).not.toBeNull();
    }
    expect(entradas.map((m) => m.quantityBase)).toEqual(["5000", "1000"]);
  });

  it("BR-05 guarda el costo redondeado a los 6 decimales de numeric(14,6)", async () => {
    const { app, auth, ingredients } = await admin();
    const created = await crearIngrediente(app, auth).expect(201);
    // $1.00 ÷ 1500 g = $0.0006666…/g: se persiste como 0.000667, no con
    // precisión infinita, para que memoria y PostgreSQL guarden lo mismo (refs #6).
    const res = await request(app)
      .post(`/api/v1/ingredients/${created.body.id}/purchases`)
      .set(auth)
      .send({ purchasedAt: "2026-12-08", quantity: "1500", unit: "G", totalPrice: "1.00" })
      .expect(201);

    // La presentación viaja con 4 decimales (BR-02); el guardado, con 6.
    expect(res.body.purchase.unitCostBase).toBe("0.0007");
    expect(res.body.ingredient.currentUnitCost).toBe("0.0007");
    expect(ingredients.allPurchases()[0]?.unitCostBase).toBe("0.000667");
  });

  it("BR-05 rechaza la compra cuyo costo redondeado a 6 decimales sería 0", async () => {
    const { app, auth, ingredients } = await admin();
    const created = await crearIngrediente(app, auth).expect(201);
    // $0.01 ÷ 20 000 kg (20 000 000 g) = $0.0000000005/g → 0.000000 en la
    // columna: el ingrediente quedaría con costo 0 y missingPrice false (BR-08).
    const res = await request(app)
      .post(`/api/v1/ingredients/${created.body.id}/purchases`)
      .set(auth)
      .send({ purchasedAt: "2026-12-08", quantity: "20000", unit: "KG", totalPrice: "0.01" })
      .expect(400);
    expect(res.body.error.details[0].rule).toBe("BR-05");

    // Sin compra ni ENTRADA, y el ingrediente sigue sin precio.
    expect(ingredients.allPurchases()).toHaveLength(0);
    expect(ingredients.allMovements()).toHaveLength(0);
    const detail = await request(app).get(`/api/v1/ingredients/${created.body.id}`).set(auth);
    expect(detail.body.missingPrice).toBe(true);
  });

  it("BR-06 el costo vigente es el de la compra más reciente por fecha; BR-07 el historial se conserva", async () => {
    const { app, auth, id } = await conCarne();
    const compra = (fecha: string, total: string) =>
      request(app)
        .post(`/api/v1/ingredients/${id}/purchases`)
        .set(auth)
        .send({ purchasedAt: fecha, quantity: "1", unit: "KG", totalPrice: total })
        .expect(201);

    await compra("2026-12-01", "10.00"); // 0.0100/g
    await compra("2026-12-08", "12.00"); // 0.0120/g ← vigente por fecha
    // Registrada después pero con fecha anterior: no desplaza la vigente (BR-06).
    await compra("2026-12-05", "11.00");

    const detail = await request(app).get(`/api/v1/ingredients/${id}`).set(auth).expect(200);
    expect(detail.body.currentUnitCost).toBe("0.0120");

    // BR-07: nada del historial se borra.
    const history = await request(app)
      .get(`/api/v1/ingredients/${id}/purchases`)
      .set(auth)
      .expect(200);
    expect(history.body.total).toBe(3);
    expect(history.body.data.map((p: { purchasedAt: string }) => p.purchasedAt)).toEqual([
      "2026-12-08",
      "2026-12-05",
      "2026-12-01",
    ]);
  });

  it("BR-06 con la misma fecha de compra gana la última registrada", async () => {
    // El reloj del repositorio en memoria permite fijar la fecha de registro.
    let fakeNow = new Date("2026-12-10T10:00:00.000Z");
    const ingredients = createMemoryIngredientRepository({ now: () => fakeNow });
    const { app, tokenFor, seeded } = await buildTestApp({}, { ingredients });
    const auth = { Authorization: `Bearer ${await tokenFor(seeded.admin)}` };

    const created = await crearIngrediente(app, auth);
    const id = created.body.id as string;
    const compra = (total: string) =>
      request(app)
        .post(`/api/v1/ingredients/${id}/purchases`)
        .set(auth)
        .send({ purchasedAt: "2026-12-08", quantity: "1", unit: "KG", totalPrice: total })
        .expect(201);

    await compra("10.00"); // registrada a las 10:00:00
    fakeNow = new Date("2026-12-10T10:00:01.000Z");
    const ultima = await compra("12.00"); // registrada a las 10:00:01

    const detail = await request(app).get(`/api/v1/ingredients/${id}`).set(auth).expect(200);
    expect(detail.body.currentUnitCost).toBe("0.0120");
    expect(ultima.body.ingredient.currentUnitCost).toBe("0.0120");
  });

  it("BR-10 el costo efectivo aplica la merma del ingrediente sobre el vigente", async () => {
    const { app, auth, id } = await conCarne({ wasteReferenceKey: "res-guisar" }); // 10 %
    await request(app)
      .post(`/api/v1/ingredients/${id}/purchases`)
      .set(auth)
      .send({ purchasedAt: "2026-12-08", quantity: "1", unit: "KG", totalPrice: "9.50" })
      .expect(201);

    // 0.0095 ÷ 0.9 = 0.01055…; el redondeo a 4 decimales es solo al mostrar (BR-02).
    let detail = await request(app).get(`/api/v1/ingredients/${id}`).set(auth).expect(200);
    expect(detail.body).toMatchObject({
      wastePct: "10.00",
      effectiveUnitCost: "0.0106",
    });

    // Cambiar la merma cambia el costo efectivo en la siguiente consulta (BR-14/BR-15).
    await request(app)
      .patch(`/api/v1/ingredients/${id}`)
      .set(auth)
      .send({ wastePct: "50" })
      .expect(200);
    detail = await request(app).get(`/api/v1/ingredients/${id}`).set(auth).expect(200);
    expect(detail.body.effectiveUnitCost).toBe("0.0190");
  });

  it("BR-08/BR-23 banderas missingPrice y belowMinStock (igual o por debajo del mínimo)", async () => {
    const { app, auth } = await admin();
    const created = await crearIngrediente(app, auth, { name: "Papa", minStock: "1000" });
    const id = created.body.id as string;

    let detail = await request(app).get(`/api/v1/ingredients/${id}`).set(auth).expect(200);
    expect(detail.body).toMatchObject({ missingPrice: true, belowMinStock: true });

    // Stock exactamente igual al mínimo: la alerta cuenta (BR-23).
    await request(app)
      .post(`/api/v1/ingredients/${id}/purchases`)
      .set(auth)
      .send({ purchasedAt: "2026-12-08", quantity: "1", unit: "KG", totalPrice: "1.50" })
      .expect(201);
    detail = await request(app).get(`/api/v1/ingredients/${id}`).set(auth).expect(200);
    expect(detail.body).toMatchObject({
      missingPrice: false,
      belowMinStock: true, // 1000 ≤ 1000
    });

    await request(app)
      .post(`/api/v1/ingredients/${id}/purchases`)
      .set(auth)
      .send({ purchasedAt: "2026-12-09", quantity: "1", unit: "KG", totalPrice: "1.50" })
      .expect(201);
    detail = await request(app).get(`/api/v1/ingredients/${id}`).set(auth).expect(200);
    expect(detail.body.belowMinStock).toBe(false); // 2000 > 1000
  });

  it("404 al comprar o ver historial de un ingrediente inexistente", async () => {
    const { app, auth } = await admin();
    const missing = "00000000-0000-4000-8000-000000000000";
    await request(app)
      .post(`/api/v1/ingredients/${missing}/purchases`)
      .set(auth)
      .send({ purchasedAt: "2026-12-08", quantity: "1", unit: "KG", totalPrice: "10.00" })
      .expect(404);
    await request(app).get(`/api/v1/ingredients/${missing}/purchases`).set(auth).expect(404);
  });

  it("paginación del historial de compras", async () => {
    const { app, auth, id } = await conCarne();
    for (const total of ["10.00", "11.00", "12.00"]) {
      await request(app)
        .post(`/api/v1/ingredients/${id}/purchases`)
        .set(auth)
        .send({ purchasedAt: "2026-12-08", quantity: "1", unit: "KG", totalPrice: total })
        .expect(201);
    }

    const page = await request(app)
      .get(`/api/v1/ingredients/${id}/purchases?page=2&pageSize=2`)
      .set(auth)
      .expect(200);
    expect(page.body).toMatchObject({ page: 2, pageSize: 2, total: 3 });
    expect(page.body.data).toHaveLength(1);
  });

  it("numeric(12,3) la compra que desborda la cantidad en unidad base responde 400", async () => {
    const { app, auth } = await admin();
    const created = await crearIngrediente(app, auth).expect(201);
    // 999 999 999 kg × 1000 = 999 999 999 000 g: no cabe en numeric(12,3) y la
    // transacción reventaba con 500; ahora se rechaza con el campo indicado.
    const res = await request(app)
      .post(`/api/v1/ingredients/${created.body.id}/purchases`)
      .set(auth)
      .send({
        purchasedAt: "2026-12-08",
        quantity: "999999999",
        unit: "KG",
        totalPrice: "9999999999.99",
      })
      .expect(400);
    expect(res.body.error.details[0].path).toBe("quantity");

    // El límite exacto de la columna sí pasa (999999.999 kg → 999999999 g).
    const exacto = await request(app)
      .post(`/api/v1/ingredients/${created.body.id}/purchases`)
      .set(auth)
      .send({
        purchasedAt: "2026-12-08",
        quantity: "999999.999",
        unit: "KG",
        totalPrice: "10000.00",
      })
      .expect(201);
    expect(exacto.body.ingredient.stock).toBe("999999999.000");
  });

  it("numeric(12,3) minStock en el límite exacto de la columna se guarda", async () => {
    const { app, auth } = await admin();
    const created = await crearIngrediente(app, auth, { minStock: "999999999.999" }).expect(201);
    expect(created.body.minStock).toBe("999999999.999");

    const edited = await request(app)
      .patch(`/api/v1/ingredients/${created.body.id}`)
      .set(auth)
      .send({ minStock: "999999999.999" })
      .expect(200);
    expect(edited.body.minStock).toBe("999999999.999");
  });

  it("numeric(12,3) el servicio re-valida el tope de minStock aunque Zod ya lo tape", async () => {
    const ingredients = createMemoryIngredientRepository();
    // Entrada imposible por HTTP (quantityStringSchema la rechaza antes); el
    // servicio re-valida el tope de la columna por si otro llamador no pasa
    // por Zod (refs #6).
    const impossible = { ...BASE, minStock: "1000000000" } as unknown as IngredientCreateInput;
    await expect(createIngredient(ingredients, impossible)).rejects.toMatchObject({
      statusCode: 400,
      details: [{ path: "minStock" }],
    });

    const created = await createIngredient(ingredients, {
      ...BASE,
      // Contextual typing: los literales deben caer en los unions del input.
      baseUnit: "G",
      defaultPurchaseUnit: "KG",
      minStock: "0",
      name: "Directo",
    });
    const update = { minStock: "1000000000.5" } as unknown as IngredientUpdateInput;
    await expect(
      updateIngredient(ingredients, undefined, created.id, update),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe("IT-S1-03: borrado de ingredientes en uso (AC-S1-09)", () => {
  it("BR-45 borrar un ingrediente con compras o movimientos responde 409", async () => {
    const { app, auth } = await admin();
    const created = await crearIngrediente(app, auth);
    await request(app)
      .post(`/api/v1/ingredients/${created.body.id}/purchases`)
      .set(auth)
      .send({ purchasedAt: "2026-12-08", quantity: "1", unit: "KG", totalPrice: "10.00" })
      .expect(201);

    const res = await request(app).delete(`/api/v1/ingredients/${created.body.id}`).set(auth);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("CONFLICT");
  });

  it("BR-45 borrar un ingrediente usado en una receta responde 409", async () => {
    const { app, auth, ingredients } = await admin();
    const created = await crearIngrediente(app, auth);
    ingredients.useInRecipe(created.body.id);

    await request(app).delete(`/api/v1/ingredients/${created.body.id}`).set(auth).expect(409);
  });

  it("BR-45 un ingrediente sin uso se borra de verdad (204)", async () => {
    const { app, auth } = await admin();
    const created = await crearIngrediente(app, auth, { name: "Sin uso" });

    await request(app).delete(`/api/v1/ingredients/${created.body.id}`).set(auth).expect(204);
    await request(app).get(`/api/v1/ingredients/${created.body.id}`).set(auth).expect(404);
    const list = await request(app).get("/api/v1/ingredients").set(auth).expect(200);
    expect(list.body.total).toBe(0);
  });
});

describe("IT-S1-06: compra de un ingrediente desactivado (AC-S1-11)", () => {
  it("BR-45 responde 409 con un mensaje claro; tras reactivarlo, la compra se acepta", async () => {
    const { app, auth, ingredients } = await admin();
    const created = await crearIngrediente(app, auth);
    const id = created.body.id as string;
    const compra = () =>
      request(app)
        .post(`/api/v1/ingredients/${id}/purchases`)
        .set(auth)
        .send({ purchasedAt: "2026-12-08", quantity: "1", unit: "KG", totalPrice: "9.50" });

    const off = await request(app)
      .patch(`/api/v1/ingredients/${id}`)
      .set(auth)
      .send({ active: false })
      .expect(200);
    expect(off.body.active).toBe(false);

    // Decisión de Jorge: la compra de un ingrediente desactivado se rechaza con 409.
    const res = await compra().expect(409);
    expect(res.body.error.code).toBe("CONFLICT");
    expect(res.body.error.message).toMatch(/desactivado/i);
    expect(res.body.error.message).toMatch(/reactívalo/i);
    // Nada quedó a medias: sin compra ni ENTRADA de inventario.
    expect(ingredients.allPurchases()).toHaveLength(0);
    expect(ingredients.allMovements()).toHaveLength(0);

    // Reactivarlo vuelve a admitir compras (BR-45: desactivar es la alternativa a borrar).
    const on = await request(app)
      .patch(`/api/v1/ingredients/${id}`)
      .set(auth)
      .send({ active: true })
      .expect(200);
    expect(on.body.active).toBe(true);

    const accepted = await compra().expect(201);
    expect(accepted.body.ingredient).toMatchObject({
      active: true,
      missingPrice: false,
      currentUnitCost: "0.0095",
      stock: "1000.000",
    });
  });

  it("BR-45 la compra de un ingrediente inexistente sigue respondiendo 404, no 409", async () => {
    const { app, auth } = await admin();
    await request(app)
      .post("/api/v1/ingredients/00000000-0000-4000-8000-000000000000/purchases")
      .set(auth)
      .send({ purchasedAt: "2026-12-08", quantity: "1", unit: "KG", totalPrice: "9.50" })
      .expect(404);
  });
});

describe("Puntos de extensión de ingredientes (tareas alertas y platos, O2)", () => {
  it("una compra dispara onPurchaseRegistered y editar la merma onIngredientUpdated", async () => {
    const events: IngredientEvents = {
      onPurchaseRegistered: vi.fn(),
      onIngredientUpdated: vi.fn(),
    };
    const { app, tokenFor, seeded } = await buildTestApp({}, { ingredientEvents: events });
    const auth = { Authorization: `Bearer ${await tokenFor(seeded.admin)}` };
    const created = await crearIngrediente(app, auth);
    const id = created.body.id as string;

    // Un cambio de nombre no afecta costos ni umbrales: no dispara el evento.
    await request(app)
      .patch(`/api/v1/ingredients/${id}`)
      .set(auth)
      .send({ name: "Otro" })
      .expect(200);
    expect(events.onIngredientUpdated).not.toHaveBeenCalled();

    const compra = await request(app)
      .post(`/api/v1/ingredients/${id}/purchases`)
      .set(auth)
      .send({ purchasedAt: "2026-12-08", quantity: "1", unit: "KG", totalPrice: "10.00" })
      .expect(201);
    expect(events.onPurchaseRegistered).toHaveBeenCalledTimes(1);
    expect(events.onPurchaseRegistered).toHaveBeenCalledWith({
      ingredientId: id,
      purchaseId: compra.body.purchase.id,
    });

    await request(app)
      .patch(`/api/v1/ingredients/${id}`)
      .set(auth)
      .send({ wastePct: "8" })
      .expect(200);
    expect(events.onIngredientUpdated).toHaveBeenCalledTimes(1);
    expect(events.onIngredientUpdated).toHaveBeenCalledWith({
      ingredientId: id,
      changes: ["waste"],
    });

    // El stock mínimo también puede activar una alerta de stock (BR-23).
    await request(app)
      .patch(`/api/v1/ingredients/${id}`)
      .set(auth)
      .send({ minStock: "5" })
      .expect(200);
    expect(events.onIngredientUpdated).toHaveBeenCalledTimes(2);
    expect(events.onIngredientUpdated).toHaveBeenLastCalledWith({
      ingredientId: id,
      changes: ["minStock"],
    });
  });

  it("refs #7: un suscriptor que lanza no convierte la compra confirmada en 500", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const roto: IngredientEvents = {
      onPurchaseRegistered: () => {
        throw new Error("falla del suscriptor");
      },
      onIngredientUpdated: async () => {
        throw new Error("falla del suscriptor");
      },
    };
    const { app, tokenFor, seeded } = await buildTestApp({}, { ingredientEvents: roto });
    const auth = { Authorization: `Bearer ${await tokenFor(seeded.admin)}` };
    const created = await crearIngrediente(app, auth);
    const id = created.body.id as string;

    const compra = await request(app)
      .post(`/api/v1/ingredients/${id}/purchases`)
      .set(auth)
      .send({ purchasedAt: "2026-12-08", quantity: "1", unit: "KG", totalPrice: "10.00" })
      .expect(201);
    expect(compra.body.affectedDishes).toEqual([]);
    expect(compra.body.alertsTriggered).toEqual([]);

    const editado = await request(app)
      .patch(`/api/v1/ingredients/${id}`)
      .set(auth)
      .send({ wastePct: "8" })
      .expect(200);
    expect(editado.body.affectedDishes).toEqual([]);
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("INVENTARIO también registra compras y crea ingredientes (BR-42)", async () => {
    const { app, tokenFor, seeded } = await buildTestApp();
    const auth = { Authorization: `Bearer ${await tokenFor(seeded.inventario)}` };

    const created = await crearIngrediente(app, auth, { name: "Yuca" });
    expect(created.status).toBe(201);
    await request(app)
      .post(`/api/v1/ingredients/${created.body.id}/purchases`)
      .set(auth)
      .send({ purchasedAt: "2026-12-08", quantity: "1", unit: "KG", totalPrice: "10.00" })
      .expect(201);
  });
});
