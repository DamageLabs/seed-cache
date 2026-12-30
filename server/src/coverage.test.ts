import { describe, expect, it } from "vitest";
import { type CoverageCrop, type CoverageLot, cropCoverage, yearlyNeed } from "./coverage.js";

const BEAN: CoverageCrop = { id: "bean", name: "Bean", plantsPerPerson: 10, seedsPerPlant: 2 };

const lot = (
  germinationBasis: CoverageLot["germinationBasis"],
  containers: [quantity: number, seedCount: number | null, rate: number | null][],
  cropId = "bean",
): CoverageLot => ({
  cropId,
  germinationBasis,
  containers: containers.map(([quantity, seedCount, germinationRate]) => ({
    quantity,
    seedCount,
    germinationRate,
  })),
});

describe("yearly need", () => {
  it("is people × plants per person × seeds per plant", () => {
    expect(yearlyNeed(BEAN, 2)).toBe(40);
    expect(yearlyNeed(BEAN, 5)).toBe(100);
  });

  it("takes a blank seeds per plant as one seed for each plant", () => {
    expect(yearlyNeed({ ...BEAN, seedsPerPlant: null }, 2)).toBe(20);
  });

  it("is not known for a crop with no planting target", () => {
    expect(yearlyNeed({ ...BEAN, plantsPerPerson: null }, 2)).toBeNull();
    expect(yearlyNeed({ ...BEAN, plantsPerPerson: 0 }, 2)).toBeNull();
  });
});

describe("a crop's coverage", () => {
  it("matches a calculation worked by hand", () => {
    // Estimated lot: 100 seeds at 80% = 80 viable.
    // Tested lot: 190 seeds at 90% = 171 viable.
    // Viable 251. Need for two people: 2 × 10 × 2 = 40 a year.
    // Years: 251 ÷ 40 = 6.275. Tested share: 171 ÷ 251 = 68.13%.
    const result = cropCoverage(
      BEAN,
      [lot("estimated", [[100, 100, 0.8]]), lot("tested", [[9.5, 190, 0.9]])],
      2,
    );
    expect(result).toEqual({
      cropId: "bean",
      cropName: "Bean",
      plantsPerPerson: 10,
      seedsPerPlant: 2,
      yearlyNeed: 40,
      lotCount: 2,
      seedCount: 290,
      viableSeeds: 251,
      testedViableSeeds: 171,
      estimatedViableSeeds: 80,
      testedShare: 0.6813,
      yearsOfSupply: 6.28,
      uncountedLots: 0,
    });
  });

  it("adds up a lot's containers, each at its own rate", () => {
    // 100 × 0.6 on the shelf and 300 × 0.75 in the freezer = 285 viable.
    const result = cropCoverage(
      BEAN,
      [
        lot("estimated", [
          [100, 100, 0.6],
          [300, 300, 0.75],
        ]),
      ],
      1,
    );
    expect(result.viableSeeds).toBe(285);
    expect(result.yearsOfSupply).toBe(14.25);
    expect(result.testedShare).toBe(0);
  });

  it("changes with the number of people", () => {
    const lots = [lot("tested", [[200, 200, 1]])];
    expect(cropCoverage(BEAN, lots, 1).yearsOfSupply).toBe(10);
    expect(cropCoverage(BEAN, lots, 4).yearsOfSupply).toBe(2.5);
  });

  it("leaves out an emptied lot and an empty container", () => {
    const result = cropCoverage(
      BEAN,
      [
        lot("tested", [[0, 0, 0.9]]),
        lot("estimated", [
          [50, 50, 0.8],
          [0, 0, 0.8],
        ]),
      ],
      1,
    );
    expect(result.lotCount).toBe(1);
    expect(result.viableSeeds).toBe(40);
    expect(result.testedViableSeeds).toBe(0);
  });

  it("counts only its own crop's lots", () => {
    const result = cropCoverage(BEAN, [lot("tested", [[50, 50, 1]], "okra")], 1);
    expect(result).toMatchObject({ lotCount: 0, viableSeeds: 0, yearsOfSupply: 0 });
    expect(result.testedShare).toBeNull();
  });

  it("flags a lot it cannot count, without guessing", () => {
    const result = cropCoverage(
      BEAN,
      [
        lot("estimated", [[25, null, 0.8]]),
        lot(null, [[40, 40, null]]),
        lot("tested", [[10, 10, 1]]),
      ],
      1,
    );
    expect(result).toMatchObject({ lotCount: 3, uncountedLots: 2, viableSeeds: 10, seedCount: 10 });
  });

  it("gives viable seed but no years for a crop with no target", () => {
    const result = cropCoverage(
      { ...BEAN, plantsPerPerson: null },
      [lot("tested", [[50, 50, 0.5]])],
      3,
    );
    expect(result).toMatchObject({ yearlyNeed: null, yearsOfSupply: null, viableSeeds: 25 });
  });
});
