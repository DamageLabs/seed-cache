import { describe, expect, it } from "vitest";
import {
  type EstimateInput,
  estimateGermination,
  multiplierFor,
  weightedRate,
  yearsBetween,
} from "./germination-estimate.js";

/** A crop with 80% fresh germination and a four-year storage life. */
const base: EstimateInput = {
  freshRate: 0.8,
  storageLifeYears: 4,
  harvestYear: 2022,
  latestTest: null,
  storageMultiplier: 1,
  on: "2024-07-01",
};

const SETTINGS = {
  storageMultiplierRoom: 1,
  storageMultiplierFridge: 2,
  storageMultiplierFreezer: 4,
};

describe("yearsBetween", () => {
  it("counts whole anniversaries exactly", () => {
    expect(yearsBetween("2022-07-01", "2024-07-01")).toBe(2);
    expect(yearsBetween("2020-02-29", "2021-03-01")).toBe(1);
  });

  it("counts part of a year by its days", () => {
    // 1 July to 1 January is 184 of the 365 days to the next 1 July.
    expect(yearsBetween("2022-07-01", "2023-01-01")).toBeCloseTo(184 / 365, 10);
    expect(yearsBetween("2022-07-01", "2024-01-01")).toBeCloseTo(1 + 184 / 366, 10);
  });

  it("is zero on or before the start", () => {
    expect(yearsBetween("2024-07-01", "2024-07-01")).toBe(0);
    expect(yearsBetween("2024-07-01", "2023-01-01")).toBe(0);
  });
});

describe("an untested lot", () => {
  it("matches the PRD formula worked by hand", () => {
    // Start: 80% on 1 July 2022. Two years on, at room temperature:
    // 0.80 − (0.80 × 0.5 × 2 ÷ 4) = 0.80 − 0.20 = 0.60.
    expect(estimateGermination(base)).toEqual({ rate: 0.6, basis: "estimated" });
  });

  it("starts at the crop's fresh rate on 1 July of the harvest year", () => {
    expect(estimateGermination({ ...base, on: "2022-07-01" })?.rate).toBe(0.8);
    // Before that date no time has passed.
    expect(estimateGermination({ ...base, on: "2022-03-01" })?.rate).toBe(0.8);
  });

  it("is at half its fresh rate at the end of its storage life", () => {
    expect(estimateGermination({ ...base, on: "2026-07-01" })?.rate).toBe(0.4);
  });

  it("has no estimate when the crop has no fresh rate", () => {
    expect(estimateGermination({ ...base, freshRate: null })).toBeNull();
  });

  it("is not aged when the crop has no storage life", () => {
    expect(estimateGermination({ ...base, storageLifeYears: null })).toEqual({
      rate: 0.8,
      basis: "estimated",
    });
  });
});

describe("a tested lot", () => {
  const tested: EstimateInput = {
    ...base,
    latestTest: { rate: 0.9, testedOn: "2023-07-01" },
  };

  it("starts from the test's rate and date, not the harvest", () => {
    // One year since the test: 0.90 − (0.80 × 0.5 × 1 ÷ 4) = 0.90 − 0.10 = 0.80.
    expect(estimateGermination(tested)).toEqual({ rate: 0.8, basis: "tested" });
  });

  it("is the test's own rate on the day of the test", () => {
    expect(estimateGermination({ ...tested, on: "2023-07-01" })?.rate).toBe(0.9);
  });

  it("can sit above or below the crop's fresh rate", () => {
    const poor = { ...tested, latestTest: { rate: 0.3, testedOn: "2023-07-01" } };
    // 0.30 − 0.10 = 0.20.
    expect(estimateGermination(poor)?.rate).toBe(0.2);
  });

  it("keeps the test's rate when the crop has no fresh rate to age it with", () => {
    expect(estimateGermination({ ...tested, freshRate: null })).toEqual({
      rate: 0.9,
      basis: "tested",
    });
  });
});

describe("each storage type", () => {
  it.each([
    // Two years since the start point, slowed by the multiplier.
    ["room", 1, 0.6], // 0.80 − 0.80 × 0.5 × 2 ÷ 4
    ["fridge", 2, 0.7], // 0.80 − 0.80 × 0.5 × 1 ÷ 4
    ["freezer", 4, 0.75], // 0.80 − 0.80 × 0.5 × 0.5 ÷ 4
  ])("%s storage", (storageType, multiplier, rate) => {
    expect(multiplierFor(storageType, SETTINGS)).toBe(multiplier);
    expect(
      estimateGermination({ ...base, storageMultiplier: multiplierFor(storageType, SETTINGS) })
        ?.rate,
    ).toBe(rate);
  });

  it("uses the multipliers from settings", () => {
    expect(multiplierFor("fridge", { ...SETTINGS, storageMultiplierFridge: 3 })).toBe(3);
  });
});

describe("the floor at zero", () => {
  it("never goes below zero, however old the seed", () => {
    // 0.80 − 0.80 × 0.5 × 8 ÷ 4 would be exactly 0; later still it stays there.
    expect(estimateGermination({ ...base, on: "2030-07-01" })?.rate).toBe(0);
    expect(estimateGermination({ ...base, on: "2060-07-01" })?.rate).toBe(0);
  });

  it("holds for a low test result too", () => {
    const tested = { ...base, latestTest: { rate: 0.05, testedOn: "2023-07-01" } };
    expect(estimateGermination(tested)).toEqual({ rate: 0, basis: "tested" });
  });
});

describe("a lot split across two storage types", () => {
  const room = estimateGermination(base)?.rate ?? null;
  const freezer = estimateGermination({ ...base, storageMultiplier: 4 })?.rate ?? null;

  it("is the average of its containers, weighted by the quantity in each", () => {
    // 100 g at 60% on the shelf and 300 g at 75% in the freezer:
    // (100 × 0.60 + 300 × 0.75) ÷ 400 = 0.7125.
    expect(
      weightedRate([
        { rate: room, quantity: 100 },
        { rate: freezer, quantity: 300 },
      ]),
    ).toBe(0.7125);
  });

  it("leaves an empty container out", () => {
    expect(
      weightedRate([
        { rate: room, quantity: 0 },
        { rate: freezer, quantity: 300 },
      ]),
    ).toBe(0.75);
  });

  it("counts containers equally when none holds seed", () => {
    expect(
      weightedRate([
        { rate: room, quantity: 0 },
        { rate: freezer, quantity: 0 },
      ]),
    ).toBe(0.675);
  });

  it("is not known when no container has an estimate", () => {
    expect(weightedRate([{ rate: null, quantity: 50 }])).toBeNull();
    expect(weightedRate([])).toBeNull();
  });
});
