import { randomUUID } from "node:crypto";
import type { Db } from "./db.js";

/**
 * The tables that sync between sites. Every one has the common columns
 * (id, created_at, updated_at, deleted_at, updated_site_id).
 */
export const SYNCED_TABLES = [
  "site",
  "location",
  "bed",
  "setting",
  "crop",
  "variety",
  "lot",
  "lot_parent",
  "container",
  "ledger_transaction",
  "germination_test",
  "planting",
] as const;

export type SyncedTable = (typeof SYNCED_TABLES)[number];

/** Tables that belong to this install only and are never exported or synced. */
export const LOCAL_TABLES = ["schema_migrations", "local_state"] as const;

export const COMMON_COLUMNS = [
  "id",
  "created_at",
  "updated_at",
  "deleted_at",
  "updated_site_id",
] as const;

export type SqlValue = string | number | null;
export type Row = Record<string, SqlValue>;

/** Who is writing, and when. Every write is stamped from this. */
export interface WriteContext {
  /** The site this install belongs to, or null before first-run setup. */
  siteId: string | null;
  /** Clock override for tests. */
  now?: () => Date;
}

function assertSyncedTable(table: string): asserts table is SyncedTable {
  if (!(SYNCED_TABLES as readonly string[]).includes(table)) {
    throw new Error(`"${table}" is not a synced table`);
  }
}

const columnCache = new WeakMap<Db, Map<string, Set<string>>>();

function columnsOf(db: Db, table: SyncedTable): Set<string> {
  let perDb = columnCache.get(db);
  if (!perDb) {
    perDb = new Map();
    columnCache.set(db, perDb);
  }
  let columns = perDb.get(table);
  if (!columns) {
    const info = db.prepare(`SELECT name FROM pragma_table_info('${table}')`).all() as {
      name: string;
    }[];
    columns = new Set(info.map((column) => column.name));
    perDb.set(table, columns);
  }
  return columns;
}

/** Callers set their own columns only; the common ones are stamped here. */
function assertWritableColumns(db: Db, table: SyncedTable, values: Row): string[] {
  const known = columnsOf(db, table);
  const names = Object.keys(values);
  for (const name of names) {
    if (!known.has(name)) {
      throw new Error(`"${table}" has no column "${name}"`);
    }
    if ((COMMON_COLUMNS as readonly string[]).includes(name)) {
      throw new Error(`"${name}" is set automatically and cannot be written directly`);
    }
  }
  return names;
}

let lastStamp = 0;

/**
 * The time of a write. The real clock never gives two writes the same
 * millisecond: a later write always has a later time, so records made back
 * to back can still be put in the order they were made.
 */
function timestamp(context: WriteContext): string {
  if (context.now) return context.now().toISOString();
  lastStamp = Math.max(Date.now(), lastStamp + 1);
  return new Date(lastStamp).toISOString();
}

/** Insert a row, giving it an id and stamping the common columns. Returns the new id. */
export function insertRow(db: Db, table: SyncedTable, values: Row, context: WriteContext): string {
  assertSyncedTable(table);
  const names = assertWritableColumns(db, table, values);
  const id = randomUUID();
  const now = timestamp(context);
  const columns = ["id", "created_at", "updated_at", "updated_site_id", ...names];
  const placeholders = columns.map(() => "?").join(", ");
  db.prepare(`INSERT INTO ${table} (${columns.join(", ")}) VALUES (${placeholders})`).run(
    id,
    now,
    now,
    context.siteId,
    ...names.map((name) => values[name] ?? null),
  );
  return id;
}

/**
 * Change a live row and stamp it. Returns false when there is no live row
 * with that id.
 */
export function updateRow(
  db: Db,
  table: SyncedTable,
  id: string,
  changes: Row,
  context: WriteContext,
): boolean {
  assertSyncedTable(table);
  const names = assertWritableColumns(db, table, changes);
  if (names.length === 0) return getLive(db, table, id) !== undefined;
  const assignments = [...names, "updated_at", "updated_site_id"]
    .map((name) => `${name} = ?`)
    .join(", ");
  const result = db
    .prepare(`UPDATE ${table} SET ${assignments} WHERE id = ? AND deleted_at IS NULL`)
    .run(...names.map((name) => changes[name] ?? null), timestamp(context), context.siteId, id);
  return result.changes > 0;
}

/**
 * Mark a row as deleted. The row stays in the table so the deletion can
 * sync. Returns false when there is no live row with that id.
 */
export function softDelete(db: Db, table: SyncedTable, id: string, context: WriteContext): boolean {
  assertSyncedTable(table);
  const now = timestamp(context);
  const result = db
    .prepare(
      `UPDATE ${table} SET deleted_at = ?, updated_at = ?, updated_site_id = ? WHERE id = ? AND deleted_at IS NULL`,
    )
    .run(now, now, context.siteId, id);
  return result.changes > 0;
}

/** One row that has not been deleted, or undefined. */
export function getLive<T = Row>(db: Db, table: SyncedTable, id: string): T | undefined {
  assertSyncedTable(table);
  return db.prepare(`SELECT * FROM ${table} WHERE id = ? AND deleted_at IS NULL`).get(id) as
    | T
    | undefined;
}

/** Every row that has not been deleted, oldest first. */
export function listLive<T = Row>(db: Db, table: SyncedTable): T[] {
  assertSyncedTable(table);
  return db
    .prepare(`SELECT * FROM ${table} WHERE deleted_at IS NULL ORDER BY created_at, id`)
    .all() as T[];
}

/** Every row, deleted or not. For export and sync only. */
export function listAll<T = Row>(db: Db, table: SyncedTable): T[] {
  assertSyncedTable(table);
  return db.prepare(`SELECT * FROM ${table} ORDER BY created_at, id`).all() as T[];
}
