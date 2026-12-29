import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "./app.js";
import type { Db } from "./db.js";
import { hasSampleData, loadSampleData, removeSampleData, SampleDataError } from "./sample-data.js";
import { insertRow, SYNCED_TABLES } from "./store.js";
import { createTestDb, type TestDb } from "./test-helpers.js";

let test: TestDb;
let db: Db;
let app: FastifyInstance;
let siteId: string;

// biome-ignore lint/suspicious/noExplicitAny: test responses are read loosely.
type Json = any;

async function call(method: "GET" | "POST" | "PATCH" | "DELETE", url: string, body?: unknown) {
  const response = await app.inject({ method, url, payload: body as object | undefined });
  return { status: response.statusCode, body: (response.body ? response.json() : null) as Json };
}

const count = (table: string) =>
  (db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n;
/** Every row in every table that sample data can touch. */
const snapshot = () =>
  Object.fromEntries(
    SYNCED_TABLES.map((table) => [table, db.prepare(`SELECT * FROM ${table} ORDER BY id`).all()]),
  );

/** Every table still refuses a hard delete. A row is added first, as an empty table has nothing to refuse. */
function expectDeletesRefused(database: Db) {
  const guards = database
    .prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND name LIKE '%_no_delete'")
    .all() as { name: string }[];
  expect(guards.map((guard) => guard.name).sort()).toEqual(
    SYNCED_TABLES.map((table) => `${table}_no_delete`).sort(),
  );
  expect(() => database.exec("DELETE FROM crop")).toThrow(/cannot be deleted/);
  expect(() => database.exec("DELETE FROM site")).toThrow(/cannot be deleted/);
}

beforeEach(async () => {
  test = createTestDb();
  db = test.db;
  app = buildApp({ db, webDir: null });
  siteId = (await call("POST", "/api/setup", { name: "Home", code: "A" })).body.id;
});

afterEach(async () => {
  await app.close();
  test.cleanup();
});

describe("loading sample data", () => {
  it("adds varieties, lots and containers that the app then shows", async () => {
    const summary = loadSampleData(db);
    expect(summary).toEqual({ locations: 3, varieties: 17, lots: 19, containers: 22 });
    expect(hasSampleData(db)).toBe(true);

    const lots = (await call("GET", "/api/lots")).body;
    expect(lots).toHaveLength(19);
    expect((await call("GET", "/api/varieties")).body).toHaveLength(17);
    expect((await call("GET", "/api/setup")).body.hasSampleData).toBe(true);

    const year = new Date().getFullYear();
    const okra = lots.filter((lot: Json) => lot.varietyName === "Clemson Spineless");
    expect(okra.map((lot: Json) => lot.harvestYear)).toEqual([year, year - 2]);
    expect(okra[1]).toMatchObject({ quantity: 100, unit: "grams", sourceType: "saved" });
    expect(okra[1].containers.map((c: Json) => c.locationName)).toEqual([
      "Sample shelf",
      "Sample freezer",
    ]);
  });

  it("gives every lot a code in the app's own format, all different", async () => {
    loadSampleData(db);
    const lots = (await call("GET", "/api/lots")).body;
    const codes = lots.flatMap((lot: Json) => [
      lot.code,
      ...lot.containers.map((c: Json) => c.code),
    ]);
    expect(new Set(codes).size).toBe(codes.length);
    for (const lot of lots) {
      expect(lot.code).toMatch(/^A\d\d-\d{3}$/);
      expect(lot.code.slice(1, 3)).toBe(String(lot.harvestYear % 100).padStart(2, "0"));
      for (const container of lot.containers) expect(container.code).toMatch(/^A\d\d-\d{3}-A\d+$/);
    }
  });

  it("includes an empty lot, a hybrid, and a species the crop does not supply", async () => {
    loadSampleData(db);
    const lots = (await call("GET", "/api/lots")).body;
    expect(lots.filter((lot: Json) => lot.isEmpty).map((lot: Json) => lot.varietyName)).toEqual([
      "Lacinato",
    ]);
    const varieties = (await call("GET", "/api/varieties")).body;
    const named = (name: string) => varieties.find((v: Json) => v.name === name);
    expect(named("Sungold").pollination).toBe("hybrid");
    expect(named("Waltham Butternut").species).toBe("Cucurbita moschata");
    expect(named("Clemson Spineless").species).toBe("Abelmoschus esculentus");
  });

  it("uses the site's own locations where it has them", async () => {
    const fridge = (
      await call("POST", "/api/locations", { siteId, name: "Garage fridge", storageType: "fridge" })
    ).body.id;
    expect(loadSampleData(db).locations).toBe(2);
    const lots = (await call("GET", "/api/lots")).body;
    const chilled = lots.flatMap((lot: Json) => lot.containers).filter((c: Json) => c.sealDate);
    expect(chilled.some((c: Json) => c.locationId === fridge)).toBe(true);
    expect(chilled.every((c: Json) => c.locationName !== "Sample fridge")).toBe(true);
  });

  it("keeps a variety the user already has, and does not claim it", async () => {
    const okra = (db.prepare("SELECT id FROM crop WHERE name = 'Okra'").get() as { id: string }).id;
    const mine = (await call("POST", "/api/varieties", { cropId: okra, name: "clemson spineless" }))
      .body.id;
    expect(loadSampleData(db).varieties).toBe(16);
    removeSampleData(db);
    expect((await call("GET", "/api/varieties")).body).toMatchObject([{ id: mine, lotCount: 0 }]);
  });

  it("puts a smaller share at every other site, under that site's code", async () => {
    const other = (await call("POST", "/api/sites", { name: "Cabin", code: "B" })).body.id;
    const fridge = (
      await call("POST", "/api/locations", {
        siteId: other,
        name: "Cabin fridge",
        storageType: "fridge",
      })
    ).body.id;

    // The cabin has a fridge, so only a shelf and a freezer are added there.
    expect(loadSampleData(db)).toEqual({ locations: 5, varieties: 17, lots: 27, containers: 31 });

    const lots = (await call("GET", "/api/lots")).body;
    const away = lots.filter((lot: Json) => lot.code.startsWith("B"));
    expect(away).toHaveLength(8);
    for (const lot of away) {
      for (const container of lot.containers) {
        expect(container.siteId).toBe(other);
        expect(container.code).toMatch(/^B\d\d-\d{3}-B\d+$/);
      }
    }
    const chilled = away.flatMap((lot: Json) => lot.containers).filter((c: Json) => c.sealDate);
    expect(chilled.some((c: Json) => c.locationId === fridge)).toBe(true);
    // The same variety is held at both houses.
    const okra = lots.filter((lot: Json) => lot.varietyName === "Clemson Spineless");
    expect(okra.map((lot: Json) => lot.code[0]).sort()).toEqual(["A", "A", "B"]);
    expect(away.filter((lot: Json) => lot.isEmpty)).toHaveLength(1);

    const before = (await call("GET", "/api/sites")).body;
    removeSampleData(db);
    expect((await call("GET", "/api/lots")).body).toEqual([]);
    expect((await call("GET", "/api/sites")).body).toEqual(before);
    expect(count("location")).toBe(1);
  });

  it("refuses to load twice, or before setup", () => {
    loadSampleData(db);
    expect(() => loadSampleData(db)).toThrow(SampleDataError);
    expect(count("lot")).toBe(19);

    const fresh = createTestDb();
    expect(() => loadSampleData(fresh.db)).toThrow(/Set up this install/);
    fresh.cleanup();
  });
});

describe("removing sample data", () => {
  it("leaves the database exactly as it was before loading", () => {
    const before = snapshot();
    loadSampleData(db);
    expect(removeSampleData(db)).toEqual({ locations: 3, varieties: 17, lots: 19, containers: 22 });
    expect(snapshot()).toEqual(before);
    expect(hasSampleData(db)).toBe(false);
  });

  it("frees the lot numbers, so the first real lot is still 001", async () => {
    loadSampleData(db);
    removeSampleData(db);
    const okra = (db.prepare("SELECT id FROM crop WHERE name = 'Okra'").get() as { id: string }).id;
    const variety = (await call("POST", "/api/varieties", { cropId: okra, name: "Mine" })).body.id;
    const year = new Date().getFullYear() - 1;
    const lot = await call("POST", "/api/lots", {
      varietyId: variety,
      harvestYear: year,
      unit: "grams",
    });
    expect(lot.body.code).toBe(`A${String(year % 100).padStart(2, "0")}-001`);
  });

  it("keeps the user's own records", async () => {
    const shelf = (
      await call("POST", "/api/locations", { siteId, name: "My shelf", storageType: "room" })
    ).body.id;
    const okra = (db.prepare("SELECT id FROM crop WHERE name = 'Okra'").get() as { id: string }).id;
    const variety = (await call("POST", "/api/varieties", { cropId: okra, name: "Mine" })).body.id;
    const mine = (
      await call("POST", "/api/lots", {
        varietyId: variety,
        harvestYear: 2020,
        unit: "seeds",
        containers: [{ locationId: shelf, quantity: 12 }],
      })
    ).body;

    loadSampleData(db);
    removeSampleData(db);

    expect((await call("GET", "/api/lots")).body).toEqual([mine]);
    expect(count("location")).toBe(1);
    expect(count("crop")).toBe(50);
  });

  it("also removes what was recorded against sample lots while trying the app", async () => {
    const before = snapshot();
    loadSampleData(db);
    const lot = (await call("GET", "/api/lots")).body[0];
    const container = lot.containers[0];
    // A withdrawal, a test, a planting, a parent link and an extra container.
    insertRow(
      db,
      "ledger_transaction",
      {
        container_id: container.id,
        quantity_change: -1,
        reason: "sown",
        occurred_on: "2026-04-01",
      },
      { siteId },
    );
    insertRow(
      db,
      "germination_test",
      {
        lot_id: lot.id,
        container_id: container.id,
        tested_on: "2026-03-01",
        seeds_tested: 10,
        seeds_sprouted: 8,
      },
      { siteId },
    );
    const other = (await call("GET", "/api/lots")).body[1];
    insertRow(db, "lot_parent", { lot_id: other.id, parent_lot_id: lot.id }, { siteId });
    await call("POST", `/api/lots/${lot.id}/containers`, {
      locationId: container.locationId,
      quantity: 5,
    });

    removeSampleData(db);
    expect(snapshot()).toEqual(before);
  });

  it("stops, removing nothing, when the user's own lot uses a sample variety", async () => {
    loadSampleData(db);
    const variety = (await call("GET", "/api/varieties")).body[0];
    await call("POST", "/api/lots", { varietyId: variety.id, harvestYear: 2020, unit: "grams" });
    const before = snapshot();

    expect(() => removeSampleData(db)).toThrow(/your own lots or containers/);
    expect(snapshot()).toEqual(before);
    expect(hasSampleData(db)).toBe(true);
  });

  it("puts the delete guards back, whether removal worked or not", async () => {
    loadSampleData(db);
    const variety = (await call("GET", "/api/varieties")).body[0];
    await call("POST", "/api/lots", { varietyId: variety.id, harvestYear: 2020, unit: "grams" });
    expect(() => removeSampleData(db)).toThrow(SampleDataError);
    expectDeletesRefused(db);

    const clean = createTestDb();
    const cleanApp = buildApp({ db: clean.db, webDir: null });
    await cleanApp.inject({ method: "POST", url: "/api/setup", payload: { name: "H", code: "A" } });
    loadSampleData(clean.db);
    removeSampleData(clean.db);
    expectDeletesRefused(clean.db);
    await cleanApp.close();
    clean.cleanup();
  });

  it("says so when there is nothing to remove", () => {
    expect(() => removeSampleData(db)).toThrow(/No sample data is loaded/);
  });

  it("is offered by the API, which reports a refusal", async () => {
    expect((await call("DELETE", "/api/sample-data")).status).toBe(409);
    loadSampleData(db);
    expect((await call("DELETE", "/api/sample-data")).status).toBe(204);
    expect((await call("GET", "/api/lots")).body).toEqual([]);
    expect((await call("GET", "/api/setup")).body.hasSampleData).toBe(false);
  });
});
