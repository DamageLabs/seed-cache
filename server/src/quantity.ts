import type { Db } from "./db.js";

/**
 * Quantities are never stored. This is the one place they are worked out: the
 * sum of a container's ledger entries, less the seed its germination tests
 * used. Plantings will be deducted here too when they are built.
 */

/** Sums of decimal grams pick up binary noise; four places is finer than any scale. */
export const tidy = (value: number) => Math.round(value * 10000) / 10000;

/**
 * A number of seeds in a lot's unit. A test counts seeds, so on a gram lot it
 * is converted with seeds per gram; without that figure the weight is not known.
 */
export function seedsAsQuantity(
  seeds: number,
  unit: string,
  seedsPerGram: number | null,
): number | null {
  if (unit === "seeds") return seeds;
  if (seedsPerGram === null) return null;
  return tidy(seeds / seedsPerGram);
}

interface HoldingRow {
  container_id: string;
  unit: string;
  seeds_per_gram: number | null;
  ledger: number;
}

function readQuantities(db: Db, containerId?: string): Map<string, number> {
  const one = containerId === undefined ? [] : [containerId];
  const holdings = db
    .prepare(
      `SELECT container.id AS container_id, lot.unit,
              coalesce(lot.seeds_per_gram, crop.seeds_per_gram) AS seeds_per_gram,
              (SELECT coalesce(sum(entry.quantity_change), 0)
               FROM ledger_transaction entry
               WHERE entry.container_id = container.id AND entry.deleted_at IS NULL) AS ledger
       FROM container
       JOIN lot ON lot.id = container.lot_id
       JOIN variety ON variety.id = lot.variety_id
       JOIN crop ON crop.id = variety.crop_id
       ${one.length ? "WHERE container.id = ?" : ""}`,
    )
    .all(...one) as HoldingRow[];
  const tests = db
    .prepare(
      `SELECT container_id, seeds_tested FROM germination_test
       WHERE deleted_at IS NULL ${one.length ? "AND container_id = ?" : ""}`,
    )
    .all(...one) as { container_id: string; seeds_tested: number }[];

  // Each test is deducted on its own, so a history's running balance ends on this figure.
  const byContainer = new Map(holdings.map((row) => [row.container_id, row]));
  const used = new Map<string, number>();
  for (const test of tests) {
    const holding = byContainer.get(test.container_id);
    if (!holding) continue;
    const deduction = seedsAsQuantity(test.seeds_tested, holding.unit, holding.seeds_per_gram) ?? 0;
    used.set(test.container_id, (used.get(test.container_id) ?? 0) + deduction);
  }
  return new Map(
    holdings.map((row) => [row.container_id, tidy(row.ledger - (used.get(row.container_id) ?? 0))]),
  );
}

/** The quantity in every container, by container id, in its lot's unit. */
export function containerQuantities(db: Db): Map<string, number> {
  return readQuantities(db);
}

/** The quantity in one container, in its lot's unit. */
export function containerQuantity(db: Db, containerId: string): number {
  return readQuantities(db, containerId).get(containerId) ?? 0;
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
