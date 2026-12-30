import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { HeldContainer, LocationReportSite, SingleSiteCrop } from "../api";
import { fakeServer, HOME, OKRA_LOT, renderApp } from "../test-utils";

const jar = (code: string, fields: Partial<HeldContainer> = {}): HeldContainer => ({
  containerId: `container-${code}`,
  code,
  lotId: "lot-okra",
  lotCode: "K24-001",
  cropName: "Okra",
  varietyName: "Clemson Spineless",
  harvestYear: 2024,
  unit: "seeds",
  quantity: 120,
  seedCount: 120,
  germinationRate: 0.62,
  germinationBasis: "estimated",
  ...fields,
});

const RANCH: LocationReportSite = {
  siteId: "site-k",
  siteName: "Ranch",
  siteCode: "K",
  containerCount: 2,
  locations: [
    { locationId: "freezer", locationName: "Freezer", storageType: "freezer", containers: [] },
    {
      locationId: "pantry",
      locationName: "Pantry",
      storageType: "room",
      containers: [
        jar("K24-001-K1"),
        jar("K23-002-K1", {
          cropName: "Bean",
          varietyName: "Provider",
          harvestYear: 2023,
          unit: "grams",
          quantity: 12.5,
          seedCount: 50,
          germinationRate: 0.9,
          germinationBasis: "tested",
        }),
      ],
    },
  ],
};

const OAK: LocationReportSite = {
  siteId: "site-b",
  siteName: "Oak Bend",
  siteCode: "B",
  containerCount: 1,
  locations: [
    {
      locationId: "closet",
      locationName: "Closet",
      storageType: "room",
      containers: [jar("K24-001-B1", { quantity: 40, seedCount: 40 })],
    },
  ],
};

const BEAN_AT_RANCH: SingleSiteCrop = {
  cropId: "crop-bean",
  cropName: "Bean",
  siteId: "site-k",
  siteName: "Ranch",
  lotCount: 1,
  viableSeeds: 45,
};

const row = (table: HTMLElement, code: string) =>
  within(within(table).getByRole("rowheader", { name: code }).closest("tr") as HTMLElement);

describe("the location report", () => {
  it("opens from the menu and lists containers by site and location with quantities", async () => {
    fakeServer({
      sites: [HOME],
      locationReport: { sites: [OAK, RANCH], singleSiteCrops: [BEAN_AT_RANCH] },
    });
    const { user } = renderApp("/");

    await user.click(await screen.findByRole("link", { name: "By location" }));

    const pantry = await screen.findByRole("table", { name: "Ranch: Pantry" });
    const okra = row(pantry, "K24-001-K1");
    expect(okra.getByText("Clemson Spineless")).toBeVisible();
    expect(okra.getByText("120 seeds")).toBeVisible();
    expect(okra.getByText("62% estimated")).toBeVisible();
    const bean = row(pantry, "K23-002-K1");
    expect(bean.getByText("12.5 g (about 50 seeds)")).toBeVisible();
    expect(bean.getByText("90% tested")).toBeVisible();

    const closet = screen.getByRole("table", { name: "Oak Bend: Closet" });
    expect(row(closet, "K24-001-B1").getByText("40 seeds")).toBeVisible();

    expect(screen.getByRole("heading", { name: "Freezer" })).toBeVisible();
    expect(screen.getByText("Nothing is kept here.")).toBeVisible();
    expect(screen.getByText("2 containers")).toBeVisible();
    expect(screen.getByText("1 container")).toBeVisible();
    expect(screen.getByRole("link", { name: "By location" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("flags a crop held at one site only", async () => {
    fakeServer({
      sites: [HOME],
      locationReport: { sites: [OAK, RANCH], singleSiteCrops: [BEAN_AT_RANCH] },
    });
    renderApp("/by-location");

    expect(await screen.findByText("1 crop is at one site only")).toBeVisible();
    const flagged = within(screen.getByRole("list", { name: "Crops at one site only" }));
    const items = flagged.getAllByRole("listitem");
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveTextContent("Bean: Ranch, 1 lot, 45 seeds viable");
    // Okra is at both sites, so it is not flagged.
    expect(flagged.queryByText(/Okra/)).not.toBeInTheDocument();
  });

  it("says so when no crop is at one site only", async () => {
    fakeServer({ sites: [HOME], locationReport: { sites: [OAK, RANCH] } });
    renderApp("/by-location");

    expect(await screen.findByText("No crop is at one site only")).toBeVisible();
    expect(screen.queryByRole("list", { name: "Crops at one site only" })).not.toBeInTheDocument();
  });

  it("explains that one site cannot spread a crop, and handles a site with no locations", async () => {
    fakeServer({
      sites: [HOME],
      locationReport: { sites: [{ ...RANCH, containerCount: 0, locations: [] }] },
    });
    renderApp("/by-location");

    expect(await screen.findByText(/There is only one site/)).toBeVisible();
    expect(screen.getByText(/This site has no locations/)).toBeVisible();
    expect(screen.getByText("0 containers")).toBeVisible();
    expect(screen.queryByText(/at one site only/)).not.toBeInTheDocument();
  });

  it("links each container to its page", async () => {
    const container = OKRA_LOT.containers[0];
    if (!container) throw new Error("The okra lot has no container");
    fakeServer({
      sites: [HOME],
      inventory: [OKRA_LOT],
      locationReport: {
        sites: [
          {
            ...OAK,
            locations: [
              {
                locationId: "closet",
                locationName: "Closet",
                storageType: "room",
                containers: [jar(container.code, { containerId: container.id })],
              },
            ],
          },
        ],
      },
    });
    const { user } = renderApp("/by-location");

    await user.click(await screen.findByRole("link", { name: container.code }));

    expect(await screen.findByRole("heading", { name: new RegExp(container.code) })).toBeVisible();
  });

  it("shows an error when the report cannot be loaded", async () => {
    const server = fakeServer({ sites: [HOME] });
    server.failNext("GET /api/reports/locations", 500, "The database is locked");
    renderApp("/by-location");

    expect(await screen.findByText("Couldn't load the location report")).toBeVisible();
    expect(screen.getByText("The database is locked")).toBeVisible();
  });
});
