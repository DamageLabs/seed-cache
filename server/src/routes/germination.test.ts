import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../app.js";
import type { Db } from "../db.js";
import { today } from "../fields.js";
import { estimateGermination } from "../germination-estimate.js";
import type { Row } from "../store.js";
import { createTestDb, type TestDb } from "../test-helpers.js";

let test: TestDb;
let db: Db;
let app: FastifyInstance;
let pantry: string;
let okraCrop: string;
let okra: string;
/** A gram lot of okra, at 17.6 seeds per gram from the crop. */
let gramLot: string;
/** Holds 40 g. */
let jar: string;
/** Holds 60.5 g. */
let tin: string;
/** A lot counted in seeds. */
let seedLot: string;
/** Holds 50 seeds. */
let packet: string;

// biome-ignore lint/suspicious/noExplicitAny: test responses are read loosely.
type Json = any;
type Method = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

async function call(method: Method, url: string, body?: unknown) {
  const response = await app.inject({ method, url, payload: body as object | undefined });
  let parsed: Json = null;
  try {
    parsed = response.body ? response.json() : null;
  } catch {
    parsed = response.body;
  }
  return { status: response.statusCode, body: parsed };
}

async function create(url: string, body: unknown): Promise<Json> {
  const response = await call("POST", url, body);
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return response.body;
}

const lot = async (id: string) => (await call("GET", `/api/lots/${id}`)).body;
const container = async (id: string) => (await call("GET", `/api/containers/${id}`)).body;
const held = async (lotId: string, containerId: string) =>
  (await lot(lotId)).containers.find((candidate: Json) => candidate.id === containerId);
const ledger = () => db.prepare("SELECT * FROM ledger_transaction ORDER BY rowid").all() as Row[];
const tests = () => db.prepare("SELECT * FROM germination_test ORDER BY rowid").all() as Row[];

async function addLot(unit: "grams" | "seeds", quantities: number[]) {
  return create("/api/lots", {
    varietyId: okra,
    harvestYear: 2024,
    unit,
    containers: quantities.map((quantity) => ({ locationId: pantry, quantity })),
  });
}

const record = (lotId: string, body: unknown) =>
  call("POST", `/api/lots/${lotId}/germination-tests`, body);

beforeEach(async () => {
  test = createTestDb();
  db = test.db;
  app = buildApp({ db, webDir: null });
  const siteId = (await create("/api/setup", { name: "Home", code: "A" })).id;
  pantry = (await create("/api/locations", { siteId, name: "Pantry", storageType: "room" })).id;
  okraCrop = (db.prepare("SELECT id FROM crop WHERE name = 'Okra'").get() as { id: string }).id;
  okra = (await create("/api/varieties", { cropId: okraCrop, name: "Clemson Spineless" })).id;
  const grams = await addLot("grams", [40, 60.5]);
  gramLot = grams.id;
  [jar, tin] = grams.containers.map((candidate: Json) => candidate.id);
  const seeds = await addLot("seeds", [50]);
  seedLot = seeds.id;
  packet = seeds.containers[0].id;
});

afterEach(async () => {
  await app.close();
  test.cleanup();
});

describe("a lot that has not been tested", () => {
  it("is estimated from the crop's fresh rate, aged since harvest", async () => {
    const crop = db
      .prepare(
        "SELECT fresh_germination_rate AS rate, storage_life_years AS life FROM crop WHERE id = ?",
      )
      .get(okraCrop) as { rate: number; life: number };
    const untested = await lot(seedLot);
    const expected = estimateGermination({
      freshRate: crop.rate,
      storageLifeYears: crop.life,
      harvestYear: 2024,
      latestTest: null,
      storageMultiplier: 1,
      on: today(),
    });
    expect(untested.germinationRate).toBe(expected?.rate);
    expect(untested.germinationRate).toBeLessThan(crop.rate);
    expect(untested.containers[0].germinationRate).toBe(expected?.rate);
    expect(untested.germinationBasis).toBe("estimated");
    expect(untested.lastTestedOn).toBeNull();
    expect(untested.lastTestRate).toBeNull();
    expect(untested.germinationTests).toEqual([]);
  });

  it("has no rate when the crop has none either", async () => {
    db.prepare("UPDATE crop SET fresh_germination_rate = NULL WHERE id = ?").run(okraCrop);
    const untested = await lot(seedLot);
    expect(untested.germinationRate).toBeNull();
    expect(untested.germinationBasis).toBeNull();
  });
});

