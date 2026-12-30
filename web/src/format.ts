import type { GerminationBasis, StorageType, Unit } from "./api";

export const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** Longest each month can be. February allows the 29th. */
export const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** "04-15" becomes "April 15". Null, or anything unreadable, becomes "Not set". */
export function formatMonthDay(value: string | null): string {
  if (!value) return "Not set";
  const month = MONTHS[Number(value.slice(0, 2)) - 1];
  const day = Number(value.slice(3, 5));
  return month && day ? `${month} ${day}` : "Not set";
}

export const STORAGE_LABELS: Record<StorageType, string> = {
  room: "Room temperature",
  fridge: "Fridge",
  freezer: "Freezer",
};

/** A length of time stored in years, split into whole years and months. */
export function toYearsAndMonths(years: number): { years: number; months: number } {
  const total = Math.round(years * 12);
  return { years: Math.floor(total / 12), months: total % 12 };
}

/** "3 yr 2 mo", "2 yr" or "10 mo". */
export function formatYearsAndMonths(value: number): string {
  const { years, months } = toYearsAndMonths(value);
  const parts = [];
  if (years > 0) parts.push(`${years} yr`);
  if (months > 0 || years === 0) parts.push(`${months} mo`);
  return parts.join(" ");
}

export const POLLINATION_LABELS = {
  open_pollinated: "Open-pollinated",
  hybrid: "Hybrid",
} as const;

export const SOURCE_LABELS = { bought: "Bought", traded: "Traded", saved: "Saved" } as const;

const SHORT_MONTHS = MONTHS.map((month) => month.slice(0, 3));

/** "2024-11-02" becomes "2 Nov 2024". Null becomes a dash. */
export function formatDate(value: string | null): string {
  if (!value) return "—";
  const [year, month, day] = value.split("-").map(Number);
  return `${day} ${SHORT_MONTHS[(month ?? 1) - 1]} ${year}`;
}

export const REASON_LABELS = {
  initial: "Starting amount",
  sown: "Sown",
  given_away: "Given away",
  received: "Added",
  transfer: "Moved",
  discarded: "Discarded",
  correction: "Corrected to count",
  germination_test: "Germination test",
} as const;

/** A rate from 0 to 1 as a whole percentage: "80%". */
export function formatPercent(rate: number): string {
  return `${Math.round(rate * 100)}%`;
}

const oneDecimal = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/** A count of seeds: "1,250 seeds" or "1 seed". */
export function formatSeeds(count: number): string {
  return `${wholeNumber.format(count)} ${count === 1 ? "seed" : "seeds"}`;
}

/** Years of supply: "6.3 years" up to ten, whole years beyond. */
export function formatYears(years: number): string {
  if (years >= 10) return `${wholeNumber.format(years)} years`;
  const shown = oneDecimal.format(years);
  return `${shown} ${shown === "1.0" ? "year" : "years"}`;
}

/**
 * Today's germination rate, always with what it rests on: "82% tested" when
 * it starts from a test of the lot, "60% estimated" when it starts from the
 * crop's figure.
 */
export function formatGermination(rate: number | null, basis: GerminationBasis | null): string {
  if (rate === null || basis === null) return "Not known";
  return `${formatPercent(rate)} ${basis}`;
}

/** Today as YYYY-MM-DD, where the browser is. */
export function todayLocal(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const wholeNumber = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const grams = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

/**
 * A quantity in its lot's unit, with the seed count for gram lots when it is
 * known: "100.5 g (about 1,769 seeds)" or "45 seeds".
 */
export function formatQuantity(quantity: number, unit: Unit, seedCount: number | null): string {
  if (unit === "seeds")
    return `${wholeNumber.format(quantity)} ${quantity === 1 ? "seed" : "seeds"}`;
  const weight = `${grams.format(quantity)} g`;
  return seedCount === null ? weight : `${weight} (about ${wholeNumber.format(seedCount)} seeds)`;
}

/** A bare amount in a lot's unit: "12.5 g" or "3 seeds". */
export function formatAmount(quantity: number, unit: Unit): string {
  return formatQuantity(quantity, unit, null);
}

/** A change with its sign: "+5 g" or "−12.5 g". */
export function formatChange(change: number, unit: Unit): string {
  return `${change < 0 ? "−" : "+"}${formatAmount(Math.abs(change), unit)}`;
}
