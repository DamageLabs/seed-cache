import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../app.js";
import type { Db } from "../db.js";
import { getLocalSiteId } from "../local-state.js";
import { insertRow, type Row } from "../store.js";
import { createTestDb, type TestDb } from "../test-helpers.js";

let test: TestDb;
let db: Db;
let app: FastifyInstance;

type Json = Record<string, unknown>;

async function call(method: "GET" | "POST" | "PATCH" | "DELETE", url: string, body?: unknown) {
  const response = await app.inject({ method, url, payload: body as Json | undefined });
  return {
    status: response.statusCode,
    body: (response.body ? response.json() : null) as Json & Json[],
  };
}

async function setUp(site: Json = { name: "Home", code: "A" }) {
  const response = await call("POST", "/api/setup", site);
  expect(response.status).toBe(201);
  return response.body.id as string;
}

const raw = (table: string, id: string) =>
  db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id) as Row;

beforeEach(() => {
  test = createTestDb();
  db = test.db;
  app = buildApp({ db, webDir: null });
});

afterEach(async () => {
  await app.close();
  test.cleanup();
});

describe("first-run setup", () => {
  it("reports that a fresh install needs setup", async () => {
    expect((await call("GET", "/api/setup")).body).toEqual({
      needsSetup: true,
      siteId: null,
      hasSampleData: false,
    });
  });

  it("refuses every change until setup is done", async () => {
    for (const [method, url] of [
      ["POST", "/api/sites"],
      ["POST", "/api/locations"],
      ["PATCH", "/api/settings"],
    ] as const) {
      const response = await call(method, url, {});
      expect(response.status).toBe(409);
      expect(response.body.error).toMatch(/Set up this install/);
    }
  });

  it("creates the first site and ties the install to it", async () => {
    const response = await call("POST", "/api/setup", {
      name: "  Home  ",
      code: "a",
      lastSpringFrost: "04-15",
      firstFallFrost: "10-20",
    });
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      name: "Home",
      code: "A",
      lastSpringFrost: "04-15",
      firstFallFrost: "10-20",
      isThisInstall: true,
    });
    const id = response.body.id as string;
    expect(getLocalSiteId(db)).toBe(id);
    expect(raw("site", id).updated_site_id).toBe(id);
    expect((await call("GET", "/api/setup")).body).toEqual({
      needsSetup: false,
      siteId: id,
      hasSampleData: false,
    });
  });

  it("refuses to run twice", async () => {
    await setUp();
    const response = await call("POST", "/api/setup", { name: "Cabin", code: "B" });
    expect(response.status).toBe(409);
    expect((await call("GET", "/api/sites")).body).toHaveLength(1);
  });

  it("leaves nothing behind when the input is bad", async () => {
    const response = await call("POST", "/api/setup", { name: "Home", code: "AB" });
    expect(response.status).toBe(400);
    expect(response.body.field).toBe("code");
    expect(getLocalSiteId(db)).toBeNull();
    expect((await call("GET", "/api/sites")).body).toEqual([]);
  });
});

