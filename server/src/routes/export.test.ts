import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../app.js";
import { parseCsv } from "../csv.js";
import type { Db } from "../db.js";
import { EXPORT_FORMAT, type ExportFile } from "../export.js";
import { today } from "../fields.js";
import { getLocalSiteId } from "../local-state.js";
import { getSchemaVersion } from "../migrate.js";
import { SYNCED_TABLES } from "../store.js";
import { createTestDb, type TestDb } from "../test-helpers.js";

// biome-ignore lint/suspicious/noExplicitAny: test responses are read loosely.
type Json = any;

interface Install {
  test: TestDb;
  db: Db;
  app: FastifyInstance;
}

const installs: Install[] = [];

function install(): Install {
  const test = createTestDb();
  const made = { test, db: test.db, app: buildApp({ db: test.db, webDir: null }) };
  installs.push(made);
  return made;
}

async function call(
  app: FastifyInstance,
  method: "GET" | "POST" | "DELETE",
  url: string,
  body?: unknown,
) {
  const response = await app.inject({ method, url, payload: body as object | undefined });
  const isJson = String(response.headers["content-type"]).includes("json");
  return {
    status: response.statusCode,
    body: isJson ? response.json() : response.body,
    headers: response.headers,
  };
}

async function create(app: FastifyInstance, url: string, body: unknown): Promise<Json> {
  const response = await call(app, "POST", url, body);
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return response.body;
}

const year = Number(today().slice(0, 4));
const IMPORT = [
  "crop,variety,source,source_name,harvest_year,unit,quantity,site,location,test_date,seeds_tested,seeds_sprouted",
  `Okra,Clemson Spineless,saved,Back garden,${year - 1},seeds,400,K,Pantry,,,`,
  `Okra,Clemson Spineless,saved,Back garden,${year - 1},seeds,200,B,Freezer,${year}-01-01,20,17`,
  `Tomato,"Cherokee ""Purple""",bought,Sow True,${year - 2},grams,12.5,K,Freezer,,,`,
  `Carrot,Danvers,traded,,${year - 3},seeds,900,K,Pantry,,,`,
].join("\n");

let source: Install;
let ranch: string;
let oak: string;

/** A collection with a bit of everything: two sites, tests, movements and removed rows. */
beforeEach(async () => {
  source = install();
  const { app } = source;
  ranch = (await create(app, "/api/setup", { name: "Ranch", code: "K" })).id;
  oak = (await create(app, "/api/sites", { name: "Oak Bend", code: "B" })).id;
  await create(app, "/api/locations", { siteId: ranch, name: "Pantry", storageType: "room" });
  await create(app, "/api/locations", { siteId: ranch, name: "Freezer", storageType: "freezer" });
  await create(app, "/api/locations", { siteId: oak, name: "Freezer", storageType: "freezer" });
  await create(app, "/api/import", { csv: IMPORT });

  const lots: Json[] = (await call(app, "GET", "/api/lots")).body;
  const okra = lots.find((lot) => lot.varietyName === "Clemson Spineless");
  const [first, second] = okra.containers;
  await create(app, `/api/containers/${first.id}/withdrawals`, {
    quantity: 30,
    reason: "sown",
    occurredOn: today(),
  });
  await create(app, `/api/containers/${first.id}/transfers`, {
    quantity: 50,
    toContainerId: second.id,
    occurredOn: today(),
  });
  // A removed variety and a changed setting, so the file carries both.
  const unused = await create(app, "/api/varieties", { cropId: okra.cropId, name: "Burgundy" });
  expect((await call(app, "DELETE", `/api/varieties/${unused.id}`)).status).toBe(204);
  source.db.prepare("UPDATE setting SET value = '4' WHERE key = 'people'").run();
});

afterEach(async () => {
  for (const made of installs.splice(0)) {
    await made.app.close();
    made.test.cleanup();
  }
});

const exportOf = async (made: Install): Promise<ExportFile> =>
  (await call(made.app, "GET", "/api/export/json")).body;

const dump = (db: Db) =>
  Object.fromEntries(
    SYNCED_TABLES.map((table) => [table, db.prepare(`SELECT * FROM ${table} ORDER BY id`).all()]),
  );

