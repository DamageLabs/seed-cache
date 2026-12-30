/**
 * Bulk import: load an existing collection from one CSV file, one row per
 * container. Rows that share a variety, harvest year and source become one
 * lot. Missing varieties are created; the crop and location must already
 * exist. Nothing is saved unless every row is valid.
 */

import { nextLotCode } from "./codes.js";
import { csvCell, parseCsv } from "./csv.js";
import type { Db } from "./db.js";
import { isRealDate, today } from "./fields.js";
import { seedsAsQuantity } from "./quantity.js";
import { createContainer } from "./routes/lots.js";
import { insertRow, type WriteContext } from "./store.js";

export const IMPORT_COLUMNS = [
  "crop",
  "variety",
  "species",
  "type",
  "source",
  "source_name",
  "harvest_year",
  "unit",
  "quantity",
  "site",
  "location",
  "test_date",
  "seeds_tested",
  "seeds_sprouted",
] as const;

type Column = (typeof IMPORT_COLUMNS)[number];

const REQUIRED_COLUMNS: Column[] = [
  "crop",
  "variety",
  "harvest_year",
  "unit",
  "quantity",
  "location",
];

export const MAX_IMPORT_ROWS = 5000;

/** The blank template: the header row and nothing else. */
export const IMPORT_TEMPLATE = `${IMPORT_COLUMNS.map(csvCell).join(",")}\r\n`;

export interface RowError {
  /** The row as a spreadsheet numbers it: the header is row 1. Null for the file as a whole. */
  row: number | null;
  column: Column | null;
  message: string;
}

export interface PlannedTest {
  testedOn: string;
  seedsTested: number;
  seedsSprouted: number;
}

export interface PlannedContainer {
  row: number;
  locationId: string;
  locationName: string;
  siteName: string;
  quantity: number;
  test: PlannedTest | null;
}

export interface PlannedLot {
  cropId: string;
  cropName: string;
  /** Null when the variety will be created. */
  varietyId: string | null;
  varietyName: string;
  isNewVariety: boolean;
  species: string | null;
  pollination: "open_pollinated" | "hybrid" | null;
  harvestYear: number;
  unit: "grams" | "seeds";
  sourceType: "bought" | "traded" | "saved" | null;
  sourceName: string | null;
  containers: PlannedContainer[];
}

export interface ImportPlan {
  /** Rows of data read, not counting the header or blank lines. */
  rowCount: number;
  errors: RowError[];
  lots: PlannedLot[];
  summary: { lots: number; containers: number; newVarieties: number; tests: number };
}

interface CropRow {
  id: string;
  name: string;
  default_species: string | null;
  seeds_per_gram: number | null;
}
interface VarietyRow {
  id: string;
  crop_id: string;
  name: string;
  species: string | null;
  pollination: "open_pollinated" | "hybrid" | null;
}
interface SiteRow {
  id: string;
  name: string;
  code: string;
}
interface LocationRow {
  id: string;
  site_id: string;
  name: string;
}

const fold = (value: string) => value.trim().toLowerCase();
const header = (value: string) => fold(value).replace(/[\s-]+/g, "_");

const UNITS: Record<string, "grams" | "seeds"> = {
  grams: "grams",
  gram: "grams",
  g: "grams",
  seeds: "seeds",
  seed: "seeds",
};

const TYPES: Record<string, "open_pollinated" | "hybrid"> = {
  "open-pollinated": "open_pollinated",
  "open pollinated": "open_pollinated",
  open_pollinated: "open_pollinated",
  op: "open_pollinated",
  hybrid: "hybrid",
  f1: "hybrid",
};

const SOURCES = ["bought", "traded", "saved"] as const;

/** YYYY-MM-DD, or M/D/YYYY as a spreadsheet often rewrites it. Null when unreadable. */
function readDate(value: string): string | null {
  let date = value;
  const slashed = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  if (slashed) {
    const [, month = "", day = "", year = ""] = slashed;
    date = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  }
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && isRealDate(date) ? date : null;
}

/** A plain number: digits with an optional decimal part. Null when it is anything else. */
function readNumber(value: string): number | null {
  return /^\d+(\.\d+)?$/.test(value) ? Number(value) : null;
}

const fileError = (message: string): ImportPlan => ({
  rowCount: 0,
  errors: [{ row: null, column: null, message }],
  lots: [],
  summary: { lots: 0, containers: 0, newVarieties: 0, tests: 0 },
});

