import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../app.js";
import type { Db } from "../db.js";
import { today } from "../fields.js";
import type { Row } from "../store.js";
import { createTestDb, type TestDb } from "../test-helpers.js";

let test: TestDb;
let db: Db;
let app: FastifyInstance;
let lotId: string;
/** Holds 40 g. */
let jar: string;
/** Holds 60.5 g. */
let tin: string;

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

const ledger = () => db.prepare("SELECT * FROM ledger_transaction ORDER BY rowid").all() as Row[];
const lot = async (id = lotId) => (await call("GET", `/api/lots/${id}`)).body;
const container = async (id: string) => (await call("GET", `/api/containers/${id}`)).body;

async function addLot(unit: "grams" | "seeds", quantities: number[], varietyId: string) {
  return create("/api/lots", {
    varietyId,
    harvestYear: 2024,
    unit,
    containers: quantities.map((quantity) => ({ locationId: pantry, quantity })),
  });
}

let pantry: string;
let okra: string;

beforeEach(async () => {
  test = createTestDb();
  db = test.db;
  app = buildApp({ db, webDir: null });
  const siteId = (await create("/api/setup", { name: "Home", code: "A" })).id;
  pantry = (await create("/api/locations", { siteId, name: "Pantry", storageType: "room" })).id;
  const crop = (db.prepare("SELECT id FROM crop WHERE name = 'Okra'").get() as { id: string }).id;
  okra = (await create("/api/varieties", { cropId: crop, name: "Clemson Spineless" })).id;
  const made = await addLot("grams", [40, 60.5], okra);
  lotId = made.id;
  [jar, tin] = made.containers.map((held: Json) => held.id);
});

afterEach(async () => {
  await app.close();
  test.cleanup();
});

describe("derived quantities", () => {
  it("totals a new lot and its containers from the ledger alone", async () => {
    const made = await lot();
    expect(made.quantity).toBe(100.5);
    expect(made.containers.map((held: Json) => held.quantity)).toEqual([40, 60.5]);

    // Nothing but the ledger holds a quantity.
    for (const table of ["lot", "container"]) {
      const columns = db.prepare(`SELECT name FROM pragma_table_info('${table}')`).all() as {
        name: string;
      }[];
      expect(columns.filter((column) => /quantity|amount|total/.test(column.name))).toEqual([]);
    }
  });

  it("changes the seed count when the lot's seeds per gram changes", async () => {
    // Okra's own figure is 17.6 seeds per gram.
    expect((await lot()).seedCount).toBe(1769);
    expect((await container(jar)).seedCount).toBe(704);

    await call("PATCH", `/api/lots/${lotId}`, { seedsPerGram: 20 });
    expect((await lot()).seedCount).toBe(2010);
    expect((await container(jar)).seedCount).toBe(800);
    expect((await lot()).quantity).toBe(100.5);
  });
});

describe("a container's page", () => {
  it("gives the container, its lot, where a transfer can go, and its history", async () => {
    const page = await container(jar);
    expect(page).toMatchObject({
      id: jar,
      code: "A24-001-A1",
      locationName: "Pantry",
      quantity: 40,
      isEmpty: false,
      lot: {
        id: lotId,
        code: "A24-001",
        varietyName: "Clemson Spineless",
        cropName: "Okra",
        harvestYear: 2024,
        unit: "grams",
      },
      siblings: [{ id: tin, code: "A24-001-A2", locationName: "Pantry", quantity: 60.5 }],
    });
    expect(page.history).toEqual([
      {
        kind: "transaction",
        id: expect.any(String),
        occurredOn: today(),
        reason: "initial",
        quantityChange: 40,
        balance: 40,
        note: null,
        otherContainerId: null,
        otherContainerCode: null,
        seedsTested: null,
        seedsSprouted: null,
      },
    ]);
  });

  it("is not found for an unknown or removed container", async () => {
    expect((await call("GET", "/api/containers/nope")).status).toBe(404);
    const empty = (await create(`/api/lots/${lotId}/containers`, { locationId: pantry }))
      .containers[2];
    await call("DELETE", `/api/containers/${empty.id}`);
    expect((await call("GET", `/api/containers/${empty.id}`)).status).toBe(404);
    expect(
      (await call("POST", `/api/containers/${empty.id}/additions`, { quantity: 1 })).status,
    ).toBe(404);
  });
});

