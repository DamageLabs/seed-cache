import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "./db.js";
import { getSchemaVersion, MIGRATIONS_DIR, migrate } from "./migrate.js";

let tmp: string;
let db: Db;

function writeMigrations(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(tmp, "migrations-"));
  for (const [name, sql] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, name), sql);
  }
  return dir;
}

function tableNames(): string[] {
  const rows = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
    .all() as { name: string }[];
  return rows.map((row) => row.name);
}

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "seedcache-migrate-"));
  db = new Database(path.join(tmp, "test.db"));
});

afterEach(() => {
  db.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("migrate", () => {
  it("reports version 0 for an empty database", () => {
    expect(getSchemaVersion(db)).toBe(0);
  });

  it("builds the app's schema from an empty file", () => {
    const fileCount = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".sql")).length;
    expect(migrate(db)).toBe(fileCount);
    expect(getSchemaVersion(db)).toBe(fileCount);
    expect(tableNames()).toContain("lot");
  });

  it("applies files in order and records each one", () => {
    const dir = writeMigrations({
      "0001_first.sql": "CREATE TABLE a (x);",
      "0002_second.sql": "ALTER TABLE a ADD COLUMN y; CREATE TABLE b (z);",
    });
    expect(migrate(db, dir)).toBe(2);
    expect(tableNames()).toEqual(["a", "b", "schema_migrations"]);
    const applied = db
      .prepare("SELECT version, name FROM schema_migrations ORDER BY version")
      .all();
    expect(applied).toEqual([
      { version: 1, name: "0001_first.sql" },
      { version: 2, name: "0002_second.sql" },
    ]);
  });

  it("does nothing when run again", () => {
    const dir = writeMigrations({ "0001_first.sql": "CREATE TABLE a (x);" });
    migrate(db, dir);
    expect(migrate(db, dir)).toBe(1);
    expect(db.prepare("SELECT COUNT(*) AS n FROM schema_migrations").get()).toEqual({ n: 1 });
  });

  it("applies only the new files to an existing database", () => {
    const dir = writeMigrations({ "0001_first.sql": "CREATE TABLE a (x);" });
    migrate(db, dir);
    db.prepare("INSERT INTO a (x) VALUES (1)").run();
    fs.writeFileSync(path.join(dir, "0002_second.sql"), "CREATE TABLE b (z);");
    expect(migrate(db, dir)).toBe(2);
    expect(db.prepare("SELECT x FROM a").all()).toEqual([{ x: 1 }]);
  });

  it("rolls a failed migration back and keeps the earlier ones", () => {
    const dir = writeMigrations({
      "0001_first.sql": "CREATE TABLE a (x);",
      "0002_broken.sql": "CREATE TABLE b (z); CREATE TABLE a (x);",
    });
    expect(() => migrate(db, dir)).toThrow(/0002_broken\.sql/);
    expect(getSchemaVersion(db)).toBe(1);
    expect(tableNames()).toEqual(["a", "schema_migrations"]);
  });

  it("refuses a database newer than the app", () => {
    const newer = writeMigrations({
      "0001_first.sql": "CREATE TABLE a (x);",
      "0002_second.sql": "CREATE TABLE b (z);",
    });
    const older = writeMigrations({ "0001_first.sql": "CREATE TABLE a (x);" });
    migrate(db, newer);
    expect(() => migrate(db, older)).toThrow(/schema version 2/);
  });

  it("refuses a gap in the file numbers", () => {
    const dir = writeMigrations({
      "0001_first.sql": "CREATE TABLE a (x);",
      "0003_third.sql": "CREATE TABLE c (x);",
    });
    expect(() => migrate(db, dir)).toThrow(/out of sequence/);
    expect(tableNames()).not.toContain("a");
  });

  it("refuses a badly named file", () => {
    const dir = writeMigrations({ "first.sql": "CREATE TABLE a (x);" });
    expect(() => migrate(db, dir)).toThrow(/must be named like/);
  });
});
