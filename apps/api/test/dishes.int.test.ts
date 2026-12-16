import request from "supertest";
import { describe, expect, it } from "vitest";
import {
  type Auth,
  crearIngredienteConPrecio,
  crearPlato,
  crearPlatoActivo,
  ponerReceta,
} from "./helpers/dishes";
import { buildTestApp } from "./helpers/memory";

/**
 * IT-S1-01: platos, receta y costo derivado (docs/TESTS.md), sobre
 * repositorios en memoria. AC-S1-05 a AC-S1-07, AC-S1-10 y AC-AUTH-04.
 */

async function contexto() {
  const ctx = await buildTestApp();
  const admin: Auth = { Authorization: `Bearer ${await ctx.tokenFor(ctx.seeded.admin)}` };
  const inventario: Auth = { Authorization: `Bearer ${await ctx.tokenFor(ctx.seeded.inventario)}` };
  const rrhh: Auth = { Authorization: `Bearer ${await ctx.tokenFor(ctx.seeded.rrhh)}` };
  return { ...ctx, admin, inventario, rrhh };
}

/** Carne: $47.50 por 5 kg = $0.0095/g, merma 10 %. Cebolla: $1.20 por kg, merma 12 %. */
async function ingredientesBase(app: Parameters<typeof crearIngredienteConPrecio>[0], auth: Auth) {
  const carne = await crearIngredienteConPrecio(app, auth, "Carne de res", { wastePct: "10" });
  const cebolla = await crearIngredienteConPrecio(app, auth, "Cebolla", {
    wastePct: "12",
    purchase: { quantity: "1", unit: "KG", totalPrice: "1.20" },
  });
  return { carne, cebolla };
}

describe("IT-S1-01: costo del plato y desglose (AC-S1-05, AC-S1-06)", () => {
  it("BR-13 carne 250 g a $0.0095/g con 10 % de merma cuesta $2.64", async () => {
    const { app, admin } = await contexto();
    const { carne } = await ingredientesBase(app, admin);
    const id = await crearPlato(app, admin, "Bistec", "7.50");
    const res = await ponerReceta(app, admin, id, [
      { ingredientId: carne, quantity: "250" },
    ]).expect(200);

    expect(res.body).toMatchObject({
      costStatus: "COMPLETO",
      cost: "2.64",
      missing: [],
      salePrice: "7.50",
      grossProfit: "4.86",
      margin: "64.8",
      minMargin: "30.0",
      suggestedPrice: "3.77",
      belowMinMargin: false,
    });
    expect(res.body.lines).toEqual([
      {
        ingredientId: carne,
        name: "Carne de res",
        netQuantity: "250.000",
        baseUnit: "G",
        unitCost: "0.0095",
        wastePct: "10.00",
        wasteOrigin: "PERSONALIZADA",
        effectiveUnitCost: "0.0106",
        lineCost: "2.64",
      },
    ]);
  });

  it("BR-13 suma las líneas sin redondear antes (decimal exacto)", async () => {
    const { app, admin } = await contexto();
    const { carne, cebolla } = await ingredientesBase(app, admin);
    const id = await crearPlato(app, admin, "Ropa vieja", "7.50");
    await ponerReceta(app, admin, id, [
      { ingredientId: carne, quantity: "250" },
      { ingredientId: cebolla, quantity: "60" },
    ]).expect(200);

    // 250 × 0.0095/0.90 + 60 × 0.0012/0.88 = 2.638888… + 0.081818… = 2.720707… → 2.72
    const detail = await request(app).get(`/api/v1/dishes/${id}`).set(admin).expect(200);
    expect(detail.body.cost).toBe("2.72");
    expect(detail.body.lines.map((line: { name: string }) => line.name)).toEqual([
      "Carne de res",
      "Cebolla",
    ]);
    expect(detail.body.lines[1]).toMatchObject({
      unitCost: "0.0012",
      wasteOrigin: "PERSONALIZADA",
      lineCost: "0.08",
    });
  });

  it("BR-17 el margen admite negativos y marca belowMinMargin", async () => {
    const { app, admin } = await contexto();
    const { carne } = await ingredientesBase(app, admin);
    // Precio $2.00 con costo $2.64: pierde $0.64 → margen negativo.
    const id = await crearPlato(app, admin, "Bistec en oferta", "2.00");
    const res = await ponerReceta(app, admin, id, [
      { ingredientId: carne, quantity: "250" },
    ]).expect(200);
    expect(res.body).toMatchObject({
      cost: "2.64",
      grossProfit: "-0.64",
      margin: "-31.9",
      belowMinMargin: true,
    });
  });

  it("BR-19 el precio sugerido cubre el margen mínimo de la configuración", async () => {
    const { app, admin } = await contexto();
    const { carne } = await ingredientesBase(app, admin);
    const id = await crearPlato(app, admin, "Bistec", "7.50");
    await ponerReceta(app, admin, id, [{ ingredientId: carne, quantity: "250" }]).expect(200);

    // Con margen mínimo 50 % el sugerido es costo ÷ 0.5.
    await request(app).put("/api/v1/settings").set(admin).send({ minMarginPct: "50" }).expect(200);
    const detail = await request(app).get(`/api/v1/dishes/${id}`).set(admin).expect(200);
    expect(detail.body).toMatchObject({ minMargin: "50.0", suggestedPrice: "5.28" });
  });
});

