import { z } from "zod";
import type { Db } from "./db.js";
import { HttpError } from "./http.js";
import { updateRow, type WriteContext } from "./store.js";

function wholeNumber(label: string, min: number, max: number) {
  const message = `${label} must be a whole number from ${min} to ${max}`;
  return z.number({ error: message }).int(message).min(min, message).max(max, message);
}

function rate(label: string) {
  const message = `${label} must be more than 0% and no more than 100%`;
  return z.number({ error: message }).gt(0, message).max(1, message);
}

function multiplier(label: string) {
  const message = `${label} must be a number from 0.1 to 100`;
  return z.number({ error: message }).min(0.1, message).max(100, message);
}

/**
 * Every setting the app knows: its key in the database, the rule for its
 * value, and the value used if its row is somehow missing. The defaults
 * match migration 0002 and the PRD.
 */
const DEFINITIONS = {
  peopleCount: {
    key: "people_count",
    schema: wholeNumber("Number of people", 1, 1000),
    fallback: 1,
  },
  plantFirstBelowRate: {
    key: "plant_first_below_rate",
    schema: rate("The plant-first threshold"),
    fallback: 0.7,
  },
  replaceBelowRate: {
    key: "replace_below_rate",
    schema: rate("The replace threshold"),
    fallback: 0.5,
  },
  retestAfterMonths: {
    key: "retest_after_months",
    schema: wholeNumber("Months between tests", 1, 240),
    fallback: 24,
  },
  storageMultiplierRoom: {
    key: "storage_multiplier_room",
    schema: multiplier("The room multiplier"),
    fallback: 1,
  },
  storageMultiplierFridge: {
    key: "storage_multiplier_fridge",
    schema: multiplier("The fridge multiplier"),
    fallback: 2,
  },
  storageMultiplierFreezer: {
    key: "storage_multiplier_freezer",
    schema: multiplier("The freezer multiplier"),
    fallback: 4,
  },
} as const;

export type SettingName = keyof typeof DEFINITIONS;
export type Settings = Record<SettingName, number>;

const NAMES = Object.keys(DEFINITIONS) as SettingName[];

/** Accepts any subset of the settings, and nothing else. */
export const settingsPatchSchema = z
  .object(
    Object.fromEntries(NAMES.map((name) => [name, DEFINITIONS[name].schema.optional()])) as {
      [K in SettingName]: z.ZodOptional<(typeof DEFINITIONS)[K]["schema"]>;
    },
  )
  .strict();

export type SettingsPatch = z.infer<typeof settingsPatchSchema>;

/** The current value of every setting. */
export function getSettings(db: Db): Settings {
  const rows = db.prepare("SELECT key, value FROM setting WHERE deleted_at IS NULL").all() as {
    key: string;
    value: string;
  }[];
  const stored = new Map(rows.map((row) => [row.key, row.value]));

  const settings = {} as Settings;
  for (const name of NAMES) {
    const { key, schema, fallback } = DEFINITIONS[name];
    const raw = stored.get(key);
    let value: unknown;
    try {
      value = raw === undefined ? undefined : JSON.parse(raw);
    } catch {
      value = undefined;
    }
    const parsed = schema.safeParse(value);
    settings[name] = parsed.success ? parsed.data : fallback;
  }
  return settings;
}

/** Change some settings and return all of them. */
export function updateSettings(db: Db, patch: SettingsPatch, context: WriteContext): Settings {
  const next = { ...getSettings(db), ...patch };
  if (next.replaceBelowRate > next.plantFirstBelowRate) {
    throw new HttpError(
      400,
      "The replace threshold cannot be higher than the plant-first threshold",
      "replaceBelowRate",
    );
  }

  const findId = db.prepare("SELECT id FROM setting WHERE key = ? AND deleted_at IS NULL");
  db.transaction(() => {
    for (const name of NAMES) {
      const value = patch[name];
      if (value === undefined) continue;
      const row = findId.get(DEFINITIONS[name].key) as { id: string } | undefined;
      if (!row) {
        throw new HttpError(
          500,
          `The "${DEFINITIONS[name].key}" setting is missing from the database`,
        );
      }
      updateRow(db, "setting", row.id, { value: JSON.stringify(value) }, context);
    }
  })();

  return getSettings(db);
}