describe("recording a test", () => {
  it("deducts its seeds from a lot counted in seeds", async () => {
    const saved = await create(`/api/lots/${seedLot}/germination-tests`, {
      containerId: packet,
      seedsTested: 10,
      seedsSprouted: 8,
    });
    expect(saved.quantity).toBe(40);
    expect(saved.containers[0].quantity).toBe(40);
    expect(saved.germinationTests).toEqual([
      {
        id: expect.any(String),
        createdAt: expect.any(String),
        containerId: packet,
        containerCode: saved.containers[0].code,
        testedOn: today(),
        seedsTested: 10,
        seedsSprouted: 8,
        rate: 0.8,
        deduction: 10,
      },
    ]);
  });

  it("converts the seeds to grams on a gram lot", async () => {
    const saved = await create(`/api/lots/${gramLot}/germination-tests`, {
      containerId: jar,
      seedsTested: 10,
      seedsSprouted: 9,
    });
    // 10 seeds at 17.6 seeds per gram is 0.5682 g.
    expect(saved.germinationTests[0].deduction).toBe(0.5682);
    expect((await held(gramLot, jar)).quantity).toBe(39.4318);
    expect((await held(gramLot, tin)).quantity).toBe(60.5);
    expect(saved.quantity).toBe(99.9318);
  });

  it("uses the lot's own seeds per gram when it has one", async () => {
    await call("PATCH", `/api/lots/${gramLot}`, { seedsPerGram: 20 });
    await create(`/api/lots/${gramLot}/germination-tests`, {
      containerId: jar,
      seedsTested: 10,
      seedsSprouted: 9,
    });
    expect((await held(gramLot, jar)).quantity).toBe(39.5);
    // Correcting seeds per gram corrects the deduction too.
    await call("PATCH", `/api/lots/${gramLot}`, { seedsPerGram: 40 });
    expect((await held(gramLot, jar)).quantity).toBe(39.75);
  });

  it("deducts nothing on a gram lot with no seeds per gram", async () => {
    db.prepare("UPDATE crop SET seeds_per_gram = NULL WHERE id = ?").run(okraCrop);
    const saved = await create(`/api/lots/${gramLot}/germination-tests`, {
      containerId: jar,
      seedsTested: 10,
      seedsSprouted: 9,
    });
    expect(saved.germinationTests[0].deduction).toBeNull();
    expect((await held(gramLot, jar)).quantity).toBe(40);
    expect(saved.germinationRate).toBe(0.9);
  });

  it("changes the lot's rate from estimated to tested", async () => {
    expect((await lot(seedLot)).germinationBasis).toBe("estimated");
    const saved = await create(`/api/lots/${seedLot}/germination-tests`, {
      containerId: packet,
      testedOn: "2025-03-01",
      seedsTested: 20,
      seedsSprouted: 13,
    });
    expect(saved.lastTestRate).toBe(0.65);
    expect(saved.germinationBasis).toBe("tested");
    expect(saved.lastTestedOn).toBe("2025-03-01");
  });

  it("takes the lot's rate from the latest test by date", async () => {
    const add = (testedOn: string, seedsSprouted: number) =>
      create(`/api/lots/${seedLot}/germination-tests`, {
        containerId: packet,
        testedOn,
        seedsTested: 10,
        seedsSprouted,
      });
    await add("2025-06-01", 6);
    // Entered later, but for an earlier date.
    const saved = await add("2025-01-15", 9);
    expect(saved.lastTestRate).toBe(0.6);
    expect(saved.lastTestedOn).toBe("2025-06-01");
    expect(saved.germinationTests.map((entry: Json) => entry.testedOn)).toEqual([
      "2025-06-01",
      "2025-01-15",
    ]);
  });

  it("writes no ledger entry", async () => {
    const before = ledger();
    await create(`/api/lots/${seedLot}/germination-tests`, {
      containerId: packet,
      seedsTested: 10,
      seedsSprouted: 8,
    });
    expect(ledger()).toEqual(before);
    expect(tests()).toHaveLength(1);
  });

  it("can use every seed in the container", async () => {
    const saved = await create(`/api/lots/${seedLot}/germination-tests`, {
      containerId: packet,
      seedsTested: 50,
      seedsSprouted: 50,
    });
    expect(saved.containers[0]).toMatchObject({ quantity: 0, isEmpty: true });
  });

  it.each([
    [{ seedsTested: 10, seedsSprouted: 11 }, "seedsSprouted", /cannot be more than seeds tested/],
    [{ seedsTested: 0, seedsSprouted: 0 }, "seedsTested", /1 or more/],
    [{ seedsTested: 2.5, seedsSprouted: 1 }, "seedsTested", /whole number/],
    [{ seedsTested: 10, seedsSprouted: -1 }, "seedsSprouted", /0 or more/],
    [{ seedsTested: 10 }, "seedsSprouted", /Seeds sprouted/],
    [{ seedsSprouted: 1 }, "seedsTested", /Seeds tested/],
    [{ seedsTested: 10, seedsSprouted: 5, testedOn: "2025-02-30" }, "testedOn", /must be a date/],
    [{ seedsTested: 10, seedsSprouted: 5, testedOn: "2999-01-01" }, "testedOn", /future/],
    [{ seedsTested: 10, seedsSprouted: 5, note: "x" }, "note", /cannot be set here/],
  ])("refuses %j", async (fields, field, message) => {
    const response = await record(seedLot, { containerId: packet, ...fields });
    expect(response.status).toBe(400);
    expect(response.body.field).toBe(field);
    expect(response.body.error).toMatch(message);
    expect(tests()).toHaveLength(0);
  });

  it("refuses more seeds than the container holds", async () => {
    const response = await record(seedLot, {
      containerId: packet,
      seedsTested: 51,
      seedsSprouted: 40,
    });
    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: "This container holds only 50 seeds",
      field: "seedsTested",
    });
  });

  it("refuses more seeds than a gram container holds, in seeds", async () => {
    await create(`/api/containers/${jar}/withdrawals`, { quantity: 39.5, reason: "sown" });
    // 0.5 g is about 9 seeds.
    const response = await record(gramLot, {
      containerId: jar,
      seedsTested: 10,
      seedsSprouted: 5,
    });
    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: "This container holds only about 9 seeds",
      field: "seedsTested",
    });
  });

  it("refuses a test from an empty container", async () => {
    await create(`/api/containers/${packet}/withdrawals`, { quantity: 50, reason: "sown" });
    const response = await record(seedLot, {
      containerId: packet,
      seedsTested: 5,
      seedsSprouted: 5,
    });
    expect(response.body).toEqual({ error: "This container is empty", field: "seedsTested" });
  });

  it("refuses a container from another lot", async () => {
    const response = await record(seedLot, { containerId: jar, seedsTested: 5, seedsSprouted: 5 });
    expect(response.status).toBe(400);
    expect(response.body.field).toBe("containerId");
  });

  it("needs a container", async () => {
    const response = await record(seedLot, { seedsTested: 5, seedsSprouted: 5 });
    expect(response.status).toBe(400);
    expect(response.body.field).toBe("containerId");
  });

  it("answers 404 for a lot that does not exist", async () => {
    const response = await record("nope", {
      containerId: packet,
      seedsTested: 5,
      seedsSprouted: 5,
    });
    expect(response.status).toBe(404);
  });
});

