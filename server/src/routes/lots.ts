import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { nextContainerCode, nextLotCode } from "../codes.js";
import type { Db } from "../db.js";
import { dateField, optionalText, today } from "../fields.js";
import {
  estimateGermination,
  type GerminationBasis,
  multiplierFor,
  type StorageMultipliers,
  weightedRate,
} from "../germination-estimate.js";
import { HttpError, parseBody, requireContext } from "../http.js";
import { containerQuantities, seedCount, seedsAsQuantity, sumQuantities } from "../quantity.js";
import { getSettings } from "../settings.js";
import {
  getLive,
  insertRow,
  type Row,
  softDelete,
  updateRow,
  type WriteContext,
} from "../store.js";

interface LotRow {
  id: string;
  code: string;
  variety_id: string;
  variety_name: string;
  crop_id: string;
  crop_name: string;
  crop_seeds_per_gram: number | null;
  crop_fresh_germination_rate: number | null;
  crop_storage_life_years: number | null;
  source_type: string | null;
  source_name: string | null;
  harvest_year: number;
  unit: "grams" | "seeds";
  seeds_per_gram: number | null;
  plants_saved_from: number | null;
}

interface TestRow {
  id: string;
  created_at: string;
  lot_id: string;
  container_id: string;
  container_code: string;
  tested_on: string;
  seeds_tested: number;
  seeds_sprouted: number;
}

interface ContainerRow {
  id: string;
  code: string;
  lot_id: string;
  location_id: string;
  location_name: string;
  storage_type: string;
  site_id: string;
  site_code: string;
  site_name: string;
  seal_date: string | null;
  desiccant_date: string | null;
}

const UNIT_MESSAGE = "Unit must be grams or seeds";
const YEAR_MESSAGE = "Harvest year must be a year, such as 2024";
const QUANTITY_MESSAGE = "Quantity must be more than 0";
const PLANTS_MESSAGE = "Plants saved from must be a whole number, 1 or more";
const SEEDS_PER_GRAM_MESSAGE = "Seeds per gram must be more than 0";

const lotFields = {
  varietyId: z.string({ error: "Variety is required" }).min(1, "Variety is required"),
  sourceType: z
    .enum(["bought", "traded", "saved"], { error: "Source must be bought, traded, or saved" })
    .nullable(),
  sourceName: optionalText("Source name"),
  seedsPerGram: z
    .number({ error: SEEDS_PER_GRAM_MESSAGE })
    .gt(0, SEEDS_PER_GRAM_MESSAGE)
    .max(100000, "Seeds per gram must be no more than 100000")
    .nullable(),
  plantsSavedFrom: z
    .number({ error: PLANTS_MESSAGE })
    .int(PLANTS_MESSAGE)
    .min(1, PLANTS_MESSAGE)
    .nullable(),
};

const containerFields = {
  locationId: z.string({ error: "Location is required" }).min(1, "Location is required"),
  sealDate: dateField("Seal date"),
  desiccantDate: dateField("Desiccant date"),
};

/** A new container, with the seed it starts with, if any. */
const containerCreateSchema = z
  .object({
    locationId: containerFields.locationId,
    /** In the lot's unit. Left out or null for a container that starts empty. */
    quantity: z.number({ error: QUANTITY_MESSAGE }).gt(0, QUANTITY_MESSAGE).nullable().optional(),
    sealDate: containerFields.sealDate.optional(),
    desiccantDate: containerFields.desiccantDate.optional(),
  })
  .strict();

const containerUpdateSchema = z
  .object({
    locationId: containerFields.locationId.optional(),
    sealDate: containerFields.sealDate.optional(),
    desiccantDate: containerFields.desiccantDate.optional(),
  })
  .strict();

