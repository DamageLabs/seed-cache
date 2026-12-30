import { describe, expect, it } from "vitest";
import {
  locationReport,
  type ReportLocation,
  type ReportLot,
  type ReportSite,
  singleSiteCrops,
} from "./location-report.js";

const RANCH: ReportSite = { id: "ranch", name: "Ranch", code: "K" };
const OAK: ReportSite = { id: "oak", name: "Oak Bend", code: "B" };
const LOCATIONS: ReportLocation[] = [
  { id: "ranch-pantry", siteId: "ranch", name: "Pantry", storageType: "room" },
  { id: "ranch-freezer", siteId: "ranch", name: "Freezer", storageType: "freezer" },
  { id: "oak-closet", siteId: "oak", name: "Closet", storageType: "room" },
];

type Jar = [locationId: string, quantity: number, rate?: number | null, seedCount?: number | null];

let next = 0;
function lot(crop: string, jars: Jar[], fields: Partial<ReportLot> = {}): ReportLot {
  next += 1;
  const code = `K24-${String(next).padStart(3, "0")}`;
  return {
    id: `lot-${next}`,
    code,
    cropId: `crop-${crop.toLowerCase()}`,
    cropName: crop,
    varietyName: `${crop} variety`,
    harvestYear: 2024,
    unit: "seeds",
    germinationBasis: "estimated",
    containers: jars.map(([locationId, quantity, rate = 0.8, seedCount = quantity], index) => ({
      id: `${code}-jar-${index + 1}`,
      code: `${code}-K${index + 1}`,
      locationId,
      siteId: locationId.split("-")[0] as string,
      quantity,
      seedCount,
      germinationRate: rate,
    })),
    ...fields,
  };
}

const flagged = (lots: ReportLot[], sites = [RANCH, OAK]) =>
  singleSiteCrops(sites, lots).map((crop) => `${crop.cropName} at ${crop.siteName}`);

describe("the single-site flag", () => {
  it("flags a crop held at one site only", () => {
    const okra = lot("Okra", [["ranch-pantry", 100]]);
    expect(singleSiteCrops([RANCH, OAK], [okra])).toEqual([
      {
        cropId: "crop-okra",
        cropName: "Okra",
        siteId: "ranch",
        siteName: "Ranch",
        lotCount: 1,
        viableSeeds: 80,
      },
    ]);
  });

  it("does not flag a crop held at both sites", () => {
    expect(
      flagged([lot("Okra", [["ranch-pantry", 100]]), lot("Okra", [["oak-closet", 50]])]),
    ).toEqual([]);
    expect(
      flagged([
        lot("Okra", [
          ["ranch-pantry", 100],
          ["oak-closet", 50],
        ]),
      ]),
    ).toEqual([]);
  });

  it("counts several lots and locations at one site as one site", () => {
    const lots = [
      lot("Okra", [
        ["ranch-pantry", 100],
        ["ranch-freezer", 50],
      ]),
      lot("Okra", [["ranch-freezer", 10]]),
    ];
    expect(singleSiteCrops([RANCH, OAK], lots)).toMatchObject([
      { cropName: "Okra", siteName: "Ranch", lotCount: 2, viableSeeds: 128 },
    ]);
  });

  it("ignores an emptied container at the other site", () => {
    expect(
      flagged([
        lot("Okra", [
          ["ranch-pantry", 100],
          ["oak-closet", 0],
        ]),
      ]),
    ).toEqual(["Okra at Ranch"]);
  });

  it("flags a crop whose seed at the other site is no longer viable", () => {
    expect(
      flagged([
        lot("Okra", [
          ["ranch-pantry", 100],
          ["oak-closet", 50, 0],
        ]),
      ]),
    ).toEqual(["Okra at Ranch"]);
  });

  it("goes by where the seed is when none of it can be counted as viable", () => {
    const uncounted = (location: string): Jar => [location, 20, 0.8, null];
    expect(flagged([lot("Okra", [uncounted("oak-closet")], { unit: "grams" })])).toEqual([
      "Okra at Oak Bend",
    ]);
    expect(
      flagged([
        lot("Okra", [uncounted("oak-closet"), uncounted("ranch-pantry")], { unit: "grams" }),
      ]),
    ).toEqual([]);
    expect(
      flagged([
        lot("Okra", [
          ["ranch-pantry", 100, 0],
          ["oak-closet", 50, 0],
        ]),
      ]),
    ).toEqual([]);
  });

  it("judges each crop on its own, in name order", () => {
    const lots = [
      lot("Tomato", [["oak-closet", 30]]),
      lot("Okra", [
        ["ranch-pantry", 100],
        ["oak-closet", 50],
      ]),
      lot("Bean", [["ranch-freezer", 40]]),
    ];
    expect(flagged(lots)).toEqual(["Bean at Ranch", "Tomato at Oak Bend"]);
  });

  it("flags nothing when there is only one site", () => {
    expect(flagged([lot("Okra", [["ranch-pantry", 100]])], [RANCH])).toEqual([]);
  });
});

describe("the location report", () => {
  it("lists containers with seed by site and location, with quantities", () => {
    const okra = lot("Okra", [
      ["ranch-pantry", 100],
      ["oak-closet", 0],
    ]);
    const bean = lot("Bean", [["ranch-pantry", 40, 0.9]], { germinationBasis: "tested" });
    const report = locationReport([RANCH, OAK], LOCATIONS, [okra, bean]);

    expect(report.sites.map((site) => [site.siteName, site.containerCount])).toEqual([
      ["Oak Bend", 0],
      ["Ranch", 2],
    ]);
    const ranch = report.sites[1];
    expect(ranch?.locations.map((location) => location.locationName)).toEqual([
      "Freezer",
      "Pantry",
    ]);
    expect(ranch?.locations[0]).toMatchObject({ storageType: "freezer", containers: [] });
    expect(ranch?.locations[1]?.containers).toEqual([
      {
        containerId: bean.containers[0]?.id,
        code: bean.containers[0]?.code,
        lotId: bean.id,
        lotCode: bean.code,
        cropName: "Bean",
        varietyName: "Bean variety",
        harvestYear: 2024,
        unit: "seeds",
        quantity: 40,
        seedCount: 40,
        germinationRate: 0.9,
        germinationBasis: "tested",
      },
      expect.objectContaining({ lotCode: okra.code, quantity: 100, germinationBasis: "estimated" }),
    ]);
    // The emptied jar at Oak Bend is not listed, though its location is.
    expect(report.sites[0]?.locations).toEqual([
      { locationId: "oak-closet", locationName: "Closet", storageType: "room", containers: [] },
    ]);
    expect(report.singleSiteCrops.map((crop) => crop.cropName)).toEqual(["Bean", "Okra"]);
  });

  it("includes a site with no locations", () => {
    expect(locationReport([RANCH], [], []).sites).toEqual([
      { siteId: "ranch", siteName: "Ranch", siteCode: "K", containerCount: 0, locations: [] },
    ]);
  });
});
