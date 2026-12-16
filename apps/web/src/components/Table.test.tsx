import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Table } from "./Table";

/**
 * Pruebas para Table.
 */

interface TestRow {
  id: string;
  name: string;
  price: number;
}

const columns = [
  { key: "name", header: "Nombre", render: (row: TestRow) => row.name },
  {
    key: "price",
    header: "Precio",
    render: (row: TestRow) => `$${row.price}`,
    align: "right" as const,
  },
];

const data: TestRow[] = [
  { id: "1", name: "Ceviche", price: 12 },
  { id: "2", name: "Lomo saltado", price: 15 },
];

describe("Table", () => {
  it("renderiza columnas y filas", () => {
    render(<Table columns={columns} data={data} rowKey={(r) => r.id} />);

    expect(screen.getByText("Nombre")).toBeInTheDocument();
    expect(screen.getByText("Precio")).toBeInTheDocument();
    expect(screen.getByText("Ceviche")).toBeInTheDocument();
    expect(screen.getByText("Lomo saltado")).toBeInTheDocument();
  });

  it("muestra el mensaje vacío cuando no hay datos", () => {
    render(<Table columns={columns} data={[]} rowKey={(r) => r.id} />);
    expect(screen.getByText("Sin datos")).toBeInTheDocument();
  });

  it("usa un mensaje vacío personalizado", () => {
    render(
      <Table columns={columns} data={[]} rowKey={(r) => r.id} emptyMessage="No hay platos" />,
    );
    expect(screen.getByText("No hay platos")).toBeInTheDocument();
  });

  it("llama onRowClick al hacer clic en una fila", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <Table columns={columns} data={data} rowKey={(r) => r.id} onRowClick={onClick} />,
    );

    await user.click(screen.getByText("Ceviche"));
    expect(onClick).toHaveBeenCalledWith(data[0]);
  });

  it("usa th con scope='col' para encabezados", () => {
    render(<Table columns={columns} data={data} rowKey={(r) => r.id} />);
    const headers = screen.getAllByRole("columnheader");
    for (const th of headers) {
      expect(th).toHaveAttribute("scope", "col");
    }
  });
});
