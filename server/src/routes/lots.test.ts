import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../app.js";
import type { Db } from "../db.js";
import { today } from "../fields.js";
import { insertRow, type Row } from "../store.js";
import { createTestDb, type TestDb } from "../test-helpers.js";

let test: TestDb;
let db: Db;
let app: FastifyInstance;
let siteId: string;
let pantry: string;
let fridge: string;
let okra: string;
let tomato: string;

// biome-ignore lint/suspicious/noExplicitAny: test responses are read loosely.
type Json = any;

async function call(method: "GET" | "POST" | "PATCH" | "DELETE", url: string, body?: unknown) {
  const response = await app.inject({ method, url, payload: body as object | undefined });
  return { status: response.statusCode, body: (response.body ? response.json() : null) as Json };
}

async function create(url: string, body: unknown): Promise<Json> {
  const response = await call("POST", url, body);
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return response.body;
}

const ledger = () =>
  db.prepare("SELECT * FROM ledger_transaction ORDER BY abs(quantity_change), id").all() as Row[];
const cropId = (name: string) =>
  (db.prepare("SELECT id FROM crop WHERE name = ?").get(name) as { id: string }).id;

const addLot = (extra: Record<string, unknown> = {}) =>
  create("/api/lots", { varietyId: okra, harvestYear: 2024, unit: "grams", ...extra });

beforeEach(async () => {
  test = createTestDb();
  db = test.db;
  app = buildApp({ db, webDir: null });
  siteId = (await create("/api/setup", { name: "Home", code: "A" })).id;
  pantry = (await create("/api/locations", { siteId, name: "Pantry", storageType: "room" })).id;
  fridge = (await create("/api/locations", { siteId, name: "Fridge", storageType: "fridge" })).id;
  okra = (await create("/api/varieties", { cropId: cropId("Okra"), name: "Clemson Spineless" })).id;
  tomato = (await create("/api/varieties", { cropId: cropId("Tomato"), name: "Brandywine" })).id;
});

afterEach(async () => {
  await app.close();
  test.cleanup();
});

