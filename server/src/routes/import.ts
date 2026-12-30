import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Db } from "../db.js";
import { parseBody, requireContext } from "../http.js";
import { applyImport, IMPORT_TEMPLATE, planImport } from "../import.js";
import { siteCodeOf } from "./lots.js";

const bodySchema = z.object({ csv: z.string({ error: "Choose a CSV file to import" }) }).strict();

const count = (value: number, one: string, many: string) =>
  value === 1 ? `1 ${one}` : `${value} ${many}`;

export function registerImportRoutes(app: FastifyInstance, db: Db): void {
  /** The blank template: the header row, ready to fill in. */
  app.get("/api/import/template", (_request, reply) =>
    reply
      .header("Content-Type", "text/csv; charset=utf-8")
      .header("Content-Disposition", 'attachment; filename="seed-cache-import-template.csv"')
      .send(IMPORT_TEMPLATE),
  );

  /** What a file would create, and every problem in it. Saves nothing. */
  app.post("/api/import/preview", (request) => {
    requireContext(db);
    return planImport(db, parseBody(bodySchema, request.body).csv);
  });

  /** Save a file. Refused, with nothing saved, if any row has a problem. */
  app.post("/api/import", (request, reply) => {
    const context = requireContext(db);
    const plan = planImport(db, parseBody(bodySchema, request.body).csv);
    if (plan.errors.length > 0) {
      const rows = new Set(plan.errors.map((error) => error.row)).size;
      return reply.code(400).send({
        error: `${count(rows, "row has", "rows have")} a problem. Nothing was saved.`,
        errors: plan.errors,
      });
    }
    const summary = applyImport(db, plan, siteCodeOf(db, context.siteId), context);
    return reply.code(201).send(summary);
  });
}
