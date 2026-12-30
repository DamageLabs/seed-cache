import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Db } from "../db.js";
import { isRealDate, optionalText, today } from "../fields.js";
import { HttpError, parseBody, requireContext } from "../http.js";
import { containerQuantity, tidy } from "../quantity.js";
import { getLive, insertRow, type WriteContext } from "../store.js";
import { requireLot } from "./lots.js";

/**
 * The ledger: every change to what a container holds is a new entry. There
 * is no route that edits or removes one; a mistake is put right with a
 * correction.
 */

interface TransactionRow {
  id: string;
  created_at: string;
  quantity_change: number;
  reason: string;
  occurred_on: string;
  note: string | null;
  transfer_id: string | null;
  other_container_id: string | null;
  other_container_code: string | null;
}

const QUANTITY_MESSAGE = "Quantity must be more than 0";
const COUNT_MESSAGE = "Counted amount must be 0 or more";
const DATE_MESSAGE = "Date must be a date, such as 2026-04-15";

const quantity = z.number({ error: QUANTITY_MESSAGE }).gt(0, QUANTITY_MESSAGE);

/** When it happened. Left out for today; never ahead of today. */
const occurredOn = z
  .string({ error: DATE_MESSAGE })
  .regex(/^\d{4}-\d{2}-\d{2}$/, DATE_MESSAGE)
  .refine(isRealDate, DATE_MESSAGE)
  .refine((value) => value <= dayAfter(today()), "Date cannot be in the future")
  .optional();

const note = optionalText("Note").optional();

const withdrawalSchema = z
  .object({
    quantity,
    reason: z.enum(["sown", "given_away", "discarded"], {
      error: "Reason must be sown, given away, or discarded",
    }),
    occurredOn,
    note,
  })
  .strict();

const additionSchema = z.object({ quantity, occurredOn, note }).strict();

const transferSchema = z
  .object({
    quantity,
    toContainerId: z
      .string({ error: "Choose a container to move seed to" })
      .min(1, "Choose a container to move seed to"),
    occurredOn,
    note,
  })
  .strict();

const correctionSchema = z
  .object({
    countedQuantity: z.number({ error: COUNT_MESSAGE }).min(0, COUNT_MESSAGE),
    occurredOn,
    note,
  })
  .strict();

/**
 * One day of slack on "not in the future", for a phone whose clock or time
 * zone has it a day ahead of the server.
 */