describe("sites", () => {
  let homeId: string;

  beforeEach(async () => {
    homeId = await setUp();
  });

  it("adds a second site and lists sites by code", async () => {
    const created = await call("POST", "/api/sites", { name: "Cabin", code: "B" });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      name: "Cabin",
      code: "B",
      lastSpringFrost: null,
      firstFallFrost: null,
      isThisInstall: false,
    });
    expect(raw("site", created.body.id as string).updated_site_id).toBe(homeId);

    const list = await call("GET", "/api/sites");
    expect(list.body.map((site) => site.code)).toEqual(["A", "B"]);
  });

  it.each([
    [{ code: "B" }, "name", /Name is required/],
    [{ name: "   ", code: "B" }, "name", /Name is required/],
    [{ name: "x".repeat(101), code: "B" }, "name", /100 characters/],
    [{ name: "Cabin" }, "code", /single capital letter/],
    [{ name: "Cabin", code: "BB" }, "code", /single capital letter/],
    [{ name: "Cabin", code: "7" }, "code", /single capital letter/],
    [{ name: "Cabin", code: "B", lastSpringFrost: "4/15" }, "lastSpringFrost", /MM-DD/],
    [{ name: "Cabin", code: "B", firstFallFrost: "02-30" }, "firstFallFrost", /not a real date/],
    [{ name: "Cabin", code: "B", firstFallFrost: "13-01" }, "firstFallFrost", /not a real date/],
    [{ name: "Cabin", code: "B", colour: "red" }, "colour", /cannot be set here/],
  ])("refuses %j", async (input, field, message) => {
    const response = await call("POST", "/api/sites", input);
    expect(response.status).toBe(400);
    expect(response.body.field).toBe(field);
    expect(response.body.error).toMatch(message);
  });

  it("refuses a code another site uses", async () => {
    const response = await call("POST", "/api/sites", { name: "Cabin", code: "a" });
    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({ field: "code" });
    expect(response.body.error).toMatch(/already used/);
  });

  it("refuses the code of a removed site", async () => {
    const cabin = await call("POST", "/api/sites", { name: "Cabin", code: "B" });
    await call("DELETE", `/api/sites/${cabin.body.id}`);
    const response = await call("POST", "/api/sites", { name: "Barn", code: "B" });
    expect(response.status).toBe(409);
    expect(response.body.error).toMatch(/removed/);
  });

  it("edits a site's name and frost dates", async () => {
    const response = await call("PATCH", `/api/sites/${homeId}`, {
      name: "Farmhouse",
      lastSpringFrost: "05-01",
    });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      name: "Farmhouse",
      code: "A",
      lastSpringFrost: "05-01",
      firstFallFrost: null,
    });
  });

  it("clears a frost date when given null", async () => {
    await call("PATCH", `/api/sites/${homeId}`, { lastSpringFrost: "05-01" });
    const response = await call("PATCH", `/api/sites/${homeId}`, { lastSpringFrost: null });
    expect(response.body.lastSpringFrost).toBeNull();
  });

  it("refuses to change a site's code", async () => {
    const response = await call("PATCH", `/api/sites/${homeId}`, { code: "Z" });
    expect(response.status).toBe(400);
    expect(response.body.field).toBe("code");
    expect(raw("site", homeId).code).toBe("A");
  });

  it("returns 404 for a site that does not exist", async () => {
    expect((await call("PATCH", "/api/sites/nope", { name: "x" })).status).toBe(404);
    expect((await call("DELETE", "/api/sites/nope")).status).toBe(404);
  });

  it("removes a site by marking it deleted", async () => {
    const cabin = await call("POST", "/api/sites", { name: "Cabin", code: "B" });
    const id = cabin.body.id as string;
    expect((await call("DELETE", `/api/sites/${id}`)).status).toBe(204);
    expect(raw("site", id).deleted_at).not.toBeNull();
    expect((await call("GET", "/api/sites")).body).toHaveLength(1);
  });

  it("refuses to remove the site this install belongs to", async () => {
    const response = await call("DELETE", `/api/sites/${homeId}`);
    expect(response.status).toBe(409);
    expect(raw("site", homeId).deleted_at).toBeNull();
  });

  it("refuses to remove a site that still has locations", async () => {
    const cabin = await call("POST", "/api/sites", { name: "Cabin", code: "B" });
    await call("POST", "/api/locations", {
      siteId: cabin.body.id,
      name: "Shelf",
      storageType: "room",
    });
    const response = await call("DELETE", `/api/sites/${cabin.body.id}`);
    expect(response.status).toBe(409);
    expect(response.body.error).toMatch(/locations/);
  });
});

