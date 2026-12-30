/**
 * Rotation: which lots to plant first, which to test, and which to replace.
 *
 * | List        | A lot appears when                                              |
 * |-------------|-----------------------------------------------------------------|
 * | Plant first | Its variety has a newer lot with seed, or its rate is below the |
 * |             | plant-first threshold                                           |
 * | Test        | It is over a year old with no test inside the retest window     |
 * | Replace     | Its rate today, or its latest test, is below the replace        |
 * |             | threshold                                                       |
 *
 * A lot with no seed is left out of all three.
 */
import { yearsBetween } from "./germination-estimate.js";

export interface RotationLot {
  id: string;
  code: string;
  varietyId: string;
  varietyName: string;
  cropName: string;
  harvestYear: number;
  unit: string;
  quantity: number;
  seedCount: number | null;
  /** Estimated for today. Null when not known. */
  germinationRate: number | null;
  germinationBasis: "tested" | "estimated" | null;
  lastTestedOn: string | null;
  lastTestRate: number | null;
  containers: { quantity: number; siteName: string }[];
}

export interface RotationThresholds {
  plantFirstBelowRate: number;
  replaceBelowRate: number;
  retestAfterMonths: number;
}

export type PlantFirstReason = "oldest" | "low_germination";
export type TestReason = "never_tested" | "test_out_of_date";

export interface RotationEntry {
  lotId: string;
  code: string;
  varietyId: string;
  varietyName: string;
  cropName: string;
  harvestYear: number;
  unit: string;
  quantity: number;
  seedCount: number | null;
  germinationRate: number | null;
  germinationBasis: "tested" | "estimated" | null;
  lastTestedOn: string | null;
  lastTestRate: number | null;
  /** The sites holding seed of this lot. */
  sites: string[];
}

export interface RotationLists {
  plantFirst: (RotationEntry & { reasons: PlantFirstReason[] })[];
  test: (RotationEntry & { reason: TestReason })[];
  replace: RotationEntry[];
}

/** A lot's age is counted from the middle of its harvest year, as the estimate does. */
const harvestDate = (year: number) => `${year}-07-01`;

const pad = (value: number) => String(value).padStart(2, "0");

/** The date a number of months before another, keeping the day where the month allows. */
export function monthsBefore(date: string, months: number): string {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  const index = year * 12 + (month - 1) - months;
  const toYear = Math.floor(index / 12);
  const toMonth = index - toYear * 12;
  const lastDay = new Date(Date.UTC(toYear, toMonth + 1, 0)).getUTCDate();
  return `${toYear}-${pad(toMonth + 1)}-${pad(Math.min(day, lastDay))}`;
}

function entry(lot: RotationLot): RotationEntry {
  return {
    lotId: lot.id,
    code: lot.code,
    varietyId: lot.varietyId,
    varietyName: lot.varietyName,
    cropName: lot.cropName,
    harvestYear: lot.harvestYear,
    unit: lot.unit,
    quantity: lot.quantity,
    seedCount: lot.seedCount,
    germinationRate: lot.germinationRate,
    germinationBasis: lot.germinationBasis,
    lastTestedOn: lot.lastTestedOn,
    lastTestRate: lot.lastTestRate,
    sites: [
      ...new Set(
        lot.containers
          .filter((container) => container.quantity > 0)
          .map((container) => container.siteName),
      ),
    ].sort((a, b) => a.localeCompare(b)),
  };
}

const byName = (a: RotationEntry, b: RotationEntry) =>
  a.cropName.localeCompare(b.cropName) ||
  a.varietyName.localeCompare(b.varietyName) ||
  a.harvestYear - b.harvestYear ||
  a.code.localeCompare(b.code);

/** A rate that is not known sorts after every rate that is. */
const rateOf = (item: RotationEntry) => item.germinationRate ?? 2;

export function rotationLists(
  lots: RotationLot[],
  thresholds: RotationThresholds,
  on: string,
): RotationLists {
  const held = lots.filter((lot) => lot.quantity > 0);

  // The newest harvest year with seed, for each variety.
  const newest = new Map<string, number>();
  for (const lot of held) {
    newest.set(
      lot.varietyId,
      Math.max(newest.get(lot.varietyId) ?? lot.harvestYear, lot.harvestYear),
    );
  }
  const oldest = new Map<string, number>();
  for (const lot of held) {
    oldest.set(
      lot.varietyId,
      Math.min(oldest.get(lot.varietyId) ?? lot.harvestYear, lot.harvestYear),
    );
  }

  const lists: RotationLists = { plantFirst: [], test: [], replace: [] };
  const retestCutoff = monthsBefore(on, thresholds.retestAfterMonths);

  for (const lot of held) {
    const reasons: PlantFirstReason[] = [];
    // Oldest only means something when the variety also has a newer lot.
    if (
      lot.harvestYear === oldest.get(lot.varietyId) &&
      lot.harvestYear < (newest.get(lot.varietyId) ?? lot.harvestYear)
    ) {
      reasons.push("oldest");
    }
    if (lot.germinationRate !== null && lot.germinationRate < thresholds.plantFirstBelowRate) {
      reasons.push("low_germination");
    }
    if (reasons.length > 0) lists.plantFirst.push({ ...entry(lot), reasons });

    if (yearsBetween(harvestDate(lot.harvestYear), on) > 1) {
      if (lot.lastTestedOn === null) lists.test.push({ ...entry(lot), reason: "never_tested" });
      else if (lot.lastTestedOn < retestCutoff) {
        lists.test.push({ ...entry(lot), reason: "test_out_of_date" });
      }
    }

    if (
      (lot.germinationRate !== null && lot.germinationRate < thresholds.replaceBelowRate) ||
      (lot.lastTestRate !== null && lot.lastTestRate < thresholds.replaceBelowRate)
    ) {
      lists.replace.push(entry(lot));
    }
  }

  // Lowest rate first for planting and replacing; longest untested first for testing.
  lists.plantFirst.sort((a, b) => rateOf(a) - rateOf(b) || byName(a, b));
  lists.replace.sort((a, b) => rateOf(a) - rateOf(b) || byName(a, b));
  lists.test.sort(
    (a, b) =>
      (a.lastTestedOn ?? "").localeCompare(b.lastTestedOn ?? "") ||
      a.harvestYear - b.harvestYear ||
      byName(a, b),
  );
  return lists;
}
