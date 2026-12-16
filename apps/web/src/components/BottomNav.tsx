import { LogOut } from "lucide-react";
import { NavLink, useNavigate } from "react-router";
import { logout } from "../lib/api";
import { useAuth } from "../lib/auth";
import { filterNavByRole } from "../lib/navigation";
import "./bottom-nav.css";

/**
 * Navegación inferior para móvil (<768px).
 *
 * Muestra los 4-5 destinos principales según el rol.
 * Si hay más de 5, se muestran los primeros 5.
 */
export function BottomNav() {
  const { user } = useAuth();
  const navigate = useNavigate();

  if (!user) return null;

  const navItems = filterNavByRole(user.role).slice(0, 5);

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  return (
    <nav className="bottom-nav" aria-label="Navegación principal">
      {navItems.map((item) => (
        <NavLink
          key={item.path}
          to={item.path}
          className={({ isActive }) =>
            `bottom-nav__link ${isActive ? "bottom-nav__link--active" : ""}`
          }
        >
          <item.icon size={20} aria-hidden="true" />
          <span className="bottom-nav__label">{item.label}</span>
        </NavLink>
      ))}
      <button
        type="button"
        className="bottom-nav__link bottom-nav__logout"
        onClick={handleLogout}
        aria-label="Cerrar sesión"
      >
        <LogOut size={20} aria-hidden="true" />
        <span className="bottom-nav__label">Salir</span>
      </button>
    </nav>
  );
}