/** Read a CSV file and work out what it would create, saving nothing. */
export function planImport(db: Db, csv: string): ImportPlan {
  let table: string[][];
  try {
    table = parseCsv(csv);
  } catch {
    return fileError(
      "The file could not be read: a quoted value is never closed. Save it again as CSV and retry.",
    );
  }
  const [headerRow, ...body] = table;
  if (!headerRow || headerRow.every((cell) => cell === "")) {
    return fileError("The file is empty. Start from the template.");
  }

  // Work out which column is which.
  const columns = headerRow.map(header);
  const known = new Set<string>(IMPORT_COLUMNS);
  const errors: RowError[] = [];
  columns.forEach((name, index) => {
    if (name === "") return;
    if (!known.has(name)) {
      errors.push({
        row: 1,
        column: null,
        message: `"${headerRow[index]}" is not a column the import knows`,
      });
    } else if (columns.indexOf(name) !== index) {
      errors.push({ row: 1, column: name as Column, message: `"${name}" appears twice` });
    }
  });
  for (const name of REQUIRED_COLUMNS) {
    if (!columns.includes(name)) {
      errors.push({ row: 1, column: name, message: `The "${name}" column is missing` });
    }
  }
  if (errors.length > 0) return { ...fileError(""), errors };

  const rows = body
    .map((cells, index) => ({ cells, row: index + 2 }))
    .filter(({ cells }) => cells.some((cell) => cell !== ""));
  if (rows.length === 0) return fileError("The file has a header row but no rows of seed.");
  if (rows.length > MAX_IMPORT_ROWS) {
    return fileError(
      `The file has ${rows.length} rows. Import at most ${MAX_IMPORT_ROWS} at a time.`,
    );
  }

  const crops = db
    .prepare("SELECT id, name, default_species, seeds_per_gram FROM crop WHERE deleted_at IS NULL")
    .all() as CropRow[];
  const varieties = db
    .prepare("SELECT id, crop_id, name, species, pollination FROM variety WHERE deleted_at IS NULL")
    .all() as VarietyRow[];
  const sites = db
    .prepare("SELECT id, name, code FROM site WHERE deleted_at IS NULL")
    .all() as SiteRow[];
  const locations = db
    .prepare("SELECT id, site_id, name FROM location WHERE deleted_at IS NULL")
    .all() as LocationRow[];
  const cropByName = new Map(crops.map((crop) => [fold(crop.name), crop]));
  const varietyByKey = new Map(
    varieties.map((variety) => [`${variety.crop_id}|${fold(variety.name)}`, variety]),
  );
  const siteName = new Map(sites.map((site) => [site.id, site.name]));
  const thisYear = Number(today().slice(0, 4));
  const now = today();

  const lots = new Map<string, PlannedLot & { firstRow: number }>();
  /** What the file says about each variety it will create, and the row that said it. */
  const created = new Map<string, { lot: PlannedLot; row: number }>();

  for (const { cells, row } of rows) {
    const rowErrors: RowError[] = [];
    const fail = (column: Column, message: string) => rowErrors.push({ row, column, message });
    const cell = (name: Column) => {
      const index = columns.indexOf(name);
      return index === -1 ? "" : (cells[index] ?? "").trim();
    };

    // Crop and variety.
    const cropText = cell("crop");
    const crop = cropByName.get(fold(cropText));
    if (cropText === "") fail("crop", "Crop is required");
    else if (!crop) {
      fail("crop", `There is no crop named "${cropText}". Add it on the Crops page first.`);
    }
    const varietyName = cell("variety");
    if (varietyName === "") fail("variety", "Variety is required");
    else if (varietyName.length > 100) fail("variety", "Variety must be 100 characters or fewer");

    const species = cell("species");
    if (species.length > 100) fail("species", "Species must be 100 characters or fewer");
    const typeText = cell("type");
    const pollination = typeText === "" ? null : TYPES[fold(typeText)];
    if (pollination === undefined) fail("type", "Type must be open-pollinated or hybrid, or blank");

    // Source.
    const sourceText = fold(cell("source"));
    const sourceType = SOURCES.find((source) => source === sourceText) ?? null;
    if (sourceText !== "" && !sourceType) {
      fail("source", "Source must be bought, traded or saved, or blank");
    }
    const sourceName = cell("source_name");
    if (sourceName.length > 100) fail("source_name", "Source name must be 100 characters or fewer");

    // Harvest year, unit and quantity.
    const yearText = cell("harvest_year");
    const harvestYear = /^\d{4}$/.test(yearText) ? Number(yearText) : null;
    if (yearText === "") fail("harvest_year", "Harvest year is required");
    else if (harvestYear === null || harvestYear < 1900) {
      fail("harvest_year", "Harvest year must be a year, such as 2024");
    } else if (harvestYear > thisYear + 1) {
      fail("harvest_year", "Harvest year cannot be that far ahead");
    }
    const unitText = cell("unit");
    const unit = UNITS[fold(unitText)];
    if (unitText === "") fail("unit", "Unit is required");
    else if (!unit) fail("unit", "Unit must be grams or seeds");
    const quantityText = cell("quantity");
    const quantity = readNumber(quantityText);
    if (quantityText === "") fail("quantity", "Quantity is required");
    else if (quantity === null || quantity <= 0) {
      fail("quantity", "Quantity must be a number more than 0, such as 12.5");
    } else if (unit === "seeds" && !Number.isInteger(quantity)) {
      fail("quantity", "A lot counted in seeds needs a whole number");
    }

    // Location, and the site when the name alone does not settle it.
    const locationText = cell("location");
    const siteText = cell("site");
    let location: LocationRow | undefined;
    if (locationText === "") fail("location", "Location is required");
    else {
      let matches = locations.filter((candidate) => fold(candidate.name) === fold(locationText));
      if (siteText !== "") {
        const site = sites.find(
          (candidate) =>
            fold(candidate.name) === fold(siteText) || fold(candidate.code) === fold(siteText),
        );
        if (!site) {
          fail("site", `There is no site named "${siteText}"`);
          matches = [];
        } else {
          matches = matches.filter((candidate) => candidate.site_id === site.id);
          if (matches.length === 0) {
            fail("location", `${site.name} has no location named "${locationText}"`);
          }
        }
      } else if (matches.length === 0) {
        fail(
          "location",
          `There is no location named "${locationText}". Add it on the Sites and locations page first.`,
        );
      } else if (matches.length > 1) {
        fail(
          "site",
          `More than one site has a location named "${locationText}". Say which in the site column.`,
        );
      }
      if (matches.length === 1) location = matches[0];
    }

    // The optional germination test.
    const dateText = cell("test_date");
    const testedText = cell("seeds_tested");
    const sproutedText = cell("seeds_sprouted");
    let test: PlannedTest | null = null;
    if (dateText !== "" || testedText !== "" || sproutedText !== "") {
      const testedOn = dateText === "" ? now : readDate(dateText);
      if (testedOn === null) fail("test_date", "Test date must be a date, such as 2026-04-15");
      else if (testedOn > now) fail("test_date", "Test date cannot be in the future");
      const tested = readNumber(testedText);
      const sprouted = readNumber(sproutedText);
      if (testedText === "") fail("seeds_tested", "Seeds tested is required for a test");
      else if (tested === null || !Number.isInteger(tested) || tested < 1) {
        fail("seeds_tested", "Seeds tested must be a whole number, 1 or more");
      } else if (tested > 10000) fail("seeds_tested", "Seeds tested must be no more than 10000");
      if (sproutedText === "") fail("seeds_sprouted", "Seeds sprouted is required for a test");
      else if (sprouted === null || !Number.isInteger(sprouted)) {
        fail("seeds_sprouted", "Seeds sprouted must be a whole number, 0 or more");
      } else if (tested !== null && sprouted > tested) {
        fail("seeds_sprouted", "Seeds sprouted cannot be more than seeds tested");
      }
      // The test's seeds come out of this container, so it must hold them.
      if (tested !== null && unit && quantity !== null && crop) {
        const needed = seedsAsQuantity(tested, unit, crop.seeds_per_gram);
        if (needed !== null && needed > quantity) {
          fail("seeds_tested", `A test of ${tested} seeds is more than this container holds`);
        }
      }
      if (rowErrors.length === 0 && testedOn && tested !== null && sprouted !== null) {
        test = { testedOn, seedsTested: tested, seedsSprouted: sprouted };
      }
    }

    if (rowErrors.length > 0 || !crop || !unit || !location || !harvestYear || quantity === null) {
      errors.push(...rowErrors);
      continue;
    }

    // The variety: an existing one, or one this file creates.
    const varietyKey = `${crop.id}|${fold(varietyName)}`;
    const existing = varietyByKey.get(varietyKey);
    const key = [varietyKey, harvestYear, sourceType ?? "", fold(sourceName)].join("|");
    let lot = lots.get(key);
    if (lot && lot.unit !== unit) {
      errors.push({
        row,
        column: "unit",
        message: `This is the same lot as row ${lot.firstRow}, which is in ${lot.unit}. A lot has one unit.`,
      });
      continue;
    }
    if (!existing) {
      const first = created.get(varietyKey);
      if (first) {
        // Later rows may fill in what the first left blank, but not disagree.
        if (species !== "" && first.lot.species && fold(species) !== fold(first.lot.species)) {
          errors.push({
            row,
            column: "species",
            message: `Row ${first.row} gives this new variety the species "${first.lot.species}"`,
          });
          continue;
        }
        if (pollination && first.lot.pollination && pollination !== first.lot.pollination) {
          errors.push({
            row,
            column: "type",
            message: `Row ${first.row} gives this new variety a different type`,
          });
          continue;
        }
      }
    }
    if (!lot) {
      lot = {
        firstRow: row,
        cropId: crop.id,
        cropName: crop.name,
        varietyId: existing?.id ?? null,
        varietyName: existing?.name ?? created.get(varietyKey)?.lot.varietyName ?? varietyName,
        isNewVariety: !existing,
        species: existing ? existing.species : species || null,
        pollination: existing ? existing.pollination : (pollination ?? null),
        harvestYear,
        unit,
        sourceType,
        sourceName: sourceName || null,
        containers: [],
      };
      lots.set(key, lot);
      if (!existing && !created.has(varietyKey)) created.set(varietyKey, { lot, row });
    }
    lot.containers.push({
      row,
      locationId: location.id,
      locationName: location.name,
      siteName: siteName.get(location.site_id) ?? "",
      quantity,
      test,
    });
  }

  // Every lot of a new variety carries what the file said about it, with a
  // blank species filled from the crop.
  const defaultSpecies = new Map(crops.map((crop) => [crop.id, crop.default_species]));
  const merged = new Map<
    string,
    { species: string | null; pollination: PlannedLot["pollination"] }
  >();
  const planned = [...lots.values()];
  for (const lot of planned) {
    if (!lot.isNewVariety) continue;
    const varietyKey = `${lot.cropId}|${fold(lot.varietyName)}`;
    const facts = merged.get(varietyKey) ?? { species: null, pollination: null };
    facts.species ??= lot.species;
    facts.pollination ??= lot.pollination;
    merged.set(varietyKey, facts);
  }
  for (const lot of planned) {
    if (!lot.isNewVariety) continue;
    const facts = merged.get(`${lot.cropId}|${fold(lot.varietyName)}`);
    lot.species = facts?.species ?? defaultSpecies.get(lot.cropId) ?? null;
    lot.pollination = facts?.pollination ?? null;
  }

  errors.sort((a, b) => (a.row ?? 0) - (b.row ?? 0));
  const containers = planned.flatMap((lot) => lot.containers);
  return {
    rowCount: rows.length,
    errors,
    lots: planned.map(({ firstRow: _firstRow, ...lot }) => lot),
    summary: {
      lots: planned.length,
      containers: containers.length,
      newVarieties: merged.size,
      tests: containers.filter((container) => container.test).length,
    },
  };
}

