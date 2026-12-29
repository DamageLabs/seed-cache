import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Db } from "../db.js";
import { nameField, optionalText } from "../fields.js";
import { HttpError, parseBody, requireContext } from "../http.js";
import { getLive, insertRow, type Row, softDelete, updateRow } from "../store.js";

interface VarietyRow {
  id: string;
  crop_id: string;
  crop_name: string;
  name: string;
  species: string | null;
  pollination: string | null;
  days_to_maturity: number | null;
  spacing_in: number | null;
  lot_count: number;
}

interface LotRow {
  id: string;
  code: string;
  harvest_year: number;
  source_type: string | null;
  source_name: string | null;
  unit: string;
}

const DAYS_MESSAGE = "Days to maturity must be a whole number, 1 or more";
const SPACING_MESSAGE = "Spacing must be more than 0";

const varietyFields = {
  /** Kept apart from the crop: varieties cross within a species, not a crop. */
  species: optionalText("Species"),
  pollination: z
    .enum(["open_pollinated", "hybrid"], { error: "Type must be open-pollinated or hybrid" })
    .nullable(),
  daysToMaturity: z
    .number({ error: DAYS_MESSAGE })
    .int(DAYS_MESSAGE)
    .min(1, DAYS_MESSAGE)
    .max(1000, "Days to maturity must be no more than 1000")
    .nullable(),
  spacingIn: z
    .number({ error: SPACING_MESSAGE })
    .gt(0, SPACING_MESSAGE)
    .max(1000, "Spacing must be no more than 1000")
    .nullable(),
};

const cropIdField = z.string({ error: "Crop is required" }).min(1, "Crop is required");

const varietyCreateSchema = z
  .object({
    cropId: cropIdField,
    name: nameField("Name"),
    species: varietyFields.species.optional(),
    pollination: varietyFields.pollination.optional(),
    daysToMaturity: varietyFields.daysToMaturity.optional(),
    spacingIn: varietyFields.spacingIn.optional(),
  })
  .strict();

const varietyUpdateSchema = varietyCreateSchema.partial().strict();

type VarietyInput = z.infer<typeof varietyUpdateSchema>;

/** Live varieties with their crop's name and how many lots each has. */
const SELECT_VARIETIES = `
  SELECT variety.id, variety.crop_id, crop.name AS crop_name, variety.name, variety.species,
         variety.pollination, variety.days_to_maturity, variety.spacing_in,
         (SELECT count(*) FROM lot WHERE lot.variety_id = variety.id AND lot.deleted_at IS NULL)
           AS lot_count
  FROM variety
  JOIN crop ON crop.id = variety.crop_id
  WHERE variety.deleted_at IS NULL`;

function serializeVariety(row: VarietyRow) {
  return {
    id: row.id,
    cropId: row.crop_id,
    cropName: row.crop_name,
    name: row.name,
    species: row.species,
    pollination: row.pollination,
    daysToMaturity: row.days_to_maturity,
    spacingIn: row.spacing_in,
    lotCount: row.lot_count,
  };
}

function serializeLot(row: LotRow) {
  return {
    id: row.id,
    code: row.code,
    harvestYear: row.harvest_year,
    sourceType: row.source_type,
    sourceName: row.source_name,
    unit: row.unit,
  };
}

function toColumns(input: VarietyInput): Row {
  const columns: Row = {};
  if (input.cropId !== undefined) columns.crop_id = input.cropId;
  if (input.name !== undefined) columns.name = input.name;
  if (input.species !== undefined) columns.species = input.species;
  if (input.pollination !== undefined) columns.pollination = input.pollination;
  if (input.daysToMaturity !== undefined) columns.days_to_maturity = input.daysToMaturity;
  if (input.spacingIn !== undefined) columns.spacing_in = input.spacingIn;
  return columns;
}

function readVariety(db: Db, id: string): VarietyRow | undefined {
  return db.prepare(`${SELECT_VARIETIES} AND variety.id = ?`).get(id) as VarietyRow | undefined;
}

function assertCropExists(db: Db, cropId: string): void {
  if (!getLive(db, "crop", cropId)) {
    throw new HttpError(400, "That crop does not exist", "cropId");
  }
}

/** Two varieties of one crop cannot share a name, ignoring case. */
function assertNameIsFree(db: Db, cropId: string, name: string, exceptId?: string): void {
  const clash = db
    .prepare(
      `SELECT id FROM variety
       WHERE crop_id = ? AND lower(name) = lower(?) AND deleted_at IS NULL`,
    )
    .get(cropId, name) as { id: string } | undefined;
  if (clash && clash.id !== exceptId) {
    throw new HttpError(409, `This crop already has a variety named "${name}"`, "name");
  }
}

export function registerVarietyRoutes(app: FastifyInstance, db: Db): void {
  app.get("/api/varieties", () =>
    (db.prepare(SELECT_VARIETIES).all() as VarietyRow[])
      .sort((a, b) => a.crop_name.localeCompare(b.crop_name) || a.name.localeCompare(b.name))
      .map(serializeVariety),
  );

  app.get<{ Params: { id: string } }>("/api/varieties/:id", (request) => {
    const row = readVariety(db, request.params.id);
    if (!row) throw new HttpError(404, "That variety does not exist");
    const lots = db
      .prepare(
        `SELECT id, code, harvest_year, source_type, source_name, unit FROM lot
         WHERE variety_id = ? AND deleted_at IS NULL
         ORDER BY harvest_year DESC, code`,
      )
      .all(row.id) as LotRow[];
    return { ...serializeVariety(row), lots: lots.map(serializeLot) };
  });

  app.post("/api/varieties", (request, reply) => {
    const context = requireContext(db);
    const input = parseBody(varietyCreateSchema, request.body);
    assertCropExists(db, input.cropId);
    assertNameIsFree(db, input.cropId, input.name);
    const id = insertRow(db, "variety", toColumns(input), context);
    const row = readVariety(db, id);
    if (!row) throw new HttpError(500, "The new variety could not be read back");
    return reply.code(201).send(serializeVariety(row));
  });

  app.patch<{ Params: { id: string } }>("/api/varieties/:id", (request) => {
    const context = requireContext(db);
    const { id } = request.params;
    const input = parseBody(varietyUpdateSchema, request.body);
    const current = readVariety(db, id);
    if (!current) throw new HttpError(404, "That variety does not exist");
    if (input.cropId !== undefined) assertCropExists(db, input.cropId);
    if (input.cropId !== undefined || input.name !== undefined) {
      assertNameIsFree(db, input.cropId ?? current.crop_id, input.name ?? current.name, id);
    }
    updateRow(db, "variety", id, toColumns(input), context);
    const row = readVariety(db, id);
    if (!row) throw new HttpError(404, "That variety does not exist");
    return serializeVariety(row);
  });

  app.delete<{ Params: { id: string } }>("/api/varieties/:id", (request, reply) => {
    const context = requireContext(db);
    const { id } = request.params;
    const current = readVariety(db, id);
    if (!current) throw new HttpError(404, "That variety does not exist");
    if (current.lot_count > 0) {
      throw new HttpError(409, "Remove this variety's lots before removing the variety");
    }
    softDelete(db, "variety", id, context);
    return reply.code(204).send();
  });
}
