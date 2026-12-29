import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Db } from "../db.js";
import { monthDayField, nameField } from "../fields.js";
import { HttpError, parseBody, requireContext } from "../http.js";
import { getLocalSiteId } from "../local-state.js";
import { getLive, insertRow, listLive, softDelete, updateRow } from "../store.js";

interface SiteRow {
  id: string;
  name: string;
  code: string;
  last_spring_frost: string | null;
  first_fall_frost: string | null;
}

const CODE_MESSAGE = "Code must be a single capital letter, A to Z";

const codeField = z
  .string({ error: CODE_MESSAGE })
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]$/, CODE_MESSAGE);

export const siteCreateSchema = z
  .object({
    name: nameField("Name"),
    code: codeField,
    lastSpringFrost: monthDayField("Last spring frost").optional(),
    firstFallFrost: monthDayField("First fall frost").optional(),
  })
  .strict();

// The code is part of every lot and container code the site has issued, so
// it cannot change after the site is created.
const siteUpdateSchema = z
  .object({
    name: nameField("Name").optional(),
    lastSpringFrost: monthDayField("Last spring frost").optional(),
    firstFallFrost: monthDayField("First fall frost").optional(),
  })
  .strict();

export function serializeSite(row: SiteRow, localSiteId: string | null) {
  return {
    id: row.id,
    name: row.name,
    code: row.code,
    lastSpringFrost: row.last_spring_frost,
    firstFallFrost: row.first_fall_frost,
    isThisInstall: row.id === localSiteId,
  };
}

export function siteRowById(db: Db, id: string): SiteRow | undefined {
  return getLive<SiteRow>(db, "site", id);
}

/** A code stays taken even after its site is removed, because old lot codes still carry it. */
function assertCodeIsFree(db: Db, code: string): void {
  const taken = db.prepare("SELECT deleted_at FROM site WHERE code = ?").get(code) as
    | { deleted_at: string | null }
    | undefined;
  if (!taken) return;
  const message = taken.deleted_at
    ? `Code ${code} was used by a site that has been removed, and cannot be reused`
    : `Code ${code} is already used by another site`;
  throw new HttpError(409, message, "code");
}

export function registerSiteRoutes(app: FastifyInstance, db: Db): void {
  app.get("/api/sites", () => {
    const localSiteId = getLocalSiteId(db);
    return listLive<SiteRow>(db, "site")
      .sort((a, b) => a.code.localeCompare(b.code))
      .map((row) => serializeSite(row, localSiteId));
  });

  app.post("/api/sites", (request, reply) => {
    const context = requireContext(db);
    const input = parseBody(siteCreateSchema, request.body);
    assertCodeIsFree(db, input.code);
    const id = insertRow(
      db,
      "site",
      {
        name: input.name,
        code: input.code,
        last_spring_frost: input.lastSpringFrost ?? null,
        first_fall_frost: input.firstFallFrost ?? null,
      },
      context,
    );
    const row = siteRowById(db, id);
    if (!row) throw new HttpError(500, "The new site could not be read back");
    return reply.code(201).send(serializeSite(row, context.siteId));
  });

  app.patch<{ Params: { id: string } }>("/api/sites/:id", (request) => {
    const context = requireContext(db);
    const input = parseBody(siteUpdateSchema, request.body);
    const changes: Record<string, string | null> = {};
    if (input.name !== undefined) changes.name = input.name;
    if (input.lastSpringFrost !== undefined) changes.last_spring_frost = input.lastSpringFrost;
    if (input.firstFallFrost !== undefined) changes.first_fall_frost = input.firstFallFrost;

    if (!updateRow(db, "site", request.params.id, changes, context)) {
      throw new HttpError(404, "That site does not exist");
    }
    const row = siteRowById(db, request.params.id);
    if (!row) throw new HttpError(404, "That site does not exist");
    return serializeSite(row, context.siteId);
  });

  app.delete<{ Params: { id: string } }>("/api/sites/:id", (request, reply) => {
    const context = requireContext(db);
    const { id } = request.params;
    if (!siteRowById(db, id)) {
      throw new HttpError(404, "That site does not exist");
    }
    if (id === context.siteId) {
      throw new HttpError(409, "This install belongs to that site, so it cannot be removed here");
    }
    const inUse = db
      .prepare("SELECT 1 FROM location WHERE site_id = ? AND deleted_at IS NULL LIMIT 1")
      .get(id);
    if (inUse) {
      throw new HttpError(409, "Remove the site's locations before removing the site");
    }
    softDelete(db, "site", id, context);
    return reply.code(204).send();
  });
}
