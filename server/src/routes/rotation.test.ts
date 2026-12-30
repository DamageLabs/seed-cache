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
let okra: string;

// biome-ignore lint/suspicious/noExplicitAny: test responses are read loosely.
type Json = any;

const thisYear = Number(today().slice(0, 4));

async function call(method: "GET" | "POST" | "PATCH", url: string, body?: unknown) {
  const response = await app.inject({ method, url, payload: body as object | undefined });
  return { status: response.statusCode, body: response.body ? response.json() : null };
}

async function create(url: string, body: unknown): Promise<Json> {
  const response = await call("POST", url, body);
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return response.body;
}

const addLot = (harvestYear: number, quantity = 100, varietyId = okra) =>
  create("/api/lots", {
    varietyId,
    harvestYear,
    unit: "seeds",
    containers: [{ locationId: pantry, quantity }],
  });

const test10 = (lot: Json, seedsSprouted: number) =>
  create(`/api/lots/${lot.id}/germination-tests`, {
    containerId: lot.containers[0].id,
    seedsTested: 10,
    seedsSprouted,
  });

const rotation = async () => (await call("GET", "/api/reports/rotation")).body;
const codes = (entries: Json[]) => entries.map((item) => item.code);

beforeEach(async () => {
  test = createTestDb();
  db = test.db;
  app = buildApp({ db, webDir: null });
  const siteId = (await create("/api/setup", { name: "Home", code: "A" })).id;
  pantry = (await create("/api/locations", { siteId, name: "Pantry", storageType: "room" })).id;
  const crop = (db.prepare("SELECT id FROM crop WHERE name = 'Okra'").get() as { id: string }).id;
  // No storage life, so an untested lot stays at its fresh rate whatever its age.
  db.prepare(
    "UPDATE crop SET fresh_germination_rate = 0.8, storage_life_years = NULL WHERE id = ?",
  ).run(crop);
  okra = (await create("/api/varieties", { cropId: crop, name: "Clemson Spineless" })).id;
});

afterEach(async () => {
  await app.close();
  test.cleanup();
});

describe("the rotation report", () => {
  it("starts with the default thresholds and empty lists", async () => {
    expect(await rotation()).toEqual({
      asOf: today(),
      thresholds: { plantFirstBelowRate: 0.7, replaceBelowRate: 0.5, retestAfterMonths: 24 },
      plantFirst: [],
      test: [],
      replace: [],
    });
  });

  it("puts each lot on the lists whose rules it meets", async () => {
    // Three years old, untested, 80%: plant first as the oldest, and due a test.
    const old = await addLot(thisYear - 3);
    // This year's, untested, 80%: on no list.
    const fresh = await addLot(thisYear);
    // This year's, just tested at 40%: plant first and replace, not due a test.
    const failed = await addLot(thisYear);
    await test10(failed, 4);

    const report = await rotation();
    expect(codes(report.plantFirst)).toEqual([failed.code, old.code]);
    expect(report.plantFirst[0].reasons).toEqual(["low_germination"]);
    expect(report.plantFirst[1].reasons).toEqual(["oldest"]);
    expect(codes(report.test)).toEqual([old.code]);
    expect(report.test[0].reason).toBe("never_tested");
    expect(codes(report.replace)).toEqual([failed.code]);
    expect(JSON.stringify(report)).not.toContain(fresh.code);
    expect(report.replace[0]).toMatchObject({
      lotId: failed.id,
      varietyName: "Clemson Spineless",
      cropName: "Okra",
      harvestYear: thisYear,
      unit: "seeds",
      quantity: 90,
      germinationRate: 0.4,
      germinationBasis: "tested",
      lastTestedOn: today(),
      lastTestRate: 0.4,
      sites: ["Home"],
    });
  });

  it("changes when a threshold changes", async () => {
    const lot = await addLot(thisYear);
    await test10(lot, 6);
    let report = await rotation();
    expect(codes(report.plantFirst)).toEqual([lot.code]);
    expect(report.replace).toEqual([]);

    await call("PATCH", "/api/settings", { plantFirstBelowRate: 0.9, replaceBelowRate: 0.65 });
    report = await rotation();
    expect(report.thresholds).toMatchObject({ plantFirstBelowRate: 0.9, replaceBelowRate: 0.65 });
    expect(codes(report.replace)).toEqual([lot.code]);

    await call("PATCH", "/api/settings", { replaceBelowRate: 0.5, plantFirstBelowRate: 0.55 });
    report = await rotation();
    expect(report.plantFirst).toEqual([]);
    expect(report.replace).toEqual([]);
  });

  it("drops a test once the lot is tested", async () => {
    const old = await addLot(thisYear - 3);
    expect(codes((await rotation()).test)).toEqual([old.code]);
    await test10(old, 9);
    expect((await rotation()).test).toEqual([]);
  });

  it("leaves out an emptied lot, and stops counting it as the newer one", async () => {
    const old = await addLot(thisYear - 3);
    const fresh = await addLot(thisYear, 60);
    expect(codes((await rotation()).plantFirst)).toEqual([old.code]);

    await create(`/api/containers/${fresh.containers[0].id}/withdrawals`, {
      quantity: 60,
      reason: "sown",
    });
    expect((await rotation()).plantFirst).toEqual([]);

    await create(`/api/containers/${old.containers[0].id}/withdrawals`, {
      quantity: 100,
      reason: "sown",
    });
    const report = await rotation();
    expect(report.plantFirst).toEqual([]);
    expect(report.test).toEqual([]);
    expect(report.replace).toEqual([]);
  });
});
