import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "./db.js";
import { createTestDb, type TestDb } from "./test-helpers.js";

interface Crop {
  id: string;
  name: string;
  plants_per_person: number | null;
  seeds_per_plant: number | null;
  seeds_per_gram: number | null;
  fresh_germination_rate: number | null;
  storage_life_years: number | null;
  default_species: string | null;
  isolation_distance_ft: number | null;
  min_plants_for_seed: number | null;
  sowing_method: string | null;
  spring_offset_weeks: number | null;
  weeks_indoors: number;
  fall_suitable: number;
  updated_site_id: string | null;
  deleted_at: string | null;
}

let test: TestDb;
let db: Db;
let crops: Crop[];

beforeEach(() => {
  test = createTestDb();
  db = test.db;
  crops = db.prepare("SELECT * FROM crop ORDER BY name").all() as Crop[];
});

afterEach(() => test.cleanup());

const crop = (name: string) => {
  const found = crops.find((candidate) => candidate.name === name);
  if (!found) throw new Error(`No starter crop named ${name}`);
  return found;
};

describe("starter crops", () => {
  it("ships 50 crops with distinct names", () => {
    expect(crops).toHaveLength(50);
    expect(new Set(crops.map((c) => c.name.toLowerCase())).size).toBe(50);
  });

  it("gives every install the same ids, owned by no site", () => {
    expect(crop("Okra").id).toBe(
      (createTestDbOnce().prepare("SELECT id FROM crop WHERE name = 'Okra'").get() as Crop).id,
    );
    for (const c of crops) {
      expect(c.id).toMatch(/^[0-9a-f-]{36}$/);
      expect(c.updated_site_id).toBeNull();
      expect(c.deleted_at).toBeNull();
    }
  });

  it("fills in the figures the calculations need", () => {
    for (const c of crops) {
      expect(c.seeds_per_plant, c.name).toBeGreaterThan(0);
      expect(c.seeds_per_gram, c.name).toBeGreaterThan(0);
      expect(c.fresh_germination_rate, c.name).toBeGreaterThanOrEqual(0.5);
      expect(c.fresh_germination_rate, c.name).toBeLessThanOrEqual(1);
      expect(c.storage_life_years, c.name).toBeGreaterThanOrEqual(1);
      expect(Number.isInteger(c.storage_life_years), c.name).toBe(true);
      // No seed-saving chart covers scallions.
      if (c.name !== "Scallion (bunching onion)") {
        expect(c.isolation_distance_ft, c.name).toBeGreaterThan(0);
        expect(c.min_plants_for_seed, c.name).toBeGreaterThanOrEqual(1);
      }
      expect(["direct", "transplant"], c.name).toContain(c.sowing_method);
      expect(c.spring_offset_weeks, c.name).not.toBeNull();
    }
  });

  it("starts transplants indoors and direct-sown crops outside", () => {
    for (const c of crops) {
      if (c.sowing_method === "direct") expect(c.weeks_indoors, c.name).toBe(0);
      else expect(c.weeks_indoors, c.name).toBeGreaterThan(0);
    }
  });

  it("leaves a planting target blank only where none is published", () => {
    const blank = crops.filter((c) => c.plants_per_person === null).map((c) => c.name);
    expect(blank).toEqual(["Arugula", "Cilantro", "Fava bean", "Gourd", "Sunflower", "Tomatillo"]);
  });

  it("gives a default species to every crop that has a single one", () => {
    const none = crops.filter((c) => c.default_species === null).map((c) => c.name);
    expect(none).toEqual(["Pepper (hot)", "Pumpkin", "Squash (winter)"]);
    expect(crop("Okra").default_species).toBe("Abelmoschus esculentus");
    expect(crop("Squash (summer)").default_species).toBe("Cucurbita pepo");
    expect(crop("Lettuce (leaf)").default_species).toBe("Lactuca sativa");
  });

  it("matches the documented figures for a sample crop", () => {
    expect(crop("Okra")).toMatchObject({
      plants_per_person: 7.5,
      seeds_per_plant: 2,
      seeds_per_gram: 17.6,
      fresh_germination_rate: 0.5,
      storage_life_years: 2,
      isolation_distance_ft: 500,
      min_plants_for_seed: 5,
      sowing_method: "direct",
      spring_offset_weeks: 3,
      weeks_indoors: 0,
      fall_suitable: 0,
    });
  });
});

/** A second, separate install, to compare ids against. */
function createTestDbOnce(): Db {
  const other = createTestDb();
  const copy = other.db;
  afterEachCleanup.push(other.cleanup);
  return copy;
}
const afterEachCleanup: Array<() => void> = [];
afterEach(() => {
  for (const cleanup of afterEachCleanup.splice(0)) cleanup();
});