describe("locations", () => {
  let homeId: string;

  const add = (input: Json) => call("POST", "/api/locations", input);

  beforeEach(async () => {
    homeId = await setUp();
  });

  it("adds a location and lists locations by name", async () => {
    const created = await add({ siteId: homeId, name: "Pantry", storageType: "room" });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ siteId: homeId, name: "Pantry", storageType: "room" });
    await add({ siteId: homeId, name: "Chest freezer", storageType: "freezer" });

    const list = await call("GET", "/api/locations");
    expect(list.body.map((location) => location.name)).toEqual(["Chest freezer", "Pantry"]);
  });

  it("filters by site", async () => {
    const cabin = await call("POST", "/api/sites", { name: "Cabin", code: "B" });
    await add({ siteId: homeId, name: "Pantry", storageType: "room" });
    await add({ siteId: cabin.body.id, name: "Cellar", storageType: "room" });
    const list = await call("GET", `/api/locations?siteId=${cabin.body.id}`);
    expect(list.body.map((location) => location.name)).toEqual(["Cellar"]);
  });

  it.each([
    [{ name: "Pantry", storageType: "room" }, "siteId", /Choose a site/],
    [{ siteId: "x", storageType: "room" }, "name", /Name is required/],
    [{ siteId: "x", name: "Pantry" }, "storageType", /room, fridge, or freezer/],
    [{ siteId: "x", name: "Pantry", storageType: "cellar" }, "storageType", /room, fridge/],
  ])("refuses %j", async (input, field, message) => {
    const response = await add(input);
    expect(response.status).toBe(400);
    expect(response.body.field).toBe(field);
    expect(response.body.error).toMatch(message);
  });

  it("refuses a site that does not exist", async () => {
    const response = await add({ siteId: "nope", name: "Pantry", storageType: "room" });
    expect(response.status).toBe(400);
    expect(response.body.field).toBe("siteId");
  });

  it("refuses a repeated name at one site, ignoring case", async () => {
    await add({ siteId: homeId, name: "Pantry", storageType: "room" });
    const response = await add({ siteId: homeId, name: "pantry", storageType: "fridge" });
    expect(response.status).toBe(409);
    expect(response.body.field).toBe("name");
  });

  it("allows the same name at different sites", async () => {
    const cabin = await call("POST", "/api/sites", { name: "Cabin", code: "B" });
    await add({ siteId: homeId, name: "Pantry", storageType: "room" });
    const response = await add({ siteId: cabin.body.id, name: "Pantry", storageType: "room" });
    expect(response.status).toBe(201);
  });

  it("allows a removed location's name to be used again", async () => {
    const first = await add({ siteId: homeId, name: "Pantry", storageType: "room" });
    await call("DELETE", `/api/locations/${first.body.id}`);
    expect((await add({ siteId: homeId, name: "Pantry", storageType: "room" })).status).toBe(201);
  });

  it("edits a location's name and storage type", async () => {
    const created = await add({ siteId: homeId, name: "Pantry", storageType: "room" });
    const response = await call("PATCH", `/api/locations/${created.body.id}`, {
      name: "Kitchen fridge",
      storageType: "fridge",
    });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ name: "Kitchen fridge", storageType: "fridge" });
  });

  it("lets a location keep its own name when edited", async () => {
    const created = await add({ siteId: homeId, name: "Pantry", storageType: "room" });
    const response = await call("PATCH", `/api/locations/${created.body.id}`, {
      name: "Pantry",
      storageType: "fridge",
    });
    expect(response.status).toBe(200);
  });

  it("refuses a rename that clashes with another location", async () => {
    await add({ siteId: homeId, name: "Pantry", storageType: "room" });
    const other = await add({ siteId: homeId, name: "Shelf", storageType: "room" });
    const response = await call("PATCH", `/api/locations/${other.body.id}`, { name: "Pantry" });
    expect(response.status).toBe(409);
  });

  it("refuses to move a location to another site", async () => {
    const created = await add({ siteId: homeId, name: "Pantry", storageType: "room" });
    const response = await call("PATCH", `/api/locations/${created.body.id}`, { siteId: "x" });
    expect(response.status).toBe(400);
    expect(response.body.field).toBe("siteId");
  });

  it("returns 404 for a location that does not exist", async () => {
    expect((await call("PATCH", "/api/locations/nope", { name: "x" })).status).toBe(404);
    expect((await call("DELETE", "/api/locations/nope")).status).toBe(404);
  });

  it("removes an empty location by marking it deleted", async () => {
    const created = await add({ siteId: homeId, name: "Pantry", storageType: "room" });
    const id = created.body.id as string;
    expect((await call("DELETE", `/api/locations/${id}`)).status).toBe(204);
    expect(raw("location", id).deleted_at).not.toBeNull();
    expect((await call("GET", "/api/locations")).body).toEqual([]);
  });

  it("refuses to remove a location that holds containers", async () => {
    const created = await add({ siteId: homeId, name: "Pantry", storageType: "room" });
    const locationId = created.body.id as string;
    const context = { siteId: homeId };
    const cropId = insertRow(db, "crop", { name: "Okra" }, context);
    const varietyId = insertRow(db, "variety", { crop_id: cropId, name: "Clemson" }, context);
    const lotId = insertRow(
      db,
      "lot",
      { variety_id: varietyId, code: "A24-001", harvest_year: 2024, unit: "seeds" },
      context,
    );
    insertRow(
      db,
      "container",
      { lot_id: lotId, code: "A24-001-A1", location_id: locationId },
      context,
    );

    const response = await call("DELETE", `/api/locations/${locationId}`);
    expect(response.status).toBe(409);
    expect(response.body.error).toMatch(/containers/);
    expect(raw("location", locationId).deleted_at).toBeNull();
  });
});