describe("creating a lot", () => {
  it("creates a lot with two containers and their opening quantities in one request", async () => {
    const lot = await addLot({
      sourceType: "saved",
      sourceName: " Back garden ",
      plantsSavedFrom: 12,
      containers: [
        { locationId: pantry, quantity: 40, sealDate: "2024-11-02" },
        { locationId: fridge, quantity: 60.5, desiccantDate: "2024-11-03" },
      ],
    });

    expect(lot).toMatchObject({
      code: "A24-001",
      varietyName: "Clemson Spineless",
      cropName: "Okra",
      sourceType: "saved",
      sourceName: "Back garden",
      harvestYear: 2024,
      unit: "grams",
      plantsSavedFrom: 12,
      quantity: 100.5,
      isEmpty: false,
    });
    expect(lot.containers).toMatchObject([
      {
        code: "A24-001-A1",
        locationName: "Pantry",
        siteCode: "A",
        quantity: 40,
        sealDate: "2024-11-02",
        desiccantDate: null,
        isEmpty: false,
      },
      { code: "A24-001-A2", locationName: "Fridge", quantity: 60.5, desiccantDate: "2024-11-03" },
    ]);
    expect(ledger()).toMatchObject([
      { quantity_change: 40, reason: "initial", occurred_on: today(), updated_site_id: siteId },
      { quantity_change: 60.5, reason: "initial" },
    ]);
  });

  it("stores no quantity on the lot or the container", () => {
    const columns = (table: string) =>
      (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name);
    expect(columns("lot").join()).not.toMatch(/quantity|amount/);
    expect(columns("container").join()).not.toMatch(/quantity|amount/);
  });

  it("creates a lot with no containers", async () => {
    const lot = await addLot();
    expect(lot).toMatchObject({ containers: [], quantity: 0, isEmpty: true });
    expect(ledger()).toEqual([]);
  });

  it("creates a container that starts empty, with no ledger entry", async () => {
    const lot = await addLot({ containers: [{ locationId: pantry }] });
    expect(lot.containers[0]).toMatchObject({ quantity: 0, isEmpty: true });
    expect(ledger()).toEqual([]);
  });

  it("works out the seed count from the crop, or the lot when it has its own figure", async () => {
    // Okra ships at 17.6 seeds per gram.
    const fromCrop = await addLot({ containers: [{ locationId: pantry, quantity: 10 }] });
    expect(fromCrop).toMatchObject({ seedsPerGram: null, seedCount: 176 });
    expect(fromCrop.containers[0].seedCount).toBe(176);

    const own = await addLot({
      seedsPerGram: 20,
      containers: [{ locationId: pantry, quantity: 10 }],
    });
    expect(own).toMatchObject({ seedsPerGram: 20, seedCount: 200 });

    const counted = await addLot({
      unit: "seeds",
      containers: [{ locationId: pantry, quantity: 45 }],
    });
    expect(counted).toMatchObject({ quantity: 45, seedCount: 45 });
  });

  it.each([
    [{ varietyId: undefined }, "varietyId", /Variety is required/],
    [{ varietyId: "nope" }, "varietyId", /does not exist/],
    [{ harvestYear: undefined }, "harvestYear", /Harvest year must be a year/],
    [{ harvestYear: 24 }, "harvestYear", /Harvest year must be a year/],
    [{ harvestYear: 2024.5 }, "harvestYear", /Harvest year must be a year/],
    [{ harvestYear: 2190 }, "harvestYear", /far ahead/],
    [{ unit: undefined }, "unit", /grams or seeds/],
    [{ unit: "ounces" }, "unit", /grams or seeds/],
    [{ sourceType: "found" }, "sourceType", /bought, traded, or saved/],
    [{ seedsPerGram: 0 }, "seedsPerGram", /more than 0/],
    [{ plantsSavedFrom: 0 }, "plantsSavedFrom", /whole number/],
    [{ code: "Z99-999" }, "code", /cannot be set here/],
    [{ containers: [{}] }, "containers.0.locationId", /Location is required/],
    [{ containers: [{ locationId: "nope" }] }, "containers.0.locationId", /does not exist/],
    [{ containers: [{ locationId: "$p", quantity: 0 }] }, "containers.0.quantity", /more than 0/],
    [{ containers: [{ locationId: "$p", quantity: -5 }] }, "containers.0.quantity", /more than 0/],
    [
      { containers: [{ locationId: "$p", sealDate: "2024-02-30" }] },
      "containers.0.sealDate",
      /not a real date/,
    ],
    [
      { containers: [{ locationId: "$p", sealDate: "last week" }] },
      "containers.0.sealDate",
      /YYYY-MM-DD/,
    ],
    [
      { unit: "seeds", containers: [{ locationId: "$p" }, { locationId: "$p", quantity: 2.5 }] },
      "containers.1.quantity",
      /whole number/,
    ],
  ])("refuses %j", async (change, field, message) => {
    const body = JSON.parse(
      JSON.stringify({ varietyId: okra, harvestYear: 2024, unit: "grams", ...change }).replaceAll(
        "$p",
        pantry,
      ),
    );
    const response = await call("POST", "/api/lots", body);
    expect(response.status).toBe(400);
    expect(response.body.field).toBe(field);
    expect(response.body.error).toMatch(message);
  });

  it("creates nothing when one container is refused", async () => {
    await call("POST", "/api/lots", {
      varietyId: okra,
      harvestYear: 2024,
      unit: "grams",
      containers: [{ locationId: pantry, quantity: 5 }, { locationId: "nope" }],
    });
    expect((await call("GET", "/api/lots")).body).toEqual([]);
    expect(ledger()).toEqual([]);
  });
});

