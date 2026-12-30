/**
 * Coverage: how many years of seed there is for each crop.
 *
 * - Viable seed per container is its seed count times its estimated germination.
 * - Yearly need per crop is people × plants per person × seeds sown per
 *   established plant.
 * - Years of supply is viable seed ÷ yearly need.
 */

export interface CoverageCrop {
  id: string;
  name: string;
  /** Null or zero means the crop has no planting target. */
  plantsPerPerson: number | null;
  /** Blank is taken as one seed for each plant. */
  seedsPerPlant: number | null;
}

export interface CoverageLot {
  cropId: string;
  germinationBasis: "tested" | "estimated" | null;
  containers: {
    quantity: number;
    /** Null on a gram lot with no seeds per gram. */
    seedCount: number | null;
    germinationRate: number | null;
  }[];
}

export interface CropCoverage {
  cropId: string;
  cropName: string;
  plantsPerPerson: number | null;
  seedsPerPlant: number | null;
  /** Seeds to sow each year. Null when the crop has no planting target. */
  yearlyNeed: number | null;
  /** Lots with seed in them. An emptied lot is not counted. */
  lotCount: number;
  /** Seeds on hand, before germination is taken into account. */
  seedCount: number;
  viableSeeds: number;
  /** The part of viable seed whose rate starts from a test of the lot. */
  testedViableSeeds: number;
  /** The part whose rate starts from the crop's figure. */
  estimatedViableSeeds: number;
  /** Tested viable seed as a share of all viable seed. Null when there is none. */
  testedShare: number | null;
  /** Null when the crop has no planting target. */
  yearsOfSupply: number | null;
  /** Lots with seed that could not be counted: no seeds per gram, or no rate. */
  uncountedLots: number;
}

const places = (value: number, digits: number) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

/** Seeds to sow each year for a crop, or null when it has no planting target. */
export function yearlyNeed(crop: CoverageCrop, people: number): number | null {
  if (crop.plantsPerPerson === null || crop.plantsPerPerson <= 0) return null;
  return people * crop.plantsPerPerson * (crop.seedsPerPlant ?? 1);
}

export function cropCoverage(
  crop: CoverageCrop,
  lots: CoverageLot[],
  people: number,
): CropCoverage {
  let lotCount = 0;
  let uncountedLots = 0;
  let seeds = 0;
  let tested = 0;
  let estimated = 0;

  for (const lot of lots) {
    if (lot.cropId !== crop.id) continue;
    const holding = lot.containers.filter((container) => container.quantity > 0);
    // A lot with no seed is left out of coverage altogether.
    if (holding.length === 0) continue;
    lotCount += 1;
    let counted = true;
    for (const container of holding) {
      if (container.seedCount === null || container.germinationRate === null) {
        counted = false;
        continue;
      }
      seeds += container.seedCount;
      const viable = container.seedCount * container.germinationRate;
      if (lot.germinationBasis === "tested") tested += viable;
      else estimated += viable;
    }
    if (!counted) uncountedLots += 1;
  }

  const viable = tested + estimated;
  const need = yearlyNeed(crop, people);
  return {
    cropId: crop.id,
    cropName: crop.name,
    plantsPerPerson: crop.plantsPerPerson,
    seedsPerPlant: crop.seedsPerPlant,
    yearlyNeed: need === null ? null : places(need, 1),
    lotCount,
    seedCount: Math.round(seeds),
    viableSeeds: Math.round(viable),
    testedViableSeeds: Math.round(tested),
    estimatedViableSeeds: Math.round(estimated),
    testedShare: viable > 0 ? places(tested / viable, 4) : null,
    yearsOfSupply: need === null ? null : places(viable / need, 2),
    uncountedLots,
  };
}
