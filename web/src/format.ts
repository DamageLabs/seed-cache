import type { StorageType, Unit } from "./api";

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
