interface HealthResponse {
  status: string;
}

/** Llama a GET /api/v1/health a través del proxy de Vite (/api → API). */
export async function getHealth(): Promise<HealthResponse> {
  const response = await fetch("/api/v1/health");
  if (!response.ok) {
    throw new Error(`La API respondió ${response.status}`);
  }
  return (await response.json()) as HealthResponse;
}
