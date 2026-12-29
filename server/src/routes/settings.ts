import type { FastifyInstance } from "fastify";
import type { Db } from "../db.js";
import { parseBody, requireContext } from "../http.js";
import { getSettings, settingsPatchSchema, updateSettings } from "../settings.js";

export function registerSettingsRoutes(app: FastifyInstance, db: Db): void {
  app.get("/api/settings", () => getSettings(db));

  app.patch("/api/settings", (request) => {
    const context = requireContext(db);
    const patch = parseBody(settingsPatchSchema, request.body);
    return updateSettings(db, patch, context);
  });
}
