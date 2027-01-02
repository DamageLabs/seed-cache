import fastifyStatic from "@fastify/static";
import Fastify, { type FastifyInstance } from "fastify";
import type { Db } from "./db.js";
import { HttpError } from "./http.js";
import { registerCropRoutes } from "./routes/crops.js";
import { registerExportRoutes } from "./routes/export.js";
import { registerGerminationRoutes } from "./routes/germination.js";
import { registerImportRoutes } from "./routes/import.js";
import { registerLedgerRoutes } from "./routes/ledger.js";
import { registerLocationRoutes } from "./routes/locations.js";
import { registerLotRoutes } from "./routes/lots.js";
import { registerReportRoutes } from "./routes/reports.js";
import { registerSampleDataRoutes } from "./routes/sample-data.js";
import { registerSettingsRoutes } from "./routes/settings.js";
import { registerSetupRoutes } from "./routes/setup.js";
import { registerSiteRoutes } from "./routes/sites.js";
import { registerVarietyRoutes } from "./routes/varieties.js";

export interface AppOptions {
  db: Db;
  /** Folder with the built front end. When null, only the API is served. */
  webDir: string | null;
  logger?: boolean;
}

export function buildApp({ db, webDir, logger = false }: AppOptions): FastifyInstance {
  const app = Fastify({ logger });

  app.get("/api/health", (_request, reply) => {
    try {
      db.prepare("SELECT 1").get();
      return { status: "ok", database: "ok" };
    } catch (error) {
      app.log.error(error, "database health check failed");
      return reply.code(503).send({ status: "error", database: "unavailable" });
    }
  });

  registerSetupRoutes(app, db);
  registerSiteRoutes(app, db);
  registerLocationRoutes(app, db);
  registerSettingsRoutes(app, db);
  registerCropRoutes(app, db);
  registerVarietyRoutes(app, db);
  registerLotRoutes(app, db);
  registerLedgerRoutes(app, db);
  registerGerminationRoutes(app, db);
  registerReportRoutes(app, db);
  registerImportRoutes(app, db);
  registerExportRoutes(app, db);
  registerSampleDataRoutes(app, db);

  // Every error leaves as { error, field? }. Only messages written for the
  // user are passed on; anything unexpected is logged and replaced.
  app.setErrorHandler((error: Error & { statusCode?: number }, _request, reply) => {
    if (error instanceof HttpError && error.statusCode < 500) {
      return reply.code(error.statusCode).send({ error: error.message, field: error.field });
    }
    const status = error.statusCode;
    if (!(error instanceof HttpError) && status && status >= 400 && status < 500) {
      return reply.code(status).send({ error: "The request could not be understood" });
    }
    app.log.error(error);
    return reply.code(500).send({ error: "Something went wrong on the server" });
  });

  if (webDir) {
    app.register(fastifyStatic, { root: webDir });
  }

  // Unknown API paths are errors. Any other GET is a front-end route, so it
  // gets the app shell and the browser router takes it from there.
  app.setNotFoundHandler((request, reply) => {
    const isApi = request.url === "/api" || request.url.startsWith("/api/");
    if (webDir && request.method === "GET" && !isApi) {
      return reply.sendFile("index.html");
    }
    return reply.code(404).send({ error: "Not found" });
  });

  return app;
}
