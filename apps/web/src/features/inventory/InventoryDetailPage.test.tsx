import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiError, authState, mockApi } from "../../test/api-mock";
import { carne, page } from "../../test/fixtures";
import { renderRoute } from "../../test/render";
import { InventoryDetailPage } from "./InventoryDetailPage";
import { movement } from "./test-fixtures";

vi.mock("../../lib/auth", () => ({ useAuth: vi.fn() }));
const { useAuth } = await import("../../lib/auth");

beforeEach(() => {
  vi.mocked(useAuth).mockReturnValue(authState("INVENTARIO"));
});

const ingredientPath = `/ingredients/${carne.id}`;
const movementsPath = `/inventory/${carne.id}/movements`;

const kardex = [
  movement({
    id: "m3",
    type: "SALIDA_MERMA",
    quantityBase: "-150.000",
    balanceAfter: "4850.000",
    reason: "Se cayó al piso",
    purchaseId: null,
    occurredAt: "2026-12-09T15:00:00.000Z",
  }),
  movement({ id: "m1" }),
];

function renderPage() {
  return renderRoute(<InventoryDetailPage />, "/inventory/:ingredientId", `/inventory/${carne.id}`);
}

describe("WT-INV-03: detalle de inventario y kardex", () => {
  it("BR-20: muestra stock, mínimo y el kardex con el saldo tras cada movimiento", async () => {
    mockApi({
      [`GET ${ingredientPath}`]: { body: carne },
      [`GET ${movementsPath}`]: { body: page(kardex) },
    });
    renderPage();

    expect(
      await screen.findByRole("heading", { name: "Carne de res", level: 1 }),
    ).toBeInTheDocument();
    expect(screen.getByText("Suficiente")).toBeInTheDocument();

    const table = await screen.findByRole("table");
    const rows = within(table).getAllByRole("row").slice(1);
    // Más reciente primero.
    expect(within(rows[0] as HTMLElement).getByText("Merma")).toBeInTheDocument();
    expect(within(rows[0] as HTMLElement).getByText("Se cayó al piso")).toBeInTheDocument();
    expect(within(rows[0] as HTMLElement).getByText("-150 g")).toBeInTheDocument();
    expect(within(rows[0] as HTMLElement).getByText("4,850 g")).toBeInTheDocument();
    expect(within(rows[1] as HTMLElement).getByText("Compra")).toBeInTheDocument();
    expect(within(rows[1] as HTMLElement).getByText("+5,000 g")).toBeInTheDocument();
  });

  it("resalta el ingrediente sin existencias y con stock bajo", async () => {
    mockApi({
      [`GET ${ingredientPath}`]: {
        body: { ...carne, stock: "0.000", belowMinStock: true },
      },
      [`GET ${movementsPath}`]: { body: page([]) },
    });
    renderPage();
    expect(await screen.findByText("Sin stock")).toBeInTheDocument();
    expect(await screen.findByText(/Aún no hay movimientos/)).toBeInTheDocument();
  });

  it("AC-S2-02: un ajuste sin motivo se frena antes de enviar", async () => {
    const user = userEvent.setup();
    const api = mockApi({
      [`GET ${ingredientPath}`]: { body: carne },
      [`GET ${movementsPath}`]: { body: page(kardex) },
    });
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Registrar ajuste" }));
    const form = await screen.findByRole("form", { name: "Registrar movimiento" });
    await user.type(within(form).getByRole("textbox", { name: "Cantidad" }), "350");
    await user.click(within(form).getByRole("button", { name: "Registrar ajuste" }));

    expect(
      within(form).getByText("Cuenta qué pasó: un ajuste siempre lleva su motivo."),
    ).toBeInTheDocument();
    expect(api.calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("BR-20: un ajuste que falta se envía con signo negativo y actualiza el kardex", async () => {
    const user = userEvent.setup();
    let after = false;
    const api = mockApi({
      [`GET ${ingredientPath}`]: () => ({
        body: after ? { ...carne, stock: "4650.000" } : carne,
      }),
      [`GET ${movementsPath}`]: () => ({
        body: page(
          after
            ? [
                movement({
                  id: "m4",
                  type: "AJUSTE",
                  quantityBase: "-350.000",
                  balanceAfter: "4650.000",
                  reason: "Conteo físico del lunes",
                  purchaseId: null,
                }),
                ...kardex,
              ]
            : kardex,
        ),
      }),
      "POST /inventory/movements": () => {
        after = true;
        return {
          status: 201,
          body: {
            movement: movement({
              id: "m4",
              type: "AJUSTE",
              quantityBase: "-350.000",
              balanceAfter: "4650.000",
            }),
            item: { ingredientId: carne.id, stock: "4650.000", status: "OK" },
            alertsTriggered: [],
          },
        };
      },
    });
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Registrar ajuste" }));
    const form = await screen.findByRole("form", { name: "Registrar movimiento" });
    await user.type(within(form).getByRole("textbox", { name: "Cantidad" }), "350");
    await user.type(
      within(form).getByRole("textbox", { name: "Motivo" }),
      "Conteo físico del lunes",
    );
    // Vista previa: 5,000 g − 350 g.
    expect(within(form).getByText("4,650 g")).toBeInTheDocument();
    await user.click(within(form).getByRole("button", { name: "Registrar ajuste" }));

    expect(
      await screen.findByText("Conteo físico del lunes", { selector: "span" }),
    ).toBeInTheDocument();
    expect(api.calls.find((c) => c.method === "POST")?.body).toEqual({
      ingredientId: carne.id,
      type: "AJUSTE",
      quantity: "-350",
      unit: "G",
      reason: "Conteo físico del lunes",
    });
    await waitFor(() =>
      expect(screen.queryByRole("form", { name: "Registrar movimiento" })).not.toBeInTheDocument(),
    );
  });

  it("registra una merma con unidad de compra y motivo opcional", async () => {
    const user = userEvent.setup();
    const api = mockApi({
      [`GET ${ingredientPath}`]: { body: carne },
      [`GET ${movementsPath}`]: { body: page(kardex) },
      "POST /inventory/movements": {
        status: 201,
        body: {
          movement: movement({ type: "SALIDA_MERMA", quantityBase: "-500.000" }),
          item: { ingredientId: carne.id, stock: "4500.000", status: "OK" },
          alertsTriggered: [],
        },
      },
    });
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Registrar merma" }));
    const form = await screen.findByRole("form", { name: "Registrar movimiento" });
    await user.type(within(form).getByRole("textbox", { name: "Cantidad" }), "0.5");
    await user.selectOptions(within(form).getByRole("combobox", { name: "Unidad" }), "KG");
    await user.click(within(form).getByRole("button", { name: "Registrar merma" }));

    await waitFor(() => expect(api.calls.some((c) => c.method === "POST")).toBe(true));
    expect(api.calls.find((c) => c.method === "POST")?.body).toEqual({
      ingredientId: carne.id,
      type: "SALIDA_MERMA",
      quantity: "0.5",
      unit: "KG",
    });
  });

  it("BR-21b: avisa antes de enviar si no alcanza y explica el 422 sin jerga", async () => {
    const user = userEvent.setup();
    mockApi({
      [`GET ${ingredientPath}`]: { body: carne },
      [`GET ${movementsPath}`]: { body: page(kardex) },
      "POST /inventory/movements": apiError(
        422,
        "BUSINESS_RULE",
        "El stock no alcanza: el movimiento dejaría el inventario por debajo de 0 (BR-21b).",
        [
          {
            rule: "BR-21b",
            ingredient: "Carne de res",
            required: "6000.000",
            available: "5000.000",
            unit: "G",
          },
        ],
      ),
    });
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Registrar merma" }));
    const form = await screen.findByRole("form", { name: "Registrar movimiento" });
    await user.type(within(form).getByRole("textbox", { name: "Cantidad" }), "6000");
    expect(within(form).getByText("No alcanza: faltarían 1,000 g")).toBeInTheDocument();

    await user.click(within(form).getByRole("button", { name: "Registrar merma" }));
    const notice = await within(form).findByRole("alert");
    expect(notice).toHaveTextContent("No alcanza el stock: no se guardó nada");
    expect(notice).toHaveTextContent("Hay 5,000 g de Carne de res");
    expect(notice).toHaveTextContent("sacaría 6,000 g");
    expect(notice).not.toHaveTextContent("BR-21b");
    // El formulario sigue abierto para corregir la cantidad.
    expect(within(form).getByRole("textbox", { name: "Cantidad" })).toHaveValue("6000");
  });

  it("BR-45: el 409 por ingrediente desactivado se explica y ofrece reactivar", async () => {
    const user = userEvent.setup();
    const api = mockApi({
      [`GET ${ingredientPath}`]: { body: carne },
      [`GET ${movementsPath}`]: { body: page(kardex) },
      "POST /inventory/movements": apiError(409, "CONFLICT", "El ingrediente está desactivado."),
      [`PATCH ${ingredientPath}`]: { body: { ...carne, active: true } },
    });
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Registrar merma" }));
    const form = await screen.findByRole("form", { name: "Registrar movimiento" });
    await user.type(within(form).getByRole("textbox", { name: "Cantidad" }), "10");
    await user.click(within(form).getByRole("button", { name: "Registrar merma" }));

    expect(await within(form).findByText("Este ingrediente está desactivado")).toBeInTheDocument();
    await user.click(within(form).getByRole("button", { name: "Reactivar" }));
    await waitFor(() =>
      expect(api.calls.find((c) => c.method === "PATCH")?.body).toEqual({ active: true }),
    );
  });

  it("un ingrediente desactivado no ofrece registrar movimientos", async () => {
    mockApi({
      [`GET ${ingredientPath}`]: { body: { ...carne, active: false } },
      [`GET ${movementsPath}`]: { body: page(kardex) },
    });
    renderPage();
    expect(await screen.findByText("Este ingrediente está desactivado")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Registrar merma" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reactivar" })).toBeInTheDocument();
  });

  it("404: dice que el ingrediente ya no existe", async () => {
    mockApi({ [`GET ${ingredientPath}`]: apiError(404, "NOT_FOUND", "No existe el ingrediente.") });
    renderPage();
    expect(await screen.findByText("No pudimos abrir este ingrediente")).toBeInTheDocument();
  });

  it("el campo Cantidad recibe el foco al abrir el diálogo (refs #11)", async () => {
    const user = userEvent.setup();
    mockApi({
      [`GET ${ingredientPath}`]: { body: carne },
      [`GET ${movementsPath}`]: { body: page(kardex) },
    });
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Registrar merma" }));
    const form = await screen.findByRole("form", { name: "Registrar movimiento" });
    await waitFor(() =>
      expect(within(form).getByRole("textbox", { name: "Cantidad" })).toHaveFocus(),
    );
  });

  it("si falla la recarga del stock tras guardar lo avisa (refs #11)", async () => {
    const user = userEvent.setup();
    let saved = false;
    mockApi({
      [`GET ${ingredientPath}`]: () =>
        saved ? apiError(500, "INTERNAL", "Error inesperado.") : { body: carne },
      [`GET ${movementsPath}`]: { body: page(kardex) },
      "POST /inventory/movements": () => {
        saved = true;
        return {
          status: 201,
          body: {
            movement: movement({ type: "SALIDA_MERMA", quantityBase: "-10.000" }),
            item: { ingredientId: carne.id, stock: "4990.000", status: "OK" },
            alertsTriggered: [],
          },
        };
      },
    });
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Registrar merma" }));
    const form = await screen.findByRole("form", { name: "Registrar movimiento" });
    await user.type(within(form).getByRole("textbox", { name: "Cantidad" }), "10");
    await user.click(within(form).getByRole("button", { name: "Registrar merma" }));

    expect(await screen.findByText("No se pudo actualizar el stock")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Carne de res", level: 1 })).toBeInTheDocument();
  });

  it("'Ver movimientos anteriores' avisa si falla y no repite filas (refs #11)", async () => {
    const user = userEvent.setup();
    const first = Array.from({ length: 10 }, (_, n) =>
      movement({ id: `a${n}`, reason: `Motivo ${n}` }),
    );
    let failing = true;
    mockApi({
      [`GET ${ingredientPath}`]: { body: carne },
      [`GET ${movementsPath}`]: (call) =>
        call.query.get("page") === "2"
          ? failing
            ? apiError(500, "INTERNAL", "Error inesperado.")
            : {
                body: {
                  data: [
                    movement({ id: "a9", reason: "Motivo 9" }),
                    movement({ id: "b1", reason: "Más viejo" }),
                  ],
                  page: 2,
                  pageSize: 10,
                  total: 11,
                },
              }
          : { body: { data: first, page: 1, pageSize: 10, total: 11 } },
    });
    renderPage();
    await user.click(await screen.findByRole("button", { name: /Ver movimientos anteriores/ }));
    expect(await screen.findByText("No se pudo actualizar los movimientos")).toBeInTheDocument();
    expect(screen.getByText("Motivo 0")).toBeInTheDocument();

    failing = false;
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Más viejo")).toBeInTheDocument();
    // a9 ya estaba en la primera página: no se duplica.
    expect(screen.getAllByText("Motivo 9")).toHaveLength(1);
  });
});
