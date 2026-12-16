import type { FixedExpenseDto, FixedExpenseListDto } from "@costeo/shared";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiError, authState, mockApi } from "../../test/api-mock";
import { renderRoute } from "../../test/render";
import { ExpensesPage } from "./ExpensesPage";

vi.mock("../../lib/auth", () => ({ useAuth: vi.fn() }));
const { useAuth } = await import("../../lib/auth");

beforeEach(() => {
  vi.mocked(useAuth).mockReturnValue(authState("ADMIN"));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 16, 12, 0));
});

afterEach(() => {
  vi.useRealTimers();
});

function expense(overrides: Partial<FixedExpenseDto> = {}): FixedExpenseDto {
  return {
    id: "g1",
    category: "ALQUILER",
    description: "Alquiler del local",
    amount: "1200.00",
    periodicity: "MENSUAL",
    startsOn: "2026-01-01",
    endsOn: null,
    active: true,
    monthAmount: "1200.00",
    inForce: true,
    ...overrides,
  };
}

const licencia = expense({
  id: "g2",
  category: "OTROS",
  description: "Licencia anual del sistema de caja (ficticia)",
  amount: "240.00",
  periodicity: "ANUAL",
  monthAmount: "20.00",
});
const viejo = expense({
  id: "g3",
  category: "GAS",
  description: "Gas de la cocina vieja",
  amount: "90.00",
  endsOn: "2026-03-31",
  monthAmount: "0.00",
  inForce: false,
  active: false,
});

// Desactivado hoy: todavía se puede reactivar (BR-45).
const recien = expense({
  id: "g4",
  description: "Internet de prueba",
  endsOn: "2026-12-16",
  active: false,
});

function list(data: FixedExpenseDto[], monthTotal: string, month = "2026-12"): FixedExpenseListDto {
  return { data, page: 1, pageSize: 100, total: data.length, month, monthTotal };
}

function renderPage() {
  return renderRoute(<ExpensesPage />, "/expenses", "/expenses");
}

