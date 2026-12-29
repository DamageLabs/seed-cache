import { nextContainerCode, nextLotCode } from "./codes.js";
import type { Db } from "./db.js";
import { today } from "./fields.js";
import { getLocalSiteId } from "./local-state.js";
import { insertRow, type WriteContext } from "./store.js";

/**
 * Example inventory for trying the app out: varieties, lots, containers and
 * their opening quantities. What was added is recorded in local_state, so it
 * can be taken out again without touching anything else.
 *
 * Removal is the one place rows are really deleted, not marked deleted. Sample
 * rows are not real records, and deleting them outright also frees their lot
 * numbers, so the first real lot of a year is still 001.
 */

const SAMPLE_KEY = "sample_data";

type Storage = "room" | "fridge" | "freezer";

interface SampleLot {
  /** Harvest year, as years before this one. */
  yearsAgo: number;
  source: ["bought" | "traded" | "saved", string];
  unit: "grams" | "seeds";
  plantsSavedFrom?: number;
  /** Where each container is kept and what it starts with. Null starts empty. */
  containers: [Storage, number | null][];
}

interface SampleVariety {
  crop: string;
  name: string;
  /** Only where the crop has no single species of its own. */
  species?: string;
  pollination: "open_pollinated" | "hybrid";
  daysToMaturity: number;
  spacingIn: number;
  /** Lots kept at this install's site. */
  lots: SampleLot[];
  /** Lots kept at each other site, where there is one. */
  elsewhere?: SampleLot[];
}

