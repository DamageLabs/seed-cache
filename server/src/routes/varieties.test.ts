import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../app.js";
import type { Db } from "../db.js";
import { insertRow, type Row } from "../store.js";
import { createTestDb, type TestDb } from "../test-helpers.js";

let test: TestDb;
let db: Db;
let app: FastifyInstance;
let siteId: string;
let okraId: string;
let tomatoId: string;

type Json = Record<string, unknown>;

async function call(method: "GET" | "POST" | "PATCH" | "DELETE", url: string, body?: unknown) {
  const response = await app.inject({ method, url, payload: body as Json | undefined });
  return {
    status: response.statusCode,
    body: (response.body ? response.json() : null) as Json & Json[],
  };
}

const raw = (id: string) => db.prepare("SELECT * FROM variety WHERE id = ?").get(id) as Row;
const cropId = (name: string) =>
  (db.prepare("SELECT id FROM crop WHERE name = ?").get(name) as { id: string }).id;

async function add(input: Json) {
  const created = await call("POST", "/api/varieties", input);
  expect(created.status).toBe(201);
  return created.body.id as string;
}

function addLot(varietyId: string, code: string, harvestYear: number) {
  return insertRow(
    db,
    "lot",
    { variety_id: varietyId, code, harvest_year: harvestYear, unit: "grams" },
    { siteId },
  );
}

beforeEach(async () => {
  test = createTestDb();
  db = test.db;
  app = buildApp({ db, webDir: null });
  const setup = await call("POST", "/api/setup", { name: "Home", code: "A" });
  siteId = setup.body.id as string;
  okraId = cropId("Okra");
  tomatoId = cropId("Tomato");
});

afterEach(async () => {
  await app.close();
  test.cleanup();
});