describe("withdrawing", () => {
  it("takes seed out, and shows it in the totals and the history", async () => {
    const page = await create(`/api/containers/${jar}/withdrawals`, {
      quantity: 12.5,
      reason: "sown",
      occurredOn: "2025-04-01",
      note: " Bed 3 ",
    });
    expect(page.quantity).toBe(27.5);
    // It happened before the container's opening entry was recorded, so it sorts below it.
    expect(page.history[1]).toMatchObject({
      reason: "sown",
      quantityChange: -12.5,
      occurredOn: "2025-04-01",
      note: "Bed 3",
    });
    expect((await lot()).quantity).toBe(88);
    expect((await container(tin)).quantity).toBe(60.5);
  });

  it("accepts each reason for taking seed out, and no other", async () => {
    for (const reason of ["sown", "given_away", "discarded"]) {
      await create(`/api/containers/${jar}/withdrawals`, { quantity: 1, reason });
    }
    for (const reason of ["initial", "received", "transfer", "correction", "eaten", undefined]) {
      const response = await call("POST", `/api/containers/${jar}/withdrawals`, {
        quantity: 1,
        reason,
      });
      expect(response.status, String(reason)).toBe(400);
      expect(response.body.field).toBe("reason");
    }
    expect((await container(jar)).quantity).toBe(37);
  });

  it("can empty a container, but never take it below zero", async () => {
    const over = await call("POST", `/api/containers/${jar}/withdrawals`, {
      quantity: 40.01,
      reason: "sown",
    });
    expect(over.status).toBe(400);
    expect(over.body).toEqual({ error: "This container holds only 40 g", field: "quantity" });
    expect(ledger()).toHaveLength(2);

    const page = await create(`/api/containers/${jar}/withdrawals`, {
      quantity: 40,
      reason: "given_away",
    });
    expect(page).toMatchObject({ quantity: 0, isEmpty: true });

    const again = await call("POST", `/api/containers/${jar}/withdrawals`, {
      quantity: 1,
      reason: "sown",
    });
    expect(again.body).toEqual({ error: "This container is empty", field: "quantity" });
  });

  it("dates an entry today when no date is given", async () => {
    const page = await create(`/api/containers/${jar}/withdrawals`, {
      quantity: 1,
      reason: "sown",
    });
    expect(page.history[0].occurredOn).toBe(today());
  });

  it.each([
    [{ quantity: 0, reason: "sown" }, "quantity"],
    [{ quantity: -5, reason: "sown" }, "quantity"],
    [{ quantity: "5", reason: "sown" }, "quantity"],
    [{ reason: "sown" }, "quantity"],
    [{ quantity: 1, reason: "sown", occurredOn: "2025-02-30" }, "occurredOn"],
    [{ quantity: 1, reason: "sown", occurredOn: "April 1" }, "occurredOn"],
    [{ quantity: 1, reason: "sown", occurredOn: "2999-01-01" }, "occurredOn"],
    [{ quantity: 1, reason: "sown", note: "x".repeat(101) }, "note"],
  ])("refuses %j", async (body, field) => {
    const response = await call("POST", `/api/containers/${jar}/withdrawals`, body);
    expect(response.status).toBe(400);
    expect(response.body.field).toBe(field);
    expect(ledger()).toHaveLength(2);
  });

  it("refuses fields it does not know", async () => {
    const response = await call("POST", `/api/containers/${jar}/withdrawals`, {
      quantity: 1,
      reason: "sown",
      quantityChange: 500,
    });
    expect(response.status).toBe(400);
    expect(ledger()).toHaveLength(2);
  });
});

describe("adding", () => {
  it("puts seed in as received", async () => {
    const page = await create(`/api/containers/${jar}/additions`, { quantity: 9.5, note: "Swap" });
    expect(page.quantity).toBe(49.5);
    expect(page.history[0]).toMatchObject({
      reason: "received",
      quantityChange: 9.5,
      note: "Swap",
    });
    expect((await lot()).quantity).toBe(110);
  });

  it("fills a container that started empty", async () => {
    const empty = (await create(`/api/lots/${lotId}/containers`, { locationId: pantry }))
      .containers[2];
    const page = await create(`/api/containers/${empty.id}/additions`, { quantity: 5 });
    expect(page).toMatchObject({ quantity: 5, isEmpty: false });
    expect(page.history).toHaveLength(1);
  });

  it("does not let the reason be chosen", async () => {
    const response = await call("POST", `/api/containers/${jar}/additions`, {
      quantity: 5,
      reason: "initial",
    });
    expect(response.status).toBe(400);
  });
});

