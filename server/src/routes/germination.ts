import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Db } from "../db.js";
import { pastDateField, today } from "../fields.js";
import { HttpError, parseBody, requireContext } from "../http.js";
import { containerQuantity, seedCount, seedsAsQuantity } from "../quantity.js";
import { getLive, insertRow, type Row, softDelete, updateRow } from "../store.js";
import { requireLot } from "./lots.js";

/**
 * Germination tests. A test deducts its own seeds from the container they
 * came from and writes no ledger entry, so changing the number tested changes
 * the deduction and removing the test gives the seeds back.
 */

interface TestRow {
  id: string;
  lot_id: string;
  container_id: string;
  seeds_tested: number;
  seeds_sprouted: number;
}

const TESTED_MESSAGE = "Seeds tested must be a whole number, 1 or more";
const SPROUTED_MESSAGE = "Seeds sprouted must be a whole number, 0 or more";

const seedsTested = z
  .number({ error: TESTED_MESSAGE })
  .int(TESTED_MESSAGE)
  .min(1, TESTED_MESSAGE)
  .max(10000, "Seeds tested must be no more than 10000");
const seedsSprouted = z
  .number({ error: SPROUTED_MESSAGE })
  .int(SPROUTED_MESSAGE)
  .min(0, SPROUTED_MESSAGE);

const createSchema = z
  .object({
    containerId: z
      .string({ error: "Choose the container the seeds came from" })
      .min(1, "Choose the container the seeds came from"),
    /** Left out for today. */
    testedOn: pastDateField.optional(),
    seedsTested,
    seedsSprouted,
  })
  .strict();

const updateSchema = z
  .object({
    testedOn: pastDateField.optional(),
    seedsTested: seedsTested.optional(),
    seedsSprouted: seedsSprouted.optional(),
  })
  .strict();

function checkSprouted(tested: number, sprouted: number): void {
  if (sprouted > tested) {
    throw new HttpError(400, "Seeds sprouted cannot be more than seeds tested", "seedsSprouted");
  }
}

/**
 * A test cannot use more seed than its container holds. `already` is what
 * the test being edited has deducted so far, which is its to reuse.
 */
function checkHolds(
  db: Db,
  containerId: string,
  seeds: number,
  already: number,
  lot: { unit: string; seedsPerGramUsed: number | null },
): void {
  const needed = seedsAsQuantity(seeds, lot.unit, lot.seedsPerGramUsed);
  // With no seeds per gram the weight used is not known, and nothing is deducted.
  if (needed === null) return;
  const available = containerQuantity(db, containerId) + already;
  if (needed <= available) return;
  const seedsAvailable = seedCount(available, lot.unit, lot.seedsPerGramUsed) ?? 0;
  const count = `${seedsAvailable} ${seedsAvailable === 1 ? "seed" : "seeds"}`;
  throw new HttpError(
    400,
    available <= 0
      ? "This container is empty"
      : `This container holds only ${lot.unit === "grams" ? "about " : ""}${count}`,
    "seedsTested",
  );
}

export function registerGerminationRoutes(app: FastifyInstance, db: Db): void {
  type WithId = { Params: { id: string } };

  app.post<WithId>("/api/lots/:id/germination-tests", (request, reply) => {
    const context = requireContext(db);
    const lot = requireLot(db, request.params.id);
    const input = parseBody(createSchema, request.body);
    if (!lot.containers.some((container) => container.id === input.containerId)) {
      throw new HttpError(400, "Choose one of this lot's containers", "containerId");
    }
    checkSprouted(input.seedsTested, input.seedsSprouted);
    db.transaction(() => {
      checkHolds(db, input.containerId, input.seedsTested, 0, lot);
      insertRow(
        db,
        "germination_test",
        {
          lot_id: lot.id,
          container_id: input.containerId,
          tested_on: input.testedOn ?? today(),
          seeds_tested: input.seedsTested,
          seeds_sprouted: input.seedsSprouted,
        },
        context,
      );
    })();
    return reply.code(201).send(requireLot(db, lot.id));
  });

  // The container is not changed here: remove the test and record it again.
  app.patch<WithId>("/api/germination-tests/:id", (request) => {
    const context = requireContext(db);
    const { id } = request.params;
    const test = getLive<TestRow>(db, "germination_test", id);
    if (!test) throw new HttpError(404, "That germination test does not exist");
    const input = parseBody(updateSchema, request.body);
    const lot = requireLot(db, test.lot_id);
    const tested = input.seedsTested ?? test.seeds_tested;
    checkSprouted(tested, input.seedsSprouted ?? test.seeds_sprouted);
    db.transaction(() => {
      if (tested > test.seeds_tested) {
        const already = seedsAsQuantity(test.seeds_tested, lot.unit, lot.seedsPerGramUsed) ?? 0;
        checkHolds(db, test.container_id, tested, already, lot);
      }
      const columns: Row = {};
      if (input.testedOn !== undefined) columns.tested_on = input.testedOn;
      if (input.seedsTested !== undefined) columns.seeds_tested = input.seedsTested;
      if (input.seedsSprouted !== undefined) columns.seeds_sprouted = input.seedsSprouted;
      updateRow(db, "germination_test", id, columns, context);
    })();
    return requireLot(db, test.lot_id);
  });

  app.delete<WithId>("/api/germination-tests/:id", (request, reply) => {
    const context = requireContext(db);
    const { id } = request.params;
    if (!getLive(db, "germination_test", id)) {
      throw new HttpError(404, "That germination test does not exist");
    }
    softDelete(db, "germination_test", id, context);
    return reply.code(204).send();
  });
}
