import express from "express";

import { devCors } from "./middleware/cors.js";
import { notFound, errorHandler } from "./middleware/error.js";
import { ProjectsRouter } from "./features/projects/projects-router.js";
import { WorkspaceRouter } from "./features/workspace/workspace-router.js";
import {
  AIConfigRouter,
  AIChatRouter,
  AIConversationsRouter,
  AIModelValidateRouter
} from "./features/ai/index.js";

export function createApp(): express.Express {
  const app = express();
  app.use(devCors);
  app.use(express.json({ limit: "2mb" }));

  app.get("/api/health", (_req, res) => {
    res.status(200).json({ ok: true });
  });

  ProjectsRouter.setup(app);
  WorkspaceRouter.setup(app);
  AIConfigRouter.setup(app);
  AIChatRouter.setup(app);
  AIConversationsRouter.setup(app);
  AIModelValidateRouter.setup(app);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
