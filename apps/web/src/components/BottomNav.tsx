import { LogOut, Menu } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { NavLink, useNavigate } from "react-router";
import { NavCount } from "../features/alerts/NavCount";
import { logout } from "../lib/api";
import { useAuth } from "../lib/auth";
import { filterNavByRole } from "../lib/navigation";
import "./bottom-nav.css";

/**
 * Navegación inferior para móvil (<768px).
 *
 * Muestra los primeros 4 destinos según el rol. Si hay más,
 * aparece un botón "Más" que abre una hoja accesible con el resto
 * de los módulos y "Salir".
 *
 * Accesibilidad:
 * - La hoja atrapa el foco y cierra con Escape.
 * - role="dialog" y aria-modal="true".
 */
export function BottomNav() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [moreOpen, setMoreOpen] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const moreButtonRef = useRef<HTMLButtonElement>(null);

  const allItems = user ? filterNavByRole(user.role) : [];
  const visibleItems = allItems.slice(0, 4);
  const overflowItems = allItems.slice(4);
  const hasMore = overflowItems.length > 0;

  const handleLogout = () => {
    setMoreOpen(false);
    logout();
    navigate("/login", { replace: true });
  };

  // Cerrar hoja con Escape y restaurar foco
  useEffect(() => {
    if (!moreOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMoreOpen(false);
        moreButtonRef.current?.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [moreOpen]);

  // Atrapar foco dentro de la hoja
  useEffect(() => {
    if (!moreOpen) return;
    const first = sheetRef.current?.querySelector<HTMLElement>("button, a");
    first?.focus();
  }, [moreOpen]);

  if (!user) return null;

  return (
    <>
      <nav className="bottom-nav" aria-label="Navegación principal">
        {visibleItems.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            className={({ isActive }) =>
              `bottom-nav__link ${isActive ? "bottom-nav__link--active" : ""}`
            }
          >
            <item.icon size={20} aria-hidden="true" />
            <span className="bottom-nav__label">{item.label}</span>
            {item.path === "/alerts" && <NavCount className="nav-count--overlay" />}
          </NavLink>
        ))}
        {hasMore && (
          <button
            ref={moreButtonRef}
            type="button"
            className="bottom-nav__link"
            onClick={() => setMoreOpen(true)}
            aria-label="Más opciones"
            aria-expanded={moreOpen}
          >
            <Menu size={20} aria-hidden="true" />
            <span className="bottom-nav__label">Más</span>
            {overflowItems.some((item) => item.path === "/alerts") && (
              <NavCount className="nav-count--overlay" />
            )}
          </button>
        )}
        {!hasMore && (
          <button
            type="button"
            className="bottom-nav__link bottom-nav__logout"
            onClick={handleLogout}
            aria-label="Cerrar sesión"
          >
            <LogOut size={20} aria-hidden="true" />
            <span className="bottom-nav__label">Salir</span>
          </button>
        )}
      </nav>

      {moreOpen && (
        <div
          className="bottom-nav__backdrop"
          onClick={() => setMoreOpen(false)}
          aria-hidden="true"
        />
      )}
      {moreOpen && (
        <div
          ref={sheetRef}
          className="bottom-nav__sheet"
          role="dialog"
          aria-modal="true"
          aria-label="Más opciones"
        >
          <div className="bottom-nav__sheet-header">
            <span>Navegación</span>
            <button
              type="button"
              className="bottom-nav__sheet-close"
              onClick={() => setMoreOpen(false)}
              aria-label="Cerrar menú"
            >
              ×
            </button>
          </div>
          <ul className="bottom-nav__sheet-list">
            {overflowItems.map((item) => (
              <li key={item.path}>
                <NavLink
                  to={item.path}
                  className="bottom-nav__sheet-link"
                  onClick={() => setMoreOpen(false)}
                >
                  <item.icon size={20} aria-hidden="true" />
                  <span>{item.label}</span>
                  {item.path === "/alerts" && <NavCount />}
                </NavLink>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="bottom-nav__sheet-link bottom-nav__sheet-logout"
            onClick={handleLogout}
          >
            <LogOut size={20} aria-hidden="true" />
            <span>Salir</span>
          </button>
        </div>
      )}
    </>
  );
}
