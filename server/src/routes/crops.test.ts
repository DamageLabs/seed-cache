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

type Json = Record<string, unknown>;

async function call(method: "GET" | "POST" | "PATCH" | "DELETE", url: string, body?: unknown) {
  const response = await app.inject({ method, url, payload: body as Json | undefined });
  return {
    status: response.statusCode,
    body: (response.body ? response.json() : null) as Json & Json[],
  };
}

const raw = (id: string) => db.prepare("SELECT * FROM crop WHERE id = ?").get(id) as Row;

const FULL = {
  name: "Test crop",
  plantsPerPerson: 12,
  seedsPerPlant: 2,
  seedsPerGram: 18,
  freshGerminationRate: 0.5,
  storageLifeYears: 2,
  defaultSpecies: "Abelmoschus esculentus",
  isolationDistanceFt: 500,
  minPlantsForSeed: 10,
  sowingMethod: "direct",
  springOffsetWeeks: 2,
  weeksIndoors: 0,
  fallSuitable: false,
};

beforeEach(async () => {
  test = createTestDb();
  db = test.db;
  app = buildApp({ db, webDir: null });
  const setup = await call("POST", "/api/setup", { name: "Home", code: "A" });
  siteId = setup.body.id as string;
});

afterEach(async () => {
  await app.close();
  test.cleanup();
});

describe("crops", () => {
  it("adds a crop with every figure", async () => {
    const created = await call("POST", "/api/crops", FULL);
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject(FULL);
    expect(raw(created.body.id as string)).toMatchObject({
      fall_suitable: 0,
      sowing_method: "direct",
      updated_site_id: siteId,
    });
  });

  it("adds a crop with only a name, leaving figures blank", async () => {
    const created = await call("POST", "/api/crops", { name: "  Mystery green " });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      name: "Mystery green",
      plantsPerPerson: null,
      defaultSpecies: null,
      seedsPerGram: null,
      freshGerminationRate: null,
      storageLifeYears: null,
      sowingMethod: null,
      weeksIndoors: 0,
      fallSuitable: false,
    });
  });

  it("lists crops by name", async () => {
    await call("POST", "/api/crops", { name: "zzz last" });
    await call("POST", "/api/crops", { name: "AAA first" });
    const names = (await call("GET", "/api/crops")).body.map((crop) => crop.name as string);
    expect(names[0]).toBe("AAA first");
    expect(names.at(-1)).toBe("zzz last");
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  });

  it.each([
    [{}, "name", /Name is required/],
    [{ name: "X", plantsPerPerson: -1 }, "plantsPerPerson", /0 or more/],
    [{ name: "X", seedsPerPlant: 0 }, "seedsPerPlant", /more than 0/],
    [{ name: "X", seedsPerGram: 0 }, "seedsPerGram", /more than 0/],
    [{ name: "X", freshGerminationRate: 1.5 }, "freshGerminationRate", /no more than 1/],
    [{ name: "X", freshGerminationRate: -0.1 }, "freshGerminationRate", /0 or more/],
    [{ name: "X", storageLifeYears: 0 }, "storageLifeYears", /more than 0/],
    [{ name: "X", defaultSpecies: 7 }, "defaultSpecies", /must be text/],
    [{ name: "X", isolationDistanceFt: -5 }, "isolationDistanceFt", /0 or more/],
    [{ name: "X", minPlantsForSeed: 0 }, "minPlantsForSeed", /whole number/],
    [{ name: "X", minPlantsForSeed: 2.5 }, "minPlantsForSeed", /whole number/],
    [{ name: "X", sowingMethod: "broadcast" }, "sowingMethod", /direct or transplant/],
    [{ name: "X", springOffsetWeeks: 40 }, "springOffsetWeeks", /no more than 26/],
    [{ name: "X", weeksIndoors: -1 }, "weeksIndoors", /0 or more/],
    [{ name: "X", weeksIndoors: null }, "weeksIndoors", /0 or more/],
    [{ name: "X", fallSuitable: "yes" }, "fallSuitable", /yes or no/],
    [{ name: "X", seedsPerGram: "18" }, "seedsPerGram", /more than 0/],
    [{ name: "X", colour: "green" }, "colour", /cannot be set here/],
  ])("refuses %j", async (input, field, message) => {
    const response = await call("POST", "/api/crops", input);
    expect(response.status).toBe(400);
    expect(response.body.field).toBe(field);
    expect(response.body.error).toMatch(message);
  });

  it("refuses a repeated name, ignoring case", async () => {
    await call("POST", "/api/crops", { name: "Test crop" });
    const response = await call("POST", "/api/crops", { name: "test CROP" });
    expect(response.status).toBe(409);
    expect(response.body.field).toBe("name");
  });

  it("edits some figures and leaves the rest", async () => {
    const created = await call("POST", "/api/crops", FULL);
    const response = await call("PATCH", `/api/crops/${created.body.id}`, {
      storageLifeYears: 3,
      fallSuitable: true,
    });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ ...FULL, storageLifeYears: 3, fallSuitable: true });
  });

  it("clears a figure when given null", async () => {
    const created = await call("POST", "/api/crops", FULL);
    const response = await call("PATCH", `/api/crops/${created.body.id}`, {
      plantsPerPerson: null,
      sowingMethod: null,
    });
    expect(response.body).toMatchObject({ plantsPerPerson: null, sowingMethod: null });
  });

  it("lets a crop keep its own name when edited", async () => {
    const created = await call("POST", "/api/crops", FULL);
    const response = await call("PATCH", `/api/crops/${created.body.id}`, { name: "Test crop" });
    expect(response.status).toBe(200);
  });

  it("refuses a rename that clashes with another crop", async () => {
    await call("POST", "/api/crops", { name: "First" });
    const second = await call("POST", "/api/crops", { name: "Second" });
    const response = await call("PATCH", `/api/crops/${second.body.id}`, { name: "first" });
    expect(response.status).toBe(409);
  });

  it("returns 404 for a crop that does not exist", async () => {
    expect((await call("PATCH", "/api/crops/nope", { name: "x" })).status).toBe(404);
    expect((await call("DELETE", "/api/crops/nope")).status).toBe(404);
  });

  it("removes a crop by marking it deleted, and frees its name", async () => {
    const created = await call("POST", "/api/crops", FULL);
    const id = created.body.id as string;
    expect((await call("DELETE", `/api/crops/${id}`)).status).toBe(204);
    expect(raw(id).deleted_at).not.toBeNull();
    const names = (await call("GET", "/api/crops")).body.map((crop) => crop.name);
    expect(names).not.toContain("Test crop");
    expect((await call("POST", "/api/crops", FULL)).status).toBe(201);
  });

  it("refuses to remove a crop that has varieties", async () => {
    const created = await call("POST", "/api/crops", FULL);
    const id = created.body.id as string;
    insertRow(db, "variety", { crop_id: id, name: "Some variety" }, { siteId });
    const response = await call("DELETE", `/api/crops/${id}`);
    expect(response.status).toBe(409);
    expect(response.body.error).toMatch(/varieties/);
    expect(raw(id).deleted_at).toBeNull();
  });
});
