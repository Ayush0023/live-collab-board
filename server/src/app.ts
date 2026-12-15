import express from "express";
import { existsSync } from "node:fs";
import path from "node:path";
import cors from "cors";
import helmet from "helmet";
import { config } from "./config.js";
import { prisma } from "./db.js";
import { requireAuth } from "./middleware/auth.js";
import { errorHandler } from "./middleware/error.js";
import { authRouter } from "./routes/auth.js";
import { boardsRouter } from "./routes/boards.js";
import { boardExtrasRouter, extrasRouter } from "./routes/members.js";
import { listsRouter } from "./routes/lists.js";
import { cardsRouter } from "./routes/cards.js";
import { notFound } from "./lib/errors.js";

export function createApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          "default-src": ["'self'"],
          "connect-src": ["'self'", "ws:", "wss:"],
          "style-src": ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
          "font-src": ["'self'", "https://fonts.gstatic.com", "data:"],
          "img-src": ["'self'", "data:"],
          // Hosts like Render put TLS in front; locally we serve plain http, so don't force https.
          "upgrade-insecure-requests": null,
        },
      },
    }),
  );
  app.use(cors({ origin: config.clientOrigins, credentials: true }));
  app.use(express.json({ limit: "100kb" }));

  app.get("/api/health", async (_req, res) => {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ ok: true });
  });

  app.use("/api/auth", authRouter);
  app.use("/api/boards", requireAuth, boardsRouter);
  app.use("/api/boards/:boardId", requireAuth, boardExtrasRouter);
  app.use("/api", requireAuth, listsRouter, cardsRouter, extrasRouter);

  // One-service deploy: in production the API also serves the built React app,
  // so the cookie stays first-party (no cross-site cookie problems).
  const clientDist = path.resolve(process.env.CLIENT_DIST ?? "../client/dist");
  if (config.isProd && existsSync(clientDist)) {
    app.use(express.static(clientDist, { index: false, maxAge: "1h" }));
    app.get(/^\/(?!api|socket\.io).*/, (_req, res) => res.sendFile(path.join(clientDist, "index.html")));
  }

  app.use((_req, _res, next) => next(notFound("Route")));
  app.use(errorHandler);
  return app;
}
