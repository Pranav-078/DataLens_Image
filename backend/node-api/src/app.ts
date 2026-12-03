
import express from "express";

import { authRouter } from "./modules/auth/auth.routes.js";
import {
  requireAuth,
  requireProjectOwnership,
} from "./modules/auth/auth.controller.js";

import { requestId } from "./middleware/requestId.js";
import { accessLog } from "./middleware/accessLog.js";

import { healthRouter } from "./modules/health/health.routes.js";
import { uploadRouter } from "./modules/uploads/upload.routes.js";
import { imagesRouter } from "./modules/images/image.routes.js";
import { projectsRouter } from "./modules/projects/projects.routes.js";
import { aiRouter } from "./modules/ai/ai.routes.js";

import {
  notFoundHandler,
  errorHandler,
} from "./errors/errorHandler.js";

import { config } from "./config.js";

import {
  hardeningHeaders,
  requireTrustedOrigin,
} from "./middleware/security.js";

export function createApp() {
  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", config.TRUST_PROXY_HOPS);

  // Request tracking and security middleware.
  app.use(requestId);
  app.use(accessLog);
  app.use(hardeningHeaders);
  app.use(requireTrustedOrigin);
  app.use(express.json());

  // Public routes.
  app.use(authRouter);
  app.use(healthRouter);

  // Protected routes.
  app.use(requireAuth);

  app.use(
    "/projects/:projectId",
    requireProjectOwnership
  );

  app.use(uploadRouter);
  app.use(imagesRouter);
  app.use(projectsRouter);
  app.use(aiRouter);

  // Not-found handler must follow all application routes.
  app.use(notFoundHandler);

  // Error handler must be last.
  app.use(errorHandler);

  return app;
}
