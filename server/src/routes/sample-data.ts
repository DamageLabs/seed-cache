import type { FastifyInstance } from "fastify";
import type { Db } from "../db.js";
import { HttpError } from "../http.js";
import { removeSampleData, SampleDataError } from "../sample-data.js";

export function registerSampleDataRoutes(app: FastifyInstance, db: Db): void {
  /** Take out the sample inventory. Loading it is done from the command line. */
  app.delete("/api/sample-data", (_request, reply) => {
    try {
      removeSampleData(db);
    } catch (error) {
      if (error instanceof SampleDataError) throw new HttpError(409, error.message);
      throw error;
    }
    return reply.code(204).send();
  });
}