describe("changing a test", () => {
  let testId: string;

  beforeEach(async () => {
    const saved = await create(`/api/lots/${seedLot}/germination-tests`, {
      containerId: packet,
      testedOn: "2025-03-01",
      seedsTested: 10,
      seedsSprouted: 8,
    });
    testId = saved.germinationTests[0].id;
  });

  const change = (body: unknown) => call("PATCH", `/api/germination-tests/${testId}`, body);

  it("changes the deduction when the number tested changes", async () => {
    const more = await change({ seedsTested: 20 });
    expect(more.status).toBe(200);
    expect(more.body.quantity).toBe(30);
    expect(more.body.lastTestRate).toBe(0.4);
    const fewer = await change({ seedsTested: 8 });
    expect(fewer.body.quantity).toBe(42);
    expect(fewer.body.lastTestRate).toBe(1);
  });

  it("changes the result and the date", async () => {
    const response = await change({ seedsSprouted: 5, testedOn: "2025-04-02" });
    expect(response.body.lastTestRate).toBe(0.5);
    expect(response.body.lastTestedOn).toBe("2025-04-02");
    expect(response.body.quantity).toBe(40);
  });

  it("can grow to use everything left, counting what it already used", async () => {
    const response = await change({ seedsTested: 50 });
    expect(response.status).toBe(200);
    expect(response.body.quantity).toBe(0);
  });

  it("cannot grow past what the container holds", async () => {
    const response = await change({ seedsTested: 51 });
    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: "This container holds only 50 seeds",
      field: "seedsTested",
    });
    expect((await lot(seedLot)).quantity).toBe(40);
  });

  it("keeps sprouted within tested", async () => {
    expect((await change({ seedsTested: 7 })).body.field).toBe("seedsSprouted");
    expect((await change({ seedsSprouted: 11 })).body.field).toBe("seedsSprouted");
    expect((await lot(seedLot)).lastTestRate).toBe(0.8);
  });

  it("cannot move to another container", async () => {
    const response = await change({ containerId: jar });
    expect(response.status).toBe(400);
    expect(response.body.field).toBe("containerId");
  });

  it("writes no ledger entry", async () => {
    const before = ledger();
    await change({ seedsTested: 20 });
    expect(ledger()).toEqual(before);
  });

  it("answers 404 for a test that does not exist", async () => {
    expect((await call("PATCH", "/api/germination-tests/nope", { seedsTested: 5 })).status).toBe(
      404,
    );
  });
});