describe("codes", () => {
  it("counts lots up within a site and harvest year", async () => {
    expect((await addLot()).code).toBe("A24-001");
    expect((await addLot({ varietyId: tomato })).code).toBe("A24-002");
    expect((await addLot({ harvestYear: 2025 })).code).toBe("A25-001");
    expect((await addLot()).code).toBe("A24-003");
    expect((await addLot({ harvestYear: 2005 })).code).toBe("A05-001");
  });

  it("does not reuse the number of a removed lot", async () => {
    const first = await addLot();
    expect((await call("DELETE", `/api/lots/${first.id}`)).status).toBe(204);
    expect((await addLot()).code).toBe("A24-002");
  });

  it("leaves another site's numbers alone", async () => {
    const other = insertRow(db, "site", { name: "Cabin", code: "B" }, { siteId });
    const variety = { variety_id: okra, harvest_year: 2024, unit: "grams" };
    insertRow(db, "lot", { ...variety, code: "B24-001" }, { siteId: other });
    insertRow(db, "lot", { ...variety, code: "B24-002" }, { siteId: other });
    expect((await addLot()).code).toBe("A24-001");
  });

  it("counts containers up within a lot and the creating site", async () => {
    const lot = await addLot({ containers: [{ locationId: pantry }, { locationId: pantry }] });
    // A container the other house added to the same lot.
    const other = insertRow(db, "site", { name: "Cabin", code: "B" }, { siteId });
    insertRow(
      db,
      "container",
      { lot_id: lot.id, code: "A24-001-B1", location_id: pantry },
      { siteId: other },
    );
    const updated = await create(`/api/lots/${lot.id}/containers`, { locationId: fridge });
    expect(updated.containers.map((c: Json) => c.code)).toEqual([
      "A24-001-A1",
      "A24-001-A2",
      "A24-001-A3",
      "A24-001-B1",
    ]);
  });

  it("does not reuse the number of a removed container", async () => {
    const lot = await addLot({ containers: [{ locationId: pantry }] });
    await call("DELETE", `/api/containers/${lot.containers[0].id}`);
    const updated = await create(`/api/lots/${lot.id}/containers`, { locationId: pantry });
    expect(updated.containers.map((c: Json) => c.code)).toEqual(["A24-001-A2"]);
  });

  it("keeps counting past nine containers and 999 lots", async () => {
    const lot = await addLot({ containers: Array(11).fill({ locationId: pantry }) });
    expect(lot.containers.at(-1).code).toBe("A24-001-A11");
    insertRow(
      db,
      "lot",
      { variety_id: okra, code: "A24-999", harvest_year: 2024, unit: "grams" },
      {
        siteId,
      },
    );
    expect((await addLot()).code).toBe("A24-1000");
  });
});

describe("reading lots", () => {
  it("lists lots by crop, variety, then newest harvest", async () => {
    await addLot({ varietyId: tomato });
    await addLot({ harvestYear: 2023 });
    await addLot({ harvestYear: 2025 });
    const listed = (await call("GET", "/api/lots")).body;
    expect(listed.map((lot: Json) => `${lot.cropName} ${lot.harvestYear}`)).toEqual([
      "Okra 2025",
      "Okra 2023",
      "Tomato 2024",
    ]);
  });

  it("reads one lot, and returns 404 for one that does not exist", async () => {
    const lot = await addLot({ containers: [{ locationId: pantry, quantity: 3 }] });
    expect((await call("GET", `/api/lots/${lot.id}`)).body).toEqual(lot);
    expect((await call("GET", "/api/lots/nope")).status).toBe(404);
  });

  it("shows a variety's lots on the variety", async () => {
    await addLot();
    const variety = (await call("GET", `/api/varieties/${okra}`)).body;
    expect(variety.lots).toMatchObject([{ code: "A24-001", harvestYear: 2024 }]);
    expect((await call("DELETE", `/api/varieties/${okra}`)).status).toBe(409);
  });
});

