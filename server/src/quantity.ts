import type { Db } from "./db.js";

/**
 * Quantities are never stored. This is the one place they are worked out, so
 * the seed used by plantings and germination tests can be deducted here when
 * those are built.
 */

/** Sums of decimal grams pick up binary noise; four places is finer than any scale. */
export const tidy = (value: number) => Math.round(value * 10000) / 10000;

/** The quantity in every container that has ledger entries, by container id. */
export function containerQuantities(db: Db): Map<string, number> {
  const rows = db
    .prepare(
      `SELECT container_id, sum(quantity_change) AS quantity
       FROM ledger_transaction
       WHERE deleted_at IS NULL
       GROUP BY container_id`,
    )
    .all() as { container_id: string; quantity: number }[];
  return new Map(rows.map((row) => [row.container_id, tidy(row.quantity)]));
}

/** The quantity in one container, in its lot's unit. */
export function containerQuantity(db: Db, containerId: string): number {
  const row = db
    .prepare(
      `SELECT coalesce(sum(quantity_change), 0) AS quantity
       FROM ledger_transaction
       WHERE container_id = ? AND deleted_at IS NULL`,
    )
    .get(containerId) as { quantity: number };
  return tidy(row.quantity);
}

export function sumQuantities(quantities: number[]): number {
  return tidy(quantities.reduce((total, quantity) => total + quantity, 0));
}

/**
 * A quantity as a number of seeds. Gram lots need seeds per gram, from the
 * lot or else its crop; without either the count is not known.
 */
export function seedCount(
  quantity: number,
  unit: string,
  seedsPerGram: number | null,
): number | null {
  if (unit === "seeds") return quantity;
  if (seedsPerGram === null) return null;
  return Math.round(quantity * seedsPerGram);
}