function dayAfter(date: string): string {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

function requireContainer(db: Db, id: string) {
  const row = getLive<{ lot_id: string }>(db, "container", id);
  if (!row) throw new HttpError(404, "That container does not exist");
  const lot = requireLot(db, row.lot_id);
  const container = lot.containers.find((candidate) => candidate.id === id);
  if (!container) throw new HttpError(404, "That container does not exist");
  return { lot, container };
}

/** A lot counted in seeds cannot hold part of a seed. */
function checkWhole(unit: string, value: number, field: string): void {
  if (unit === "seeds" && !Number.isInteger(value)) {
    throw new HttpError(400, "A lot counted in seeds needs a whole number", field);
  }
}

function describe(amount: number, unit: string): string {
  return unit === "grams" ? `${amount} g` : `${amount} ${amount === 1 ? "seed" : "seeds"}`;
}

/** Nothing can take a container below zero. */
function checkHolds(db: Db, containerId: string, amount: number, unit: string): void {
  const held = containerQuantity(db, containerId);
  if (amount > held) {
    throw new HttpError(
      400,
      held <= 0 ? "This container is empty" : `This container holds only ${describe(held, unit)}`,
      "quantity",
    );
  }
}

function writeEntry(
  db: Db,
  context: WriteContext,
  entry: {
    containerId: string;
    change: number;
    reason: string;
    occurredOn: string | undefined;
    note: string | null | undefined;
    transferId?: string;
  },
): void {
  insertRow(
    db,
    "ledger_transaction",
    {
      container_id: entry.containerId,
      quantity_change: tidy(entry.change),
      reason: entry.reason,
      occurred_on: entry.occurredOn ?? today(),
      note: entry.note ?? null,
      transfer_id: entry.transferId ?? null,
    },
    context,
  );
}

/** A container with its lot, the lot's other containers, and its history. */
function readContainer(db: Db, id: string) {
  const { lot, container } = requireContainer(db, id);
  const rows = db
    .prepare(
      `SELECT entry.id, entry.created_at, entry.quantity_change, entry.reason,
              entry.occurred_on, entry.note, entry.transfer_id,
              other.container_id AS other_container_id, held.code AS other_container_code
       FROM ledger_transaction entry
       LEFT JOIN ledger_transaction other
         ON other.transfer_id = entry.transfer_id AND other.id <> entry.id
        AND other.deleted_at IS NULL
       LEFT JOIN container held ON held.id = other.container_id
       WHERE entry.container_id = ? AND entry.deleted_at IS NULL
       ORDER BY entry.occurred_on, entry.created_at, entry.rowid`,
    )
    .all(id) as TransactionRow[];

  // Oldest first to carry the balance forward, then shown newest first.
  let balance = 0;
  const history = rows.map((row) => {
    balance = tidy(balance + row.quantity_change);
    return {
      // Plantings and germination tests will be listed here too, as their own kinds.
      kind: "transaction" as const,
      id: row.id,
      occurredOn: row.occurred_on,
      reason: row.reason,
      quantityChange: row.quantity_change,
      balance,
      note: row.note,
      otherContainerId: row.other_container_id,
      otherContainerCode: row.other_container_code,
    };
  });

  return {
    ...container,
    lot: {
      id: lot.id,
      code: lot.code,
      varietyId: lot.varietyId,
      varietyName: lot.varietyName,
      cropName: lot.cropName,
      harvestYear: lot.harvestYear,
      unit: lot.unit,
    },
    /** The lot's other containers: where a transfer can go. */
    siblings: lot.containers
      .filter((candidate) => candidate.id !== id)
      .map(({ id: siblingId, code, locationName, siteName, quantity: held }) => ({
        id: siblingId,
        code,
        locationName,
        siteName,
        quantity: held,
      })),
    history: history.reverse(),
  };
}

export function registerLedgerRoutes(app: FastifyInstance, db: Db): void {
  type WithId = { Params: { id: string } };

  app.get<WithId>("/api/containers/:id", (request) => readContainer(db, request.params.id));

  /** Take seed out: sown without a planting record, given away, or discarded. */
  app.post<WithId>("/api/containers/:id/withdrawals", (request, reply) => {
    const context = requireContext(db);
    const { id } = request.params;
    const { lot } = requireContainer(db, id);
    const input = parseBody(withdrawalSchema, request.body);
    checkWhole(lot.unit, input.quantity, "quantity");
    db.transaction(() => {
      checkHolds(db, id, input.quantity, lot.unit);
      writeEntry(db, context, {
        containerId: id,
        change: -input.quantity,
        reason: input.reason,
        occurredOn: input.occurredOn,
        note: input.note,
      });
    })();
    return reply.code(201).send(readContainer(db, id));
  });

  /** Put seed in: more of the same lot arriving after the container was made. */
  app.post<WithId>("/api/containers/:id/additions", (request, reply) => {
    const context = requireContext(db);
    const { id } = request.params;
    const { lot } = requireContainer(db, id);
    const input = parseBody(additionSchema, request.body);
    checkWhole(lot.unit, input.quantity, "quantity");
    writeEntry(db, context, {
      containerId: id,
      change: input.quantity,
      reason: "received",
      occurredOn: input.occurredOn,
      note: input.note,
    });
    return reply.code(201).send(readContainer(db, id));
  });

  /** Move seed to another container of the same lot, as a pair of entries. */
  app.post<WithId>("/api/containers/:id/transfers", (request, reply) => {
    const context = requireContext(db);
    const { id } = request.params;
    const { lot } = requireContainer(db, id);
    const input = parseBody(transferSchema, request.body);
    checkWhole(lot.unit, input.quantity, "quantity");
    if (input.toContainerId === id) {
      throw new HttpError(400, "Choose a different container to move seed to", "toContainerId");
    }
    if (!lot.containers.some((candidate) => candidate.id === input.toContainerId)) {
      throw new HttpError(
        400,
        "Seed can only be moved to another container of the same lot",
        "toContainerId",
      );
    }
    db.transaction(() => {
      checkHolds(db, id, input.quantity, lot.unit);
      const transferId = randomUUID();
      const shared = { reason: "transfer", occurredOn: input.occurredOn, note: input.note };
      writeEntry(db, context, { ...shared, containerId: id, change: -input.quantity, transferId });
      writeEntry(db, context, {
        ...shared,
        containerId: input.toContainerId,
        change: input.quantity,
        transferId,
      });
    })();
    return reply.code(201).send(readContainer(db, id));
  });

  /** Set the record to what was counted, by writing the difference. */
  app.post<WithId>("/api/containers/:id/corrections", (request, reply) => {
    const context = requireContext(db);
    const { id } = request.params;
    const { lot } = requireContainer(db, id);
    const input = parseBody(correctionSchema, request.body);
    checkWhole(lot.unit, input.countedQuantity, "countedQuantity");
    db.transaction(() => {
      const change = tidy(input.countedQuantity - containerQuantity(db, id));
      if (change === 0) {
        throw new HttpError(
          400,
          "That is what the record already shows, so there is nothing to correct",
          "countedQuantity",
        );
      }
      writeEntry(db, context, {
        containerId: id,
        change,
        reason: "correction",
        occurredOn: input.occurredOn,
        note: input.note,
      });
    })();
    return reply.code(201).send(readContainer(db, id));
  });
}
