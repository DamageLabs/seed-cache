import { describe, expect, it } from "vitest";
import { monthsBefore, type RotationLot, rotationLists } from "./rotation.js";

const THRESHOLDS = { plantFirstBelowRate: 0.7, replaceBelowRate: 0.5, retestAfterMonths: 24 };
const ON = "2026-08-01";

let next = 0;
function lot(fields: Partial<RotationLot> = {}): RotationLot {
  next += 1;
  const quantity = fields.quantity ?? 50;
  return {
    id: `lot-${next}`,
    code: `A26-${String(next).padStart(3, "0")}`,
    varietyId: `variety-${next}`,
    varietyName: "Clemson Spineless",
    cropName: "Okra",
    harvestYear: 2026,
    unit: "seeds",
    quantity,
    seedCount: quantity,
    germinationRate: 0.9,
    germinationBasis: "estimated",
    lastTestedOn: null,
    lastTestRate: null,
    containers: [{ quantity, siteName: "Home" }],
    ...fields,
  };
}

const lists = (lots: RotationLot[], thresholds = THRESHOLDS) => rotationLists(lots, thresholds, ON);
const ids = (entries: { lotId: string }[]) => entries.map((item) => item.lotId);

describe("monthsBefore", () => {
  it("steps back whole months, across years", () => {
    expect(monthsBefore("2026-08-01", 24)).toBe("2024-08-01");
    expect(monthsBefore("2026-02-15", 3)).toBe("2025-11-15");
  });

  it("keeps to the end of a shorter month", () => {
    expect(monthsBefore("2026-03-31", 1)).toBe("2026-02-28");
    expect(monthsBefore("2024-03-31", 1)).toBe("2024-02-29");
  });
});

describe("plant first", () => {
  it("lists the oldest lot of a variety that has a newer one with seed", () => {
    const old = lot({ varietyId: "v", harvestYear: 2024 });
    const middle = lot({ varietyId: "v", harvestYear: 2025 });
    const fresh = lot({ varietyId: "v", harvestYear: 2026 });
    const result = lists([fresh, middle, old]).plantFirst;
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ lotId: old.id, reasons: ["oldest"] });
  });

  it("omits a variety's only lot, and lots that share one harvest year", () => {
    const only = lot();
    const twins = [
      lot({ varietyId: "v", harvestYear: 2025 }),
      lot({ varietyId: "v", harvestYear: 2025 }),
    ];
    expect(lists([only, ...twins]).plantFirst).toEqual([]);
  });

  it("does not count an emptied newer lot", () => {
    const old = lot({ varietyId: "v", harvestYear: 2024 });
    const emptied = lot({ varietyId: "v", harvestYear: 2026, quantity: 0 });
    expect(lists([old, emptied]).plantFirst).toEqual([]);
  });

  it("lists a lot below the threshold and omits one at it", () => {
    const low = lot({ germinationRate: 0.69 });
    const at = lot({ germinationRate: 0.7 });
    const result = lists([low, at]).plantFirst;
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ lotId: low.id, reasons: ["low_germination"] });
  });

  it("gives both reasons, and puts the lowest rate first", () => {
    const old = lot({ varietyId: "v", harvestYear: 2023, germinationRate: 0.4 });
    const fresh = lot({ varietyId: "v", harvestYear: 2026 });
    const low = lot({ germinationRate: 0.2 });
    const result = lists([old, fresh, low]).plantFirst;
    expect(ids(result)).toEqual([low.id, old.id]);
    expect(result[1]?.reasons).toEqual(["oldest", "low_germination"]);
  });

  it("follows the threshold", () => {
    const mid = lot({ germinationRate: 0.75 });
    expect(lists([mid]).plantFirst).toEqual([]);
    expect(ids(lists([mid], { ...THRESHOLDS, plantFirstBelowRate: 0.8 }).plantFirst)).toEqual([
      mid.id,
    ]);
  });

  it("leaves out a lot whose rate is not known", () => {
    expect(lists([lot({ germinationRate: null, germinationBasis: null })]).plantFirst).toEqual([]);
  });
});

describe("test", () => {
  it("lists a lot over a year old that has never been tested", () => {
    // Age counts from 1 July of the harvest year: 2025 is 13 months old on 1 August 2026.
    const old = lot({ harvestYear: 2025 });
    const result = lists([old]).test;
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ lotId: old.id, reason: "never_tested" });
  });

  it("omits a lot a year old or less", () => {
    expect(lists([lot({ harvestYear: 2026 })]).test).toEqual([]);
    expect(rotationLists([lot({ harvestYear: 2025 })], THRESHOLDS, "2026-07-01").test).toEqual([]);
  });

  it("lists a lot whose last test is older than the window, and omits one inside it", () => {
    const stale = lot({ harvestYear: 2022, lastTestedOn: "2024-07-31", lastTestRate: 0.9 });
    const recent = lot({ harvestYear: 2022, lastTestedOn: "2024-08-01", lastTestRate: 0.9 });
    const result = lists([stale, recent]).test;
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ lotId: stale.id, reason: "test_out_of_date" });
  });

  it("follows the window", () => {
    const tested = lot({ harvestYear: 2022, lastTestedOn: "2025-06-01", lastTestRate: 0.9 });
    expect(lists([tested]).test).toEqual([]);
    expect(ids(lists([tested], { ...THRESHOLDS, retestAfterMonths: 12 }).test)).toEqual([
      tested.id,
    ]);
  });

  it("puts never-tested lots first, then the longest since a test", () => {
    const a = lot({ harvestYear: 2020, lastTestedOn: "2023-01-01", lastTestRate: 0.9 });
    const b = lot({ harvestYear: 2020, lastTestedOn: "2021-01-01", lastTestRate: 0.9 });
    const c = lot({ harvestYear: 2024 });
    expect(ids(lists([a, b, c]).test)).toEqual([c.id, b.id, a.id]);
  });
});

describe("replace", () => {
  it("lists a lot whose rate today is below the threshold and omits one at it", () => {
    const low = lot({ germinationRate: 0.49 });
    const at = lot({ germinationRate: 0.5 });
    expect(ids(lists([low, at]).replace)).toEqual([low.id]);
  });

  it("lists a lot whose latest test is below the threshold", () => {
    const failed = lot({
      germinationRate: null,
      germinationBasis: null,
      lastTestedOn: "2026-07-01",
      lastTestRate: 0.3,
    });
    expect(ids(lists([failed]).replace)).toEqual([failed.id]);
  });

  it("follows the threshold", () => {
    const mid = lot({ germinationRate: 0.55 });
    expect(lists([mid]).replace).toEqual([]);
    expect(
      ids(lists([mid], { ...THRESHOLDS, plantFirstBelowRate: 0.8, replaceBelowRate: 0.6 }).replace),
    ).toEqual([mid.id]);
  });
});

describe("every list", () => {
  it("leaves out a lot with no seed", () => {
    const empty = lot({ quantity: 0, harvestYear: 2020, germinationRate: 0.1 });
    expect(lists([empty])).toEqual({ plantFirst: [], test: [], replace: [] });
  });

  it("names only the sites that hold seed", () => {
    const split = lot({
      germinationRate: 0.1,
      containers: [
        { quantity: 30, siteName: "Ranch" },
        { quantity: 0, siteName: "Oak Bend" },
        { quantity: 20, siteName: "Home" },
        { quantity: 5, siteName: "Home" },
      ],
    });
    expect(lists([split]).replace[0]?.sites).toEqual(["Home", "Ranch"]);
  });
});