const lotCreateSchema = z
  .object({
    varietyId: lotFields.varietyId,
    harvestYear: z
      .number({ error: YEAR_MESSAGE })
      .int(YEAR_MESSAGE)
      .min(1900, YEAR_MESSAGE)
      .refine(
        (year) => year <= new Date().getFullYear() + 1,
        "Harvest year cannot be that far ahead",
      ),
    unit: z.enum(["grams", "seeds"], { error: UNIT_MESSAGE }),
    sourceType: lotFields.sourceType.optional(),
    sourceName: lotFields.sourceName.optional(),
    seedsPerGram: lotFields.seedsPerGram.optional(),
    plantsSavedFrom: lotFields.plantsSavedFrom.optional(),
    containers: z
      .array(containerCreateSchema, { error: "Containers must be a list" })
      .max(50, "A lot can be created with at most 50 containers")
      .optional(),
  })
  .strict();

const lotUpdateSchema = z
  .object({
    varietyId: lotFields.varietyId.optional(),
    sourceType: lotFields.sourceType.optional(),
    sourceName: lotFields.sourceName.optional(),
    seedsPerGram: lotFields.seedsPerGram.optional(),
    plantsSavedFrom: lotFields.plantsSavedFrom.optional(),
  })
  .strict();

type ContainerInput = z.infer<typeof containerCreateSchema>;

const SELECT_LOTS = `
  SELECT lot.id, lot.code, lot.variety_id, variety.name AS variety_name,
         crop.id AS crop_id, crop.name AS crop_name, crop.seeds_per_gram AS crop_seeds_per_gram,
         crop.fresh_germination_rate AS crop_fresh_germination_rate,
         crop.storage_life_years AS crop_storage_life_years,
         lot.source_type, lot.source_name, lot.harvest_year, lot.unit, lot.seeds_per_gram,
         lot.plants_saved_from
  FROM lot
  JOIN variety ON variety.id = lot.variety_id
  JOIN crop ON crop.id = variety.crop_id
  WHERE lot.deleted_at IS NULL`;

const SELECT_CONTAINERS = `
  SELECT container.id, container.code, container.lot_id, container.location_id,
         location.name AS location_name, location.storage_type, site.id AS site_id, site.code AS site_code,
         site.name AS site_name, container.seal_date, container.desiccant_date
  FROM container
  JOIN location ON location.id = container.location_id
  JOIN site ON site.id = location.site_id
  WHERE container.deleted_at IS NULL`;

/** Newest test first. A removed container's tests still count for the lot. */
const SELECT_TESTS = `
  SELECT test.id, test.created_at, test.lot_id, test.container_id,
         container.code AS container_code, test.tested_on, test.seeds_tested, test.seeds_sprouted
  FROM germination_test test
  JOIN container ON container.id = test.container_id
  WHERE test.deleted_at IS NULL`;
const TEST_ORDER = "ORDER BY test.tested_on DESC, test.created_at DESC, test.rowid DESC";

