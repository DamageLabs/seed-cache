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
let okraCrop: string;
let okra: string;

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

const addLot = (unit: "grams" | "seeds", quantity: number) =>
  create("/api/lots", {
    varietyId: okra,
    harvestYear: 2024,
    unit,
    containers: [{ locationId: pantry, quantity }],
  });

async function coverage(cropId = okraCrop) {
  const report = (await call("GET", "/api/reports/coverage")).body;
  return { report, crop: report.crops.find((entry: Json) => entry.cropId === cropId) };
}

beforeEach(async () => {
  test = createTestDb();
  db = test.db;
  app = buildApp({ db, webDir: null });
  const siteId = (await create("/api/setup", { name: "Home", code: "A" })).id;
  pantry = (await create("/api/locations", { siteId, name: "Pantry", storageType: "room" })).id;
  okraCrop = (db.prepare("SELECT id FROM crop WHERE name = 'Okra'").get() as { id: string }).id;
  // Round figures, and no storage life so an untested lot stays at its fresh rate.
  db.prepare(
    `UPDATE crop SET plants_per_person = 10, seeds_per_plant = 2, seeds_per_gram = 20,
       fresh_germination_rate = 0.8, storage_life_years = NULL WHERE id = ?`,
  ).run(okraCrop);
  okra = (await create("/api/varieties", { cropId: okraCrop, name: "Clemson Spineless" })).id;
  await call("PATCH", "/api/settings", { peopleCount: 2 });
});

afterEach(async () => {
  await app.close();
  test.cleanup();
});

describe("the coverage report", () => {
  it("matches a calculation worked by hand from the same data", async () => {
    // 100 seeds, untested: 100 × 0.80 = 80 viable, estimated.
    await addLot("seeds", 100);
    // 10 g at 20 seeds per gram. A test of 10 seeds today uses 0.5 g, leaving
    // 9.5 g = 190 seeds, at the tested 90%: 171 viable, tested.
    const grams = await addLot("grams", 10);
    await create(`/api/lots/${grams.id}/germination-tests`, {
      containerId: grams.containers[0].id,
      seedsTested: 10,
      seedsSprouted: 9,
    });

    const { report, crop } = await coverage();
    expect(report.peopleCount).toBe(2);
    expect(report.asOf).toBe(today());
    // Need: 2 people × 10 plants × 2 seeds = 40. Years: 251 ÷ 40 = 6.275.
    expect(crop).toEqual({
      cropId: okraCrop,
      cropName: "Okra",
      plantsPerPerson: 10,
      seedsPerPlant: 2,
      yearlyNeed: 40,
      lotCount: 2,
      seedCount: 290,
      viableSeeds: 251,
      testedViableSeeds: 171,
      estimatedViableSeeds: 80,
      testedShare: 0.6813,
      yearsOfSupply: 6.28,
      uncountedLots: 0,
    });
  });

  it("changes when the number of people changes", async () => {
    await addLot("seeds", 100);
    expect((await coverage()).crop.yearsOfSupply).toBe(2);
    await call("PATCH", "/api/settings", { peopleCount: 4 });
    const { report, crop } = await coverage();
    expect(report.peopleCount).toBe(4);
    expect(crop).toMatchObject({ yearlyNeed: 80, yearsOfSupply: 1 });
  });

  it("drops a lot once it is emptied", async () => {
    await addLot("seeds", 100);
    const second = await addLot("seeds", 60);
    expect((await coverage()).crop).toMatchObject({ lotCount: 2, viableSeeds: 128 });
    await create(`/api/containers/${second.containers[0].id}/withdrawals`, {
      quantity: 60,
      reason: "sown",
    });
    expect((await coverage()).crop).toMatchObject({ lotCount: 1, viableSeeds: 80 });
  });

  it("gives a crop with no planting target its viable seed and no years", async () => {
    db.prepare("UPDATE crop SET plants_per_person = NULL WHERE id = ?").run(okraCrop);
    await addLot("seeds", 100);
    expect((await coverage()).crop).toMatchObject({
      yearlyNeed: null,
      yearsOfSupply: null,
      viableSeeds: 80,
    });
  });

  it("lists every crop, with nothing for one that has no seed", async () => {
    const { report, crop } = await coverage();
    const count = (db.prepare("SELECT count(*) AS n FROM crop").get() as { n: number }).n;
    expect(report.crops).toHaveLength(count);
    expect(crop).toMatchObject({
      lotCount: 0,
      viableSeeds: 0,
      yearsOfSupply: 0,
      testedShare: null,
    });
    const names = report.crops.map((entry: Json) => entry.cropName);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  });

  it("uses each container's own estimate, so storage counts", async () => {
    db.prepare("UPDATE crop SET storage_life_years = 1 WHERE id = ?").run(okraCrop);
    const lot = await addLot("seeds", 100);
    const onShelf = (await coverage()).crop.viableSeeds;
    const siteId = (db.prepare("SELECT id FROM site").get() as { id: string }).id;
    const freezer = (
      await create("/api/locations", { siteId, name: "Freezer", storageType: "freezer" })
    ).id;
    await call("PATCH", `/api/containers/${lot.containers[0].id}`, { locationId: freezer });
    expect((await coverage()).crop.viableSeeds).toBeGreaterThan(onShelf);
  });
});
