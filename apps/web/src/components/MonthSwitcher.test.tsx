import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { MonthSwitcher } from "./MonthSwitcher";

describe("MonthSwitcher", () => {
  it("muestra el mes escrito y mueve entre meses", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<MonthSwitcher month="2026-12" onChange={onChange} max="2027-03" />);

    expect(screen.getByText("diciembre de 2026")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Mes anterior" }));
    expect(onChange).toHaveBeenLastCalledWith("2026-11");
    await user.click(screen.getByRole("button", { name: "Mes siguiente" }));
    expect(onChange).toHaveBeenLastCalledWith("2027-01");
  });

  it("no deja pasar del último mes elegible", () => {
    render(<MonthSwitcher month="2026-12" onChange={() => {}} max="2026-12" />);
    expect(screen.getByRole("button", { name: "Mes siguiente" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Mes anterior" })).toBeEnabled();
  });
});