describe("the JSON export", () => {
  it("carries the schema version and the site it came from", async () => {
    const response = await call(source.app, "GET", "/api/export/json");
    expect(response.status).toBe(200);
    expect(response.headers["content-disposition"]).toBe(
      `attachment; filename="seed-cache-K-${today()}.json"`,
    );
    const file: ExportFile = response.body;
    expect(file.format).toBe(EXPORT_FORMAT);
    expect(file.formatVersion).toBe(1);
    expect(file.schemaVersion).toBe(getSchemaVersion(source.db));
    expect(file.sourceSite).toEqual({ id: ranch, code: "K", name: "Ranch" });
    expect(Number.isNaN(Date.parse(file.exportedAt))).toBe(false);
  });

  it("holds every row of every synced table, removed ones included", async () => {
    const file = await exportOf(source);
    expect(Object.keys(file.tables)).toEqual([...SYNCED_TABLES]);
    for (const table of SYNCED_TABLES) {
      const inDb = source.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number };
      expect(file.tables[table], table).toHaveLength(inDb.n);
    }
    expect(file.tables.variety.filter((row) => row.deleted_at !== null)).toHaveLength(1);
    expect(file.tables.crop.length).toBeGreaterThanOrEqual(50);
  });

  it("leaves out the tables that belong to one install", async () => {
    const text = JSON.stringify(await exportOf(source));
    expect(text).not.toContain("local_state");
    expect(text).not.toContain("schema_migrations");
  });

  it("is refused before the install is set up", async () => {
    const fresh = install();
    expect((await call(fresh.app, "GET", "/api/export/json")).status).toBe(409);
  });
});

