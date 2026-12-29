import fs from "node:fs";
import path from "node:path";
import type { Db } from "./db.js";

/** Works from both src/ (dev) and dist/ (built): each sits beside migrations/. */
export const MIGRATIONS_DIR = path.resolve(import.meta.dirname, "../migrations");

const FILE_PATTERN = /^(\d{4})_[a-z0-9_]+\.sql$/;

interface MigrationFile {
  version: number;
  name: string;
  file: string;
}

function readMigrationFiles(dir: string): MigrationFile[] {
  const files = fs
    .readdirSync(dir)
    .filter((name) => name.endsWith(".sql"))
    .sort();

  const migrations = files.map((name) => {
    const match = FILE_PATTERN.exec(name);
    if (!match?.[1]) {
      throw new Error(`Migration file "${name}" must be named like 0001_description.sql`);
    }
    return { version: Number(match[1]), name, file: path.join(dir, name) };
  });

  migrations.forEach((migration, index) => {
    if (migration.version !== index + 1) {
      throw new Error(
        `Migration "${migration.name}" is out of sequence: expected version ${index + 1}`,
      );
    }
  });

  return migrations;
}

/** The highest migration applied to this database, or 0 for an empty one. */
export function getSchemaVersion(db: Db): number {
  const table = db
    .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'")
    .get();
  if (!table) return 0;
  const row = db.prepare("SELECT MAX(version) AS version FROM schema_migrations").get() as {
    version: number | null;
  };
  return row.version ?? 0;
}

/**
 * Apply every migration file that has not been applied yet, in order. Each
 * file runs in its own transaction, so a failure leaves the database at the
 * last good version.
 *
 * Returns the schema version afterwards.
 */
export function migrate(db: Db, dir: string = MIGRATIONS_DIR): number {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version    INTEGER PRIMARY KEY,
      name       TEXT NOT NULL,
      applied_at TEXT NOT NULL
    )
  `);

  const migrations = readMigrationFiles(dir);
  const current = getSchemaVersion(db);

  if (current > migrations.length) {
    throw new Error(
      `This database is at schema version ${current}, but this copy of the app only knows up to version ${migrations.length}. Update the app before opening it.`,
    );
  }

  const record = db.prepare(
    "INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)",
  );

  for (const migration of migrations.slice(current)) {
    const sql = fs.readFileSync(migration.file, "utf8");
    try {
      db.transaction(() => {
        db.exec(sql);
        record.run(migration.version, migration.name, new Date().toISOString());
      })();
    } catch (error) {
      throw new Error(`Migration "${migration.name}" failed: ${(error as Error).message}`, {
        cause: error,
      });
    }
  }

  return getSchemaVersion(db);
}