describe("removing a test", () => {
  it("returns its seeds to the container and writes no ledger entry", async () => {
    const saved = await create(`/api/lots/${gramLot}/germination-tests`, {
      containerId: jar,
      seedsTested: 10,
      seedsSprouted: 9,
    });
    const before = ledger();
    const response = await call("DELETE", `/api/germination-tests/${saved.germinationTests[0].id}`);
    expect(response.status).toBe(204);
    const after = await lot(gramLot);
    expect(after.containers[0].quantity).toBe(40);
    expect(after.quantity).toBe(100.5);
    expect(after.germinationTests).toEqual([]);
    expect(after.germinationBasis).toBe("estimated");
    expect(ledger()).toEqual(before);
    // Marked as removed, never deleted.
    expect(tests()).toHaveLength(1);
    expect(tests()[0]?.deleted_at).not.toBeNull();
  });

  it("falls back to the test before it", async () => {
    const add = (testedOn: string, seedsSprouted: number) =>
      create(`/api/lots/${seedLot}/germination-tests`, {
        containerId: packet,
        testedOn,
        seedsTested: 10,
        seedsSprouted,
      });
    await add("2025-01-15", 9);
    const latest = (await add("2025-06-01", 6)).germinationTests[0].id;
    await call("DELETE", `/api/germination-tests/${latest}`);
    const after = await lot(seedLot);
    expect(after.lastTestRate).toBe(0.9);
    expect(after.lastTestedOn).toBe("2025-01-15");
  });

  it("answers 404 the second time", async () => {
    const saved = await create(`/api/lots/${seedLot}/germination-tests`, {
      containerId: packet,
      seedsTested: 10,
      seedsSprouted: 8,
    });
    const url = `/api/germination-tests/${saved.germinationTests[0].id}`;
    expect((await call("DELETE", url)).status).toBe(204);
    expect((await call("DELETE", url)).status).toBe(404);
  });
});