describe("the CSV exports", () => {
  it("lists each table with its row counts", async () => {
    const { body } = await call(source.app, "GET", "/api/export");
    expect(body.schemaVersion).toBe(getSchemaVersion(source.db));
    expect(body.tables.map((entry: Json) => entry.table)).toEqual([...SYNCED_TABLES]);
    const byName = Object.fromEntries(body.tables.map((entry: Json) => [entry.table, entry]));
    expect(byName.site).toEqual({ table: "site", rows: 2, removed: 0 });
    expect(byName.lot).toEqual({ table: "lot", rows: 3, removed: 0 });
    expect(byName.variety).toEqual({ table: "variety", rows: 3, removed: 1 });
    expect(byName.germination_test.rows).toBe(1);
  });

  it("downloads every table as CSV", async () => {
    for (const table of SYNCED_TABLES) {
      const response = await call(source.app, "GET", `/api/export/csv/${table}`);
      expect(response.status, table).toBe(200);
      expect(response.headers["content-type"]).toContain("text/csv");
      expect(response.headers["content-disposition"]).toBe(
        `attachment; filename="seed-cache-${table}-${today()}.csv"`,
      );
      const rows = parseCsv(response.body);
      const live = source.db
        .prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE deleted_at IS NULL`)
        .get() as { n: number };
      expect(rows[0]?.slice(0, 3), table).toEqual(["id", "created_at", "updated_at"]);
      expect(rows[0]).not.toContain("deleted_at");
      expect(rows.length - 1, table).toBe(live.n);
    }
  });

  it("leaves removed rows out and keeps awkward text intact", async () => {
    const varieties = parseCsv((await call(source.app, "GET", "/api/export/csv/variety")).body);
    const name = varieties[0]?.indexOf("name") ?? -1;
    const names = varieties.slice(1).map((row) => row[name]);
    expect(names).toContain('Cherokee "Purple"');
    expect(names).not.toContain("Burgundy");
    expect(names).toHaveLength(3);
  });

  it("answers 404 for a table that does not exist", async () => {
    expect((await call(source.app, "GET", "/api/export/csv/local_state")).status).toBe(404);
    expect((await call(source.app, "GET", "/api/export/csv/nothing")).status).toBe(404);
  });
});

describe("restoring an export", () => {
  const restore = (made: Install, file: unknown, siteId?: string) =>
    call(made.app, "POST", "/api/restore", { file, siteId });

  it("reproduces every total in an empty install", async () => {
    const file = await exportOf(source);
    const fresh = install();
    const response = await restore(fresh, file);
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    expect(response.body.site).toEqual({ id: ranch, code: "K", name: "Ranch" });
    expect(response.body.rows.lot).toBe(3);
    expect(response.body.totalRows).toBe(
      Object.values(file.tables).reduce((sum, rows) => sum + rows.length, 0),
    );

    // The data is identical row for row...
    expect(dump(fresh.db)).toEqual(dump(source.db));
    // ...so every page built from it shows the same figures.
    for (const url of [
      "/api/lots",
      "/api/sites",
      "/api/locations",
      "/api/settings",
      "/api/crops",
      "/api/varieties",
      "/api/reports/coverage",
      "/api/reports/rotation",
      "/api/reports/locations",
    ]) {
      const [before, after] = await Promise.all([
        call(source.app, "GET", url),
        call(fresh.app, "GET", url),
      ]);
      expect(after.status, url).toBe(200);
      expect(after.body, url).toEqual(before.body);
    }
    const lots: Json[] = (await call(fresh.app, "GET", "/api/lots")).body;
    const okra = lots.find((lot) => lot.varietyName === "Clemson Spineless");
    // 400 + 200 seeds, less 30 sown and 20 tested.
    expect(okra.quantity).toBe(550);
  });

  it("ties the install to the site that wrote the file", async () => {
    const fresh = install();
    await restore(fresh, await exportOf(source));
    expect(getLocalSiteId(fresh.db)).toBe(ranch);
    expect((await call(fresh.app, "GET", "/api/setup")).body.needsSetup).toBe(false);
  });

  it("can tie the install to another site in the file", async () => {
    const fresh = install();
    const response = await restore(fresh, await exportOf(source), oak);
    expect(response.status).toBe(201);
    expect(response.body.site.code).toBe("B");
    expect(getLocalSiteId(fresh.db)).toBe(oak);
  });

  it("gives back the same file when the restored install is exported", async () => {
    const file = await exportOf(source);
    const fresh = install();
    await restore(fresh, file);
    const again = await exportOf(fresh);
    expect({ ...again, exportedAt: "" }).toEqual({ ...file, exportedAt: "" });
  });

  it("is refused once the install has been set up", async () => {
    const response = await restore(source, await exportOf(source));
    expect(response.status).toBe(409);
    expect(response.body.error).toContain("already has data");
  });

  it("refuses a file from a newer version of the app", async () => {
    const file = await exportOf(source);
    const fresh = install();
    const response = await restore(fresh, { ...file, schemaVersion: file.schemaVersion + 1 });
    expect(response.status).toBe(400);
    expect(response.body.error).toContain("newer copy of Seed Cache");
    expect(getLocalSiteId(fresh.db)).toBeNull();
  });

  it("accepts a file from an older version that lacks a newer column", async () => {
    const file = await exportOf(source);
    const older = {
      ...file,
      schemaVersion: 3,
      tables: {
        ...file.tables,
        crop: file.tables.crop.map(({ default_species: _dropped, ...crop }) => crop),
      },
    };
    const fresh = install();
    expect((await restore(fresh, older)).status).toBe(201);
    const okra = fresh.db.prepare("SELECT default_species FROM crop WHERE name = 'Okra'").get();
    expect(okra).toEqual({ default_species: "Abelmoschus esculentus" });
  });

  it.each([
    ["something that is not an export", { hello: "world" }, "not a Seed Cache export"],
    ["text", "seed-cache-export", "not a Seed Cache export"],
  ])("refuses %s", async (_name, file, message) => {
    const fresh = install();
    const response = await restore(fresh, file);
    expect(response.status).toBe(400);
    expect(response.body.error).toContain(message);
  });

  it("asks for a file when none is sent", async () => {
    const fresh = install();
    const response = await call(fresh.app, "POST", "/api/restore", {});
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "Choose an export file to restore", field: "file" });
  });

  it("refuses a table or column it does not know", async () => {
    const file = await exportOf(source);
    const fresh = install();
    const extraTable = await restore(fresh, {
      ...file,
      tables: { ...file.tables, local_state: [] },
    });
    expect(extraTable.body.error).toContain('a table named "local_state"');
    const sites = file.tables.site.map((site) => ({ ...site, colour: "red" }));
    const extraColumn = await restore(fresh, { ...file, tables: { ...file.tables, site: sites } });
    expect(extraColumn.body.error).toContain('a column named "colour"');
    expect(extraColumn.status).toBe(400);
  });

  it("refuses a site that is not in the file", async () => {
    const fresh = install();
    const response = await restore(fresh, await exportOf(source), "no-such-site");
    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: "That site is not in this export file",
      field: "siteId",
    });
  });

  it("saves nothing when a row breaks a rule", async () => {
    const file = await exportOf(source);
    const lots = file.tables.lot.map((lot, index) =>
      index === 1 ? { ...lot, unit: "pounds" } : lot,
    );
    const fresh = install();
    const response = await restore(fresh, { ...file, tables: { ...file.tables, lot: lots } });
    expect(response.status).toBe(400);
    expect(response.body.error).toContain('Row 2 of "lot" could not be loaded');
    expect(fresh.db.prepare("SELECT COUNT(*) AS n FROM site").get()).toEqual({ n: 0 });
    expect(getLocalSiteId(fresh.db)).toBeNull();
  });

  it("saves nothing when a row points at a record the file lacks", async () => {
    const file = await exportOf(source);
    const fresh = install();
    const response = await restore(fresh, { ...file, tables: { ...file.tables, variety: [] } });
    expect(response.status).toBe(400);
    expect(response.body.error).toContain(
      'A row in "lot" points at a record that is not in the file',
    );
    expect(fresh.db.prepare("SELECT COUNT(*) AS n FROM lot").get()).toEqual({ n: 0 });
    // The install is still empty, so a good file can be restored afterwards.
    expect((await restore(fresh, file)).status).toBe(201);
  });
});
