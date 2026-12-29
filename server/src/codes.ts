import type { Db } from "./db.js";

/**
 * Readable codes for lots and containers. The site letter keeps codes unique
 * when both houses create records while apart. Numbers are never reused, so
 * removed lots and containers are counted too.
 */

/** Such as `A24-007`: site letter, two-digit harvest year, and a running number. */
export function nextLotCode(db: Db, siteCode: string, harvestYear: number): string {
  const prefix = `${siteCode}${String(harvestYear % 100).padStart(2, "0")}-`;
  const codes = db
    .prepare("SELECT code FROM lot WHERE substr(code, 1, ?) = ?")
    .all(prefix.length, prefix) as { code: string }[];
  const highest = Math.max(0, ...codes.map(({ code }) => Number(code.slice(prefix.length)) || 0));
  return `${prefix}${String(highest + 1).padStart(3, "0")}`;
}

/** Such as `A24-007-B2`: the lot code, the creating site, and a running number. */
export function nextContainerCode(
  db: Db,
  lotId: string,
  lotCode: string,
  siteCode: string,
): string {
  const prefix = `${lotCode}-${siteCode}`;
  const codes = db.prepare("SELECT code FROM container WHERE lot_id = ?").all(lotId) as {
    code: string;
  }[];
  const numbers = codes
    .filter(({ code }) => code.startsWith(prefix))
    .map(({ code }) => Number(code.slice(prefix.length)) || 0);
  return `${prefix}${Math.max(0, ...numbers) + 1}`;
}