/**
 * Save a plan with no errors, all or nothing. Each container gets an opening
 * entry, dated the day of its test when the test is older than today, so the
 * seed is on record before the test uses it.
 */
export function applyImport(
  db: Db,
  plan: ImportPlan,
  siteCode: string,
  context: WriteContext,
): ImportPlan["summary"] {
  if (plan.errors.length > 0) throw new Error("A plan with errors cannot be imported");
  db.transaction(() => {
    const newVarieties = new Map<string, string>();
    for (const lot of plan.lots) {
      let varietyId = lot.varietyId;
      if (!varietyId) {
        const key = `${lot.cropId}|${fold(lot.varietyName)}`;
        varietyId =
          newVarieties.get(key) ??
          insertRow(
            db,
            "variety",
            {
              crop_id: lot.cropId,
              name: lot.varietyName,
              species: lot.species,
              pollination: lot.pollination,
            },
            context,
          );
        newVarieties.set(key, varietyId);
      }
      const code = nextLotCode(db, siteCode, lot.harvestYear);
      const lotId = insertRow(
        db,
        "lot",
        {
          variety_id: varietyId,
          code,
          source_type: lot.sourceType,
          source_name: lot.sourceName,
          harvest_year: lot.harvestYear,
          unit: lot.unit,
        },
        context,
      );
      for (const container of lot.containers) {
        const containerId = createContainer(
          db,
          { id: lotId, code },
          { locationId: container.locationId, quantity: container.quantity },
          siteCode,
          context,
          container.test?.testedOn,
        );
        if (container.test) {
          insertRow(
            db,
            "germination_test",
            {
              lot_id: lotId,
              container_id: containerId,
              tested_on: container.test.testedOn,
              seeds_tested: container.test.seedsTested,
              seeds_sprouted: container.test.seedsSprouted,
            },
            context,
          );
        }
      }
    }
  })();
  return plan.summary;
}