const SAMPLE_VARIETIES: SampleVariety[] = [
  {
    crop: "Okra",
    name: "Clemson Spineless",
    pollination: "open_pollinated",
    daysToMaturity: 56,
    spacingIn: 12,
    lots: [
      {
        yearsAgo: 2,
        source: ["saved", "Back garden"],
        unit: "grams",
        plantsSavedFrom: 12,
        containers: [
          ["room", 40],
          ["freezer", 60],
        ],
      },
      {
        yearsAgo: 0,
        source: ["saved", "Back garden"],
        unit: "grams",
        plantsSavedFrom: 18,
        containers: [["room", 85]],
      },
    ],
    elsewhere: [
      {
        yearsAgo: 2,
        source: ["saved", "Back garden"],
        unit: "grams",
        plantsSavedFrom: 12,
        containers: [["fridge", 50]],
      },
    ],
  },
  {
    crop: "Tomato",
    name: "Brandywine",
    pollination: "open_pollinated",
    daysToMaturity: 80,
    spacingIn: 24,
    lots: [
      { yearsAgo: 3, source: ["traded", "Seed swap"], unit: "seeds", containers: [["room", 45]] },
      {
        yearsAgo: 1,
        source: ["saved", "Back garden"],
        unit: "seeds",
        plantsSavedFrom: 6,
        containers: [["fridge", 120]],
      },
    ],
    elsewhere: [
      {
        yearsAgo: 1,
        source: ["saved", "Back garden"],
        unit: "seeds",
        plantsSavedFrom: 6,
        containers: [["fridge", 60]],
      },
    ],
  },
  {
    crop: "Tomato",
    name: "Sungold",
    pollination: "hybrid",
    daysToMaturity: 57,
    spacingIn: 24,
    lots: [
      {
        yearsAgo: 1,
        source: ["bought", "Seed catalog"],
        unit: "seeds",
        containers: [["room", 25]],
      },
    ],
  },
  {
    crop: "Bean (snap, bush)",
    name: "Provider",
    pollination: "open_pollinated",
    daysToMaturity: 50,
    spacingIn: 3,
    lots: [
      {
        yearsAgo: 1,
        source: ["saved", "Back garden"],
        unit: "grams",
        plantsSavedFrom: 30,
        containers: [
          ["room", 250],
          ["freezer", 200],
        ],
      },
    ],
    elsewhere: [
      {
        yearsAgo: 1,
        source: ["saved", "Back garden"],
        unit: "grams",
        plantsSavedFrom: 30,
        containers: [
          ["room", 150],
          ["freezer", 150],
        ],
      },
    ],
  },
  {
    crop: "Bean (pole)",
    name: "Kentucky Wonder",
    pollination: "open_pollinated",
    daysToMaturity: 65,
    spacingIn: 6,
    lots: [
      {
        yearsAgo: 4,
        source: ["bought", "Seed catalog"],
        unit: "grams",
        containers: [["room", 60]],
      },
    ],
  },
  {
    crop: "Squash (winter)",
    name: "Waltham Butternut",
    species: "Cucurbita moschata",
    pollination: "open_pollinated",
    daysToMaturity: 105,
    spacingIn: 36,
    lots: [
      {
        yearsAgo: 2,
        source: ["saved", "Back garden"],
        unit: "grams",
        plantsSavedFrom: 8,
        containers: [["fridge", 35]],
      },
    ],
    elsewhere: [
      {
        yearsAgo: 3,
        source: ["bought", "Seed catalog"],
        unit: "grams",
        containers: [["room", 20]],
      },
    ],
  },
  {
    crop: "Squash (summer)",
    name: "Black Beauty",
    pollination: "open_pollinated",
    daysToMaturity: 50,
    spacingIn: 24,
    lots: [
      {
        yearsAgo: 1,
        source: ["bought", "Seed catalog"],
        unit: "seeds",
        containers: [["room", 30]],
      },
    ],
  },
  {
    crop: "Lettuce (leaf)",
    name: "Black Seeded Simpson",
    pollination: "open_pollinated",
    daysToMaturity: 45,
    spacingIn: 6,
    lots: [
      {
        yearsAgo: 2,
        source: ["bought", "Seed catalog"],
        unit: "grams",
        containers: [["fridge", 5]],
      },
    ],
    elsewhere: [
      {
        yearsAgo: 4,
        source: ["bought", "Seed catalog"],
        unit: "grams",
        containers: [["room", null]],
      },
    ],
  },
  {
    crop: "Carrot",
    name: "Danvers 126",
    pollination: "open_pollinated",
    daysToMaturity: 75,
    spacingIn: 3,
    lots: [
      { yearsAgo: 3, source: ["bought", "Seed catalog"], unit: "grams", containers: [["room", 8]] },
    ],
  },
  {
    crop: "Onion",
    name: "Yellow Sweet Spanish",
    pollination: "open_pollinated",
    daysToMaturity: 110,
    spacingIn: 4,
    lots: [
      { yearsAgo: 2, source: ["bought", "Seed catalog"], unit: "grams", containers: [["room", 4]] },
    ],
  },
  {
    crop: "Pepper (sweet)",
    name: "California Wonder",
    pollination: "open_pollinated",
    daysToMaturity: 75,
    spacingIn: 18,
    lots: [
      {
        yearsAgo: 1,
        source: ["bought", "Seed catalog"],
        unit: "seeds",
        containers: [["room", 50]],
      },
    ],
    elsewhere: [
      { yearsAgo: 2, source: ["traded", "Neighbor"], unit: "seeds", containers: [["room", 35]] },
    ],
  },
  {
    crop: "Pepper (hot)",
    name: "Early Jalapeño",
    species: "Capsicum annuum",
    pollination: "open_pollinated",
    daysToMaturity: 65,
    spacingIn: 18,
    lots: [
      { yearsAgo: 2, source: ["traded", "Neighbor"], unit: "seeds", containers: [["freezer", 80]] },
    ],
  },
  {
    crop: "Corn (sweet)",
    name: "Golden Bantam",
    pollination: "open_pollinated",
    daysToMaturity: 80,
    spacingIn: 10,
    lots: [
      {
        yearsAgo: 1,
        source: ["saved", "North field"],
        unit: "grams",
        plantsSavedFrom: 60,
        containers: [["freezer", 300]],
      },
    ],
    elsewhere: [
      {
        yearsAgo: 1,
        source: ["saved", "North field"],
        unit: "grams",
        plantsSavedFrom: 60,
        containers: [["freezer", 200]],
      },
    ],
  },
  {
    crop: "Kale",
    name: "Lacinato",
    pollination: "open_pollinated",
    daysToMaturity: 60,
    spacingIn: 18,
    lots: [
      // Used up: shows how an empty lot stays on record.
      {
        yearsAgo: 5,
        source: ["bought", "Seed catalog"],
        unit: "grams",
        containers: [["room", null]],
      },
    ],
  },
  {
    crop: "Basil",
    name: "Genovese",
    pollination: "open_pollinated",
    daysToMaturity: 68,
    spacingIn: 12,
    lots: [
      {
        yearsAgo: 1,
        source: ["bought", "Seed catalog"],
        unit: "grams",
        containers: [["fridge", 3]],
      },
    ],
  },
  {
    crop: "Cucumber",
    name: "Marketmore 76",
    pollination: "open_pollinated",
    daysToMaturity: 67,
    spacingIn: 12,
    lots: [
      {
        yearsAgo: 3,
        source: ["saved", "Back garden"],
        unit: "seeds",
        plantsSavedFrom: 6,
        containers: [["room", 90]],
      },
    ],
  },
  {
    crop: "Southern pea (cowpea)",
    name: "Pinkeye Purple Hull",
    pollination: "open_pollinated",
    daysToMaturity: 65,
    spacingIn: 4,
    lots: [
      {
        yearsAgo: 0,
        source: ["saved", "North field"],
        unit: "grams",
        plantsSavedFrom: 25,
        containers: [
          ["room", 400],
          ["freezer", 250],
        ],
      },
    ],
    elsewhere: [
      {
        yearsAgo: 0,
        source: ["saved", "North field"],
        unit: "grams",
        plantsSavedFrom: 25,
        containers: [["freezer", 300]],
      },
    ],
  },
];

