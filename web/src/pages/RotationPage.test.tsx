import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { RotationEntry } from "../api";
import { fakeServer, HOME, OKRA_LOT, renderApp } from "../test-utils";

const entry = (code: string, fields: Partial<RotationEntry> = {}): RotationEntry => ({
  lotId: `lot-${code}`,
  code,
  varietyId: "variety-clemson",
  varietyName: "Clemson Spineless",
  cropName: "Okra",
  harvestYear: 2023,
  unit: "seeds",
  quantity: 120,
  seedCount: 120,
  germinationRate: 0.62,
  germinationBasis: "estimated",
  lastTestedOn: null,
  lastTestRate: null,
  sites: ["Home"],
  ...fields,
});

const list = (name: string) => screen.findByRole("table", { name });
const row = (table: HTMLElement, code: string) =>
  within(within(table).getByRole("rowheader", { name: code }).closest("tr") as HTMLElement);

describe("the rotation lists", () => {
  it("opens from the menu and shows each list with its rule and lots", async () => {
    fakeServer({
      sites: [HOME],
      rotation: {
        plantFirst: [{ ...entry("A23-001"), reasons: ["oldest", "low_germination"] }],
        test: [
          { ...entry("A23-001"), reason: "never_tested" },
          {
            ...entry("A21-004", { lastTestedOn: "2023-03-09", lastTestRate: 0.8 }),
            reason: "test_out_of_date",
          },
        ],
        replace: [
          entry("A20-002", {
            unit: "grams",
            quantity: 12.5,
            seedCount: 225,
            germinationRate: 0.31,
            germinationBasis: "tested",
            lastTestedOn: "2025-02-01",
            lastTestRate: 0.4,
            sites: ["Home", "Oak Bend"],
          }),
        ],
      },
    });
    const { user } = renderApp("/");

    await user.click(await screen.findByRole("link", { name: "Rotation" }));

    const plantFirst = row(await list("Plant first"), "A23-001");
    expect(plantFirst.getByText("Clemson Spineless")).toBeVisible();
    expect(plantFirst.getByText("120 seeds")).toBeVisible();
    expect(plantFirst.getByText("62% estimated")).toBeVisible();
    expect(plantFirst.getByText("Oldest lot, Low germination")).toBeVisible();

    const test = await list("Test");
    expect(row(test, "A23-001").getByText("Never tested")).toBeVisible();
    expect(row(test, "A21-004").getByText("9 Mar 2023")).toBeVisible();

    const replace = row(await list("Replace"), "A20-002");
    expect(replace.getByText("12.5 g (about 225 seeds)")).toBeVisible();
    expect(replace.getByText("31% tested")).toBeVisible();
    expect(replace.getByText("Home, Oak Bend")).toBeVisible();
    expect(replace.getByText("40% on 1 Feb 2025")).toBeVisible();

    expect(screen.getByText(/any lot below 70%/)).toBeVisible();
    expect(screen.getByText(/no germination test in the last 24 months/)).toBeVisible();
    expect(screen.getByText(/latest test, is below 50%/)).toBeVisible();
    expect(screen.getByText("2 lots")).toBeVisible();
    expect(screen.getByRole("link", { name: "Rotation" })).toHaveAttribute("aria-current", "page");
  });

  it("says so when a list has nothing on it", async () => {
    fakeServer({ sites: [HOME] });
    renderApp("/rotation");

    expect(await screen.findByText("Nothing needs planting ahead of the rest.")).toBeVisible();
    expect(screen.getByText("No lot is due a germination test.")).toBeVisible();
    expect(screen.getByText("No lot needs replacing.")).toBeVisible();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getAllByText("0 lots")).toHaveLength(3);
  });

  it("states the rules with the thresholds from settings", async () => {
    const server = fakeServer({ sites: [HOME] });
    Object.assign(server.settings, {
      plantFirstBelowRate: 0.8,
      replaceBelowRate: 0.6,
      retestAfterMonths: 1,
    });
    renderApp("/rotation");

    expect(await screen.findByText(/any lot below 80%/)).toBeVisible();
    expect(screen.getByText(/in the last 1 month\./)).toBeVisible();
    expect(screen.getByText(/is below 60%/)).toBeVisible();
    expect(screen.getByRole("link", { name: "Change the thresholds" })).toHaveAttribute(
      "href",
      "/settings",
    );
  });

  it("links each lot to its page", async () => {
    fakeServer({
      sites: [HOME],
      inventory: [OKRA_LOT],
      rotation: { replace: [entry(OKRA_LOT.code, { lotId: OKRA_LOT.id })] },
    });
    const { user } = renderApp("/rotation");

    await user.click(within(await list("Replace")).getByRole("link", { name: OKRA_LOT.code }));

    expect(await screen.findByRole("heading", { name: new RegExp(OKRA_LOT.code) })).toBeVisible();
  });

  it("shows an error when the lists cannot be loaded", async () => {
    const server = fakeServer({ sites: [HOME] });
    server.failNext("GET /api/reports/rotation", 500, "The database is locked");
    renderApp("/rotation");

    expect(await screen.findByText("Couldn't load the rotation lists")).toBeVisible();
    expect(screen.getByText("The database is locked")).toBeVisible();
  });
});
