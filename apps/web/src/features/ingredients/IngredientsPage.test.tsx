import { WASTE_REFERENCES } from "@costeo/shared";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiError, authState, mockApi } from "../../test/api-mock";
import { carne, cebolla, culantro, ingredient, page } from "../../test/fixtures";
import { renderRoute } from "../../test/render";
import { IngredientsPage } from "./IngredientsPage";

vi.mock("../../lib/auth", () => ({ useAuth: vi.fn() }));
const { useAuth } = await import("../../lib/auth");

beforeEach(() => {
  vi.mocked(useAuth).mockReturnValue(authState("INVENTARIO"));
});

function renderPage() {
  return renderRoute(<IngredientsPage />, "/ingredients", "/ingredients");
}

describe("IngredientsPage", () => {
  it("lista con costo vigente (4 decimales), merma con origen y banderas", async () => {
    mockApi({ "GET /ingredients": { body: page([carne, cebolla, culantro]) } });
    renderPage();

    expect(await screen.findByRole("link", { name: "Carne de res" })).toBeInTheDocument();
    expect(
      screen.getByText("3 ingredientes · 1 sin precio · 1 con stock bajo"),
    ).toBeInTheDocument();
    expect(screen.getByText("$0.0095")).toBeInTheDocument();
    const culantroRow = screen.getByRole("link", { name: "Culantro" }).closest("tr") as HTMLElement;
    expect(within(culantroRow).getByText("Sin precio")).toBeInTheDocument();
    expect(within(culantroRow).getByText("Sin definir")).toBeInTheDocument();
    const cebollaRow = screen.getByRole("link", { name: "Cebolla" }).closest("tr") as HTMLElement;
    expect(within(cebollaRow).getByText("Stock bajo")).toBeInTheDocument();
    expect(within(cebollaRow).getByText("referencia")).toBeInTheDocument();
  });

  it("busca sin distinguir tildes y filtra por bandera", async () => {
    const user = userEvent.setup();
    mockApi({
      "GET /ingredients": {
        body: page([
          carne,
          cebolla,
          culantro,
          ingredient({ id: "x", name: "Limón", category: "Frutas" }),
        ]),
      },
    });
    renderPage();
    await screen.findByRole("link", { name: "Carne de res" });

    await user.type(screen.getByRole("searchbox", { name: "Buscar" }), "limon");
    expect(screen.getByRole("link", { name: "Limón" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Carne de res" })).not.toBeInTheDocument();

    await user.clear(screen.getByRole("searchbox", { name: "Buscar" }));
    await user.click(screen.getByRole("button", { name: /Sin precio/ }));
    expect(screen.getByRole("link", { name: "Culantro" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Cebolla" })).not.toBeInTheDocument();
  });

  it("muestra el estado vacío con la acción para empezar", async () => {
    mockApi({ "GET /ingredients": { body: page([]) } });
    renderPage();
    expect(await screen.findByText("Registra tu primer ingrediente")).toBeInTheDocument();
  });

  it("muestra el error con reintentar", async () => {
    const user = userEvent.setup();
    const api = mockApi({ "GET /ingredients": apiError(500, "INTERNAL", "boom") });
    renderPage();
    expect(await screen.findByText("No pudimos cargar los ingredientes")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(api.calls.filter((c) => c.path === "/ingredients")).toHaveLength(2));
  });

  it("BR-11: elegir la merma de referencia prellena el % y envía solo la clave", async () => {
    const user = userEvent.setup();
    const created = ingredient({ id: "new-id", name: "Cebolla blanca" });
    const api = mockApi({
      "GET /ingredients": { body: page([]) },
      "GET /waste-references": { body: { data: WASTE_REFERENCES } },
      "POST /ingredients": { status: 201, body: created },
    });
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Nuevo ingrediente" }));

    await user.type(screen.getByRole("textbox", { name: "Nombre" }), "Cebolla blanca");
    await user.type(screen.getByRole("textbox", { name: "Categoría" }), "Verduras");
    const refSelect = await screen.findByRole("combobox", {
      name: "Tomar el valor de referencia de",
    });
    await waitFor(() => expect(within(refSelect).getAllByRole("option").length).toBeGreaterThan(5));
    // BR-04/BR-11: con unidad base g no se ofrecen referencias de otra unidad (huevo es u).
    expect(within(refSelect).queryByRole("option", { name: /Huevo/ })).not.toBeInTheDocument();
    await user.selectOptions(refSelect, "cebolla");
    expect(screen.getByRole("textbox", { name: "Merma (%)" })).toHaveValue("12");

    await user.click(screen.getByRole("button", { name: "Crear ingrediente" }));
    await waitFor(() =>
      expect(screen.getByTestId("location")).toHaveTextContent("/ingredients/new-id"),
    );
    const post = api.calls.find((c) => c.method === "POST");
    expect(post?.body).toEqual({
      name: "Cebolla blanca",
      category: "Verduras",
      baseUnit: "G",
      defaultPurchaseUnit: "KG",
      minStock: "0",
      wasteReferenceKey: "cebolla",
    });
  });

  it("BR-04: solo ofrece unidades de compra de la familia de la unidad base", async () => {
    const user = userEvent.setup();
    mockApi({
      "GET /ingredients": { body: page([]) },
      "GET /waste-references": { body: { data: WASTE_REFERENCES } },
    });
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Nuevo ingrediente" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Se mide en" }), "ML");
    const units = within(screen.getByRole("combobox", { name: "Se compra en" }))
      .getAllByRole("option")
      .map((o) => o.getAttribute("value"));
    expect(units).toEqual(["L", "ML"]);
  });

  it("un 400 de un campo que no está en el formulario se muestra arriba", async () => {
    const user = userEvent.setup();
    mockApi({
      "GET /ingredients": { body: page([]) },
      "GET /waste-references": { body: { data: WASTE_REFERENCES } },
      "POST /ingredients": apiError(400, "VALIDATION_ERROR", "Hay datos inválidos.", [
        { path: "defaultPurchaseUnit", message: "No es de la familia de la unidad base (BR-04)." },
      ]),
    });
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Nuevo ingrediente" }));
    await user.type(screen.getByRole("textbox", { name: "Nombre" }), "Leche");
    await user.type(screen.getByRole("textbox", { name: "Categoría" }), "Lácteos");
    await user.click(screen.getByRole("button", { name: "Crear ingrediente" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("No se pudo guardar");
    expect(alert).toHaveTextContent("No es de la familia de la unidad base.");
  });

  it("AC-UX-02: el diálogo enfoca el nombre y pide confirmar si se cierra con cambios", async () => {
    const user = userEvent.setup();
    const confirm = vi.fn().mockReturnValue(false);
    vi.stubGlobal("confirm", confirm);
    mockApi({
      "GET /ingredients": { body: page([]) },
      "GET /waste-references": { body: { data: WASTE_REFERENCES } },
    });
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Nuevo ingrediente" }));
    const nameField = screen.getByRole("textbox", { name: "Nombre" });
    expect(nameField).toHaveFocus();
    await user.type(nameField, "Ajo");
    await user.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(confirm).toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Nuevo ingrediente" })).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("un nombre repetido (409) se explica junto al campo", async () => {
    const user = userEvent.setup();
    mockApi({
      "GET /ingredients": { body: page([]) },
      "GET /waste-references": { body: { data: WASTE_REFERENCES } },
      "POST /ingredients": apiError(409, "CONFLICT", "Ya existe un ingrediente con ese nombre."),
    });
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Nuevo ingrediente" }));
    await user.type(screen.getByRole("textbox", { name: "Nombre" }), "Carne de res");
    await user.type(screen.getByRole("textbox", { name: "Categoría" }), "Carnes");
    await user.click(screen.getByRole("button", { name: "Crear ingrediente" }));
    expect(await screen.findByText("Ya existe un ingrediente con ese nombre.")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Nombre" })).toHaveAttribute("aria-invalid", "true");
  });
});
