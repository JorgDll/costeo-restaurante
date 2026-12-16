import { Router } from "express";

export const healthRouter = Router();

/** GET /api/v1/health — público; lo vigila Uptime Kuma (docs/API.md). */
healthRouter.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});