function serializeLot(
  lot: LotRow,
  containers: ContainerRow[],
  quantities: Map<string, number>,
  tests: TestRow[],
  ageing: Ageing,
) {
  // The lot's own figure wins; the crop's is the fallback.
  const seedsPerGram = lot.seeds_per_gram ?? lot.crop_seeds_per_gram;
  // Estimates start from the latest test, which is first in the list.
  const newest = tests[0];
  const estimate = (storageType: string) =>
    estimateGermination({
      freshRate: lot.crop_fresh_germination_rate,
      storageLifeYears: lot.crop_storage_life_years,
      harvestYear: lot.harvest_year,
      latestTest: newest
        ? { rate: newest.seeds_sprouted / newest.seeds_tested, testedOn: newest.tested_on }
        : null,
      storageMultiplier: multiplierFor(storageType, ageing.settings),
      on: ageing.on,
    });
  const held = containers
    .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }))
    .map((container) => {
      const quantity = quantities.get(container.id) ?? 0;
      return {
        id: container.id,
        code: container.code,
        lotId: container.lot_id,
        locationId: container.location_id,
        locationName: container.location_name,
        siteId: container.site_id,
        siteCode: container.site_code,
        siteName: container.site_name,
        sealDate: container.seal_date,
        desiccantDate: container.desiccant_date,
        quantity,
        seedCount: seedCount(quantity, lot.unit, seedsPerGram),
        isEmpty: quantity <= 0,
        storageType: container.storage_type,
        /** Estimated for today, where the container is kept now. Null when not known. */
        germinationRate: estimate(container.storage_type)?.rate ?? null,
      };
    });
  const quantity = sumQuantities(held.map((container) => container.quantity));
  const germinationTests = tests.map((test) => ({
    id: test.id,
    createdAt: test.created_at,
    containerId: test.container_id,
    containerCode: test.container_code,
    testedOn: test.tested_on,
    seedsTested: test.seeds_tested,
    seedsSprouted: test.seeds_sprouted,
    rate: test.seeds_sprouted / test.seeds_tested,
    /** What the test took from its container, in the lot's unit; null when not known. */
    deduction: seedsAsQuantity(test.seeds_tested, lot.unit, seedsPerGram),
  }));
  // The lot's rate is its containers' estimates, weighted by what each holds.
  // A lot with no containers is estimated as if kept at room temperature.
  const latest = germinationTests[0];
  const germinationRate =
    held.length > 0
      ? weightedRate(
          held.map(({ germinationRate: rate, quantity: amount }) => ({ rate, quantity: amount })),
        )
      : (estimate("room")?.rate ?? null);
  return {
    id: lot.id,
    code: lot.code,
    varietyId: lot.variety_id,
    varietyName: lot.variety_name,
    cropId: lot.crop_id,
    cropName: lot.crop_name,
    sourceType: lot.source_type,
    sourceName: lot.source_name,
    harvestYear: lot.harvest_year,
    unit: lot.unit,
    seedsPerGram: lot.seeds_per_gram,
    /** The figure counts are worked out with: the lot's, or else the crop's. */
    seedsPerGramUsed: seedsPerGram,
    plantsSavedFrom: lot.plants_saved_from,
    germinationRate,
    /** Whether the estimate starts from a test of this lot or from the crop's figure. */
    germinationBasis: (latest
      ? "tested"
      : germinationRate === null
        ? null
        : "estimated") as GerminationBasis | null,
    lastTestedOn: latest?.testedOn ?? null,
    /** What the latest test found, before any ageing since. */
    lastTestRate: latest?.rate ?? null,
    germinationTests,
    quantity,
    seedCount: seedCount(quantity, lot.unit, seedsPerGram),
    isEmpty: quantity <= 0,
    containers: held,
  };
}

/** What an estimate needs besides the lot: the storage multipliers and the date. */
interface Ageing {
  settings: StorageMultipliers;
  on: string;
}

const ageingNow = (db: Db): Ageing => ({ settings: getSettings(db), on: today() });

export function readLots(db: Db) {
  const ageing = ageingNow(db);
  const lots = db.prepare(SELECT_LOTS).all() as LotRow[];
  const containers = db.prepare(SELECT_CONTAINERS).all() as ContainerRow[];
  const tests = db.prepare(`${SELECT_TESTS} ${TEST_ORDER}`).all() as TestRow[];
  const quantities = containerQuantities(db);
  const byLot = new Map<string, ContainerRow[]>();
  for (const container of containers) {
    const list = byLot.get(container.lot_id) ?? [];
    list.push(container);
    byLot.set(container.lot_id, list);
  }
  const testsByLot = new Map<string, TestRow[]>();
  for (const test of tests) {
    const list = testsByLot.get(test.lot_id) ?? [];
    list.push(test);
    testsByLot.set(test.lot_id, list);
  }
  return lots
    .sort(
      (a, b) =>
        a.crop_name.localeCompare(b.crop_name) ||
        a.variety_name.localeCompare(b.variety_name) ||
        b.harvest_year - a.harvest_year ||
        a.code.localeCompare(b.code),
    )
    .map((lot) =>
      serializeLot(lot, byLot.get(lot.id) ?? [], quantities, testsByLot.get(lot.id) ?? [], ageing),
    );
}

