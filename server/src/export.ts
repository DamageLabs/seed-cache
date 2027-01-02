/**
 * Export and restore. The JSON export holds every synced table in full,
 * deleted rows included, and is also the file the two sites will exchange to
 * sync. Rows are written exactly as the database holds them, under their
 * column names, so a later version of the app can still read an older file.
 */
import type { Statement } from "better-sqlite3";
import { csvCell } from "./csv.js";
import type { Db } from "./db.js";
import { HttpError } from "./http.js";
import { getLocalSiteId, setLocalSiteId } from "./local-state.js";
import { getSchemaVersion } from "./migrate.js";
import { type Row, type SqlValue, SYNCED_TABLES, type SyncedTable } from "./store.js";

export const EXPORT_FORMAT = "seed-cache-export";
export const EXPORT_FORMAT_VERSION = 1;

export interface ExportSite {
  id: string;
  code: string;
  name: string;
}

export interface ExportFile {
  format: typeof EXPORT_FORMAT;
  formatVersion: number;
  /** The highest migration applied to the database the file came from. */
  schemaVersion: number;
  exportedAt: string;
  /** The site whose install wrote the file. */
  sourceSite: ExportSite;
  tables: Record<SyncedTable, Row[]>;
}

export interface TableCount {
  table: SyncedTable;
  /** Rows that have not been removed. */
  rows: number;
  removed: number;
}

export interface RestoreSummary {
  site: ExportSite;
  schemaVersion: number;
  exportedAt: string | null;
  /** Rows loaded into each table, removed ones included. */
  rows: Record<SyncedTable, number>;
  totalRows: number;
}

export function isSyncedTable(name: string): name is SyncedTable {
  return (SYNCED_TABLES as readonly string[]).includes(name);
}

/** A table's columns, in the order the schema declares them. */
function columnsOf(db: Db, table: SyncedTable): string[] {
  const info = db.prepare(`SELECT name FROM pragma_table_info('${table}') ORDER BY cid`).all() as {
    name: string;
  }[];
  return info.map((column) => column.name);
}

function readTable(db: Db, table: SyncedTable, liveOnly: boolean): Row[] {
  const where = liveOnly ? "WHERE deleted_at IS NULL" : "";
  return db.prepare(`SELECT * FROM ${table} ${where} ORDER BY created_at, id`).all() as Row[];
}

/** Everything in the database that syncs, stamped with where it came from. */
export function buildExport(db: Db, siteId: string, now: Date = new Date()): ExportFile {
  // One read transaction, so the tables agree with each other even if a
  // write lands while the file is being built.
  return db.transaction((): ExportFile => {
    const site = db.prepare("SELECT id, code, name FROM site WHERE id = ?").get(siteId) as
      | ExportSite
      | undefined;
    if (!site) throw new Error(`No site with id "${siteId}"`);
    const tables = {} as Record<SyncedTable, Row[]>;
    for (const table of SYNCED_TABLES) tables[table] = readTable(db, table, false);
    return {
      format: EXPORT_FORMAT,
      formatVersion: EXPORT_FORMAT_VERSION,
      schemaVersion: getSchemaVersion(db),
      exportedAt: now.toISOString(),
      sourceSite: site,
      tables,
    };
  })();
}

/** How many rows each table holds. */
export function tableCounts(db: Db): TableCount[] {
  return SYNCED_TABLES.map((table) => {
    const row = db
      .prepare(
        `SELECT COUNT(*) FILTER (WHERE deleted_at IS NULL) AS rows,
                COUNT(*) FILTER (WHERE deleted_at IS NOT NULL) AS removed
         FROM ${table}`,
      )
      .get() as { rows: number; removed: number };
    return { table, rows: row.rows, removed: row.removed };
  });
}

/**
 * One table as CSV, for a spreadsheet: a header row, then every row that has
 * not been removed. It starts with a byte-order mark so that spreadsheets
 * read accented names correctly.
 */
export function tableCsv(db: Db, table: SyncedTable): string {
  const columns = columnsOf(db, table).filter((column) => column !== "deleted_at");
  const lines = [columns.join(",")];
  for (const row of readTable(db, table, true)) {
    lines.push(columns.map((column) => csvCell(String(row[column] ?? ""))).join(","));
  }
  return `\ufeff${lines.join("\r\n")}\r\n`;
}