describe("transferring", () => {
  it("moves seed between two containers of a lot without changing the lot's total", async () => {
    const page = await create(`/api/containers/${jar}/transfers`, {
      quantity: 15,
      toContainerId: tin,
      occurredOn: "2025-03-10",
      note: "Top up",
    });
    expect(page.quantity).toBe(25);
    expect(page.history[1]).toMatchObject({
      reason: "transfer",
      quantityChange: -15,
      otherContainerId: tin,
      otherContainerCode: "A24-001-A2",
      note: "Top up",
    });

    const other = await container(tin);
    expect(other.quantity).toBe(75.5);
    expect(other.history[1]).toMatchObject({
      reason: "transfer",
      quantityChange: 15,
      occurredOn: "2025-03-10",
      otherContainerId: jar,
      otherContainerCode: "A24-001-A1",
    });
    expect((await lot()).quantity).toBe(100.5);

    const pair = ledger().filter((row) => row.reason === "transfer");
    expect(pair).toHaveLength(2);
    expect(pair[0]?.transfer_id).toBe(pair[1]?.transfer_id);
    expect(pair[0]?.transfer_id).toEqual(expect.any(String));
  });

  it("cannot move more than the container holds", async () => {
    const response = await call("POST", `/api/containers/${jar}/transfers`, {
      quantity: 41,
      toContainerId: tin,
    });
    expect(response.status).toBe(400);
    expect(response.body.field).toBe("quantity");
    expect(ledger()).toHaveLength(2);
  });

  it("stays within the lot", async () => {
    const other = await addLot("grams", [10], okra);
    const cases = [
      [other.containers[0].id, "Seed can only be moved to another container of the same lot"],
      [jar, "Choose a different container to move seed to"],
      ["nope", "Seed can only be moved to another container of the same lot"],
      [undefined, "Choose a container to move seed to"],
    ];
    for (const [toContainerId, error] of cases) {
      const response = await call("POST", `/api/containers/${jar}/transfers`, {
        quantity: 5,
        toContainerId,
      });
      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error, field: "toContainerId" });
    }
    expect(ledger()).toHaveLength(3);
  });

  it("cannot move seed to a removed container", async () => {
    const empty = (await create(`/api/lots/${lotId}/containers`, { locationId: pantry }))
      .containers[2];
    await call("DELETE", `/api/containers/${empty.id}`);
    const response = await call("POST", `/api/containers/${jar}/transfers`, {
      quantity: 5,
      toContainerId: empty.id,
    });
    expect(response.status).toBe(400);
  });
});

describe("correcting", () => {
  it("sets the record to what was counted, down or up, by writing the difference", async () => {
    const down = await create(`/api/containers/${jar}/corrections`, {
      countedQuantity: 36.2,
      note: "Weighed",
    });
    expect(down.quantity).toBe(36.2);
    expect(down.history[0]).toMatchObject({
      reason: "correction",
      quantityChange: -3.8,
      balance: 36.2,
      note: "Weighed",
    });
    expect((await lot()).quantity).toBe(96.7);

    const up = await create(`/api/containers/${jar}/corrections`, { countedQuantity: 41 });
    expect(up.quantity).toBe(41);
    expect(up.history[0].quantityChange).toBe(4.8);
  });

  it("can correct to nothing, and back from nothing", async () => {
    const page = await create(`/api/containers/${jar}/corrections`, { countedQuantity: 0 });
    expect(page).toMatchObject({ quantity: 0, isEmpty: true });
    expect(
      (await create(`/api/containers/${jar}/corrections`, { countedQuantity: 3 })).quantity,
    ).toBe(3);
  });

  it("writes nothing when the count matches the record", async () => {
    const response = await call("POST", `/api/containers/${jar}/corrections`, {
      countedQuantity: 40,
    });
    expect(response.status).toBe(400);
    expect(response.body.field).toBe("countedQuantity");
    expect(ledger()).toHaveLength(2);
  });

  it("refuses a count below zero", async () => {
    const response = await call("POST", `/api/containers/${jar}/corrections`, {
      countedQuantity: -1,
    });
    expect(response.status).toBe(400);
    expect(response.body.field).toBe("countedQuantity");
  });
});

