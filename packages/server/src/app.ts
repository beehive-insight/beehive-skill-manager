import express from "express";

import { devCors } from "./middleware/cors.js";
import { notFound, errorHandler } from "./middleware/error.js";
import projectsRouter from "./routes/projects.js";
import workspaceRouter from "./routes/workspace.js";

export function createApp(): express.Express {
  const app = express();

  app.use(devCors);
  app.use(express.json({ limit: "2mb" }));

  app.get("/api/health", (_req, res) => {
    res.status(200).json({ ok: true });
  });

  app.use("/api/projects", projectsRouter);
  app.use("/api/workspace", workspaceRouter);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