describe("ExpensesPage", () => {
  it("AC-S3-03: muestra el total del mes, el aporte de cada gasto y lo que está fuera de vigencia", async () => {
    const api = mockApi({
      "GET /fixed-expenses": { body: list([expense(), licencia, viejo], "1220.00") },
    });
    renderPage();

    const ledger = await screen.findByRole("region", { name: "Total del mes" });
    expect(api.calls[0]?.query.get("month")).toBe("2026-12");
    expect(within(ledger).getByText("$1,220.00")).toBeInTheDocument();
    expect(screen.getByText("2 gastos cuentan en diciembre de 2026.")).toBeInTheDocument();

    const anual = screen.getByText(/Licencia anual/).closest("tr") as HTMLElement;
    expect(within(anual).getByText("$240.00")).toBeInTheDocument();
    expect(within(anual).getByText("Una vez al año")).toBeInTheDocument();
    expect(within(anual).getByText("$20.00")).toBeInTheDocument();
    const fuera = screen.getByText("Gas de la cocina vieja").closest("tr") as HTMLElement;
    expect(within(fuera).getByText("Fuera de vigencia")).toBeInTheDocument();
    expect(within(fuera).getByText("Desactivado")).toBeInTheDocument();
  });

  it("cambia de mes y pide los gastos de ese mes", async () => {
    const user = userEvent.setup();
    const api = mockApi({
      "GET /fixed-expenses": (call) => ({
        body: list([expense()], "1200.00", call.query.get("month") ?? "2026-12"),
      }),
    });
    renderPage();
    await screen.findByRole("region", { name: "Total del mes" });
    await user.click(screen.getByRole("button", { name: "Mes anterior" }));
    await waitFor(() => expect(api.calls.at(-1)?.query.get("month")).toBe("2026-11"));
    expect(await screen.findByText("Gastos fijos de noviembre de 2026")).toBeInTheDocument();
  });

  it("muestra el estado vacío con la acción para empezar", async () => {
    mockApi({ "GET /fixed-expenses": { body: list([], "0.00") } });
    renderPage();
    expect(await screen.findByText("Registra tu primer gasto fijo")).toBeInTheDocument();
  });

  it("muestra el error con reintentar", async () => {
    const user = userEvent.setup();
    const api = mockApi({ "GET /fixed-expenses": apiError(500, "INTERNAL", "boom") });
    renderPage();
    expect(await screen.findByText("No pudimos cargar los gastos fijos")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(api.calls).toHaveLength(2));
  });

  it("BR-30: crea un gasto anual y avisa cuánto aporta cada mes", async () => {
    const user = userEvent.setup();
    const api = mockApi({
      "GET /fixed-expenses": { body: list([expense()], "1200.00") },
      "POST /fixed-expenses": { status: 201, body: licencia },
    });
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Nuevo gasto" }));

    await user.selectOptions(screen.getByRole("combobox", { name: "Se paga" }), "ANUAL");
    await user.selectOptions(screen.getByRole("combobox", { name: "Categoría" }), "OTROS");
    await user.type(
      screen.getByRole("textbox", { name: "Descripción" }),
      "Licencia anual (ficticia)",
    );
    await user.type(screen.getByRole("textbox", { name: "Monto del año" }), "240");
    expect(screen.getByText("Se reparte en 12 meses: $20.00 cada mes.")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Cuenta desde"), "2026-01-01");
    await user.click(screen.getByRole("button", { name: "Crear gasto" }));

    await waitFor(() => expect(api.calls.some((c) => c.method === "POST")).toBe(true));
    expect(api.calls.find((c) => c.method === "POST")?.body).toEqual({
      category: "OTROS",
      description: "Licencia anual (ficticia)",
      amount: "240",
      periodicity: "ANUAL",
      startsOn: "2026-01-01",
    });
    // Tras guardar se recarga la lista.
    await waitFor(() =>
      expect(
        api.calls.filter((c) => c.method === "GET" && c.path === "/fixed-expenses"),
      ).toHaveLength(2),
    );
  });

  it("valida el formulario antes de enviar", async () => {
    const user = userEvent.setup();
    const api = mockApi({ "GET /fixed-expenses": { body: list([], "0.00") } });
    renderPage();
    await user.click(
      (await screen.findAllByRole("button", { name: "Nuevo gasto" }))[0] as HTMLElement,
    );
    await user.click(screen.getByRole("button", { name: "Crear gasto" }));

    expect(await screen.findByText(/Escribe en qué es el gasto/)).toBeInTheDocument();
    expect(screen.getByText("Escribe el monto (mayor que 0).")).toBeInTheDocument();
    expect(screen.getByText("Elige desde cuándo cuenta.")).toBeInTheDocument();
    expect(api.calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("un 400 de un campo que no está a la vista se muestra arriba", async () => {
    const user = userEvent.setup();
    mockApi({
      "GET /fixed-expenses": { body: list([], "0.00") },
      "POST /fixed-expenses": apiError(400, "VALIDATION_ERROR", "Hay datos inválidos.", [
        { path: "category", message: "Categoría no válida." },
      ]),
    });
    renderPage();
    await user.click(
      (await screen.findAllByRole("button", { name: "Nuevo gasto" }))[0] as HTMLElement,
    );
    await user.type(screen.getByRole("textbox", { name: "Descripción" }), "Agua");
    await user.type(screen.getByRole("textbox", { name: "Monto del mes" }), "45");
    await user.type(screen.getByLabelText("Cuenta desde"), "2026-01-01");
    await user.click(screen.getByRole("button", { name: "Crear gasto" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("No se pudo guardar");
    expect(alert).toHaveTextContent("Categoría no válida.");
  });

  it("edita solo lo que cambió", async () => {
    const user = userEvent.setup();
    const api = mockApi({
      "GET /fixed-expenses": { body: list([expense()], "1200.00") },
      "PATCH /fixed-expenses/g1": { body: expense({ amount: "1300.00" }) },
    });
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Editar Alquiler del local" }));
    const amount = screen.getByRole("textbox", { name: "Monto del mes" });
    expect(screen.queryByText(/se aplica también a los meses pasados/)).not.toBeInTheDocument();
    await user.clear(amount);
    await user.type(amount, "1300");
    // BR-30: el monto vive en el gasto; cambiarlo recalcula los meses pasados.
    expect(
      screen.getByText("El nuevo monto se aplica también a los meses pasados"),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    await waitFor(() => expect(api.calls.some((c) => c.method === "PATCH")).toBe(true));
    expect(api.calls.find((c) => c.method === "PATCH")?.body).toEqual({ amount: "1300" });
  });

  it("BR-45: desactiva con confirmación y reactiva sin ella", async () => {
    const user = userEvent.setup();
    const api = mockApi({
      "GET /fixed-expenses": { body: list([expense(), viejo, recien], "1200.00") },
      "PATCH /fixed-expenses/g1": { body: expense({ active: false }) },
      "PATCH /fixed-expenses/g4": { body: expense({ id: "g4", active: true }) },
    });
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Desactivar Alquiler del local" }));
    const dialog = screen.getByRole("dialog", { name: /¿Desactivar Alquiler del local\?/ });
    await user.click(within(dialog).getByRole("button", { name: "Desactivar" }));
    await waitFor(() =>
      expect(
        api.calls.find((c) => c.method === "PATCH" && c.path === "/fixed-expenses/g1")?.body,
      ).toEqual({
        active: false,
      }),
    );

    // Un fin que ya pasó no se reactiva: hay que registrar un nuevo gasto (BR-45).
    expect(screen.getByRole("button", { name: "Reactivar Gas de la cocina vieja" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Reactivar Internet de prueba" }));
    await waitFor(() =>
      expect(
        api.calls.find((c) => c.method === "PATCH" && c.path === "/fixed-expenses/g4")?.body,
      ).toEqual({
        active: true,
      }),
    );
  });
});