describe("IT-S1-01: costo incompleto (AC-S1-07, BR-08)", () => {
  it("BR-08 un ingrediente sin precio deja INCOMPLETO, cost null y lo lista en missing", async () => {
    const { app, admin } = await contexto();
    const { carne } = await ingredientesBase(app, admin);
    const sinPrecio = await crearIngredienteConPrecio(app, admin, "Cilantro", { purchase: null });
    const id = await crearPlato(app, admin, "Bistec con cilantro");
    const res = await ponerReceta(app, admin, id, [
      { ingredientId: carne, quantity: "250" },
      { ingredientId: sinPrecio, quantity: "10" },
    ]).expect(200);

    expect(res.body).toMatchObject({
      costStatus: "INCOMPLETO",
      cost: null,
      grossProfit: null,
      margin: null,
      suggestedPrice: null,
      belowMinMargin: false,
      missing: [{ ingredientId: sinPrecio, name: "Cilantro" }],
    });
    // La línea con precio sí muestra su costo; la que no, null (nunca $0).
    const cilantro = res.body.lines.find((line: { name: string }) => line.name === "Cilantro");
    expect(cilantro).toMatchObject({ unitCost: null, effectiveUnitCost: null, lineCost: null });
  });

  it("BR-12 un plato sin receta queda INCOMPLETO y no se puede activar", async () => {
    const { app, admin } = await contexto();
    const id = await crearPlato(app, admin, "Plato vacío");
    const detail = await request(app).get(`/api/v1/dishes/${id}`).set(admin).expect(200);
    expect(detail.body).toMatchObject({
      active: false,
      costStatus: "INCOMPLETO",
      cost: null,
      lines: [],
    });

    const res = await request(app)
      .patch(`/api/v1/dishes/${id}`)
      .set(admin)
      .send({ active: true })
      .expect(422);
    expect(res.body.error).toMatchObject({ code: "BUSINESS_RULE" });
    expect(res.body.error.details[0].rule).toBe("BR-12");
  });
});

