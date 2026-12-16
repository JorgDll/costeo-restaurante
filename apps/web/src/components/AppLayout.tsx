import { Outlet } from "react-router";
import { AlertCountProvider } from "../features/alerts/AlertCountContext";
import { BottomNav } from "./BottomNav";
import { Sidebar } from "./Sidebar";
import "./app-layout.css";

/**
 * Layout principal de la aplicación.
 *
 * - Escritorio (≥768px): sidebar a la izquierda, contenido a la derecha
 * - Móvil (<768px): contenido arriba, bottom-nav abajo
 * - Skip link para accesibilidad
 * - Área de contenido con max-width
 */
export function AppLayout() {
  return (
    <AlertCountProvider>
      <div className="app-layout">
        <a href="#main-content" className="skip-link">
          Ir al contenido principal
        </a>

        <Sidebar />

        <main id="main-content" className="app-layout__main">
          <div className="app-layout__content">
            <Outlet />
          </div>
        </main>

        <BottomNav />
      </div>
    </AlertCountProvider>
  );
}
