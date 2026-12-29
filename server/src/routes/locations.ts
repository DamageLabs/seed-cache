import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Db } from "../db.js";
import { nameField } from "../fields.js";
import { HttpError, parseBody, requireContext } from "../http.js";
import { getLive, insertRow, listLive, softDelete, updateRow } from "../store.js";

interface LocationRow {
  id: string;
  site_id: string;
  name: string;
  storage_type: string;
}

export const STORAGE_TYPES = ["room", "fridge", "freezer"] as const;

const storageTypeField = z.enum(STORAGE_TYPES, {
  error: "Storage type must be room, fridge, or freezer",
});

const locationCreateSchema = z
  .object({
    siteId: z.string({ error: "Choose a site" }).min(1, "Choose a site"),
    name: nameField("Name"),
    storageType: storageTypeField,
  })
  .strict();

const locationUpdateSchema = z
  .object({
    name: nameField("Name").optional(),
    storageType: storageTypeField.optional(),
  })
  .strict();

function serializeLocation(row: LocationRow) {
  return { id: row.id, siteId: row.site_id, name: row.name, storageType: row.storage_type };
}

/** Two locations at one site cannot share a name, ignoring case. */
function assertNameIsFree(db: Db, siteId: string, name: string, exceptId?: string): void {
  const clash = db
    .prepare(
      "SELECT id FROM location WHERE site_id = ? AND lower(name) = lower(?) AND deleted_at IS NULL",
    )
    .get(siteId, name) as { id: string } | undefined;
  if (clash && clash.id !== exceptId) {
    throw new HttpError(409, `This site already has a location named "${name}"`, "name");
  }
}

export function registerLocationRoutes(app: FastifyInstance, db: Db): void {
  app.get<{ Querystring: { siteId?: string } }>("/api/locations", (request) => {
    const { siteId } = request.query;
    return listLive<LocationRow>(db, "location")
      .filter((row) => !siteId || row.site_id === siteId)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(serializeLocation);
  });

  app.post("/api/locations", (request, reply) => {
    const context = requireContext(db);
    const input = parseBody(locationCreateSchema, request.body);
    if (!getLive(db, "site", input.siteId)) {
      throw new HttpError(400, "That site does not exist", "siteId");
    }
    assertNameIsFree(db, input.siteId, input.name);
    const id = insertRow(
      db,
      "location",
      { site_id: input.siteId, name: input.name, storage_type: input.storageType },
      context,
    );
    const row = getLive<LocationRow>(db, "location", id);
    if (!row) throw new HttpError(500, "The new location could not be read back");
    return reply.code(201).send(serializeLocation(row));
  });

  app.patch<{ Params: { id: string } }>("/api/locations/:id", (request) => {
    const context = requireContext(db);
    const { id } = request.params;
    const input = parseBody(locationUpdateSchema, request.body);
    const existing = getLive<LocationRow>(db, "location", id);
    if (!existing) {
      throw new HttpError(404, "That location does not exist");
    }
    const changes: Record<string, string> = {};
    if (input.name !== undefined) {
      assertNameIsFree(db, existing.site_id, input.name, id);
      changes.name = input.name;
    }
    if (input.storageType !== undefined) changes.storage_type = input.storageType;

    updateRow(db, "location", id, changes, context);
    const row = getLive<LocationRow>(db, "location", id);
    if (!row) throw new HttpError(404, "That location does not exist");
    return serializeLocation(row);
  });

  app.delete<{ Params: { id: string } }>("/api/locations/:id", (request, reply) => {
    const context = requireContext(db);
    const { id } = request.params;
    if (!getLive(db, "location", id)) {
      throw new HttpError(404, "That location does not exist");
    }
    const inUse = db
      .prepare("SELECT 1 FROM container WHERE location_id = ? AND deleted_at IS NULL LIMIT 1")
      .get(id);
    if (inUse) {
      throw new HttpError(409, "Move the containers out of this location before removing it");
    }
    softDelete(db, "location", id, context);
    return reply.code(204).send();
  });
}
