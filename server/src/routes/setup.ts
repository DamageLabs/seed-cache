import type { FastifyInstance } from "fastify";
import type { Db } from "../db.js";
import { HttpError, parseBody } from "../http.js";
import { getLocalSiteId, setLocalSiteId } from "../local-state.js";
import { hasSampleData } from "../sample-data.js";
import { insertRow, updateRow } from "../store.js";
import { serializeSite, siteCreateSchema, siteRowById } from "./sites.js";

export function registerSetupRoutes(app: FastifyInstance, db: Db): void {
  /** Whether this install still needs its first site. */
  app.get("/api/setup", () => {
    const siteId = getLocalSiteId(db);
    return { needsSetup: siteId === null, siteId, hasSampleData: hasSampleData(db) };
  });

  /** First-run setup: create the first site and tie this install to it. */
  app.post("/api/setup", (request, reply) => {
    if (getLocalSiteId(db)) {
      throw new HttpError(409, "This install has already been set up");
    }
    const input = parseBody(siteCreateSchema, request.body);

    const siteId = db.transaction(() => {
      const id = insertRow(
        db,
        "site",
        {
          name: input.name,
          code: input.code,
          last_spring_frost: input.lastSpringFrost ?? null,
          first_fall_frost: input.firstFallFrost ?? null,
        },
        { siteId: null },
      );
      setLocalSiteId(db, id);
      // The site did not exist when its row was written, so stamp it now as
      // its own last editor.
      updateRow(db, "site", id, { name: input.name }, { siteId: id });
      return id;
    })();

    const row = siteRowById(db, siteId);
    if (!row) throw new HttpError(500, "The new site could not be read back");
    return reply.code(201).send(serializeSite(row, siteId));
  });
}
