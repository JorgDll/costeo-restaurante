import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiError, authState, mockApi } from "../../test/api-mock";
import { page } from "../../test/fixtures";
import { renderRoute } from "../../test/render";
import { EmployeesPage } from "./EmployeesPage";
import { andres, employee, marcela, tomas } from "./fixtures";

vi.mock("../../lib/auth", () => ({ useAuth: vi.fn() }));
const { useAuth } = await import("../../lib/auth");

beforeEach(() => {
  vi.mocked(useAuth).mockReturnValue(authState("RRHH"));
});

function renderPage() {
  return renderRoute(<EmployeesPage />, "/employees", "/employees");
}

describe("EmployeesPage", () => {
  it("lista con el pago de cada tipo, la salida y un resumen", async () => {
    mockApi({ "GET /employees": { body: page([marcela, andres, tomas]) } });
    renderPage();

    expect(await screen.findByRole("link", { name: "Marcela Ortega (demo)" })).toBeInTheDocument();
    expect(
      screen.getByText("3 empleados · 1 con salario fijo · 1 por hora · 1 desactivado"),
    ).toBeInTheDocument();
    const marcelaRow = screen
      .getByRole("link", { name: "Marcela Ortega (demo)" })
      .closest("tr") as HTMLElement;
    expect(within(marcelaRow).getByText("$900.00")).toBeInTheDocument();
    expect(within(marcelaRow).getByText(/\/ mes/)).toBeInTheDocument();
    const andresRow = screen
      .getByRole("link", { name: "Andrés Quintero (demo)" })
      .closest("tr") as HTMLElement;
    expect(within(andresRow).getByText("$3.25")).toBeInTheDocument();
    expect(within(andresRow).getByText(/\/ hora/)).toBeInTheDocument();
    const tomasRow = screen
      .getByRole("link", { name: "Tomás Villalba (demo)" })
      .closest("tr") as HTMLElement;
    expect(within(tomasRow).getByText("Desactivado")).toBeInTheDocument();
    expect(within(tomasRow).getByText(/salió el/)).toBeInTheDocument();
  });

  it("busca sin tildes y filtra por tipo de pago", async () => {
    const user = userEvent.setup();
    mockApi({ "GET /employees": { body: page([marcela, andres, tomas]) } });
    renderPage();
    await screen.findByRole("link", { name: "Marcela Ortega (demo)" });

    await user.type(screen.getByRole("searchbox", { name: "Buscar" }), "andres");
    expect(screen.getByRole("link", { name: "Andrés Quintero (demo)" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Marcela Ortega (demo)" })).not.toBeInTheDocument();

    await user.clear(screen.getByRole("searchbox", { name: "Buscar" }));
    await user.click(screen.getByRole("button", { name: /Desactivados/ }));
    expect(screen.getByRole("link", { name: "Tomás Villalba (demo)" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Andrés Quintero (demo)" })).not.toBeInTheDocument();
  });

  it("muestra el estado vacío con la acción para empezar", async () => {
    mockApi({ "GET /employees": { body: page([]) } });
    renderPage();
    expect(await screen.findByText("Registra a tu primer empleado")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Nuevo empleado" })).toHaveLength(2);
  });

  it("muestra el error con reintentar", async () => {
    const user = userEvent.setup();
    const api = mockApi({ "GET /employees": apiError(500, "INTERNAL", "boom") });
    renderPage();
    expect(await screen.findByText("No pudimos cargar los empleados")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(api.calls.filter((c) => c.path === "/employees")).toHaveLength(2));
  });

  it("BR-26: crea un empleado fijo con su salario y va a su detalle", async () => {
    const user = userEvent.setup();
    const created = employee({ id: "nuevo-id", fullName: "Lucía Barrios (demo)" });
    const api = mockApi({
      "GET /employees": { body: page([]) },
      "POST /employees": { status: 201, body: created },
      "GET /employees/nuevo-id": { body: created },
    });
    renderPage();
    await user.click(
      (await screen.findAllByRole("button", { name: "Nuevo empleado" }))[0] as HTMLElement,
    );

    await user.type(
      screen.getByRole("textbox", { name: "Nombre completo" }),
      "Lucía Barrios (demo)",
    );
    await user.type(screen.getByRole("textbox", { name: "Cargo" }), "Cajera");
    await user.type(screen.getByRole("textbox", { name: "Salario mensual" }), "700");
    await user.type(screen.getByLabelText("Fecha de ingreso"), "2025-04-01");
    await user.click(screen.getByRole("button", { name: "Crear empleado" }));

    await waitFor(() =>
      expect(screen.getByTestId("location")).toHaveTextContent("/employees/nuevo-id"),
    );
    expect(api.calls.find((c) => c.method === "POST")?.body).toEqual({
      fullName: "Lucía Barrios (demo)",
      position: "Cajera",
      payType: "FIJO",
      monthlySalary: "700",
      hiredAt: "2025-04-01",
    });
  });

  it("BR-26: un empleado por hora pide la tarifa y no envía salario", async () => {
    const user = userEvent.setup();
    const api = mockApi({
      "GET /employees": { body: page([]) },
      "POST /employees": { status: 201, body: employee({ id: "n2", payType: "POR_HORA" }) },
    });
    renderPage();
    await user.click(
      (await screen.findAllByRole("button", { name: "Nuevo empleado" }))[0] as HTMLElement,
    );
    await user.selectOptions(screen.getByRole("combobox", { name: "Tipo de pago" }), "POR_HORA");
    expect(screen.queryByRole("textbox", { name: "Salario mensual" })).not.toBeInTheDocument();

    await user.type(
      screen.getByRole("textbox", { name: "Nombre completo" }),
      "Camila Rojas (demo)",
    );
    await user.type(screen.getByRole("textbox", { name: "Cargo" }), "Mesera");
    await user.type(screen.getByRole("textbox", { name: "Tarifa por hora" }), "3,25");
    await user.type(screen.getByLabelText("Fecha de ingreso"), "2025-10-15");
    await user.click(screen.getByRole("button", { name: "Crear empleado" }));

    await waitFor(() => expect(api.calls.some((c) => c.method === "POST")).toBe(true));
    expect(api.calls.find((c) => c.method === "POST")?.body).toMatchObject({
      payType: "POR_HORA",
      hourlyRate: "3.25",
    });
    expect(api.calls.find((c) => c.method === "POST")?.body).not.toHaveProperty("monthlySalary");
  });

  it("valida el formulario antes de enviar", async () => {
    const user = userEvent.setup();
    const api = mockApi({ "GET /employees": { body: page([]) } });
    renderPage();
    await user.click(
      (await screen.findAllByRole("button", { name: "Nuevo empleado" }))[0] as HTMLElement,
    );
    await user.click(screen.getByRole("button", { name: "Crear empleado" }));

    expect(await screen.findByText("Escribe el nombre completo.")).toBeInTheDocument();
    expect(screen.getByText("Escribe el salario mensual (mayor que 0).")).toBeInTheDocument();
    expect(screen.getByText("Elige la fecha de ingreso.")).toBeInTheDocument();
    expect(api.calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("un 400 de un campo que no está a la vista se muestra arriba", async () => {
    const user = userEvent.setup();
    mockApi({
      "GET /employees": { body: page([]) },
      "POST /employees": apiError(400, "VALIDATION_ERROR", "Hay datos inválidos.", [
        { path: "terminatedAt", message: "Falla algo raro." },
        { path: "otroCampo", message: "No cuadra." },
      ]),
    });
    renderPage();
    await user.click(
      (await screen.findAllByRole("button", { name: "Nuevo empleado" }))[0] as HTMLElement,
    );
    await user.type(screen.getByRole("textbox", { name: "Nombre completo" }), "Ana (demo)");
    await user.type(screen.getByRole("textbox", { name: "Cargo" }), "Cocinera");
    await user.type(screen.getByRole("textbox", { name: "Salario mensual" }), "700");
    await user.type(screen.getByLabelText("Fecha de ingreso"), "2025-04-01");
    await user.click(screen.getByRole("button", { name: "Crear empleado" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("No se pudo guardar");
    expect(alert).toHaveTextContent("No cuadra.");
  });

  it("AC-UX-02: el diálogo enfoca el nombre", async () => {
    const user = userEvent.setup();
    mockApi({ "GET /employees": { body: page([]) } });
    renderPage();
    await user.click(
      (await screen.findAllByRole("button", { name: "Nuevo empleado" }))[0] as HTMLElement,
    );
    expect(screen.getByRole("textbox", { name: "Nombre completo" })).toHaveFocus();
  });
});
