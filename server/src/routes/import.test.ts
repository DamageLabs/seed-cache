import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../app.js";
import type { Db } from "../db.js";
import { today } from "../fields.js";
import { IMPORT_COLUMNS } from "../import.js";
import { createTestDb, type TestDb } from "../test-helpers.js";

let test: TestDb;
let db: Db;
let app: FastifyInstance;
let okraCrop: string;

// biome-ignore lint/suspicious/noExplicitAny: test responses are read loosely.
type Json = any;

const HEADER = IMPORT_COLUMNS.join(",");
const yy = today().slice(2, 4);
const year = today().slice(0, 4);

async function call(method: "GET" | "POST", url: string, body?: unknown) {
  const response = await app.inject({ method, url, payload: body as object | undefined });
  const isJson = String(response.headers["content-type"]).includes("json");
  return {
    status: response.statusCode,
    body: isJson ? response.json() : response.body,
    headers: response.headers,
  };
}

async function create(url: string, body: unknown): Promise<Json> {
  const response = await call("POST", url, body);
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return response.body;
}

/** A file from rows written as objects, so each test names only what matters to it. */
function file(...rows: Record<string, string | number>[]): string {
  const line = (row: Record<string, string | number>) =>
    IMPORT_COLUMNS.map((column) => row[column] ?? "").join(",");
  return [HEADER, ...rows.map(line)].join("\n");
}

const okraRow = (fields: Record<string, string | number> = {}) => ({
  crop: "Okra",
  variety: "Clemson Spineless",
  harvest_year: year,
  unit: "seeds",
  quantity: 100,
  location: "Pantry",
  ...fields,
});

