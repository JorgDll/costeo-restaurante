import { ChefHat } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { Button, Field } from "../components";
import { ApiRequestError, login } from "../lib/api";
import { useAuth } from "../lib/auth";
import { defaultRouteForRole } from "../lib/navigation";
import "./login.css";

/**
 * Pantalla de login.
 *
 * - Conectada a POST /api/v1/auth/login
 * - Manejo de errores (401, 429, red, etc.)
 * - Redirige a la primera ruta legible del rol (no siempre /dashboard)
 * - Si ya hay sesión activa, redirige automáticamente
 * - Valida `from` para evitar redirecciones abiertas
 */
export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, setUser } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Ruta a la que redirigir después del login (validada)
  const rawFrom = (location.state as { from?: { pathname: string } })?.from?.pathname;
  const from =
    rawFrom && rawFrom.startsWith("/") && !rawFrom.startsWith("//") ? rawFrom : null;

  // Si ya hay sesión activa, redirigir automáticamente
  useEffect(() => {
    if (user) {
      const dest = from ?? defaultRouteForRole(user.role);
      navigate(dest, { replace: true });
    }
  }, [user, from, navigate]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const response = await login({ email, password });
      setUser(response.user);
      // Redirigir a la ruta original o a la primera legible del rol
      const dest = from ?? defaultRouteForRole(response.user.role);
      navigate(dest, { replace: true });
    } catch (err) {
      if (err instanceof ApiRequestError) {
        if (err.status === 429) {
          setError("Demasiados intentos. Espera un momento.");
        } else if (err.status === 401) {
          setError("Correo o contraseña incorrectos.");
        } else if (err.status === 0) {
          setError("Error de conexión. Verifica tu red.");
        } else {
          setError(err.message || "Error al iniciar sesión.");
        }
      } else {
        setError("Error de conexión. Verifica tu red.");
      }
    } finally {
      setLoading(false);
    }
  };

  // Si estamos redirigiendo, no mostrar el formulario
  if (user) {
    return null;
  }

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-card__header">
          <ChefHat size={32} aria-hidden="true" className="login-card__icon" />
          <h1 className="login-card__title">Costeo</h1>
          <p className="login-card__subtitle">Sistema de costeo de platos y costo operativo</p>
        </div>

        <form onSubmit={handleSubmit} className="login-card__form" noValidate>
          {error && (
            <div className="login-card__error" role="alert">
              {error}
            </div>
          )}

          <Field
            label="Correo"
            type="email"
            name="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="tu@restaurante.com"
            autoComplete="email"
            required
            disabled={loading}
          />

          <Field
            label="Contraseña"
            type="password"
            name="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Tu contraseña"
            autoComplete="current-password"
            required
            disabled={loading}
          />

          <Button type="submit" variant="primary" loading={loading}>
            Iniciar sesión
          </Button>
        </form>

        <p className="login-card__footer">
          ¿Olvidaste tu contraseña? Pídele al administrador que la restablezca.
        </p>
      </div>
    </div>
  );
}