describe("editing a lot", () => {
  it("edits the source, seeds per gram and plants saved from", async () => {
    const lot = await addLot({ containers: [{ locationId: pantry, quantity: 10 }] });
    const response = await call("PATCH", `/api/lots/${lot.id}`, {
      sourceType: "bought",
      sourceName: "Seed company",
      seedsPerGram: 25,
    });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      sourceType: "bought",
      sourceName: "Seed company",
      seedsPerGram: 25,
      seedCount: 250,
      code: "A24-001",
    });
  });

  it("refuses to change the unit", async () => {
    const lot = await addLot();
    const response = await call("PATCH", `/api/lots/${lot.id}`, { unit: "seeds" });
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ field: "unit" });
    expect(response.body.error).toMatch(/unit cannot be changed/);
    expect((await call("GET", `/api/lots/${lot.id}`)).body.unit).toBe("grams");
  });

  it("refuses to change the harvest year or the code", async () => {
    const lot = await addLot();
    const year = await call("PATCH", `/api/lots/${lot.id}`, { harvestYear: 2025 });
    expect(year.status).toBe(400);
    expect(year.body.error).toMatch(/part of the lot code/);
    expect((await call("PATCH", `/api/lots/${lot.id}`, { code: "A24-009" })).status).toBe(400);
  });

  it("moves a lot to another variety", async () => {
    const lot = await addLot();
    const response = await call("PATCH", `/api/lots/${lot.id}`, { varietyId: tomato });
    expect(response.body).toMatchObject({ varietyName: "Brandywine", cropName: "Tomato" });
    expect((await call("PATCH", `/api/lots/${lot.id}`, { varietyId: "nope" })).status).toBe(400);
  });

  it("returns 404 for a lot that does not exist", async () => {
    expect((await call("PATCH", "/api/lots/nope", { sourceName: "x" })).status).toBe(404);
    expect((await call("DELETE", "/api/lots/nope")).status).toBe(404);
  });
});

