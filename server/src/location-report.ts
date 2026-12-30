/**
 * The location report: what each site and location holds, and which crops
 * have all their viable seed at one site.
 */

export interface ReportSite {
  id: string;
  name: string;
  code: string;
}

export interface ReportLocation {
  id: string;
  siteId: string;
  name: string;
  storageType: string;
}

export interface ReportLot {
  id: string;
  code: string;
  cropId: string;
  cropName: string;
  varietyName: string;
  harvestYear: number;
  unit: string;
  germinationBasis: "tested" | "estimated" | null;
  containers: {
    id: string;
    code: string;
    locationId: string;
    siteId: string;
    quantity: number;
    /** Null on a gram lot with no seeds per gram. */
    seedCount: number | null;
    germinationRate: number | null;
  }[];
}

export interface HeldContainer {
  containerId: string;
  code: string;
  lotId: string;
  lotCode: string;
  cropName: string;
  varietyName: string;
  harvestYear: number;
  unit: string;
  quantity: number;
  seedCount: number | null;
  germinationRate: number | null;
  germinationBasis: "tested" | "estimated" | null;
}

export interface SingleSiteCrop {
  cropId: string;
  cropName: string;
  siteId: string;
  siteName: string;
  /** Lots of the crop with seed at that site. */
  lotCount: number;
  viableSeeds: number;
}

export interface LocationReport {
  sites: {
    siteId: string;
    siteName: string;
    siteCode: string;
    /** Containers with seed at this site. */
    containerCount: number;
    locations: {
      locationId: string;
      locationName: string;
      storageType: string;
      containers: HeldContainer[];
    }[];
  }[];
  /** Empty when there is only one site: there is nowhere else to keep seed. */
  singleSiteCrops: SingleSiteCrop[];
}

const natural = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

/**
 * Crops whose viable seed is all at one site. Viable seed is seed count
 * times estimated germination. A crop with no viable seed that can be
 * counted is judged by where its seed is.
 */
export function singleSiteCrops(sites: ReportSite[], lots: ReportLot[]): SingleSiteCrop[] {
  if (sites.length < 2) return [];
  const siteNames = new Map(sites.map((site) => [site.id, site.name]));

  interface Tally {
    cropName: string;
    /** Per site: viable seed, and the lots with seed there. */
    sites: Map<string, { viable: number; lots: Set<string> }>;
  }
  const crops = new Map<string, Tally>();
  for (const lot of lots) {
    for (const container of lot.containers) {
      if (container.quantity <= 0) continue;
      const tally = crops.get(lot.cropId) ?? { cropName: lot.cropName, sites: new Map() };
      crops.set(lot.cropId, tally);
      const site = tally.sites.get(container.siteId) ?? { viable: 0, lots: new Set<string>() };
      tally.sites.set(container.siteId, site);
      site.lots.add(lot.id);
      if (container.seedCount !== null && container.germinationRate !== null) {
        site.viable += container.seedCount * container.germinationRate;
      }
    }
  }

  const flagged: SingleSiteCrop[] = [];
  for (const [cropId, tally] of crops) {
    const holding = [...tally.sites.entries()];
    const withViable = holding.filter(([, site]) => site.viable > 0);
    const counted = withViable.length > 0 ? withViable : holding;
    if (counted.length !== 1) continue;
    const [siteId, site] = counted[0] as (typeof counted)[number];
    flagged.push({
      cropId,
      cropName: tally.cropName,
      siteId,
      siteName: siteNames.get(siteId) ?? "",
      lotCount: site.lots.size,
      viableSeeds: Math.round(site.viable),
    });
  }
  return flagged.sort((a, b) => a.cropName.localeCompare(b.cropName));
}

export function locationReport(
  sites: ReportSite[],
  locations: ReportLocation[],
  lots: ReportLot[],
): LocationReport {
  const byLocation = new Map<string, HeldContainer[]>();
  for (const lot of lots) {
    for (const container of lot.containers) {
      // Empty containers hold nothing to report.
      if (container.quantity <= 0) continue;
      const list = byLocation.get(container.locationId) ?? [];
      byLocation.set(container.locationId, list);
      list.push({
        containerId: container.id,
        code: container.code,
        lotId: lot.id,
        lotCode: lot.code,
        cropName: lot.cropName,
        varietyName: lot.varietyName,
        harvestYear: lot.harvestYear,
        unit: lot.unit,
        quantity: container.quantity,
        seedCount: container.seedCount,
        germinationRate: container.germinationRate,
        germinationBasis: lot.germinationBasis,
      });
    }
  }

  return {
    sites: [...sites]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((site) => {
        const held = locations
          .filter((location) => location.siteId === site.id)
          .sort((a, b) => natural(a.name, b.name))
          .map((location) => ({
            locationId: location.id,
            locationName: location.name,
            storageType: location.storageType,
            containers: (byLocation.get(location.id) ?? []).sort(
              (a, b) =>
                a.cropName.localeCompare(b.cropName) ||
                a.varietyName.localeCompare(b.varietyName) ||
                natural(a.code, b.code),
            ),
          }));
        return {
          siteId: site.id,
          siteName: site.name,
          siteCode: site.code,
          containerCount: held.reduce((sum, location) => sum + location.containers.length, 0),
          locations: held,
        };
      }),
    singleSiteCrops: singleSiteCrops(sites, lots),
  };
}