describe("history", () => {
  it("is newest first, by the date it happened, with a running balance", async () => {
    await create(`/api/containers/${jar}/withdrawals`, {
      quantity: 10,
      reason: "sown",
      occurredOn: "2025-05-01",
    });
    // Entered later, but it happened earlier.
    await create(`/api/containers/${jar}/additions`, { quantity: 5, occurredOn: "2025-03-01" });
    await create(`/api/containers/${jar}/withdrawals`, {
      quantity: 1,
      reason: "discarded",
      occurredOn: "2025-05-01",
    });

    const { history, quantity } = await container(jar);
    expect(
      history.map((entry: Json) => [entry.occurredOn, entry.quantityChange, entry.balance]),
    ).toEqual([
      [today(), 40, 34],
      ["2025-05-01", -1, -6],
      ["2025-05-01", -10, -5],
      ["2025-03-01", 5, 5],
    ]);
    expect(quantity).toBe(34);
  });

  it("keeps decimal sums free of rounding noise", async () => {
    for (let index = 0; index < 3; index += 1) {
      await create(`/api/containers/${jar}/withdrawals`, { quantity: 0.1, reason: "sown" });
    }
    const page = await container(jar);
    expect(page.quantity).toBe(39.7);
    expect(page.history.map((entry: Json) => entry.balance)).toEqual([39.7, 39.8, 39.9, 40]);
  });
});

describe("lots counted in seeds", () => {
  let packet: string;
  let spare: string;

  beforeEach(async () => {
    const made = await addLot("seeds", [45, 10], okra);
    [packet, spare] = made.containers.map((held: Json) => held.id);
  });

  it("take whole numbers only, for every action", async () => {
    const attempts: [string, unknown, string][] = [
      ["withdrawals", { quantity: 2.5, reason: "sown" }, "quantity"],
      ["additions", { quantity: 2.5 }, "quantity"],
      ["transfers", { quantity: 2.5, toContainerId: spare }, "quantity"],
      ["corrections", { countedQuantity: 40.5 }, "countedQuantity"],
    ];
    for (const [action, body, field] of attempts) {
      const response = await call("POST", `/api/containers/${packet}/${action}`, body);
      expect(response.status, action).toBe(400);
      expect(response.body).toEqual({
        error: "A lot counted in seeds needs a whole number",
        field,
      });
    }
  });

  it("count seeds directly and word the limit in seeds", async () => {
    const page = await create(`/api/containers/${packet}/withdrawals`, {
      quantity: 44,
      reason: "sown",
    });
    expect(page).toMatchObject({ quantity: 1, seedCount: 1 });
    const over = await call("POST", `/api/containers/${packet}/withdrawals`, {
      quantity: 2,
      reason: "sown",
    });
    expect(over.body.error).toBe("This container holds only 1 seed");
  });
});

describe("the ledger cannot be rewritten", () => {
  it("offers no way to edit or delete a transaction", async () => {
    const entry = (await container(jar)).history[0].id;
    const urls = [
      `/api/transactions/${entry}`,
      `/api/ledger/${entry}`,
      `/api/containers/${jar}/transactions/${entry}`,
      `/api/containers/${jar}/history/${entry}`,
      `/api/containers/${jar}/withdrawals/${entry}`,
      `/api/containers/${jar}/corrections/${entry}`,
    ];
    for (const url of urls) {
      for (const method of ["PATCH", "PUT", "DELETE"] as const) {
        const response = await call(method, url, { quantityChange: 1 });
        expect(response.status, `${method} ${url}`).toBe(404);
      }
    }
    expect(ledger()).toHaveLength(2);
    expect((await container(jar)).quantity).toBe(40);
  });

  it("registers only reads and new entries", () => {
    const routes = app.printRoutes({ commonPrefix: false });
    const ledgerLines = routes
      .split("\n")
      .filter((line) => /withdrawals|additions|transfers|corrections/.test(line));
    expect(ledgerLines.length).toBeGreaterThan(0);
    for (const line of ledgerLines) expect(line).toMatch(/\(POST\)/);
  });

  it("needs this install to be set up", async () => {
    db.prepare("DELETE FROM local_state").run();
    const response = await call("POST", `/api/containers/${jar}/withdrawals`, {
      quantity: 1,
      reason: "sown",
    });
    expect(response.status).toBe(409);
  });
});

describe("removing a container", () => {
  it("is refused once it has history beyond its opening entry and still holds seed", async () => {
    await create(`/api/containers/${jar}/withdrawals`, { quantity: 1, reason: "sown" });
    expect((await call("DELETE", `/api/containers/${jar}`)).status).toBe(409);
  });

  it("is allowed once it has been emptied", async () => {
    await create(`/api/containers/${jar}/transfers`, { quantity: 40, toContainerId: tin });
    expect((await call("DELETE", `/api/containers/${jar}`)).status).toBe(204);
    expect((await lot()).quantity).toBe(100.5);
  });
});
