import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "./db.js";
import { COMMON_COLUMNS, insertRow, LOCAL_TABLES, SYNCED_TABLES } from "./store.js";
import { createTestDb, type Fixture, seedFixture, type TestDb } from "./test-helpers.js";

let test: TestDb;
let db: Db;
let fx: Fixture;

function columns(table: string): string[] {
  const rows = db.prepare(`SELECT name FROM pragma_table_info('${table}')`).all() as {
    name: string;
  }[];
  return rows.map((row) => row.name);
}

beforeEach(() => {
  test = createTestDb();
  db = test.db;
  fx = seedFixture(db);
});

afterEach(() => test.cleanup());

describe("tables", () => {
  it("are exactly the synced tables plus the local ones", () => {
    const rows = db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
      )
      .all() as { name: string }[];
    expect(rows.map((row) => row.name)).toEqual([...SYNCED_TABLES, ...LOCAL_TABLES].sort());
  });

  it.each(SYNCED_TABLES)("%s has the common columns", (table) => {
    expect(columns(table)).toEqual(expect.arrayContaining([...COMMON_COLUMNS]));
  });

  it.each(LOCAL_TABLES)("%s is local and has no sync columns", (table) => {
    expect(columns(table)).not.toContain("updated_site_id");
  });

  it.each(["lot", "container"])("%s stores no quantity", (table) => {
    expect(columns(table).filter((name) => name.includes("quantity"))).toEqual([]);
  });

  it("links a transaction only to a paired transfer", () => {
    const links = columns("ledger_transaction").filter((name) => name.endsWith("_id"));
    expect(links.sort()).toEqual(["container_id", "transfer_id", "updated_site_id"]);
  });
});

describe("rules enforced by the database", () => {
  it.each(SYNCED_TABLES)("%s has a trigger that refuses hard deletes", (table) => {
    const trigger = db
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'trigger' AND name = ?")
      .get(`${table}_no_delete`) as { sql: string } | undefined;
    expect(trigger?.sql).toMatch(new RegExp(`BEFORE DELETE ON ${table}\\b`));
  });

  it("refuses a hard delete of a row", () => {
    expect(() => db.prepare("DELETE FROM lot WHERE id = ?").run(fx.lotId)).toThrow(
      /cannot be deleted/,
    );
    expect(db.prepare("SELECT COUNT(*) AS n FROM lot").get()).toEqual({ n: 1 });
  });

  it("refuses to change a lot's unit", () => {
    expect(() => db.prepare("UPDATE lot SET unit = 'grams' WHERE id = ?").run(fx.lotId)).toThrow(
      /unit cannot be changed/,
    );
  });

  it("refuses links to rows that do not exist", () => {
    expect(() =>
      insertRow(db, "variety", { crop_id: "no-such-crop", name: "Ghost" }, fx.context),
    ).toThrow(/FOREIGN KEY/);
  });

  it("refuses a second site with the same code", () => {
    expect(() => insertRow(db, "site", { name: "Cabin", code: "A" }, fx.context)).toThrow(/UNIQUE/);
  });

  it.each(["a", "AB", "1", ""])("refuses the site code %j", (code) => {
    expect(() => insertRow(db, "site", { name: "Cabin", code }, fx.context)).toThrow(/CHECK/);
  });

  it("refuses a duplicate lot code", () => {
    expect(() =>
      insertRow(
        db,
        "lot",
        { variety_id: fx.varietyId, code: "A24-001", harvest_year: 2024, unit: "seeds" },
        fx.context,
      ),
    ).toThrow(/UNIQUE/);
  });

  it("refuses an unknown storage type", () => {
    expect(() =>
      insertRow(
        db,
        "location",
        { site_id: fx.siteId, name: "Shed", storage_type: "cellar" },
        fx.context,
      ),
    ).toThrow(/CHECK/);
  });

  it("refuses a lot as its own parent", () => {
    expect(() =>
      insertRow(db, "lot_parent", { lot_id: fx.lotId, parent_lot_id: fx.lotId }, fx.context),
    ).toThrow(/CHECK/);
  });

  it("refuses more seeds sprouted than tested", () => {
    const test = {
      lot_id: fx.lotId,
      container_id: fx.containerId,
      tested_on: "2026-03-01",
      seeds_tested: 20,
    };
    expect(() =>
      insertRow(db, "germination_test", { ...test, seeds_sprouted: 21 }, fx.context),
    ).toThrow(/CHECK/);
    expect(() =>
      insertRow(db, "germination_test", { ...test, seeds_sprouted: 20 }, fx.context),
    ).not.toThrow();
  });

  it("refuses a badly formed date", () => {
    expect(() =>
      insertRow(
        db,
        "planting",
        {
          lot_id: fx.lotId,
          container_id: fx.containerId,
          planted_on: "3/1/2026",
          season: "spring",
          quantity_sown: 10,
        },
        fx.context,
      ),
    ).toThrow(/CHECK/);
  });
});

describe("ledger", () => {
  const entry = (extra: Record<string, string | number | null> = {}) => ({
    container_id: fx.containerId,
    quantity_change: 100,
    reason: "initial",
    occurred_on: "2026-01-15",
    ...extra,
  });

  it("accepts each reason in the PRD", () => {
    for (const reason of ["initial", "sown", "given_away", "received", "discarded", "correction"]) {
      expect(() =>
        insertRow(db, "ledger_transaction", entry({ reason }), fx.context),
      ).not.toThrow();
    }
  });

  it("refuses reasons that plantings and tests now cover", () => {
    expect(() =>
      insertRow(db, "ledger_transaction", entry({ reason: "germination_test" }), fx.context),
    ).toThrow(/CHECK/);
  });

  it("refuses a zero change", () => {
    expect(() =>
      insertRow(db, "ledger_transaction", entry({ quantity_change: 0 }), fx.context),
    ).toThrow(/CHECK/);
  });

  it("requires a transfer id on transfers, and only on transfers", () => {
    expect(() =>
      insertRow(db, "ledger_transaction", entry({ reason: "transfer" }), fx.context),
    ).toThrow(/CHECK/);
    expect(() =>
      insertRow(db, "ledger_transaction", entry({ transfer_id: "t1" }), fx.context),
    ).toThrow(/CHECK/);
    expect(() =>
      insertRow(
        db,
        "ledger_transaction",
        entry({ reason: "transfer", transfer_id: "t1", quantity_change: -5 }),
        fx.context,
      ),
    ).not.toThrow();
  });

  it("refuses any change to an existing row", () => {
    const id = insertRow(db, "ledger_transaction", entry(), fx.context);
    expect(() =>
      db.prepare("UPDATE ledger_transaction SET quantity_change = 1 WHERE id = ?").run(id),
    ).toThrow(/cannot be changed/);
    expect(() => db.prepare("DELETE FROM ledger_transaction WHERE id = ?").run(id)).toThrow(
      /cannot be deleted/,
    );
  });
});
