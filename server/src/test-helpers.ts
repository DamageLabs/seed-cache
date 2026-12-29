import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { type Db, openDatabase } from "./db.js";
import { insertRow, type WriteContext } from "./store.js";

export interface TestDb {
  db: Db;
  dir: string;
  cleanup: () => void;
}

/** A migrated database in a fresh temporary folder. */
export function createTestDb(): TestDb {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "seedcache-test-"));
  const db = openDatabase(path.join(dir, "data"));
  return {
    db,
    dir,
    cleanup: () => {
      if (db.open) db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

export interface Fixture {
  context: WriteContext;
  siteId: string;
  locationId: string;
  cropId: string;
  varietyId: string;
  lotId: string;
  containerId: string;
}

/** One row in each of the tables most tests need, with valid links between them. */
export function seedFixture(db: Db): Fixture {
  const setup: WriteContext = { siteId: null };
  const siteId = insertRow(db, "site", { name: "Home", code: "A" }, setup);
  const context: WriteContext = { siteId };
  const locationId = insertRow(
    db,
    "location",
    { site_id: siteId, name: "Pantry", storage_type: "room" },
    context,
  );
  const cropId = insertRow(db, "crop", { name: "Okra" }, context);
  const varietyId = insertRow(
    db,
    "variety",
    { crop_id: cropId, name: "Clemson Spineless" },
    context,
  );
  const lotId = insertRow(
    db,
    "lot",
    { variety_id: varietyId, code: "A24-001", harvest_year: 2024, unit: "seeds" },
    context,
  );
  const containerId = insertRow(
    db,
    "container",
    { lot_id: lotId, code: "A24-001-A1", location_id: locationId },
    context,
  );
  return { context, siteId, locationId, cropId, varietyId, lotId, containerId };
}
