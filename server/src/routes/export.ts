import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Db } from "../db.js";
import { buildExport, isSyncedTable, restoreExport, tableCounts, tableCsv } from "../export.js";
import { today } from "../fields.js";
import { HttpError, parseBody, requireContext } from "../http.js";
import { getSchemaVersion } from "../migrate.js";

/** An export of a large collection runs to tens of megabytes. */
const RESTORE_BODY_LIMIT = 256 * 1024 * 1024;

const restoreSchema = z
  .object({
    file: z.unknown().optional(),
    siteId: z.string().min(1).optional(),
  })
  .strict();

export function registerExportRoutes(app: FastifyInstance, db: Db): void {
  /** What there is to export: each table and how many rows it holds. */
  app.get("/api/export", () => {
    requireContext(db);
    return { schemaVersion: getSchemaVersion(db), tables: tableCounts(db) };
  });

  /** Everything, in one file. */
  app.get("/api/export/json", (_request, reply) => {
    const context = requireContext(db);
    const file = buildExport(db, context.siteId);
    return reply
      .header("Content-Type", "application/json; charset=utf-8")
      .header(
        "Content-Disposition",
        `attachment; filename="seed-cache-${file.sourceSite.code}-${today()}.json"`,
      )
      .send(JSON.stringify(file));
  });

  /** One table, for a spreadsheet. */
  app.get<{ Params: { table: string } }>("/api/export/csv/:table", (request, reply) => {
    requireContext(db);
    const { table } = request.params;
    if (!isSyncedTable(table)) throw new HttpError(404, "There is no table with that name");
    return reply
      .header("Content-Type", "text/csv; charset=utf-8")
      .header("Content-Disposition", `attachment; filename="seed-cache-${table}-${today()}.csv"`)
      .send(tableCsv(db, table));
  });

  /** Load an export into an install that has not been set up. */
  app.post("/api/restore", { bodyLimit: RESTORE_BODY_LIMIT }, (request, reply) => {
    const input = parseBody(restoreSchema, request.body);
    if (input.file === undefined)
      throw new HttpError(400, "Choose an export file to restore", "file");
    return reply.code(201).send(restoreExport(db, input.file, input.siteId));
  });
}
