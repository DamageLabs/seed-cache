import fastifyStatic from "@fastify/static";
import Fastify, { type FastifyInstance } from "fastify";
import type { Db } from "./db.js";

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
