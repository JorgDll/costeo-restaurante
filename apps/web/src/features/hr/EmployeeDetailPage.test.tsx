import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiError, authState, mockApi } from "../../test/api-mock";
import { renderRoute } from "../../test/render";
import { EmployeeDetailPage } from "./EmployeeDetailPage";
import { andres, employee, marcela, tomas, workLog } from "./fixtures";

vi.mock("../../lib/auth", () => ({ useAuth: vi.fn() }));
const { useAuth } = await import("../../lib/auth");

beforeEach(() => {
  vi.mocked(useAuth).mockReturnValue(authState("RRHH"));
  // Solo se falsea la fecha: userEvent y las promesas siguen en tiempo real.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 16, 12, 0));
});

afterEach(() => {
  vi.useRealTimers();
});

function renderPage(id: string) {
  return renderRoute(<EmployeeDetailPage />, "/employees/:id", `/employees/${id}`);
}

const logsOf = (data: ReturnType<typeof workLog>[]) => ({
  employeeId: andres.id,
  month: "2026-12",
  data,
  totalHours: "14.500",
});

describe("EmployeeDetailPage", () => {
  it("BR-26: un empleado fijo muestra su salario y explica que no registra horas", async () => {
    mockApi({ [`GET /employees/${marcela.id}`]: { body: marcela } });
    renderPage(marcela.id);

    expect(
      await screen.findByRole("heading", { name: "Marcela Ortega (demo)" }),
    ).toBeInTheDocument();
    expect(screen.getByText("$900.00")).toBeInTheDocument();
    expect(screen.getByText("Cobra un salario fijo")).toBeInTheDocument();
    expect(screen.queryByRole("form", { name: "Registrar horas" })).not.toBeInTheDocument();
  });

  it("muestra las horas del mes con su total y lo que cuestan", async () => {
    mockApi({
      [`GET /employees/${andres.id}`]: { body: andres },
      [`GET /employees/${andres.id}/work-logs`]: {
        body: logsOf([
          workLog({ id: "w1", workDate: "2026-12-08", hours: "8.500" }),
          workLog({ id: "w2", workDate: "2026-12-09", hours: "6.000" }),
        ]),
      },
    });
    renderPage(andres.id);

    const total = await screen.findByText(/antes de cargas/);
    expect(total).toHaveTextContent("14.5 h en diciembre de 2026 · $47.13 antes de cargas");
    const table = screen.getByRole("table", { name: /Horas de Andrés Quintero/ });
    expect(within(table).getByText("8.5 h")).toBeInTheDocument();
    // 8.5 h × $3.25 = $27.625 → $27.63 (half-up)
    expect(within(table).getByText("$27.63")).toBeInTheDocument();
  });

  it("AC-S3-01: registra horas y recarga la lista", async () => {
    const user = userEvent.setup();
    const api = mockApi({
      [`GET /employees/${andres.id}`]: { body: andres },
      [`GET /employees/${andres.id}/work-logs`]: { body: logsOf([]) },
      [`POST /employees/${andres.id}/work-logs`]: {
        status: 201,
        body: workLog({ hours: "8.500" }),
      },
    });
    renderPage(andres.id);
    await screen.findByText(/Sin horas registradas/);

    await user.type(screen.getByRole("textbox", { name: "Horas" }), "8,5");
    await user.click(screen.getByRole("button", { name: "Registrar horas" }));

    await waitFor(() => expect(api.calls.some((c) => c.method === "POST")).toBe(true));
    expect(api.calls.find((c) => c.method === "POST")?.body).toEqual({
      workDate: "2026-12-16",
      hours: "8.5",
    });
    await waitFor(() =>
      expect(
        api.calls.filter((c) => c.path.endsWith("/work-logs") && c.method === "GET"),
      ).toHaveLength(2),
    );
    expect(await screen.findByText("Horas registradas")).toBeInTheDocument();
  });

  it("BR-27: no envía horas en 0, de más de 24 ni con demasiados decimales", async () => {
    const user = userEvent.setup();
    const api = mockApi({
      [`GET /employees/${andres.id}`]: { body: andres },
      [`GET /employees/${andres.id}/work-logs`]: { body: logsOf([]) },
    });
    renderPage(andres.id);
    await screen.findByText(/Sin horas registradas/);
    const hours = screen.getByRole("textbox", { name: "Horas" });
    const submit = screen.getByRole("button", { name: "Registrar horas" });

    await user.click(submit);
    expect(
      await screen.findByText("Escribe las horas trabajadas (mayor que 0)."),
    ).toBeInTheDocument();
    await user.type(hours, "25");
    await user.click(submit);
    expect(await screen.findByText("Una jornada no puede pasar de 24 horas.")).toBeInTheDocument();
    await user.clear(hours);
    await user.type(hours, "8.1234");
    await user.click(submit);
    expect(await screen.findByText("Usa como máximo 3 decimales.")).toBeInTheDocument();
    expect(api.calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("BR-27: un día repetido (409) se explica junto al campo del día", async () => {
    const user = userEvent.setup();
    mockApi({
      [`GET /employees/${andres.id}`]: { body: andres },
      [`GET /employees/${andres.id}/work-logs`]: { body: logsOf([]) },
      [`POST /employees/${andres.id}/work-logs`]: apiError(
        409,
        "CONFLICT",
        "Ese empleado ya tiene horas registradas ese día.",
      ),
    });
    renderPage(andres.id);
    await screen.findByText(/Sin horas registradas/);
    await user.type(screen.getByRole("textbox", { name: "Horas" }), "8");
    await user.click(screen.getByRole("button", { name: "Registrar horas" }));

    expect(
      await screen.findByText("Ese empleado ya tiene horas registradas ese día."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Día")).toHaveAttribute("aria-invalid", "true");
  });

  it("corrige una jornada equivocada tras confirmar", async () => {
    const user = userEvent.setup();
    const api = mockApi({
      [`GET /employees/${andres.id}`]: { body: andres },
      [`GET /employees/${andres.id}/work-logs`]: { body: logsOf([workLog({ id: "w1" })]) },
      "DELETE /work-logs/w1": { status: 204 },
    });
    renderPage(andres.id);
    await user.click(
      await screen.findByRole("button", { name: /Borrar las horas del 8 dic 2026/ }),
    );
    const dialog = screen.getByRole("dialog", { name: "¿Borrar estas horas?" });
    await user.click(within(dialog).getByRole("button", { name: "Borrar horas" }));

    await waitFor(() => expect(api.calls.some((c) => c.method === "DELETE")).toBe(true));
    await waitFor(() =>
      expect(
        api.calls.filter((c) => c.path.endsWith("/work-logs") && c.method === "GET"),
      ).toHaveLength(2),
    );
  });

  it("BR-45: desactiva con confirmación y reactiva sin ella", async () => {
    const user = userEvent.setup();
    const api = mockApi({
      [`GET /employees/${andres.id}`]: { body: andres },
      [`GET /employees/${andres.id}/work-logs`]: { body: logsOf([]) },
      [`PATCH /employees/${andres.id}`]: (call) => ({
        body: {
          ...andres,
          active: (call.body as { active: boolean }).active,
          terminatedAt: (call.body as { active: boolean }).active ? null : "2026-12-16",
        },
      }),
    });
    renderPage(andres.id);
    await user.click(await screen.findByRole("button", { name: "Desactivar" }));
    const dialog = screen.getByRole("dialog", { name: /¿Desactivar a Andrés/ });
    await user.click(within(dialog).getByRole("button", { name: "Desactivar" }));

    expect(await screen.findByText("Desactivado")).toBeInTheDocument();
    expect(api.calls.find((c) => c.method === "PATCH")?.body).toEqual({ active: false });
    // BR-27: desactivado sigue pudiendo registrar horas de su período laboral.
    expect(screen.getByRole("form", { name: "Registrar horas" })).toBeInTheDocument();
    expect(screen.getByText("Está desactivado")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Reactivar" }));
    await waitFor(() =>
      expect(api.calls.filter((c) => c.method === "PATCH").at(-1)?.body).toEqual({ active: true }),
    );
    expect(await screen.findByRole("form", { name: "Registrar horas" })).toBeInTheDocument();
  });

  it("BR-27: un empleado desactivado con salida pasada no se reactiva pero admite horas de su período", async () => {
    const user = userEvent.setup();
    const api = mockApi({
      [`GET /employees/${tomas.id}`]: { body: tomas },
      [`GET /employees/${tomas.id}/work-logs`]: { body: { ...logsOf([]), employeeId: tomas.id } },
    });
    renderPage(tomas.id);
    // BR-45: su salida (30 nov) ya pasó: no se reactiva, se registra un nuevo ingreso.
    expect(await screen.findByText("Su salida ya pasó")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reactivar" })).not.toBeInTheDocument();
    const form = screen.getByRole("form", { name: "Registrar horas" });
    // El rango permitido va de su ingreso a su salida (2026-01-10 a 2026-11-30).
    const day = within(form).getByLabelText("Día") as HTMLInputElement;
    expect(day.min).toBe("2026-01-10");
    expect(day.max).toBe("2026-11-30");
    expect(within(form).getByText(/Del .* al /)).toBeInTheDocument();

    // Un día después de la salida se frena antes de enviar.
    await user.clear(day);
    await user.type(day, "2026-12-01");
    await user.type(within(form).getByLabelText("Horas"), "8");
    await user.click(within(form).getByRole("button", { name: "Registrar horas" }));
    expect(await within(form).findByText(/posterior a su salida/)).toBeInTheDocument();
    expect(api.calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("BR-27: el 400 de la API por una fecha fuera del período se muestra junto al día", async () => {
    const user = userEvent.setup();
    mockApi({
      [`GET /employees/${andres.id}`]: { body: andres },
      [`GET /employees/${andres.id}/work-logs`]: { body: logsOf([]) },
      [`POST /employees/${andres.id}/work-logs`]: apiError(
        400,
        "VALIDATION_ERROR",
        "Datos inválidos.",
        [{ path: "workDate", message: "La jornada es anterior al ingreso del empleado (BR-27)." }],
      ),
    });
    renderPage(andres.id);
    const form = await screen.findByRole("form", { name: "Registrar horas" });
    await user.type(within(form).getByLabelText("Horas"), "8");
    await user.click(within(form).getByRole("button", { name: "Registrar horas" }));
    expect(await within(form).findByText(/anterior al ingreso/)).toBeInTheDocument();
  });

  it("BR-26: cambiar el salario avisa que se aplica también a los meses pasados", async () => {
    const user = userEvent.setup();
    mockApi({ [`GET /employees/${marcela.id}`]: { body: marcela } });
    renderPage(marcela.id);
    await user.click(await screen.findByRole("button", { name: "Editar" }));
    expect(screen.queryByText(/se aplica también a los meses pasados/)).not.toBeInTheDocument();
    const salary = screen.getByRole("textbox", { name: /Salario mensual/ });
    await user.clear(salary);
    await user.type(salary, "950");
    expect(
      screen.getByText("El nuevo monto se aplica también a los meses pasados"),
    ).toBeInTheDocument();
  });

  it("edita el cargo y guarda solo lo que cambió", async () => {
    const user = userEvent.setup();
    const api = mockApi({
      [`GET /employees/${marcela.id}`]: { body: marcela },
      [`PATCH /employees/${marcela.id}`]: { body: employee({ position: "Jefa de sala" }) },
    });
    renderPage(marcela.id);
    await user.click(await screen.findByRole("button", { name: "Editar" }));
    const position = screen.getByRole("textbox", { name: "Cargo" });
    await user.clear(position);
    await user.type(position, "Jefa de sala");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    await waitFor(() => expect(api.calls.some((c) => c.method === "PATCH")).toBe(true));
    expect(api.calls.find((c) => c.method === "PATCH")?.body).toEqual({ position: "Jefa de sala" });
    expect(await screen.findByText("Jefa de sala")).toBeInTheDocument();
  });

  it("un empleado que no existe muestra el error sin reintentar", async () => {
    mockApi({ "GET /employees/nope": apiError(404, "NOT_FOUND", "No existe el empleado.") });
    renderPage("nope");
    expect(await screen.findByText("No pudimos abrir este empleado")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
  });

  it("BR-42: sin permiso de escritura no se ofrecen cambios", async () => {
    vi.mocked(useAuth).mockReturnValue(authState("INVENTARIO"));
    mockApi({
      [`GET /employees/${andres.id}`]: { body: andres },
      [`GET /employees/${andres.id}/work-logs`]: { body: logsOf([]) },
    });
    renderPage(andres.id);
    await screen.findByRole("heading", { name: "Andrés Quintero (demo)" });
    expect(screen.queryByRole("button", { name: "Editar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("form", { name: "Registrar horas" })).not.toBeInTheDocument();
  });
});