function readLot(db: Db, id: string) {
  const lot = db.prepare(`${SELECT_LOTS} AND lot.id = ?`).get(id) as LotRow | undefined;
  if (!lot) return undefined;
  const containers = db
    .prepare(`${SELECT_CONTAINERS} AND container.lot_id = ?`)
    .all(id) as ContainerRow[];
  const tests = db
    .prepare(`${SELECT_TESTS} AND test.lot_id = ? ${TEST_ORDER}`)
    .all(id) as TestRow[];
  return serializeLot(lot, containers, containerQuantities(db), tests, ageingNow(db));
}

export function requireLot(db: Db, id: string) {
  const lot = readLot(db, id);
  if (!lot) throw new HttpError(404, "That lot does not exist");
  return lot;
}

export function siteCodeOf(db: Db, siteId: string): string {
  const site = db.prepare("SELECT code FROM site WHERE id = ?").get(siteId) as
    | { code: string }
    | undefined;
  if (!site) throw new HttpError(409, "Set up this install before making changes");
  return site.code;
}

/** Seed lots counted in seeds cannot hold part of a seed. */
function checkContainer(db: Db, input: ContainerInput, unit: string, field: string): void {
  if (!getLive(db, "location", input.locationId)) {
    throw new HttpError(400, "That location does not exist", `${field}locationId`);
  }
  if (unit === "seeds" && input.quantity != null && !Number.isInteger(input.quantity)) {
    throw new HttpError(400, "A lot counted in seeds needs a whole number", `${field}quantity`);
  }
}

/**
 * Create a container and, if it starts with seed, its opening ledger entry.
 * The entry is dated today unless `openedOn` says the seed was held earlier.
 */
export function createContainer(
  db: Db,
  lot: { id: string; code: string },
  input: ContainerInput,
  siteCode: string,
  context: WriteContext,
  openedOn: string = today(),
): string {
  const id = insertRow(
    db,
    "container",
    {
      lot_id: lot.id,
      code: nextContainerCode(db, lot.id, lot.code, siteCode),
      location_id: input.locationId,
      seal_date: input.sealDate ?? null,
      desiccant_date: input.desiccantDate ?? null,
    },
    context,
  );
  if (input.quantity != null) {
    insertRow(
      db,
      "ledger_transaction",
      {
        container_id: id,
        quantity_change: input.quantity,
        reason: "initial",
        occurred_on: openedOn,
      },
      context,
    );
  }
  return id;
}