describe("IT-S1-01: receta (PUT /dishes/:id/recipe)", () => {
  it("BR-12 reemplaza la receta completa", async () => {
    const { app, admin } = await contexto();
    const { carne, cebolla } = await ingredientesBase(app, admin);
    const id = await crearPlato(app, admin, "Bistec");
    await ponerReceta(app, admin, id, [{ ingredientId: carne, quantity: "250" }]).expect(200);
    const res = await ponerReceta(app, admin, id, [
      { ingredientId: cebolla, quantity: "100" },
    ]).expect(200);

    expect(res.body.lines).toHaveLength(1);
    expect(res.body.lines[0]).toMatchObject({ name: "Cebolla", netQuantity: "100.000" });
  });

  it("rechaza una receta inválida y deja la anterior intacta", async () => {
    const { app, admin, dishes } = await contexto();
    const { carne, cebolla } = await ingredientesBase(app, admin);
    const id = await crearPlato(app, admin, "Bistec");
    await ponerReceta(app, admin, id, [{ ingredientId: carne, quantity: "250" }]).expect(200);
    const escrituras = dishes.recipeWrites();

    // Cantidad 0, ingrediente repetido, lista vacía e ingrediente inexistente: 400.
    const cero = await ponerReceta(app, admin, id, [{ ingredientId: cebolla, quantity: "0" }]);
    expect(cero.status).toBe(400);
    expect(cero.body.error.details[0].path).toBe("lines.0.quantity");

    const repetido = await ponerReceta(app, admin, id, [
      { ingredientId: cebolla, quantity: "10" },
      { ingredientId: cebolla, quantity: "20" },
    ]);
    expect(repetido.status).toBe(400);
    expect(repetido.body.error.details[0].path).toBe("lines.1.ingredientId");

    await ponerReceta(app, admin, id, []).expect(400);

    const inexistente = await ponerReceta(app, admin, id, [
      { ingredientId: cebolla, quantity: "10" },
      { ingredientId: "11111111-1111-4111-8111-111111111111", quantity: "5" },
    ]);
    expect(inexistente.status).toBe(400);
    expect(inexistente.body.error.details[0].path).toBe("lines.1.ingredientId");

    // BR-03: la unidad de la línea debe ser la base del ingrediente (g, no ml).
    const unidad = await request(app)
      .put(`/api/v1/dishes/${id}/recipe`)
      .set(admin)
      .send({ lines: [{ ingredientId: cebolla, quantity: "10", unit: "ML" }] });
    expect(unidad.status).toBe(400);

    // Nada se escribió: la receta anterior sigue ahí.
    expect(dishes.recipeWrites()).toBe(escrituras);
    const detail = await request(app).get(`/api/v1/dishes/${id}`).set(admin).expect(200);
    expect(detail.body.lines).toHaveLength(1);
    expect(detail.body.lines[0]).toMatchObject({ name: "Carne de res", netQuantity: "250.000" });
  });

  it("BR-45 un ingrediente desactivado no entra en la receta (409)", async () => {
    const { app, admin } = await contexto();
    const { carne, cebolla } = await ingredientesBase(app, admin);
    await request(app)
      .patch(`/api/v1/ingredients/${cebolla}`)
      .set(admin)
      .send({ active: false })
      .expect(200);
    const id = await crearPlato(app, admin, "Bistec");

    const res = await ponerReceta(app, admin, id, [
      { ingredientId: carne, quantity: "250" },
      { ingredientId: cebolla, quantity: "60" },
    ]).expect(409);
    expect(res.body.error.code).toBe("CONFLICT");
    expect(res.body.error.details[0].path).toBe("lines.1.ingredientId");
  });

  it("404 en un plato inexistente y 400 en un id mal formado", async () => {
    const { app, admin } = await contexto();
    const { carne } = await ingredientesBase(app, admin);
    await ponerReceta(app, admin, "11111111-1111-4111-8111-111111111111", [
      { ingredientId: carne, quantity: "1" },
    ]).expect(404);
    await request(app)
      .get("/api/v1/dishes/11111111-1111-4111-8111-111111111111")
      .set(admin)
      .expect(404);
    await request(app).get("/api/v1/dishes/no-es-uuid").set(admin).expect(400);
  });
});

