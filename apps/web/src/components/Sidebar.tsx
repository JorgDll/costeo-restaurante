import { ChefHat, LogOut } from "lucide-react";
import { NavLink, useNavigate } from "react-router";
import { NavCount } from "../features/alerts/NavCount";
import { logout } from "../lib/api";
import { useAuth } from "../lib/auth";
import { filterNavByRole, roleLabel } from "../lib/navigation";
import "./sidebar.css";

/**
 * Barra lateral de navegación (escritorio ≥768px).
 *
 * - Filtra los ítems según el rol (BR-42)
 * - Muestra el nombre y rol del usuario
 * - Botón de cerrar sesión
 */
export function Sidebar() {
  const { user } = useAuth();
  const navigate = useNavigate();

  if (!user) return null;

  const navItems = filterNavByRole(user.role);

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  return (
    <aside className="sidebar" aria-label="Navegación principal">
      <div className="sidebar__brand">
        <ChefHat size={24} aria-hidden="true" />
        <span className="sidebar__brand-text">Costeo</span>
      </div>

      <nav className="sidebar__nav">
        {navItems.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            className={({ isActive }) => `sidebar__link ${isActive ? "sidebar__link--active" : ""}`}
          >
            <item.icon size={18} aria-hidden="true" />
            <span>{item.label}</span>
            {item.path === "/alerts" && <NavCount />}
          </NavLink>
        ))}
      </nav>

      <div className="sidebar__footer">
        <div className="sidebar__user">
          <p className="sidebar__user-name">{user.fullName}</p>
          <p className="sidebar__user-role">{roleLabel(user.role)}</p>
        </div>
        <button
          type="button"
          className="sidebar__logout"
          onClick={handleLogout}
          aria-label="Cerrar sesión"
        >
          <LogOut size={18} aria-hidden="true" />
        </button>
      </div>
    </aside>
  );
}