describe("tests and the rest of the inventory", () => {
  it("lists a test in its container's history with a running balance", async () => {
    await create(`/api/lots/${gramLot}/germination-tests`, {
      containerId: jar,
      seedsTested: 10,
      seedsSprouted: 9,
    });
    await create(`/api/containers/${jar}/withdrawals`, { quantity: 5, reason: "sown" });
    const page = await container(jar);
    expect(page.quantity).toBe(34.4318);
    expect(page.history.map((entry: Json) => [entry.kind, entry.reason, entry.balance])).toEqual([
      ["transaction", "sown", 34.4318],
      ["germination_test", "germination_test", 39.4318],
      ["transaction", "initial", 40],
    ]);
    expect(page.history[1]).toMatchObject({
      quantityChange: -0.5682,
      seedsTested: 10,
      seedsSprouted: 9,
      note: null,
    });
    // The other container's history is untouched.
    expect((await container(tin)).history).toHaveLength(1);
  });

  it("counts test seeds against later withdrawals", async () => {
    await create(`/api/lots/${seedLot}/germination-tests`, {
      containerId: packet,
      seedsTested: 10,
      seedsSprouted: 8,
    });
    const response = await call("POST", `/api/containers/${packet}/withdrawals`, {
      quantity: 41,
      reason: "sown",
    });
    expect(response.status).toBe(400);
    expect(response.body.error).toBe("This container holds only 40 seeds");
  });

  it("corrects the count from the figure after tests", async () => {
    await create(`/api/lots/${seedLot}/germination-tests`, {
      containerId: packet,
      seedsTested: 10,
      seedsSprouted: 8,
    });
    const page = await create(`/api/containers/${packet}/corrections`, { countedQuantity: 38 });
    expect(page.quantity).toBe(38);
    expect(page.history[0]).toMatchObject({ reason: "correction", quantityChange: -2 });
  });

  it("keeps a container that has a test from being removed as a mistake", async () => {
    await create(`/api/lots/${seedLot}/germination-tests`, {
      containerId: packet,
      seedsTested: 10,
      seedsSprouted: 8,
    });
    expect((await call("DELETE", `/api/containers/${packet}`)).status).toBe(409);
  });

  it("keeps a removed container's tests as the lot's rate", async () => {
    await create(`/api/lots/${seedLot}/germination-tests`, {
      containerId: packet,
      seedsTested: 50,
      seedsSprouted: 30,
    });
    expect((await call("DELETE", `/api/containers/${packet}`)).status).toBe(204);
    const after = await lot(seedLot);
    expect(after.containers).toEqual([]);
    expect(after.germinationRate).toBe(0.6);
    expect(after.germinationBasis).toBe("tested");
  });

  it("gives every lot its rate in the list", async () => {
    await create(`/api/lots/${seedLot}/germination-tests`, {
      containerId: packet,
      seedsTested: 10,
      seedsSprouted: 7,
    });
    const lots = (await call("GET", "/api/lots")).body as Json[];
    const byId = new Map(lots.map((entry) => [entry.id, entry]));
    expect(byId.get(seedLot)).toMatchObject({ germinationRate: 0.7, germinationBasis: "tested" });
    expect(byId.get(gramLot)).toMatchObject({ germinationBasis: "estimated" });
    expect(byId.get(gramLot).germinationTests).toEqual([]);
  });
});

describe("estimates by where the seed is kept", () => {
  it("ages a tested lot from its test, more slowly in the freezer", async () => {
    const siteId = (db.prepare("SELECT id FROM site").get() as { id: string }).id;
    const freezer = (
      await create("/api/locations", { siteId, name: "Chest freezer", storageType: "freezer" })
    ).id;
    await create(`/api/lots/${gramLot}/germination-tests`, {
      containerId: jar,
      testedOn: "2025-06-01",
      seedsTested: 10,
      seedsSprouted: 9,
    });
    await call("PATCH", `/api/containers/${tin}`, { locationId: freezer });

    const crop = db
      .prepare(
        "SELECT fresh_germination_rate AS rate, storage_life_years AS life FROM crop WHERE id = ?",
      )
      .get(okraCrop) as { rate: number; life: number };
    const at = (storageMultiplier: number) =>
      estimateGermination({
        freshRate: crop.rate,
        storageLifeYears: crop.life,
        harvestYear: 2024,
        latestTest: { rate: 0.9, testedOn: "2025-06-01" },
        storageMultiplier,
        on: today(),
      })?.rate as number;

    const tested = await lot(gramLot);
    const [onShelf, frozen] = tested.containers;
    expect(onShelf.germinationRate).toBe(at(1));
    expect(frozen.germinationRate).toBe(at(4));
    expect(frozen.germinationRate).toBeGreaterThan(onShelf.germinationRate);
    expect(tested.lastTestRate).toBe(0.9);
    expect(tested.germinationBasis).toBe("tested");
    // The lot's figure is weighted by what each container holds.
    const weighted =
      (onShelf.germinationRate * onShelf.quantity + frozen.germinationRate * frozen.quantity) /
      (onShelf.quantity + frozen.quantity);
    expect(tested.germinationRate).toBeCloseTo(weighted, 4);
    expect((await container(tin)).germinationRate).toBe(frozen.germinationRate);
    expect((await container(tin)).lot.germinationBasis).toBe("tested");
  });

  it("follows the storage multipliers in settings", async () => {
    const before = (await lot(seedLot)).germinationRate;
    await call("PATCH", "/api/settings", { storageMultiplierRoom: 2 });
    expect((await lot(seedLot)).germinationRate).toBeGreaterThan(before);
  });
});
