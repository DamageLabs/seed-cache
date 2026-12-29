import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { migrate } from "./migrate.js";

export type Db = Database.Database;

export const DB_FILE_NAME = "seedcache.db";

export interface OpenOptions {
  /** Folder of migration files. Defaults to the app's own. */
  migrationsDir?: string;
}

/** Open the database in `dataDir`, creating it if needed, and bring its schema up to date. */
export function openDatabase(dataDir: string, options: OpenOptions = {}): Db {
  fs.mkdirSync(dataDir, { recursive: true });
  const db = new Database(path.join(dataDir, DB_FILE_NAME));
  try {
    db.pragma("journal_mode = WAL");
    db.pragma("foreign_keys = ON");
    migrate(db, options.migrationsDir);
  } catch (error) {
    db.close();
    throw error;
  }
  return db;
}