describe("varieties", () => {
  it("adds a variety with every field, keeping species apart from the crop", async () => {
    const created = await call("POST", "/api/varieties", {
      cropId: okraId,
      name: "  Clemson Spineless ",
      species: " Abelmoschus esculentus ",
      pollination: "open_pollinated",
      daysToMaturity: 56,
      spacingIn: 12,
    });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      cropId: okraId,
      cropName: "Okra",
      name: "Clemson Spineless",
      species: "Abelmoschus esculentus",
      pollination: "open_pollinated",
      daysToMaturity: 56,
      spacingIn: 12,
      lotCount: 0,
    });
    expect(raw(created.body.id as string)).toMatchObject({
      crop_id: okraId,
      species: "Abelmoschus esculentus",
      updated_site_id: siteId,
    });
  });

  it("adds a variety with only a crop and a name", async () => {
    const created = await call("POST", "/api/varieties", { cropId: okraId, name: "Mystery" });
    expect(created.body).toMatchObject({
      species: null,
      pollination: null,
      daysToMaturity: null,
      spacingIn: null,
    });
  });

  it("stores an empty species as not known", async () => {
    const created = await call("POST", "/api/varieties", {
      cropId: okraId,
      name: "Mystery",
      species: "   ",
    });
    expect(created.body.species).toBeNull();
  });

  it("lists varieties by crop, then name", async () => {
    await add({ cropId: tomatoId, name: "Brandywine" });
    await add({ cropId: okraId, name: "Red Burgundy" });
    await add({ cropId: okraId, name: "Clemson Spineless" });
    const listed = (await call("GET", "/api/varieties")).body;
    expect(listed.map((variety) => `${variety.cropName}: ${variety.name}`)).toEqual([
      "Okra: Clemson Spineless",
      "Okra: Red Burgundy",
      "Tomato: Brandywine",
    ]);
  });

  it.each([
    [{ name: "X" }, "cropId", /Crop is required/],
    [{ cropId: "nope", name: "X" }, "cropId", /does not exist/],
    [{ cropId: "$okra" }, "name", /Name is required/],
    [{ cropId: "$okra", name: "X", pollination: "heirloom" }, "pollination", /open-pollinated/],
    [{ cropId: "$okra", name: "X", daysToMaturity: 0 }, "daysToMaturity", /whole number/],
    [{ cropId: "$okra", name: "X", daysToMaturity: 55.5 }, "daysToMaturity", /whole number/],
    [{ cropId: "$okra", name: "X", spacingIn: 0 }, "spacingIn", /more than 0/],
    [{ cropId: "$okra", name: "X", species: 7 }, "species", /must be text/],
    [{ cropId: "$okra", name: "X", color: "red" }, "color", /cannot be set here/],
  ])("refuses %j", async (input: Json, field, message) => {
    const body = { ...input, ...(input.cropId === "$okra" ? { cropId: okraId } : {}) };
    const response = await call("POST", "/api/varieties", body);
    expect(response.status).toBe(400);
    expect(response.body.field).toBe(field);
    expect(response.body.error).toMatch(message);
  });

  it("refuses a repeated name within a crop, but allows it across crops", async () => {
    await add({ cropId: okraId, name: "Red" });
    const clash = await call("POST", "/api/varieties", { cropId: okraId, name: "red" });
    expect(clash.status).toBe(409);
    expect(clash.body.field).toBe("name");
    expect((await call("POST", "/api/varieties", { cropId: tomatoId, name: "Red" })).status).toBe(
      201,
    );
  });

  it("edits some fields and leaves the rest", async () => {
    const id = await add({ cropId: okraId, name: "Red", species: "A. esculentus" });
    const response = await call("PATCH", `/api/varieties/${id}`, {
      pollination: "hybrid",
      daysToMaturity: 60,
    });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      name: "Red",
      species: "A. esculentus",
      pollination: "hybrid",
      daysToMaturity: 60,
    });
  });

  it("clears a field when given null", async () => {
    const id = await add({ cropId: okraId, name: "Red", species: "A. esculentus", spacingIn: 12 });
    const response = await call("PATCH", `/api/varieties/${id}`, {
      species: null,
      spacingIn: null,
    });
    expect(response.body).toMatchObject({ species: null, spacingIn: null });
  });

  it("moves a variety to another crop", async () => {
    const id = await add({ cropId: okraId, name: "Red" });
    const response = await call("PATCH", `/api/varieties/${id}`, { cropId: tomatoId });
    expect(response.body).toMatchObject({ cropId: tomatoId, cropName: "Tomato" });
  });

  it("refuses a move or rename that clashes in the target crop", async () => {
    await add({ cropId: tomatoId, name: "Red" });
    const id = await add({ cropId: okraId, name: "Red" });
    expect((await call("PATCH", `/api/varieties/${id}`, { cropId: tomatoId })).status).toBe(409);
    await add({ cropId: okraId, name: "Green" });
    expect((await call("PATCH", `/api/varieties/${id}`, { name: "green" })).status).toBe(409);
    expect((await call("PATCH", `/api/varieties/${id}`, { name: "Red" })).status).toBe(200);
  });

  it("returns 404 for a variety that does not exist", async () => {
    expect((await call("GET", "/api/varieties/nope")).status).toBe(404);
    expect((await call("PATCH", "/api/varieties/nope", { name: "x" })).status).toBe(404);
    expect((await call("DELETE", "/api/varieties/nope")).status).toBe(404);
  });

  it("shows a variety with its lots, newest harvest first", async () => {
    const id = await add({ cropId: okraId, name: "Red" });
    addLot(id, "A24-001", 2024);
    addLot(id, "A26-001", 2026);
    const other = await add({ cropId: okraId, name: "Green" });
    addLot(other, "A25-001", 2025);

    const response = await call("GET", `/api/varieties/${id}`);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ name: "Red", cropName: "Okra", lotCount: 2 });
    expect((response.body.lots as Json[]).map((lot) => lot.code)).toEqual(["A26-001", "A24-001"]);
    expect((response.body.lots as Json[])[0]).toMatchObject({ harvestYear: 2026, unit: "grams" });
  });

  it("removes a variety by marking it deleted, and frees its name", async () => {
    const id = await add({ cropId: okraId, name: "Red" });
    expect((await call("DELETE", `/api/varieties/${id}`)).status).toBe(204);
    expect(raw(id).deleted_at).not.toBeNull();
    expect((await call("GET", "/api/varieties")).body).toEqual([]);
    await add({ cropId: okraId, name: "Red" });
  });

  it("refuses to remove a variety that has lots", async () => {
    const id = await add({ cropId: okraId, name: "Red" });
    addLot(id, "A24-001", 2024);
    const response = await call("DELETE", `/api/varieties/${id}`);
    expect(response.status).toBe(409);
    expect(response.body.error).toMatch(/lots/);
    expect(raw(id).deleted_at).toBeNull();
  });

  it("then blocks removing the crop while the variety exists", async () => {
    await add({ cropId: okraId, name: "Red" });
    expect((await call("DELETE", `/api/crops/${okraId}`)).status).toBe(409);
  });
});
