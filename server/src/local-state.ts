import type { Db } from "./db.js";

const SITE_KEY = "site_id";

/**
 * The site this install belongs to, or null before first-run setup. Kept in
 * a table that is never exported or synced, so each install keeps its own.
 */
export function getLocalSiteId(db: Db): string | null {
  const row = db.prepare("SELECT value FROM local_state WHERE key = ?").get(SITE_KEY) as
    | { value: string }
    | undefined;
  return row?.value ?? null;
}

export function setLocalSiteId(db: Db, siteId: string): void {
  const site = db.prepare("SELECT 1 FROM site WHERE id = ? AND deleted_at IS NULL").get(siteId);
  if (!site) {
    throw new Error(`No site with id "${siteId}"`);
  }
  db.prepare(
    "INSERT INTO local_state (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
  ).run(SITE_KEY, siteId);
}