const SAMPLE_LOCATION_NAMES: Record<Storage, string> = {
  room: "Sample shelf",
  fridge: "Sample fridge",
  freezer: "Sample freezer",
};

/** The rows the sample data added. Containers and ledger entries follow from the lots. */
interface SampleRecord {
  location: string[];
  variety: string[];
  lot: string[];
}

/** A problem worth showing to whoever asked, as it is. */
export class SampleDataError extends Error {}

function readRecord(db: Db): SampleRecord | null {
  const row = db.prepare("SELECT value FROM local_state WHERE key = ?").get(SAMPLE_KEY) as
    | { value: string }
    | undefined;
  return row ? (JSON.parse(row.value) as SampleRecord) : null;
}

export function hasSampleData(db: Db): boolean {
  return readRecord(db) !== null;
}

export interface SampleSummary {
  locations: number;
  varieties: number;
  lots: number;
  containers: number;
}

/** Where sample lots for one site go: its code, and its storage by type. */
interface SamplePlace {
  context: WriteContext;
  siteCode: string;
  location: (storage: Storage) => string;
}

/**
 * Add the sample inventory: most of it at this install's site, and a smaller
 * share at every other site, as if their installs had recorded it and synced.
 */
export function loadSampleData(db: Db): SampleSummary {
  const localSiteId = getLocalSiteId(db);
  if (!localSiteId) throw new SampleDataError("Set up this install before loading sample data");
  if (hasSampleData(db)) throw new SampleDataError("Sample data is already loaded");

  const thisYear = new Date().getFullYear();
  const record: SampleRecord = { location: [], variety: [], lot: [] };
  let containers = 0;

  const placeAt = (site: { id: string; code: string }): SamplePlace => {
    const context: WriteContext = { siteId: site.id };
    const found = new Map<Storage, string>();
    return {
      context,
      siteCode: site.code,
      // Use the site's own storage where it has some, so the samples look at
      // home, and add a sample location only for a type it lacks.
      location: (storage) => {
        const known = found.get(storage);
        if (known) return known;
        const existing = db
          .prepare(
            `SELECT id FROM location
             WHERE site_id = ? AND storage_type = ? AND deleted_at IS NULL ORDER BY name LIMIT 1`,
          )
          .get(site.id, storage) as { id: string } | undefined;
        let id = existing?.id;
        if (!id) {
          id = insertRow(
            db,
            "location",
            { site_id: site.id, name: SAMPLE_LOCATION_NAMES[storage], storage_type: storage },
            context,
          );
          record.location.push(id);
        }
        found.set(storage, id);
        return id;
      },
    };
  };

  const addLot = (place: SamplePlace, varietyId: string, lot: SampleLot) => {
    const harvestYear = thisYear - lot.yearsAgo;
    const code = nextLotCode(db, place.siteCode, harvestYear);
    const lotId = insertRow(
      db,
      "lot",
      {
        variety_id: varietyId,
        code,
        source_type: lot.source[0],
        source_name: lot.source[1],
        harvest_year: harvestYear,
        unit: lot.unit,
        plants_saved_from: lot.plantsSavedFrom ?? null,
      },
      place.context,
    );
    record.lot.push(lotId);

    // Seed is packed away in the autumn after harvest.
    const packed = `${harvestYear}-11-15`;
    const packedOn = packed > today() ? today() : packed;
    for (const [storage, quantity] of lot.containers) {
      const containerId = insertRow(
        db,
        "container",
        {
          lot_id: lotId,
          code: nextContainerCode(db, lotId, code, place.siteCode),
          location_id: place.location(storage),
          seal_date: storage === "room" ? null : packedOn,
        },
        place.context,
      );
      containers += 1;
      if (quantity !== null) {
        insertRow(
          db,
          "ledger_transaction",
          {
            container_id: containerId,
            quantity_change: quantity,
            reason: "initial",
            occurred_on: packedOn,
          },
          place.context,
        );
      }
    }
  };

  db.transaction(() => {
    const sites = db
      .prepare("SELECT id, code FROM site WHERE deleted_at IS NULL ORDER BY code")
      .all() as { id: string; code: string }[];
    const local = placeAt(sites.find((site) => site.id === localSiteId) as (typeof sites)[number]);
    const others = sites.filter((site) => site.id !== localSiteId).map(placeAt);

    for (const sample of SAMPLE_VARIETIES) {
      const crop = db
        .prepare("SELECT id, default_species FROM crop WHERE name = ? AND deleted_at IS NULL")
        .get(sample.crop) as { id: string; default_species: string | null } | undefined;
      // A crop the user has removed or renamed is skipped, with its varieties.
      if (!crop) continue;

      const existing = db
        .prepare(
          `SELECT id FROM variety
           WHERE crop_id = ? AND lower(name) = lower(?) AND deleted_at IS NULL`,
        )
        .get(crop.id, sample.name) as { id: string } | undefined;
      // A variety the user already has is used as it is, and is not theirs to lose.
      let varietyId = existing?.id;
      if (!varietyId) {
        varietyId = insertRow(
          db,
          "variety",
          {
            crop_id: crop.id,
            name: sample.name,
            species: sample.species ?? crop.default_species,
            pollination: sample.pollination,
            days_to_maturity: sample.daysToMaturity,
            spacing_in: sample.spacingIn,
          },
          local.context,
        );
        record.variety.push(varietyId);
      }

      for (const lot of sample.lots) addLot(local, varietyId, lot);
      for (const other of others) {
        for (const lot of sample.elsewhere ?? []) addLot(other, varietyId, lot);
      }
    }

    db.prepare("INSERT INTO local_state (key, value) VALUES (?, ?)").run(
      SAMPLE_KEY,
      JSON.stringify(record),
    );
  })();

  return {
    locations: record.location.length,
    varieties: record.variety.length,
    lots: record.lot.length,
    containers,
  };
}

