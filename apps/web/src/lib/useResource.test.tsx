import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useResource } from "./useResource";

describe("useResource: cargando, error y con datos (DESIGN §8)", () => {
  it("pasa de cargando a con datos", async () => {
    const { result } = renderHook(() => useResource(async () => "listo", []));
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.data).toBe("listo"));
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it("reload conserva los datos y deja ver el error si la recarga falla", async () => {
    const load = vi.fn().mockResolvedValueOnce("v1").mockRejectedValueOnce(new Error("caída"));
    const { result } = renderHook(() => useResource(load, []));
    await waitFor(() => expect(result.current.data).toBe("v1"));

    act(() => result.current.reload());
    await waitFor(() => expect(result.current.error).toBeInstanceOf(Error));
    expect(result.current.data).toBe("v1");
  });

  it("por defecto descarta los datos al cambiar de dependencias (otro id)", async () => {
    let resolveSecond: (value: string) => void = () => {};
    const load = vi
      .fn()
      .mockResolvedValueOnce("plato A")
      .mockReturnValueOnce(new Promise<string>((r) => (resolveSecond = r)));
    const { result, rerender } = renderHook(({ id }) => useResource(load, [id]), {
      initialProps: { id: "a" },
    });
    await waitFor(() => expect(result.current.data).toBe("plato A"));

    rerender({ id: "b" });
    await waitFor(() => expect(result.current.data).toBeUndefined());
    act(() => resolveSecond("plato B"));
    await waitFor(() => expect(result.current.data).toBe("plato B"));
  });

  it("con keepPrevious conserva la lista mientras carga otra búsqueda", async () => {
    let resolveSecond: (value: string[]) => void = () => {};
    const load = vi
      .fn()
      .mockResolvedValueOnce(["Ropa vieja"])
      .mockReturnValueOnce(new Promise<string[]>((r) => (resolveSecond = r)));
    const { result, rerender } = renderHook(
      ({ q }) => useResource(load, [q], { keepPrevious: true }),
      { initialProps: { q: "" } },
    );
    await waitFor(() => expect(result.current.data).toEqual(["Ropa vieja"]));

    rerender({ q: "bis" });
    expect(result.current.loading).toBe(true);
    expect(result.current.data).toEqual(["Ropa vieja"]);
    act(() => resolveSecond(["Bistec"]));
    await waitFor(() => expect(result.current.data).toEqual(["Bistec"]));
  });

  it("cancela la petición anterior al cambiar de dependencias", async () => {
    const signals: AbortSignal[] = [];
    const load = vi.fn((signal: AbortSignal) => {
      signals.push(signal);
      return new Promise<string>(() => {});
    });
    const { rerender } = renderHook(({ id }) => useResource(load, [id]), {
      initialProps: { id: "a" },
    });
    rerender({ id: "b" });
    expect(signals[0]?.aborted).toBe(true);
    expect(signals[1]?.aborted).toBe(false);
  });
});
