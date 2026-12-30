import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../app.js";
import type { Db } from "../db.js";
import { today } from "../fields.js";
import { createTestDb, type TestDb } from "../test-helpers.js";

let test: TestDb;
let db: Db;
let app: FastifyInstance;
let pantry: string;
let closet: string;
let okra: string;
let bean: string;

// biome-ignore lint/suspicious/noExplicitAny: test responses are read loosely.
type Json = any;

async function call(method: "GET" | "POST" | "PATCH", url: string, body?: unknown) {
  const response = await app.inject({ method, url, payload: body as object | undefined });
  return { status: response.statusCode, body: response.body ? response.json() : null };
}

async function create(url: string, body: unknown): Promise<Json> {
  const response = await call("POST", url, body);
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return response.body;
}

const addLot = (varietyId: string, containers: { locationId: string; quantity: number }[]) =>
  create("/api/lots", { varietyId, harvestYear: 2024, unit: "seeds", containers });

const report = async () => (await call("GET", "/api/reports/locations")).body;
const flagged = (body: Json) => body.singleSiteCrops.map((crop: Json) => crop.cropName);

function cropId(name: string): string {
  const id = (db.prepare("SELECT id FROM crop WHERE name = ?").get(name) as { id: string }).id;
  // No storage life, so an untested lot stays at its fresh rate.
  db.prepare(
    "UPDATE crop SET fresh_germination_rate = 0.8, storage_life_years = NULL WHERE id = ?",
  ).run(id);
  return id;
}

beforeEach(async () => {
  test = createTestDb();
  db = test.db;
  app = buildApp({ db, webDir: null });
  const ranch = (await create("/api/setup", { name: "Ranch", code: "K" })).id;
  const oak = (await create("/api/sites", { name: "Oak Bend", code: "B" })).id;
  pantry = (await create("/api/locations", { siteId: ranch, name: "Pantry", storageType: "room" }))
    .id;
  closet = (await create("/api/locations", { siteId: oak, name: "Closet", storageType: "room" }))
    .id;
  okra = (await create("/api/varieties", { cropId: cropId("Okra"), name: "Clemson Spineless" })).id;
  bean = (
    await create("/api/varieties", { cropId: cropId("Bean (pole)"), name: "Kentucky Wonder" })
  ).id;
});

afterEach(async () => {
  await app.close();
  test.cleanup();
});

describe("the location report", () => {
  it("lists every site and location before any seed is added", async () => {
    const body = await report();
    expect(body.asOf).toBe(today());
    expect(body.singleSiteCrops).toEqual([]);
    expect(
      body.sites.map((site: Json) => [
        site.siteName,
        site.siteCode,
        site.locations.map((location: Json) => location.locationName),
      ]),
    ).toEqual([
      ["Oak Bend", "B", ["Closet"]],
      ["Ranch", "K", ["Pantry"]],
    ]);
  });

  it("lists containers by site and location with quantities", async () => {
    const lot = await addLot(okra, [
      { locationId: pantry, quantity: 100 },
      { locationId: closet, quantity: 40 },
    ]);
    const body = await report();
    const [oak, ranch] = body.sites;
    expect(ranch.containerCount).toBe(1);
    expect(ranch.locations[0].containers).toEqual([
      {
        containerId: lot.containers[0].id,
        code: lot.containers[0].code,
        lotId: lot.id,
        lotCode: lot.code,
        cropName: "Okra",
        varietyName: "Clemson Spineless",
        harvestYear: 2024,
        unit: "seeds",
        quantity: 100,
        seedCount: 100,
        germinationRate: 0.8,
        germinationBasis: "estimated",
      },
    ]);
    expect(oak.locations[0].containers).toMatchObject([
      { code: lot.containers[1].code, quantity: 40 },
    ]);
  });

  it("flags a crop held at one site only, and not one held at both", async () => {
    await addLot(okra, [
      { locationId: pantry, quantity: 100 },
      { locationId: closet, quantity: 40 },
    ]);
    await addLot(bean, [{ locationId: pantry, quantity: 50 }]);

    const body = await report();
    expect(body.singleSiteCrops).toMatchObject([
      { cropName: "Bean (pole)", siteName: "Ranch", lotCount: 1, viableSeeds: 40 },
    ]);
  });

  it("flags a crop once its seed at the other site is used up, and clears it when some is moved", async () => {
    const lot = await addLot(okra, [
      { locationId: pantry, quantity: 100 },
      { locationId: closet, quantity: 40 },
    ]);
    expect(flagged(await report())).toEqual([]);

    await create(`/api/containers/${lot.containers[1].id}/withdrawals`, {
      quantity: 40,
      reason: "sown",
    });
    let body = await report();
    expect(flagged(body)).toEqual(["Okra"]);
    expect(body.sites[0].containerCount).toBe(0);

    await create(`/api/containers/${lot.containers[0].id}/transfers`, {
      toContainerId: lot.containers[1].id,
      quantity: 30,
    });
    body = await report();
    expect(flagged(body)).toEqual([]);
    expect(body.sites[0].locations[0].containers).toMatchObject([{ quantity: 30 }]);
  });
});
