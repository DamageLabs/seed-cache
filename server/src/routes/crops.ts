import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Db } from "../db.js";
import { nameField, optionalText } from "../fields.js";
import { HttpError, parseBody, requireContext } from "../http.js";
import { getLive, insertRow, listLive, type Row, softDelete, updateRow } from "../store.js";

interface CropRow {
  id: string;
  name: string;
  plants_per_person: number | null;
  seeds_per_plant: number | null;
  seeds_per_gram: number | null;
  fresh_germination_rate: number | null;
  storage_life_years: number | null;
  default_species: string | null;
  isolation_distance_ft: number | null;
  min_plants_for_seed: number | null;
  sowing_method: string | null;
  spring_offset_weeks: number | null;
  weeks_indoors: number;
  fall_suitable: number;
}

/** A figure that may be left blank. */
function optionalNumber(label: string, rule: { min?: number; above?: number; max?: number }) {
  const bounds =
    rule.above !== undefined
      ? `more than ${rule.above}`
      : rule.min !== undefined
        ? `${rule.min} or more`
        : "a number";
  const message =
    rule.max !== undefined
      ? `${label} must be ${bounds}, and no more than ${rule.max}`
      : `${label} must be ${bounds}`;
  let schema = z.number({ error: message });
  if (rule.above !== undefined) schema = schema.gt(rule.above, message);
  if (rule.min !== undefined) schema = schema.min(rule.min, message);
  if (rule.max !== undefined) schema = schema.max(rule.max, message);
  return schema.nullable();
}

const wholePlants = z
  .number({ error: "Minimum plants must be a whole number, 1 or more" })
  .int("Minimum plants must be a whole number, 1 or more")
  .min(1, "Minimum plants must be a whole number, 1 or more")
  .nullable();

const cropFields = {
  plantsPerPerson: optionalNumber("Plants per person", { min: 0, max: 10000 }),
  seedsPerPlant: optionalNumber("Seeds sown per plant", { above: 0, max: 1000 }),
  seedsPerGram: optionalNumber("Seeds per gram", { above: 0, max: 100000 }),
  freshGerminationRate: optionalNumber("Fresh germination", { min: 0, max: 1 }),
  storageLifeYears: optionalNumber("Storage life", { above: 0, max: 100 }),
  /** Offered as the species of a new variety. Null for crops that span several. */
  defaultSpecies: optionalText("Species"),
  isolationDistanceFt: optionalNumber("Isolation distance", { min: 0, max: 100000 }),
  minPlantsForSeed: wholePlants,
  sowingMethod: z
    .enum(["direct", "transplant"], { error: "Sowing method must be direct or transplant" })
    .nullable(),
  springOffsetWeeks: optionalNumber("Spring planting offset", { min: -26, max: 26 }),
  weeksIndoors: z
    .number({ error: "Weeks indoors must be 0 or more" })
    .min(0, "Weeks indoors must be 0 or more")
    .max(52, "Weeks indoors must be no more than 52"),
  fallSuitable: z.boolean({ error: "Fall planting must be yes or no" }),
};

const optionalCropFields = Object.fromEntries(
  Object.entries(cropFields).map(([name, schema]) => [name, schema.optional()]),
) as { [K in keyof typeof cropFields]: z.ZodOptional<(typeof cropFields)[K]> };

const cropCreateSchema = z.object({ name: nameField("Name"), ...optionalCropFields }).strict();
const cropUpdateSchema = z
  .object({ name: nameField("Name").optional(), ...optionalCropFields })
  .strict();

type CropInput = z.infer<typeof cropUpdateSchema>;

function serializeCrop(row: CropRow) {
  return {
    id: row.id,
    name: row.name,
    plantsPerPerson: row.plants_per_person,
    seedsPerPlant: row.seeds_per_plant,
    seedsPerGram: row.seeds_per_gram,
    freshGerminationRate: row.fresh_germination_rate,
    storageLifeYears: row.storage_life_years,
    defaultSpecies: row.default_species,
    isolationDistanceFt: row.isolation_distance_ft,
    minPlantsForSeed: row.min_plants_for_seed,
    sowingMethod: row.sowing_method,
    springOffsetWeeks: row.spring_offset_weeks,
    weeksIndoors: row.weeks_indoors,
    fallSuitable: row.fall_suitable === 1,
  };
}

/** Only the fields present in the input, under their column names. */
function toColumns(input: CropInput): Row {
  const columns: Row = {};
  const set = (column: string, value: string | number | boolean | null | undefined) => {
    if (value === undefined) return;
    columns[column] = typeof value === "boolean" ? Number(value) : value;
  };
  set("name", input.name);
  set("plants_per_person", input.plantsPerPerson);
  set("seeds_per_plant", input.seedsPerPlant);
  set("seeds_per_gram", input.seedsPerGram);
  set("fresh_germination_rate", input.freshGerminationRate);
  set("storage_life_years", input.storageLifeYears);
  set("default_species", input.defaultSpecies);
  set("isolation_distance_ft", input.isolationDistanceFt);
  set("min_plants_for_seed", input.minPlantsForSeed);
  set("sowing_method", input.sowingMethod);
  set("spring_offset_weeks", input.springOffsetWeeks);
  set("weeks_indoors", input.weeksIndoors);
  set("fall_suitable", input.fallSuitable);
  return columns;
}

/** Two crops cannot share a name, ignoring case. */
function assertNameIsFree(db: Db, name: string, exceptId?: string): void {
  const clash = db
    .prepare("SELECT id FROM crop WHERE lower(name) = lower(?) AND deleted_at IS NULL")
    .get(name) as { id: string } | undefined;
  if (clash && clash.id !== exceptId) {
    throw new HttpError(409, `There is already a crop named "${name}"`, "name");
  }
}

export function registerCropRoutes(app: FastifyInstance, db: Db): void {
  app.get("/api/crops", () =>
    listLive<CropRow>(db, "crop")
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(serializeCrop),
  );

  app.post("/api/crops", (request, reply) => {
    const context = requireContext(db);
    const input = parseBody(cropCreateSchema, request.body);
    assertNameIsFree(db, input.name);
    const id = insertRow(db, "crop", toColumns(input), context);
    const row = getLive<CropRow>(db, "crop", id);
    if (!row) throw new HttpError(500, "The new crop could not be read back");
    return reply.code(201).send(serializeCrop(row));
  });

  app.patch<{ Params: { id: string } }>("/api/crops/:id", (request) => {
    const context = requireContext(db);
    const { id } = request.params;
    const input = parseBody(cropUpdateSchema, request.body);
    if (!getLive(db, "crop", id)) {
      throw new HttpError(404, "That crop does not exist");
    }
    if (input.name !== undefined) assertNameIsFree(db, input.name, id);
    updateRow(db, "crop", id, toColumns(input), context);
    const row = getLive<CropRow>(db, "crop", id);
    if (!row) throw new HttpError(404, "That crop does not exist");
    return serializeCrop(row);
  });

  app.delete<{ Params: { id: string } }>("/api/crops/:id", (request, reply) => {
    const context = requireContext(db);
    const { id } = request.params;
    if (!getLive(db, "crop", id)) {
      throw new HttpError(404, "That crop does not exist");
    }
    const inUse = db
      .prepare("SELECT 1 FROM variety WHERE crop_id = ? AND deleted_at IS NULL LIMIT 1")
      .get(id);
    if (inUse) {
      throw new HttpError(409, "Remove or move this crop's varieties before removing the crop");
    }
    softDelete(db, "crop", id, context);
    return reply.code(204).send();
  });
}
