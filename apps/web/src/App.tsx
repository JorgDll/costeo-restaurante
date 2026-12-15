import { useEffect, useState } from "react";
import { getHealth } from "./lib/api";

/**
 * Página mínima de andamiaje: demuestra el proxy /api → API.
 * El diseño real llega con la tarea `diseno-base` (docs/DESIGN.md).
 */
export default function App() {
  const [apiStatus, setApiStatus] = useState<"cargando" | "ok" | "error">("cargando");

  useEffect(() => {
    let vigente = true;
    getHealth()
      .then((health) => {
        if (vigente) setApiStatus(health.status === "ok" ? "ok" : "error");
      })
      .catch(() => {
        if (vigente) setApiStatus("error");
      });
    return () => {
      vigente = false;
    };
  }, []);

  return (
    <main>
      <h1>Costeo de restaurante</h1>
      <p>
        API:{" "}
        {apiStatus === "cargando"
          ? "conectando…"
          : apiStatus === "ok"
            ? "en línea"
            : "sin conexión"}
      </p>
    </main>
  );
}