const preview = (csv: string) => call("POST", "/api/import/preview", { csv });
const save = (csv: string) => call("POST", "/api/import", { csv });
const count = (table: string) =>
  (db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n;
const lots = async (): Promise<Json[]> => (await call("GET", "/api/lots")).body;
const messages = (body: Json) =>
  body.errors.map((error: Json) => `${error.row} ${error.column}: ${error.message}`);

beforeEach(async () => {
  test = createTestDb();
  db = test.db;
  app = buildApp({ db, webDir: null });
  const ranch = (await create("/api/setup", { name: "Ranch", code: "K" })).id;
  const oak = (await create("/api/sites", { name: "Oak Bend", code: "B" })).id;
  await create("/api/locations", { siteId: ranch, name: "Pantry", storageType: "room" });
  await create("/api/locations", { siteId: ranch, name: "Freezer", storageType: "freezer" });
  await create("/api/locations", { siteId: oak, name: "Freezer", storageType: "freezer" });
  okraCrop = (db.prepare("SELECT id FROM crop WHERE name = 'Okra'").get() as { id: string }).id;
  db.prepare(
    `UPDATE crop SET seeds_per_gram = 20, default_species = 'Abelmoschus esculentus'
     WHERE id = ?`,
  ).run(okraCrop);
});

afterEach(async () => {
  await app.close();
  test.cleanup();
});

describe("the template", () => {
  it("downloads as a CSV file with just the header row", async () => {
    const response = await call("GET", "/api/import/template");
    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toContain("text/csv");
    expect(response.headers["content-disposition"]).toContain(
      'filename="seed-cache-import-template.csv"',
    );
    expect(response.body).toBe(`${HEADER}\r\n`);
  });

  it("imports cleanly once filled in", async () => {
    const template = (await call("GET", "/api/import/template")).body as string;
    const filled = `${template}Okra,Clemson Spineless,,open-pollinated,saved,Back garden,${year},grams,40,,Pantry,,,\r\n`;
    const response = await save(filled);
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    expect(response.body).toEqual({ lots: 1, containers: 1, newVarieties: 1, tests: 0 });
    expect((await lots())[0]).toMatchObject({
      varietyName: "Clemson Spineless",
      sourceType: "saved",
      sourceName: "Back garden",
      unit: "grams",
      quantity: 40,
    });
  });
});

describe("a file with a bad row", () => {
  it("is refused with the row and the reason named, and nothing is saved", async () => {
    const before = { variety: count("variety"), lot: count("lot"), container: count("container") };
    const csv = file(
      okraRow(),
      okraRow({ variety: "Burgundy", quantity: "lots" }),
      okraRow({ variety: "Jing Orange" }),
    );

    const response = await save(csv);
    expect(response.status).toBe(400);
    expect(response.body.error).toBe("1 row has a problem. Nothing was saved.");
    expect(response.body.errors).toEqual([
      {
        row: 3,
        column: "quantity",
        message: "Quantity must be a number more than 0, such as 12.5",
      },
    ]);
    expect({
      variety: count("variety"),
      lot: count("lot"),
      container: count("container"),
    }).toEqual(before);
    expect(count("ledger_transaction")).toBe(0);
  });

  it("names every problem in every bad row", async () => {
    const csv = file(
      okraRow({ crop: "Dragonfruit", unit: "pounds" }),
      okraRow(),
      okraRow({ variety: "", harvest_year: "24", location: "Attic", source: "found" }),
      okraRow({ unit: "seeds", quantity: 2.5 }),
      okraRow({ harvest_year: Number(year) + 2, type: "heirloom" }),
    );
    const body = (await preview(csv)).body;
    expect(messages(body)).toEqual([
      '2 crop: There is no crop named "Dragonfruit". Add it on the Crops page first.',
      "2 unit: Unit must be grams or seeds",
      "4 variety: Variety is required",
      "4 source: Source must be bought, traded or saved, or blank",
      "4 harvest_year: Harvest year must be a year, such as 2024",
      '4 location: There is no location named "Attic". Add it on the Sites and locations page first.',
      "5 quantity: A lot counted in seeds needs a whole number",
      "6 type: Type must be open-pollinated or hybrid, or blank",
      "6 harvest_year: Harvest year cannot be that far ahead",
    ]);
    expect(body.rowCount).toBe(5);
  });

  it("asks for the site when two sites have a location of that name", async () => {
    let body = (await preview(file(okraRow({ location: "Freezer" })))).body;
    expect(messages(body)).toEqual([
      '2 site: More than one site has a location named "Freezer". Say which in the site column.',
    ]);

    body = (await preview(file(okraRow({ location: "Freezer", site: "Mars" })))).body;
    expect(messages(body)).toEqual(['2 site: There is no site named "Mars"']);

    body = (await preview(file(okraRow({ location: "Pantry", site: "Oak Bend" })))).body;
    expect(messages(body)).toEqual(['2 location: Oak Bend has no location named "Pantry"']);

    body = (
      await preview(
        file(
          okraRow({ location: "Freezer", site: "Oak Bend" }),
          okraRow({ location: "freezer", site: "k" }),
        ),
      )
    ).body;
    expect(body.errors).toEqual([]);
    expect(body.lots[0].containers.map((container: Json) => container.siteName)).toEqual([
      "Oak Bend",
      "Ranch",
    ]);
  });

  it("checks a germination test", async () => {
    const csv = file(
      okraRow({ seeds_tested: 10 }),
      okraRow({ seeds_tested: 10, seeds_sprouted: 11 }),
      okraRow({ seeds_tested: 101, seeds_sprouted: 90 }),
      okraRow({ test_date: "2999-01-01", seeds_tested: 10, seeds_sprouted: 9 }),
      okraRow({ test_date: "last spring", seeds_tested: 10, seeds_sprouted: 9 }),
      // 2 g at 20 seeds per gram holds 40 seeds.
      okraRow({
        source: "bought",
        unit: "grams",
        quantity: 2,
        seeds_tested: 50,
        seeds_sprouted: 40,
      }),
    );
    expect(messages((await preview(csv)).body)).toEqual([
      "2 seeds_sprouted: Seeds sprouted is required for a test",
      "3 seeds_sprouted: Seeds sprouted cannot be more than seeds tested",
      "4 seeds_tested: A test of 101 seeds is more than this container holds",
      "5 test_date: Test date cannot be in the future",
      "6 test_date: Test date must be a date, such as 2026-04-15",
      "7 seeds_tested: A test of 50 seeds is more than this container holds",
    ]);
  });

  it("refuses two rows of one lot in different units", async () => {
    const csv = file(okraRow(), okraRow({ unit: "grams", quantity: 5 }));
    expect(messages((await preview(csv)).body)).toEqual([
      "3 unit: This is the same lot as row 2, which is in seeds. A lot has one unit.",
    ]);
  });

  it("refuses rows that disagree about a new variety", async () => {
    const csv = file(
      okraRow({ species: "Abelmoschus esculentus", type: "hybrid" }),
      okraRow({ harvest_year: Number(year) - 1, species: "Abelmoschus caillei" }),
      okraRow({ harvest_year: Number(year) - 2, type: "op" }),
    );
    expect(messages((await preview(csv)).body)).toEqual([
      '3 species: Row 2 gives this new variety the species "Abelmoschus esculentus"',
      "4 type: Row 2 gives this new variety a different type",
    ]);
  });
});

describe("a file that cannot be used at all", () => {
  it.each([
    ["", "The file is empty. Start from the template."],
    [HEADER, "The file has a header row but no rows of seed."],
    [
      `${HEADER}\n"Okra,Clemson`,
      "The file could not be read: a quoted value is never closed. Save it again as CSV and retry.",
    ],
  ])("says why for %j", async (csv, message) => {
    const body = (await preview(csv)).body;
    expect(body.errors).toEqual([{ row: null, column: null, message }]);
    expect((await save(csv)).status).toBe(400);
  });

  it("names unknown, repeated and missing columns", async () => {
    const body = (
      await preview("crop,variety,colour,crop,unit,quantity\nOkra,Clemson,red,Okra,seeds,5")
    ).body;
    expect(messages(body)).toEqual([
      '1 null: "colour" is not a column the import knows',
      '1 crop: "crop" appears twice',
      '1 harvest_year: The "harvest_year" column is missing',
      '1 location: The "location" column is missing',
    ]);
  });

  it("needs the csv text", async () => {
    const response = await save(undefined as unknown as string);
    expect(response.status).toBe(400);
    expect(response.body.error).toBe("Choose a CSV file to import");
  });
});

describe("a good file", () => {
  it("previews what it would create and saves nothing", async () => {
    const csv = file(okraRow(), okraRow({ location: "Freezer", site: "Ranch", quantity: 50 }));
    const response = await preview(csv);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      rowCount: 2,
      errors: [],
      summary: { lots: 1, containers: 2, newVarieties: 1, tests: 0 },
      lots: [
        {
          cropId: okraCrop,
          cropName: "Okra",
          varietyId: null,
          varietyName: "Clemson Spineless",
          isNewVariety: true,
          species: "Abelmoschus esculentus",
          pollination: null,
          harvestYear: Number(year),
          unit: "seeds",
          sourceType: null,
          sourceName: null,
          containers: [
            {
              row: 2,
              locationId: expect.any(String),
              locationName: "Pantry",
              siteName: "Ranch",
              quantity: 100,
              test: null,
            },
            {
              row: 3,
              locationId: expect.any(String),
              locationName: "Freezer",
              siteName: "Ranch",
              quantity: 50,
              test: null,
            },
          ],
        },
      ],
    });
    expect(count("lot")).toBe(0);
    expect(count("variety")).toBe(0);
  });

  it("creates the expected lots, containers and totals", async () => {
    const csv = file(
      okraRow({ source: "saved", source_name: "Back garden", quantity: 100 }),
      okraRow({
        source: "saved",
        source_name: "back garden",
        quantity: 50,
        location: "Freezer",
        site: "Oak Bend",
      }),
      okraRow({ source: "bought", source_name: "Seed Co", unit: "g", quantity: 12.5 }),
      okraRow({
        variety: "Burgundy",
        harvest_year: Number(year) - 1,
        type: "Hybrid",
        species: "Abelmoschus sp.",
      }),
    );
    const response = await save(csv);
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    expect(response.body).toEqual({ lots: 3, containers: 4, newVarieties: 2, tests: 0 });

    const all = await lots();
    expect(all).toHaveLength(3);
    const saved = all.find((lot) => lot.sourceType === "saved");
    // Rows sharing variety, harvest year and source land in one lot.
    expect(saved).toMatchObject({
      code: `K${yy}-001`,
      varietyName: "Clemson Spineless",
      sourceName: "Back garden",
      unit: "seeds",
      quantity: 150,
    });
    expect(
      saved.containers.map((jar: Json) => [jar.code, jar.siteName, jar.locationName, jar.quantity]),
    ).toEqual([
      [`K${yy}-001-K1`, "Ranch", "Pantry", 100],
      [`K${yy}-001-K2`, "Oak Bend", "Freezer", 50],
    ]);
    const bought = all.find((lot) => lot.sourceType === "bought");
    expect(bought).toMatchObject({
      code: `K${yy}-002`,
      unit: "grams",
      quantity: 12.5,
      seedCount: 250,
    });
    expect(bought.varietyId).toBe(saved.varietyId);

    const varieties = (await call("GET", "/api/varieties")).body as Json[];
    expect(
      varieties.map((variety) => [variety.name, variety.species, variety.pollination]),
    ).toEqual([
      ["Burgundy", "Abelmoschus sp.", "hybrid"],
      ["Clemson Spineless", "Abelmoschus esculentus", null],
    ]);
    // Each container has an opening entry.
    expect(count("ledger_transaction")).toBe(4);
    const history = (await call("GET", `/api/containers/${saved.containers[0].id}`)).body.history;
    expect(history).toMatchObject([
      { reason: "initial", quantityChange: 100, occurredOn: today() },
    ]);
  });

  it("uses a variety that already exists, whatever the file says about it", async () => {
    const existing = await create("/api/varieties", {
      cropId: okraCrop,
      name: "Clemson Spineless",
      species: "Abelmoschus esculentus",
      pollination: "open_pollinated",
    });
    const response = await save(file(okraRow({ variety: "clemson spineless", type: "hybrid" })));
    expect(response.body).toMatchObject({ lots: 1, newVarieties: 0 });
    expect(count("variety")).toBe(1);
    expect((await lots())[0]).toMatchObject({
      varietyId: existing.id,
      varietyName: "Clemson Spineless",
    });
    expect((await call("GET", "/api/varieties")).body[0].pollination).toBe("open_pollinated");
  });

  it("creates the test of a row that has one and deducts its seeds", async () => {
    const csv = file(
      okraRow({ test_date: "2025-03-09", seeds_tested: 20, seeds_sprouted: 17 }),
      // 10 g at 20 seeds per gram; a test of 10 seeds uses 0.5 g.
      okraRow({
        source: "bought",
        unit: "grams",
        quantity: 10,
        test_date: "3/9/2025",
        seeds_tested: 10,
        seeds_sprouted: 9,
      }),
      okraRow({ source: "traded", seeds_tested: 10, seeds_sprouted: 5 }),
    );
    const response = await save(csv);
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    expect(response.body).toEqual({ lots: 3, containers: 3, newVarieties: 1, tests: 3 });

    const all = await lots();
    const counted = all.find((lot) => lot.sourceType === null);
    expect(counted).toMatchObject({ quantity: 80, lastTestedOn: "2025-03-09", lastTestRate: 0.85 });
    expect(counted.germinationTests).toMatchObject([
      {
        containerId: counted.containers[0].id,
        testedOn: "2025-03-09",
        seedsTested: 20,
        seedsSprouted: 17,
      },
    ]);
    expect(all.find((lot) => lot.sourceType === "bought")).toMatchObject({
      quantity: 9.5,
      lastTestedOn: "2025-03-09",
      lastTestRate: 0.9,
    });
    // A test with no date is today's.
    expect(all.find((lot) => lot.sourceType === "traded")).toMatchObject({
      quantity: 90,
      lastTestedOn: today(),
      germinationBasis: "tested",
    });

    // The opening entry is dated the day of the test, so the balance never dips below zero.
    const history = (await call("GET", `/api/containers/${counted.containers[0].id}`)).body.history;
    expect(history.map((entry: Json) => [entry.reason, entry.occurredOn, entry.balance])).toEqual([
      ["germination_test", "2025-03-09", 80],
      ["initial", "2025-03-09", 100],
    ]);
  });

  it("reads a file a spreadsheet saved: byte-order mark, Windows line endings, quotes, spare columns and blank lines", async () => {
    const csv = `\ufeffCrop,Variety,Harvest Year,Unit,Quantity,Location,,\r\n"Okra","Hill Country, Red",${year},Seeds,"30",pantry,,\r\n,,,,,,,\r\n\r\n`;
    const response = await save(csv);
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    expect((await lots())[0]).toMatchObject({ varietyName: "Hill Country, Red", quantity: 30 });
  });

  it("carries on numbering after lots that already exist", async () => {
    await save(file(okraRow()));
    await save(file(okraRow({ variety: "Burgundy" })));
    expect((await lots()).map((lot) => lot.code).sort()).toEqual([`K${yy}-001`, `K${yy}-002`]);
  });
});

describe("before setup", () => {
  it("refuses to preview or import", async () => {
    const fresh = createTestDb();
    const bare = buildApp({ db: fresh.db, webDir: null });
    const response = await bare.inject({
      method: "POST",
      url: "/api/import",
      payload: { csv: file(okraRow()) },
    });
    expect(response.statusCode).toBe(409);
    await bare.close();
    fresh.cleanup();
  });
});