describe("containers", () => {
  it("adds a container to a lot, with an opening quantity", async () => {
    const lot = await addLot({ containers: [{ locationId: pantry, quantity: 10 }] });
    const updated = await create(`/api/lots/${lot.id}/containers`, {
      locationId: fridge,
      quantity: 5,
    });
    expect(updated.quantity).toBe(15);
    expect(updated.containers[1]).toMatchObject({ code: "A24-001-A2", quantity: 5 });
  });

  it("refuses part of a seed on a lot counted in seeds", async () => {
    const lot = await addLot({ unit: "seeds" });
    const response = await call("POST", `/api/lots/${lot.id}/containers`, {
      locationId: pantry,
      quantity: 1.5,
    });
    expect(response.status).toBe(400);
    expect(response.body.field).toBe("quantity");
  });

  it("moves a container without writing a ledger entry", async () => {
    const lot = await addLot({ containers: [{ locationId: pantry, quantity: 10 }] });
    const before = ledger();
    const response = await call("PATCH", `/api/containers/${lot.containers[0].id}`, {
      locationId: fridge,
    });
    expect(response.status).toBe(200);
    expect(response.body.containers[0]).toMatchObject({
      locationId: fridge,
      locationName: "Fridge",
      quantity: 10,
      code: "A24-001-A1",
    });
    expect(ledger()).toEqual(before);
  });

  it("edits and clears the seal and desiccant dates", async () => {
    const lot = await addLot({ containers: [{ locationId: pantry, sealDate: "2024-11-02" }] });
    const id = lot.containers[0].id;
    const set = await call("PATCH", `/api/containers/${id}`, { desiccantDate: "2025-01-15" });
    expect(set.body.containers[0]).toMatchObject({
      sealDate: "2024-11-02",
      desiccantDate: "2025-01-15",
    });
    const cleared = await call("PATCH", `/api/containers/${id}`, { sealDate: null });
    expect(cleared.body.containers[0].sealDate).toBeNull();
  });

  it.each([
    [{ locationId: "nope" }, "locationId"],
    [{ sealDate: "2024-13-01" }, "sealDate"],
    [{ quantity: 5 }, "quantity"],
    [{ lotId: "other" }, "lotId"],
    [{ code: "A24-001-A9" }, "code"],
  ])("refuses the container edit %j", async (change, field) => {
    const lot = await addLot({ containers: [{ locationId: pantry }] });
    const response = await call("PATCH", `/api/containers/${lot.containers[0].id}`, change);
    expect(response.status).toBe(400);
    expect(response.body.field).toBe(field);
  });

  it("marks a container at zero as empty, and the lot when all are", async () => {
    const lot = await addLot({ containers: [{ locationId: pantry, quantity: 10 }] });
    const id = lot.containers[0].id;
    insertRow(
      db,
      "ledger_transaction",
      { container_id: id, quantity_change: -10, reason: "sown", occurred_on: "2025-04-01" },
      { siteId },
    );
    const read = (await call("GET", `/api/lots/${lot.id}`)).body;
    expect(read).toMatchObject({ quantity: 0, isEmpty: true });
    expect(read.containers[0]).toMatchObject({ quantity: 0, isEmpty: true });
  });

  it("adds decimal grams without rounding noise", async () => {
    const lot = await addLot({
      containers: [
        { locationId: pantry, quantity: 0.1 },
        { locationId: pantry, quantity: 0.2 },
      ],
    });
    expect(lot.quantity).toBe(0.3);
  });

  it("removes an emptied container, keeping it and its history on record", async () => {
    const lot = await addLot({ containers: [{ locationId: pantry, quantity: 10 }] });
    const id = lot.containers[0].id;
    insertRow(
      db,
      "ledger_transaction",
      { container_id: id, quantity_change: -10, reason: "sown", occurred_on: "2025-04-01" },
      { siteId },
    );
    expect((await call("DELETE", `/api/containers/${id}`)).status).toBe(204);
    expect((await call("GET", `/api/lots/${lot.id}`)).body.containers).toEqual([]);
    const row = db.prepare("SELECT deleted_at FROM container WHERE id = ?").get(id) as Row;
    expect(row.deleted_at).not.toBeNull();
    expect(ledger()).toHaveLength(2);
  });

  it("removes a container that has only its opening entry", async () => {
    const lot = await addLot({ containers: [{ locationId: pantry, quantity: 10 }] });
    expect((await call("DELETE", `/api/containers/${lot.containers[0].id}`)).status).toBe(204);
    expect((await call("GET", `/api/lots/${lot.id}`)).body).toMatchObject({
      quantity: 0,
      containers: [],
    });
  });

  it("refuses to remove a container that holds seed and has been used", async () => {
    const lot = await addLot({ containers: [{ locationId: pantry, quantity: 10 }] });
    const id = lot.containers[0].id;
    insertRow(
      db,
      "ledger_transaction",
      { container_id: id, quantity_change: -4, reason: "sown", occurred_on: "2025-04-01" },
      { siteId },
    );
    const response = await call("DELETE", `/api/containers/${id}`);
    expect(response.status).toBe(409);
    expect(response.body.error).toMatch(/empty container/);
  });

  it("refuses to remove a lot that still has containers, or a location that holds one", async () => {
    const lot = await addLot({ containers: [{ locationId: pantry }] });
    expect((await call("DELETE", `/api/lots/${lot.id}`)).status).toBe(409);
    expect((await call("DELETE", `/api/locations/${pantry}`)).status).toBe(409);
  });

  it("returns 404 for a container or lot that does not exist", async () => {
    expect((await call("PATCH", "/api/containers/nope", { sealDate: null })).status).toBe(404);
    expect((await call("DELETE", "/api/containers/nope")).status).toBe(404);
    expect((await call("POST", "/api/lots/nope/containers", { locationId: pantry })).status).toBe(
      404,
    );
  });
});