export function registerLotRoutes(app: FastifyInstance, db: Db): void {
  app.get("/api/lots", () => readLots(db));

  app.get<{ Params: { id: string } }>("/api/lots/:id", (request) =>
    requireLot(db, request.params.id),
  );

  app.post("/api/lots", (request, reply) => {
    const context = requireContext(db);
    const input = parseBody(lotCreateSchema, request.body);
    if (!getLive(db, "variety", input.varietyId)) {
      throw new HttpError(400, "That variety does not exist", "varietyId");
    }
    const containers = input.containers ?? [];
    containers.forEach((container, index) => {
      checkContainer(db, container, input.unit, `containers.${index}.`);
    });

    const siteCode = siteCodeOf(db, context.siteId);
    // One transaction, so a lot never exists without the containers asked for.
    const id = db.transaction(() => {
      const code = nextLotCode(db, siteCode, input.harvestYear);
      const lotId = insertRow(
        db,
        "lot",
        {
          variety_id: input.varietyId,
          code,
          source_type: input.sourceType ?? null,
          source_name: input.sourceName ?? null,
          harvest_year: input.harvestYear,
          unit: input.unit,
          seeds_per_gram: input.seedsPerGram ?? null,
          plants_saved_from: input.plantsSavedFrom ?? null,
        },
        context,
      );
      for (const container of containers) {
        createContainer(db, { id: lotId, code }, container, siteCode, context);
      }
      return lotId;
    })();
    return reply.code(201).send(requireLot(db, id));
  });

  app.patch<{ Params: { id: string } }>("/api/lots/:id", (request) => {
    const context = requireContext(db);
    const { id } = request.params;
    const body = (request.body ?? {}) as Record<string, unknown>;
    if ("unit" in body) {
      throw new HttpError(400, "A lot's unit cannot be changed after it is created", "unit");
    }
    if ("harvestYear" in body) {
      throw new HttpError(
        400,
        "A lot's harvest year cannot be changed, because it is part of the lot code",
        "harvestYear",
      );
    }
    const input = parseBody(lotUpdateSchema, body);
    requireLot(db, id);
    if (input.varietyId !== undefined && !getLive(db, "variety", input.varietyId)) {
      throw new HttpError(400, "That variety does not exist", "varietyId");
    }
    const columns: Row = {};
    if (input.varietyId !== undefined) columns.variety_id = input.varietyId;
    if (input.sourceType !== undefined) columns.source_type = input.sourceType;
    if (input.sourceName !== undefined) columns.source_name = input.sourceName;
    if (input.seedsPerGram !== undefined) columns.seeds_per_gram = input.seedsPerGram;
    if (input.plantsSavedFrom !== undefined) columns.plants_saved_from = input.plantsSavedFrom;
    updateRow(db, "lot", id, columns, context);
    return requireLot(db, id);
  });

  app.delete<{ Params: { id: string } }>("/api/lots/:id", (request, reply) => {
    const context = requireContext(db);
    const lot = requireLot(db, request.params.id);
    if (lot.containers.length > 0) {
      throw new HttpError(409, "Remove this lot's containers before removing the lot");
    }
    softDelete(db, "lot", lot.id, context);
    return reply.code(204).send();
  });

  app.post<{ Params: { id: string } }>("/api/lots/:id/containers", (request, reply) => {
    const context = requireContext(db);
    const lot = requireLot(db, request.params.id);
    const input = parseBody(containerCreateSchema, request.body);
    checkContainer(db, input, lot.unit, "");
    const siteCode = siteCodeOf(db, context.siteId);
    db.transaction(() => createContainer(db, lot, input, siteCode, context))();
    return reply.code(201).send(requireLot(db, lot.id));
  });

  // Moving a container is an edit: it writes no ledger entry.
  app.patch<{ Params: { id: string } }>("/api/containers/:id", (request) => {
    const context = requireContext(db);
    const { id } = request.params;
    const input = parseBody(containerUpdateSchema, request.body);
    const container = getLive<{ lot_id: string }>(db, "container", id);
    if (!container) throw new HttpError(404, "That container does not exist");
    if (input.locationId !== undefined && !getLive(db, "location", input.locationId)) {
      throw new HttpError(400, "That location does not exist", "locationId");
    }
    const columns: Row = {};
    if (input.locationId !== undefined) columns.location_id = input.locationId;
    if (input.sealDate !== undefined) columns.seal_date = input.sealDate;
    if (input.desiccantDate !== undefined) columns.desiccant_date = input.desiccantDate;
    updateRow(db, "container", id, columns, context);
    return requireLot(db, container.lot_id);
  });

  app.delete<{ Params: { id: string } }>("/api/containers/:id", (request, reply) => {
    const context = requireContext(db);
    const { id } = request.params;
    const container = getLive<{ lot_id: string }>(db, "container", id);
    if (!container) throw new HttpError(404, "That container does not exist");
    const lot = requireLot(db, container.lot_id);
    const held = lot.containers.find((candidate) => candidate.id === id);
    // A container created by mistake has only its opening entry and can go.
    const history = db
      .prepare(
        `SELECT count(*) AS entries, sum(reason <> 'initial') AS later
         FROM ledger_transaction WHERE container_id = ? AND deleted_at IS NULL`,
      )
      .get(id) as { entries: number; later: number | null };
    const tests = db
      .prepare(
        "SELECT count(*) AS tests FROM germination_test WHERE container_id = ? AND deleted_at IS NULL",
      )
      .get(id) as { tests: number };
    const untouched = (history.later ?? 0) === 0 && history.entries <= 1 && tests.tests === 0;
    if (!held?.isEmpty && !untouched) {
      throw new HttpError(409, "Only an empty container can be removed");
    }
    softDelete(db, "container", id, context);
    return reply.code(204).send();
  });
}
