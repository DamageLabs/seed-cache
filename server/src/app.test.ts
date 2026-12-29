import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "./app.js";
import { DB_FILE_NAME, type Db, openDatabase } from "./db.js";

let tmp: string;
let db: Db;
let app: FastifyInstance;

function start(webDir: string | null) {
  app = buildApp({ db, webDir });
  return app;
}

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "seedcache-test-"));
  db = openDatabase(path.join(tmp, "data"));
});

afterEach(async () => {
  await app?.close();
  if (db.open) db.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("database", () => {
  it("creates the data folder and database file", () => {
    expect(fs.existsSync(path.join(tmp, "data", DB_FILE_NAME))).toBe(true);
  });

  it("uses write-ahead logging and enforces foreign keys", () => {
    expect(db.pragma("journal_mode", { simple: true })).toBe("wal");
    expect(db.pragma("foreign_keys", { simple: true })).toBe(1);
  });
});

describe("GET /api/health", () => {
  it("reports ok when the database answers", async () => {
    const response = await start(null).inject({ method: "GET", url: "/api/health" });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: "ok", database: "ok" });
  });

  it("reports 503 when the database is closed", async () => {
    start(null);
    db.close();
    const response = await app.inject({ method: "GET", url: "/api/health" });
    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ status: "error", database: "unavailable" });
  });
});

describe("routing", () => {
  let webDir: string;

  beforeEach(() => {
    webDir = path.join(tmp, "web");
    fs.mkdirSync(path.join(webDir, "assets"), { recursive: true });
    fs.writeFileSync(path.join(webDir, "index.html"), "<!doctype html><title>shell</title>");
    fs.writeFileSync(path.join(webDir, "assets", "app.js"), "console.log('app')");
  });

  it("serves the front end at the root", async () => {
    const response = await start(webDir).inject({ method: "GET", url: "/" });
    expect(response.statusCode).toBe(200);
    expect(response.body).toContain("shell");
  });

  it("serves built assets", async () => {
    const response = await start(webDir).inject({ method: "GET", url: "/assets/app.js" });
    expect(response.statusCode).toBe(200);
    expect(response.body).toContain("console.log");
  });

  it("serves the app shell for front-end routes", async () => {
    const response = await start(webDir).inject({ method: "GET", url: "/c/A24-007-B2" });
    expect(response.statusCode).toBe(200);
    expect(response.body).toContain("shell");
  });

  it("returns a JSON 404 for unknown API paths", async () => {
    const response = await start(webDir).inject({ method: "GET", url: "/api/nope" });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: "Not found" });
  });

  it("returns a JSON 404 when the front end is not built", async () => {
    const response = await start(null).inject({ method: "GET", url: "/" });
    expect(response.statusCode).toBe(404);
  });
});