describe("IT-S1-01: crear y editar platos (BR-16, BR-45)", () => {
  it("BR-16 el precio debe ser mayor que 0 al crear y al editar", async () => {
    const { app, admin } = await contexto();
    for (const salePrice of ["0", "0.00", "-1", "abc"]) {
      const res = await request(app)
        .post("/api/v1/dishes")
        .set(admin)
        .send({ name: `Plato ${salePrice}`, category: "Fuertes", salePrice })
        .expect(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
    }
    const id = await crearPlato(app, admin, "Bistec");
    const res = await request(app)
      .patch(`/api/v1/dishes/${id}`)
      .set(admin)
      .send({ salePrice: "0" })
      .expect(400);
    expect(res.body.error.details[0].path).toBe("salePrice");
  });

  it("crea inactivo, edita nombre y precio y responde 409 si el nombre se repite", async () => {
    const { app, admin } = await contexto();
    const id = await crearPlato(app, admin, "Bistec", "7.5");
    const detail = await request(app).get(`/api/v1/dishes/${id}`).set(admin).expect(200);
    expect(detail.body).toMatchObject({ name: "Bistec", salePrice: "7.50", active: false });

    const edited = await request(app)
      .patch(`/api/v1/dishes/${id}`)
      .set(admin)
      .send({ name: "Bistec encebollado", salePrice: "9.25" })
      .expect(200);
    expect(edited.body).toMatchObject({ name: "Bistec encebollado", salePrice: "9.25" });

    await request(app)
      .post("/api/v1/dishes")
      .set(admin)
      .send({ name: "Bistec encebollado", category: "Fuertes", salePrice: "5" })
      .expect(409);
    const otro = await crearPlato(app, admin, "Otro");
    await request(app)
      .patch(`/api/v1/dishes/${otro}`)
      .set(admin)
      .send({ name: "Bistec encebollado" })
      .expect(409);
  });

  it("BR-45 desactiva el plato sin borrarlo y un cuerpo vacío responde 400", async () => {
    const { app, admin } = await contexto();
    const { carne } = await ingredientesBase(app, admin);
    const id = await crearPlatoActivo(app, admin, "Bistec", [
      { ingredientId: carne, quantity: "250" },
    ]);
    const off = await request(app)
      .patch(`/api/v1/dishes/${id}`)
      .set(admin)
      .send({ active: false })
      .expect(200);
    expect(off.body.active).toBe(false);
    await request(app).patch(`/api/v1/dishes/${id}`).set(admin).send({}).expect(400);
    await request(app).get(`/api/v1/dishes/${id}`).set(admin).expect(200);
  });
});

describe("IT-S1-01: lista de platos (AC-S1-10)", () => {
  async function tresPlatos() {
    const ctx = await contexto();
    const { carne } = await ingredientesBase(ctx.app, ctx.admin);
    const lines = [{ ingredientId: carne, quantity: "250" }]; // costo 2.64
    // Márgenes: Bistec 64.8 %, Churrasco 47.1 % (por debajo del mínimo 50 %), Chuleta -31.9 %.
    const bistec = await crearPlatoActivo(ctx.app, ctx.admin, "Bistec", lines, "7.50");
    const churrasco = await crearPlatoActivo(ctx.app, ctx.admin, "Churrasco", lines, "5.00");
    const chuleta = await crearPlatoActivo(ctx.app, ctx.admin, "Chuleta", lines, "2.00");
    const sinReceta = await crearPlato(ctx.app, ctx.admin, "Antojo", "3.00");
    await request(ctx.app)
      .put("/api/v1/settings")
      .set(ctx.admin)
      .send({ minMarginPct: "50" })
      .expect(200);
    return { ...ctx, bistec, churrasco, chuleta, sinReceta };
  }

  it("ordena por margen (los incompletos al final) y marca los que están bajo el mínimo", async () => {
    const { app, admin } = await tresPlatos();
    const desc = await request(app).get("/api/v1/dishes?sort=margin:desc").set(admin).expect(200);
    expect(desc.body.data.map((dish: { name: string }) => dish.name)).toEqual([
      "Bistec",
      "Churrasco",
      "Chuleta",
      "Antojo",
    ]);
    expect(desc.body.data.map((dish: { belowMinMargin: boolean }) => dish.belowMinMargin)).toEqual([
      false,
      true,
      true,
      false,
    ]);

    const asc = await request(app).get("/api/v1/dishes?sort=margin:asc").set(admin).expect(200);
    expect(asc.body.data.map((dish: { name: string }) => dish.name)).toEqual([
      "Chuleta",
      "Churrasco",
      "Bistec",
      "Antojo",
    ]);
    expect(desc.body.data[0]).toMatchObject({ margin: "64.8", costStatus: "COMPLETO" });
    // La lista no trae el desglose (solo el detalle).
    expect(desc.body.data[0]).not.toHaveProperty("lines");
  });

  it("pagina, filtra por estado y busca por nombre", async () => {
    const { app, admin } = await tresPlatos();
    const page = await request(app).get("/api/v1/dishes?pageSize=2&page=2").set(admin).expect(200);
    expect(page.body).toMatchObject({ page: 2, pageSize: 2, total: 4 });
    expect(page.body.data.map((dish: { name: string }) => dish.name)).toEqual([
      "Chuleta",
      "Churrasco",
    ]);

    const inactivos = await request(app).get("/api/v1/dishes?active=false").set(admin).expect(200);
    expect(inactivos.body.data.map((dish: { name: string }) => dish.name)).toEqual(["Antojo"]);

    const busca = await request(app).get("/api/v1/dishes?q=chu").set(admin).expect(200);
    expect(busca.body.total).toBe(2);
    await request(app).get("/api/v1/dishes?sort=cost:asc").set(admin).expect(400);
  });
});

describe("AC-AUTH-04 y BR-42: permisos de platos", () => {
  it("INVENTARIO ve el costo pero no precio, margen, ganancia ni precio sugerido", async () => {
    const { app, admin, inventario } = await contexto();
    const { carne } = await ingredientesBase(app, admin);
    const id = await crearPlatoActivo(app, admin, "Bistec", [
      { ingredientId: carne, quantity: "250" },
    ]);
    const prohibidos = [
      "salePrice",
      "margin",
      "grossProfit",
      "suggestedPrice",
      "minMargin",
      "belowMinMargin",
    ];

    const detail = await request(app).get(`/api/v1/dishes/${id}`).set(inventario).expect(200);
    expect(detail.body).toMatchObject({ cost: "2.64", costStatus: "COMPLETO" });
    for (const field of prohibidos) expect(detail.body).not.toHaveProperty(field);
    expect(detail.body.lines).toHaveLength(1);

    const list = await request(app).get("/api/v1/dishes").set(inventario).expect(200);
    expect(list.body.data[0].cost).toBe("2.64");
    for (const field of prohibidos) expect(list.body.data[0]).not.toHaveProperty(field);

    // Ordenar por margen delataría el margen: INVENTARIO recibe el orden por nombre.
    const porMargen = await request(app)
      .get("/api/v1/dishes?sort=margin:desc")
      .set(inventario)
      .expect(200);
    expect(porMargen.body.data[0]).not.toHaveProperty("margin");

    // INVENTARIO edita la receta y la respuesta tampoco filtra el precio.
    const receta = await ponerReceta(app, inventario, id, [
      { ingredientId: carne, quantity: "100" },
    ]).expect(200);
    for (const field of prohibidos) expect(receta.body).not.toHaveProperty(field);
  });

  it("BR-42 ordenar por margen no filtra el margen a INVENTARIO (3 platos con orden distinto al de nombre)", async () => {
    const { app, admin, inventario } = await contexto();
    const { carne } = await ingredientesBase(app, admin);
    const lines = [{ ingredientId: carne, quantity: "250" }]; // costo 2.64
    // Por nombre: Alfa, Beta, Gama. Por margen (desc): Gama 64.8 %, Alfa 47.1 %, Beta -31.9 %.
    await crearPlatoActivo(app, admin, "Alfa", lines, "5.00");
    await crearPlatoActivo(app, admin, "Beta", lines, "2.00");
    await crearPlatoActivo(app, admin, "Gama", lines, "7.50");
    const nombres = (res: { body: { data: { name: string }[] } }) =>
      res.body.data.map((dish) => dish.name);

    // ADMIN: el orden por margen sí difiere del orden por nombre.
    const adminDesc = await request(app)
      .get("/api/v1/dishes?sort=margin:desc")
      .set(admin)
      .expect(200);
    const adminAsc = await request(app)
      .get("/api/v1/dishes?sort=margin:asc")
      .set(admin)
      .expect(200);
    expect(nombres(adminDesc)).toEqual(["Gama", "Alfa", "Beta"]);
    expect(nombres(adminAsc)).toEqual(["Beta", "Alfa", "Gama"]);

    // INVENTARIO: ambos sentidos devuelven el orden de name:asc.
    const porNombre = await request(app)
      .get("/api/v1/dishes?sort=name:asc")
      .set(inventario)
      .expect(200);
    expect(nombres(porNombre)).toEqual(["Alfa", "Beta", "Gama"]);
    for (const sort of ["margin:desc", "margin:asc"]) {
      const res = await request(app).get(`/api/v1/dishes?sort=${sort}`).set(inventario).expect(200);
      expect(nombres(res)).toEqual(["Alfa", "Beta", "Gama"]);
    }
  });

  it("INVENTARIO no crea ni edita platos (sale_pricing) y RRHH no entra a nada", async () => {
    const { app, admin, inventario, rrhh } = await contexto();
    const id = await crearPlato(app, admin, "Bistec");

    await request(app)
      .post("/api/v1/dishes")
      .set(inventario)
      .send({ name: "X", category: "Y", salePrice: "5" })
      .expect(403);
    await request(app)
      .patch(`/api/v1/dishes/${id}`)
      .set(inventario)
      .send({ active: false })
      .expect(403);

    await request(app).get("/api/v1/dishes").set(rrhh).expect(403);
    await request(app).get(`/api/v1/dishes/${id}`).set(rrhh).expect(403);
    await ponerReceta(app, rrhh, id, []).expect(403);
    await request(app).get("/api/v1/dishes").expect(401);
  });
});

describe("O1: tiempo de respuesta del detalle", () => {
  it("GET /dishes/:id con una receta de 15 ingredientes responde en menos de 300 ms", async () => {
    const { app, admin } = await contexto();
    const lines: { ingredientId: string; quantity: string }[] = [];
    for (let i = 0; i < 15; i++) {
      const ingredientId = await crearIngredienteConPrecio(app, admin, `Ingrediente ${i}`, {
        wastePct: "5",
      });
      lines.push({ ingredientId, quantity: "40" });
    }
    const id = await crearPlatoActivo(app, admin, "Plato grande", lines);

    const start = performance.now();
    const res = await request(app).get(`/api/v1/dishes/${id}`).set(admin).expect(200);
    const elapsed = performance.now() - start;

    expect(res.body.lines).toHaveLength(15);
    expect(elapsed).toBeLessThan(300);
  });
});
