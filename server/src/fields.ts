import { z } from "zod";

/** A required name: trimmed, not empty, and of a sensible length. */
export function nameField(label: string) {
  const required = `${label} is required`;
  return z
    .string({ error: required })
    .trim()
    .min(1, required)
    .max(100, `${label} must be 100 characters or fewer`);
}

/** Optional short text: trimmed, with an empty value stored as not known. */
export function optionalText(label: string) {
  return z
    .string({ error: `${label} must be text` })
    .trim()
    .max(100, `${label} must be 100 characters or fewer`)
    .transform((value) => (value === "" ? null : value))
    .nullable();
}

const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function isRealMonthDay(value: string): boolean {
  const month = Number(value.slice(0, 2));
  const day = Number(value.slice(3, 5));
  const days = DAYS_IN_MONTH[month - 1];
  return days !== undefined && day >= 1 && day <= days;
}

/** A day of the year as MM-DD, or null when not known. */
export function monthDayField(label: string) {
  const message = `${label} must be a date written as MM-DD`;
  return z
    .string({ error: message })
    .regex(/^\d\d-\d\d$/, message)
    .refine(isRealMonthDay, `${label} is not a real date`)
    .nullable();
}

export function isRealDate(value: string): boolean {
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** A calendar date as YYYY-MM-DD, or null when not known. */
export function dateField(label: string) {
  const message = `${label} must be a date written as YYYY-MM-DD`;
  return z
    .string({ error: message })
    .regex(/^\d{4}-\d\d-\d\d$/, message)
    .refine(isRealDate, `${label} is not a real date`)
    .nullable();
}

/** Today's date where the server runs, as YYYY-MM-DD. */
export function today(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
