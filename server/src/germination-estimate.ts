/**
 * Estimated germination. This is the one place the ageing model lives, so it
 * can be replaced without touching anything that shows or uses a rate.
 *
 * The model is a straight line: seed kept at room temperature loses half its
 * fresh germination by the end of its storage life. Cooler storage slows the
 * clock by the storage multiplier.
 */

export type StorageType = "room" | "fridge" | "freezer";

/** Whether a figure rests on a germination test or on the crop's default. */
export type GerminationBasis = "tested" | "estimated";

export interface StorageMultipliers {
  storageMultiplierRoom: number;
  storageMultiplierFridge: number;
  storageMultiplierFreezer: number;
}

export interface EstimateInput {
  /** The crop's germination rate for fresh seed, from 0 to 1. */
  freshRate: number | null;
  /** Years at room temperature until germination falls to half its fresh rate. */
  storageLifeYears: number | null;
  harvestYear: number;
  /** The lot's latest test, if it has one. */
  latestTest: { rate: number; testedOn: string } | null;
  /** For where the container is kept now. */
  storageMultiplier: number;
  /** The date the estimate is for, as YYYY-MM-DD. */
  on: string;
}

export interface Estimate {
  /** From 0 to 1. */
  rate: number;
  basis: GerminationBasis;
}

const round = (value: number) => Math.round(value * 10000) / 10000;

function parse(date: string): { year: number; month: number; day: number } {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  return { year, month, day };
}

const utc = (year: number, month: number, day: number) => Date.UTC(year, month - 1, day);

/**
 * Years from one date to another: whole anniversaries, plus the part of the
 * year since the last one. 1 July to 1 July two years on is exactly 2. A
 * date before the start counts as no time at all.
 */
export function yearsBetween(from: string, to: string): number {
  const start = parse(from);
  const end = utc(...(Object.values(parse(to)) as [number, number, number]));
  if (end <= utc(start.year, start.month, start.day)) return 0;
  let whole = parse(to).year - start.year;
  if (utc(start.year + whole, start.month, start.day) > end) whole -= 1;
  const last = utc(start.year + whole, start.month, start.day);
  const next = utc(start.year + whole + 1, start.month, start.day);
  return whole + (end - last) / (next - last);
}

export function multiplierFor(storageType: string, settings: StorageMultipliers): number {
  if (storageType === "fridge") return settings.storageMultiplierFridge;
  if (storageType === "freezer") return settings.storageMultiplierFreezer;
  return settings.storageMultiplierRoom;
}

/**
 * A container's estimated germination rate on a date.
 *
 * 1. Start point: the lot's latest test, with its rate and date. Untested, it
 *    is the crop's fresh rate on 1 July of the harvest year.
 * 2. Effective years: years since the start point, divided by the storage
 *    multiplier.
 * 3. Estimate: start rate − (fresh rate × 0.5 × effective years ÷ storage
 *    life), never below zero.
 *
 * Null when the lot is untested and its crop has no fresh rate. When the
 * crop's fresh rate or storage life is missing there is nothing to age the
 * seed with, so the start rate stands.
 */
export function estimateGermination(input: EstimateInput): Estimate | null {
  const { freshRate, storageLifeYears, latestTest } = input;
  const startRate = latestTest ? latestTest.rate : freshRate;
  if (startRate === null) return null;
  const basis: GerminationBasis = latestTest ? "tested" : "estimated";
  if (freshRate === null || storageLifeYears === null) return { rate: round(startRate), basis };

  const startDate = latestTest ? latestTest.testedOn : `${input.harvestYear}-07-01`;
  const effectiveYears = yearsBetween(startDate, input.on) / input.storageMultiplier;
  const lost = (freshRate * 0.5 * effectiveYears) / storageLifeYears;
  return { rate: round(Math.max(0, startRate - lost)), basis };
}

/**
 * A lot's rate: the average of its containers' rates, weighted by the
 * quantity in each. With no seed anywhere there is nothing to weight by, so
 * the containers count equally.
 */
export function weightedRate(parts: { rate: number | null; quantity: number }[]): number | null {
  const known = parts.filter(
    (part): part is { rate: number; quantity: number } => part.rate !== null,
  );
  if (known.length === 0) return null;
  const held = known.filter((part) => part.quantity > 0);
  const counted = held.length > 0 ? held : known.map((part) => ({ ...part, quantity: 1 }));
  const total = counted.reduce((sum, part) => sum + part.quantity, 0);
  return round(counted.reduce((sum, part) => sum + part.rate * part.quantity, 0) / total);
}
