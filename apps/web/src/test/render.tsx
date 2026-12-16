import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { ToastProvider } from "../components";

/** Muestra la ruta actual para comprobar navegaciones. */
function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location">{location.pathname}</output>;
}

/**
 * Renderiza una pantalla en su ruta, con los proveedores reales (toasts y
 * router). La sesión se simula en cada archivo con `vi.mock("../../lib/auth")`.
 */
export function renderRoute(element: ReactElement, path: string, url: string) {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path={path} element={element} />
          <Route path="*" element={<p>Otra pantalla</p>} />
        </Routes>
        <LocationProbe />
      </MemoryRouter>
    </ToastProvider>,
  );
}
