import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "./db.js";
import { getLocalSiteId, setLocalSiteId } from "./local-state.js";
import {
  getLive,
  insertRow,
  listAll,
  listLive,
  type Row,
  type SyncedTable,
  softDelete,
  updateRow,
} from "./store.js";
import { createTestDb, type Fixture, seedFixture, type TestDb } from "./test-helpers.js";

let test: TestDb;
let db: Db;
let fx: Fixture;

const at = (iso: string) => ({ siteId: fx.siteId, now: () => new Date(iso) });
const raw = (table: string, id: string) =>
  db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id) as Row;

beforeEach(() => {
  test = createTestDb();
  db = test.db;
  fx = seedFixture(db);
});

afterEach(() => test.cleanup());

describe("insertRow", () => {
  it("gives the row a UUID and stamps the common columns", () => {
    const id = insertRow(db, "crop", { name: "Squash" }, at("2026-01-02T03:04:05.000Z"));
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(raw("crop", id)).toMatchObject({
      id,
      name: "Squash",
      created_at: "2026-01-02T03:04:05.000Z",
      updated_at: "2026-01-02T03:04:05.000Z",
      deleted_at: null,
      updated_site_id: fx.siteId,
    });
  });

  it("never gives two writes the same time on the real clock", () => {
    const stamps = Array.from({ length: 200 }, (_, index) => {
      const id = insertRow(db, "crop", { name: `Crop ${index}` }, { siteId: fx.siteId });
      return raw("crop", id).created_at as string;
    });
    expect(new Set(stamps).size).toBe(200);
    expect([...stamps].sort()).toEqual(stamps);
  });

  it("leaves the site empty before first-run setup", () => {
    const id = insertRow(db, "crop", { name: "Squash" }, { siteId: null });
    expect(raw("crop", id).updated_site_id).toBeNull();
  });

  it("refuses to write the common columns directly", () => {
    expect(() => insertRow(db, "crop", { name: "Squash", id: "mine" }, fx.context)).toThrow(
      /set automatically/,
    );
    expect(() =>
      insertRow(db, "crop", { name: "Squash", deleted_at: "2026-01-01" }, fx.context),
    ).toThrow(/set automatically/);
  });

  it("refuses unknown columns and tables", () => {
    expect(() => insertRow(db, "crop", { colour: "green" }, fx.context)).toThrow(/no column/);
    expect(() =>
      insertRow(db, "local_state" as SyncedTable, { key: "a", value: "b" }, fx.context),
    ).toThrow(/not a synced table/);
  });
});

describe("updateRow", () => {
  it("changes the row and restamps it, keeping created_at", () => {
    const id = insertRow(db, "crop", { name: "Squash" }, at("2026-01-01T00:00:00.000Z"));
    const other = insertRow(db, "site", { name: "Cabin", code: "B" }, fx.context);
    const changed = updateRow(
      db,
      "crop",
      id,
      { name: "Winter squash" },
      { siteId: other, now: () => new Date("2026-02-01T00:00:00.000Z") },
    );
    expect(changed).toBe(true);
    expect(raw("crop", id)).toMatchObject({
      name: "Winter squash",
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-02-01T00:00:00.000Z",
      updated_site_id: other,
    });
  });

  it("returns false for a missing or deleted row", () => {
    expect(updateRow(db, "crop", "no-such-id", { name: "x" }, fx.context)).toBe(false);
    softDelete(db, "crop", fx.cropId, fx.context);
    expect(updateRow(db, "crop", fx.cropId, { name: "x" }, fx.context)).toBe(false);
    expect(raw("crop", fx.cropId).name).toBe("Okra");
  });

  it("refuses to write the common columns directly", () => {
    expect(() => updateRow(db, "crop", fx.cropId, { deleted_at: null }, fx.context)).toThrow(
      /set automatically/,
    );
  });

  it("cannot change a ledger transaction", () => {
    const id = insertRow(
      db,
      "ledger_transaction",
      {
        container_id: fx.containerId,
        quantity_change: 50,
        reason: "initial",
        occurred_on: "2026-01-15",
      },
      fx.context,
    );
    expect(() => updateRow(db, "ledger_transaction", id, { note: "oops" }, fx.context)).toThrow(
      /cannot be changed/,
    );
    expect(() => softDelete(db, "ledger_transaction", id, fx.context)).toThrow(/cannot be changed/);
  });
});

describe("softDelete", () => {
  it("keeps the row with deleted_at set and hides it from normal reads", () => {
    const id = insertRow(db, "crop", { name: "Squash" }, at("2026-01-01T00:00:00.000Z"));
    expect(softDelete(db, "crop", id, at("2026-03-01T00:00:00.000Z"))).toBe(true);

    expect(raw("crop", id)).toMatchObject({
      name: "Squash",
      deleted_at: "2026-03-01T00:00:00.000Z",
      updated_at: "2026-03-01T00:00:00.000Z",
      updated_site_id: fx.siteId,
    });
    expect(getLive(db, "crop", id)).toBeUndefined();
    const live = listLive<Row>(db, "crop").map((crop) => crop.name);
    expect(live).toContain("Okra");
    expect(live).not.toContain("Squash");
    expect(listAll<Row>(db, "crop").map((crop) => crop.name)).toContain("Squash");
  });

  it("returns false the second time and keeps the first deletion time", () => {
    softDelete(db, "crop", fx.cropId, at("2026-03-01T00:00:00.000Z"));
    expect(softDelete(db, "crop", fx.cropId, at("2026-04-01T00:00:00.000Z"))).toBe(false);
    expect(raw("crop", fx.cropId).deleted_at).toBe("2026-03-01T00:00:00.000Z");
  });
});

describe("reads", () => {
  it("getLive returns a live row", () => {
    expect(getLive<Row>(db, "lot", fx.lotId)).toMatchObject({ code: "A24-001", unit: "seeds" });
  });

  it("listLive returns rows oldest first", () => {
    insertRow(db, "crop", { name: "Beans" }, at("2020-01-01T00:00:00.000Z"));
    const names = listLive<Row>(db, "crop").map((crop) => crop.name);
    expect(names[0]).toBe("Beans");
  });
});

describe("local site record", () => {
  it("is empty on a new install", () => {
    expect(getLocalSiteId(db)).toBeNull();
  });

  it("remembers the site and can be changed", () => {
    setLocalSiteId(db, fx.siteId);
    expect(getLocalSiteId(db)).toBe(fx.siteId);
    const other = insertRow(db, "site", { name: "Cabin", code: "B" }, fx.context);
    setLocalSiteId(db, other);
    expect(getLocalSiteId(db)).toBe(other);
  });

  it("refuses a site that does not exist", () => {
    expect(() => setLocalSiteId(db, "no-such-site")).toThrow(/No site/);
    expect(getLocalSiteId(db)).toBeNull();
  });
});
