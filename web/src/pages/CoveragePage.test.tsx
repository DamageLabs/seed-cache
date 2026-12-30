import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { CropCoverage } from "../api";
import { fakeServer, HOME, renderApp } from "../test-utils";

const line = (cropName: string, fields: Partial<CropCoverage> = {}): CropCoverage => ({
  cropId: `crop-${cropName.toLowerCase()}`,
  cropName,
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
  ...fields,
});

const NO_SEED = { lotCount: 0, seedCount: 0, viableSeeds: 0, testedShare: null, yearsOfSupply: 0 };
const NO_TARGET = { plantsPerPerson: null, yearlyNeed: null, yearsOfSupply: null };

const start = (coverage: CropCoverage[]) => fakeServer({ sites: [HOME], coverage });
const supply = () => screen.findByRole("table", { name: "Years of supply by crop" });
const row = (table: HTMLElement, name: string) =>
  within(within(table).getByRole("rowheader", { name }).closest("tr") as HTMLElement);

describe("the coverage report", () => {
  it("opens from the menu and shows years of supply with the tested share", async () => {
    start([line("Okra")]);
    const { user } = renderApp("/");

    await user.click(await screen.findByRole("link", { name: "Coverage" }));

    const okra = row(await supply(), "Okra");
    expect(okra.getByText("6.3 years")).toBeVisible();
    expect(okra.getByText("251 seeds")).toBeVisible();
    expect(okra.getByText("40 seeds")).toBeVisible();
    expect(okra.getByText("68% tested, 32% estimated")).toBeVisible();
    expect(
      screen.getByText(/for 1 person, at the germination estimated for 1 Jun 2026/),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "Coverage" })).toHaveAttribute("aria-current", "page");
  });

  it("puts the shortest supply first and marks under a year", async () => {
    start([
      line("Okra"),
      line("Bean", { yearsOfSupply: 0.4, testedShare: 0 }),
      line("Corn", { yearsOfSupply: 14.6, testedShare: 1 }),
    ]);
    renderApp("/coverage");

    const table = await supply();
    const crops = within(table)
      .getAllByRole("rowheader")
      .map((cell) => cell.textContent);
    expect(crops).toEqual(["Bean", "Okra", "Corn"]);
    expect(row(table, "Bean").getByText("0.4 years")).toBeVisible();
    expect(row(table, "Bean").getByText("100% estimated")).toBeVisible();
    expect(row(table, "Corn").getByText("15 years")).toBeVisible();
    expect(row(table, "Corn").getByText("100% tested")).toBeVisible();
  });

  it("lists crops with no planting target separately, with no years figure", async () => {
    start([line("Okra"), line("Sunflower", NO_TARGET)]);
    renderApp("/coverage");

    expect(within(await supply()).queryByRole("rowheader", { name: "Sunflower" })).toBeNull();
    expect(screen.getByRole("heading", { name: "No planting target" })).toBeVisible();
    const other = screen.getByRole("table", { name: "Crops with no planting target" });
    const sunflower = row(other, "Sunflower");
    expect(sunflower.getByText("251 seeds")).toBeVisible();
    expect(sunflower.queryByText(/years?$/)).toBeNull();
    expect(within(other).queryByRole("columnheader", { name: "Years of supply" })).toBeNull();
    expect(screen.getByRole("link", { name: "Set one on the Crops page" })).toHaveAttribute(
      "href",
      "/crops",
    );
  });

  it("hides crops with no seed until asked", async () => {
    start([line("Okra"), line("Beet", NO_SEED), line("Gourd", { ...NO_SEED, ...NO_TARGET })]);
    const { user } = renderApp("/coverage");

    const table = await supply();
    expect(within(table).queryByRole("rowheader", { name: "Beet" })).toBeNull();
    expect(screen.getByText("2 crops with no seed are hidden.")).toBeVisible();

    await user.click(screen.getByRole("checkbox", { name: "Show crops with no seed" }));

    const beet = row(await supply(), "Beet");
    expect(beet.getByText("None")).toBeVisible();
    expect(beet.getByText("—")).toBeVisible();
    expect(screen.getByRole("rowheader", { name: "Gourd" })).toBeVisible();
    expect(screen.queryByText(/with no seed (is|are) hidden/)).toBeNull();
  });

  it("says when a lot could not be counted", async () => {
    start([line("Okra", { uncountedLots: 1 })]);
    renderApp("/coverage");

    expect(row(await supply(), "Okra").getByText("1 not counted")).toBeVisible();
    expect(screen.getByText(/A lot is not counted when/)).toBeVisible();
  });

  it("uses the number of people from settings", async () => {
    const server = start([line("Okra")]);
    server.settings.peopleCount = 4;
    renderApp("/coverage");

    expect(await screen.findByText(/for 4 people/)).toBeVisible();
    expect(screen.getByRole("link", { name: "Change the number of people" })).toHaveAttribute(
      "href",
      "/settings",
    );
  });

  it("says so when there is no seed at all", async () => {
    start([line("Beet", NO_SEED)]);
    renderApp("/coverage");

    expect(await screen.findByText(/No crop has seed yet/)).toBeVisible();
    expect(screen.getByText("1 crop with no seed is hidden.")).toBeVisible();
  });

  it("shows a problem loading the report", async () => {
    const server = start([]);
    server.failNext("GET /api/reports/coverage", 500, "Something went wrong on the server");
    renderApp("/coverage");

    expect(await screen.findByText("Couldn't load coverage")).toBeVisible();
  });
});