/**
 * Take the sample data out again, along with anything recorded against it
 * while trying the app: withdrawals, tests, plantings and extra containers on
 * the sample lots. Records of the user's own that depend on a sample variety
 * or location stop the removal, and then nothing is removed.
 */
export function removeSampleData(db: Db): SampleSummary {
  const record = readRecord(db);
  if (!record) throw new SampleDataError("No sample data is loaded");

  const lots = JSON.stringify(record.lot);
  const inLots = "(SELECT value FROM json_each(@lots))";
  const inContainers = `(SELECT id FROM container WHERE lot_id IN ${inLots})`;
  const removed = { locations: 0, varieties: 0, lots: 0, containers: 0 };

  // Deletes are refused by a trigger on every table. Lift those for this one
  // job and put them back in the same transaction, so they are never missing.
  const guards = db
    .prepare(
      "SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND name LIKE '%_no_delete'",
    )
    .all() as { name: string; sql: string }[];

  try {
    db.transaction(() => {
      for (const guard of guards) db.exec(`DROP TRIGGER ${guard.name}`);

      for (const table of ["ledger_transaction", "germination_test", "planting"]) {
        db.prepare(`DELETE FROM ${table} WHERE container_id IN ${inContainers}`).run({ lots });
      }
      db.prepare(`DELETE FROM germination_test WHERE lot_id IN ${inLots}`).run({ lots });
      db.prepare(`DELETE FROM planting WHERE lot_id IN ${inLots}`).run({ lots });
      db.prepare(
        `DELETE FROM lot_parent WHERE lot_id IN ${inLots} OR parent_lot_id IN ${inLots}`,
      ).run({ lots });
      removed.containers = db
        .prepare(`DELETE FROM container WHERE lot_id IN ${inLots}`)
        .run({ lots }).changes;
      removed.lots = db.prepare(`DELETE FROM lot WHERE id IN ${inLots}`).run({ lots }).changes;
      removed.varieties = db
        .prepare("DELETE FROM variety WHERE id IN (SELECT value FROM json_each(?))")
        .run(JSON.stringify(record.variety)).changes;
      removed.locations = db
        .prepare("DELETE FROM location WHERE id IN (SELECT value FROM json_each(?))")
        .run(JSON.stringify(record.location)).changes;
      db.prepare("DELETE FROM local_state WHERE key = ?").run(SAMPLE_KEY);

      for (const guard of guards) db.exec(guard.sql);
    })();
  } catch (error) {
    if (error instanceof Error && /FOREIGN KEY/i.test(error.message)) {
      throw new SampleDataError(
        "Some of your own lots or containers use a sample variety or location. " +
          "Move or remove them first; nothing was removed.",
      );
    }
    throw error;
  }
  return removed;
}