describe("settings", () => {
  const DEFAULTS = {
    peopleCount: 1,
    plantFirstBelowRate: 0.7,
    replaceBelowRate: 0.5,
    retestAfterMonths: 24,
    storageMultiplierRoom: 1,
    storageMultiplierFridge: 2,
    storageMultiplierFreezer: 4,
  };

  it("start at the PRD defaults, even before setup", async () => {
    const response = await call("GET", "/api/settings");
    expect(response.status).toBe(200);
    expect(response.body).toEqual(DEFAULTS);
  });

  it("ship as rows no site has changed", () => {
    const rows = db.prepare("SELECT updated_site_id, deleted_at FROM setting").all() as Row[];
    expect(rows).toHaveLength(7);
    expect(rows.every((row) => row.updated_site_id === null && row.deleted_at === null)).toBe(true);
  });

  it("changes some settings and returns all of them", async () => {
    const homeId = await setUp();
    const response = await call("PATCH", "/api/settings", {
      peopleCount: 4,
      storageMultiplierFreezer: 6.5,
    });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ...DEFAULTS, peopleCount: 4, storageMultiplierFreezer: 6.5 });
    expect((await call("GET", "/api/settings")).body).toEqual(response.body);

    const row = db.prepare("SELECT * FROM setting WHERE key = 'people_count'").get() as Row;
    expect(row).toMatchObject({ value: "4", updated_site_id: homeId });
    expect(row.updated_at).not.toBe(row.created_at);
  });

  it.each([
    [{ peopleCount: 0 }, "peopleCount"],
    [{ peopleCount: 2.5 }, "peopleCount"],
    [{ peopleCount: "4" }, "peopleCount"],
    [{ plantFirstBelowRate: 0 }, "plantFirstBelowRate"],
    [{ plantFirstBelowRate: 1.2 }, "plantFirstBelowRate"],
    [{ replaceBelowRate: -0.1 }, "replaceBelowRate"],
    [{ retestAfterMonths: 0 }, "retestAfterMonths"],
    [{ storageMultiplierFridge: 0 }, "storageMultiplierFridge"],
    [{ storageMultiplierFridge: 500 }, "storageMultiplierFridge"],
    [{ favouriteColour: 3 }, "favouriteColour"],
  ])("refuses %j", async (input, field) => {
    await setUp();
    const response = await call("PATCH", "/api/settings", input);
    expect(response.status).toBe(400);
    expect(response.body.field).toBe(field);
    expect((await call("GET", "/api/settings")).body).toEqual(DEFAULTS);
  });

  it("refuses a replace threshold above the plant-first threshold", async () => {
    await setUp();
    const response = await call("PATCH", "/api/settings", { replaceBelowRate: 0.8 });
    expect(response.status).toBe(400);
    expect(response.body.error).toMatch(/cannot be higher/);

    const both = await call("PATCH", "/api/settings", {
      replaceBelowRate: 0.8,
      plantFirstBelowRate: 0.9,
    });
    expect(both.status).toBe(200);
  });

  it("changes nothing when one of several values is bad", async () => {
    await setUp();
    const response = await call("PATCH", "/api/settings", {
      peopleCount: 5,
      retestAfterMonths: -1,
    });
    expect(response.status).toBe(400);
    expect((await call("GET", "/api/settings")).body).toEqual(DEFAULTS);
  });
});

describe("errors", () => {
  it("answers malformed JSON with a plain message", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/setup",
      headers: { "content-type": "application/json" },
      payload: "{not json",
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "The request could not be understood" });
  });

  it("hides the details of an unexpected failure", async () => {
    db.close();
    const response = await call("GET", "/api/sites");
    expect(response.status).toBe(500);
    expect(response.body).toEqual({ error: "Something went wrong on the server" });
  });
});
