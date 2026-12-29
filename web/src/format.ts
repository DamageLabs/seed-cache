import type { StorageType } from "./api";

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