/** An install nobody has set up: no site of its own, and no sites at all. */
export function isEmptyInstall(db: Db): boolean {
  if (getLocalSiteId(db)) return false;
  const sites = db.prepare("SELECT COUNT(*) AS count FROM site").get() as { count: number };
  return sites.count === 0;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function refuse(message: string): never {
  throw new HttpError(400, message, "file");
}

/**
 * Check a file's shape and return its rows by table. Only the shape is
 * checked here; the database's own rules check the values as rows go in.
 */
function readFile(
  db: Db,
  file: unknown,
): { file: Record<string, unknown>; tables: [SyncedTable, Row[]][] } {
  if (!isObject(file) || file.format !== EXPORT_FORMAT) {
    refuse("This is not a Seed Cache export file");
  }
  if (file.formatVersion !== EXPORT_FORMAT_VERSION) {
    refuse("This export file is in a format this copy of Seed Cache cannot read. Update the app.");
  }
  const current = getSchemaVersion(db);
  if (!Number.isInteger(file.schemaVersion) || (file.schemaVersion as number) < 1) {
    refuse("This export file does not say which version of the data it holds");
  }
  if ((file.schemaVersion as number) > current) {
    refuse(
      `This export was made by a newer copy of Seed Cache (data version ${file.schemaVersion}; this copy is on ${current}). Update the app, then restore.`,
    );
  }
  if (!isObject(file.tables)) refuse("This export file has no tables in it");

  const tables: [SyncedTable, Row[]][] = [];
  for (const name of Object.keys(file.tables)) {
    if (!isSyncedTable(name))
      refuse(`This export file has a table named "${name}", which Seed Cache does not have`);
  }
  for (const table of SYNCED_TABLES) {
    const rows = file.tables[table] ?? [];
    if (!Array.isArray(rows)) refuse(`The "${table}" table in this file is not a list of rows`);
    const known = new Set(columnsOf(db, table));
    rows.forEach((row: unknown, index: number) => {
      const where = `Row ${index + 1} of "${table}"`;
      if (!isObject(row)) refuse(`${where} is not a row`);
      if (typeof row.id !== "string" || row.id === "") refuse(`${where} has no id`);
      for (const [column, value] of Object.entries(row)) {
        if (!known.has(column))
          refuse(`${where} has a column named "${column}", which Seed Cache does not have`);
        if (value !== null && typeof value !== "string" && typeof value !== "number") {
          refuse(`${where} has a value in "${column}" that is not text or a number`);
        }
      }
    });
    tables.push([table, rows as Row[]]);
  }
  return { file, tables };
}

/**
 * Load an export into an install that has not been set up, and tie the
 * install to one of the file's sites: the one that wrote the file unless
 * another is named. Everything happens in one transaction, so a file with a
 * problem leaves the install empty.
 *
 * Rows that ship with the app (default settings and starter crops) are in
 * the file too, under the same ids, so they are overwritten in place.
 */
export function restoreExport(db: Db, input: unknown, siteId?: string): RestoreSummary {
  if (!isEmptyInstall(db)) {
    throw new HttpError(
      409,
      "This install already has data. An export can only be restored into a new install.",
    );
  }
  const { file, tables } = readFile(db, input);

  const source = isObject(file.sourceSite) ? file.sourceSite.id : undefined;
  const chosenId = siteId ?? source;
  const siteRows = tables.find(([table]) => table === "site")?.[1] ?? [];
  const site = siteRows.find((row) => row.id === chosenId && (row.deleted_at ?? null) === null);
  if (typeof chosenId !== "string" || !site) {
    throw new HttpError(
      400,
      siteId
        ? "That site is not in this export file"
        : "This export file does not say which site it came from",
      siteId ? "siteId" : "file",
    );
  }

  const counts = {} as Record<SyncedTable, number>;
  db.transaction(() => {
    // Rows point at each other across tables, and a site can point at
    // itself, so the links are checked once everything is in.
    db.pragma("defer_foreign_keys = ON");
    for (const [table, rows] of tables) {
      counts[table] = rows.length;
      const statements = new Map<string, Statement<SqlValue[]>>();
      rows.forEach((row, index) => {
        const columns = Object.keys(row);
        const key = columns.join(",");
        let statement = statements.get(key);
        if (!statement) {
          const updates = columns.filter((column) => column !== "id");
          // The ledger cannot be changed, and an empty install has no ledger
          // rows to change, so a repeated id there is a fault in the file.
          const onConflict =
            table === "ledger_transaction" || updates.length === 0
              ? ""
              : `ON CONFLICT (id) DO UPDATE SET ${updates.map((column) => `${column} = excluded.${column}`).join(", ")}`;
          statement = db.prepare<SqlValue[]>(
            `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")}) ${onConflict}`,
          );
          statements.set(key, statement);
        }
        try {
          statement.run(...columns.map((column) => row[column] ?? null));
        } catch (error) {
          refuse(`Row ${index + 1} of "${table}" could not be loaded: ${(error as Error).message}`);
        }
      });
    }
    const broken = db.prepare("PRAGMA foreign_key_check").all() as { table: string }[];
    if (broken[0]) {
      refuse(`A row in "${broken[0].table}" points at a record that is not in the file`);
    }
    setLocalSiteId(db, chosenId);
  })();

  return {
    site: { id: chosenId, code: String(site.code), name: String(site.name) },
    schemaVersion: file.schemaVersion as number,
    exportedAt: typeof file.exportedAt === "string" ? file.exportedAt : null,
    rows: counts,
    totalRows: Object.values(counts).reduce((sum, count) => sum + count, 0),
  };
}
