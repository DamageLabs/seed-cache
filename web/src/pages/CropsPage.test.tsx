import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Crop } from "../api";
import { fakeServer, HOME, OKRA, renderApp } from "../test-utils";

const BLANK_CROP: Crop = {
  id: "crop-blank",
  name: "Mystery green",
  plantsPerPerson: null,
  seedsPerPlant: null,
  seedsPerGram: null,
  freshGerminationRate: null,
  storageLifeYears: null,
  defaultSpecies: null,
  isolationDistanceFt: null,
  minPlantsForSeed: null,
  sowingMethod: null,
  springOffsetWeeks: null,
  weeksIndoors: 0,
  fallSuitable: false,
};

const dialog = () => screen.findByRole("dialog");
const row = (name: string) => screen.getByRole("rowheader", { name }).closest("tr") as HTMLElement;

describe("crops", () => {
  it("lists crops with their main figures", async () => {
    fakeServer({ sites: [HOME], crops: [OKRA, BLANK_CROP] });
    renderApp("/crops");

    await screen.findByRole("rowheader", { name: "Okra" });
    const okra = within(row("Okra"));
    expect(okra.getByText("6")).toBeVisible();
    expect(okra.getByText("18")).toBeVisible();
    expect(okra.getByText("50%")).toBeVisible();
    expect(okra.getByText("1 yr 7 mo")).toBeVisible();
    expect(okra.getByText("Direct")).toBeVisible();

    expect(within(row("Mystery green")).getAllByText("—")).toHaveLength(5);
  });

  it("filters the list as you type", async () => {
    fakeServer({ sites: [HOME], crops: [OKRA, BLANK_CROP] });
    const { user } = renderApp("/crops");

    await user.type(await screen.findByLabelText("Find a crop"), "okr");
    expect(screen.getByRole("rowheader", { name: "Okra" })).toBeVisible();
    expect(screen.queryByRole("rowheader", { name: "Mystery green" })).not.toBeInTheDocument();

    await user.type(screen.getByLabelText("Find a crop"), "zzz");
    expect(screen.getByText(/No crops match/)).toBeVisible();
  });

  it("adds a crop, sending blanks as unknown and percent as a fraction", async () => {
    const server = fakeServer({ sites: [HOME] });
    const { user } = renderApp("/crops");

    await user.click(await screen.findByRole("button", { name: "Add crop" }));
    const form = within(await dialog());
    await user.type(form.getByLabelText(/^Name/), "Sorghum");
    await user.type(form.getByLabelText(/^Fresh germination/), "85");
    await user.type(form.getByLabelText(/^Species/), "Sorghum bicolor");
    await user.selectOptions(form.getByLabelText(/^Sowing method/), "Direct sown");
    await user.click(form.getByLabelText("Suitable for a fall planting"));
    await user.click(form.getByRole("button", { name: "Add crop" }));

    expect(await screen.findByRole("rowheader", { name: "Sorghum" })).toBeVisible();
    expect(server.requests).toContainEqual({
      call: "POST /api/crops",
      body: {
        name: "Sorghum",
        plantsPerPerson: null,
        seedsPerPlant: null,
        seedsPerGram: null,
        freshGerminationRate: 0.85,
        storageLifeYears: null,
        defaultSpecies: "Sorghum bicolor",
        isolationDistanceFt: null,
        minPlantsForSeed: null,
        sowingMethod: "direct",
        springOffsetWeeks: null,
        weeksIndoors: 0,
        fallSuitable: true,
      },
    });
  });

  it("edits a crop, starting from its current figures", async () => {
    const server = fakeServer({ sites: [HOME], crops: [OKRA] });
    const { user } = renderApp("/crops");

    await user.click(await screen.findByRole("button", { name: "Edit Okra" }));
    const form = within(await dialog());
    expect(form.getByLabelText(/^Fresh germination/)).toHaveValue("50%");
    expect(form.getByLabelText(/^Isolation distance/)).toHaveValue("500 ft");
    expect(form.getByLabelText(/^Storage life, years/)).toHaveValue("1");
    const months = form.getByLabelText(/^Storage life, months/);
    expect(months).toHaveValue("7");
    await user.clear(months);
    await user.type(months, "3");
    await user.click(form.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(within(row("Okra")).getByText("1 yr 3 mo")).toBeVisible());
    const { id: _id, ...figures } = OKRA;
    expect(server.requests).toContainEqual({
      call: "PATCH /api/crops/crop-okra",
      body: { ...figures, storageLifeYears: 1.25 },
    });
  });

  it("shows a problem the server reports on the field it names", async () => {
    const server = fakeServer({ sites: [HOME], crops: [OKRA] });
    server.failNext(
      "PATCH /api/crops/crop-okra",
      400,
      "Fresh germination must be 0 or more, and no more than 1",
      "freshGerminationRate",
    );
    const { user } = renderApp("/crops");

    await user.click(await screen.findByRole("button", { name: "Edit Okra" }));
    const form = within(await dialog());
    await user.click(form.getByRole("button", { name: "Save" }));

    expect(await form.findByText(/Fresh germination must be/)).toBeVisible();
  });

  it("removes a crop after confirming", async () => {
    const server = fakeServer({ sites: [HOME], crops: [OKRA] });
    const { user } = renderApp("/crops");

    await user.click(await screen.findByRole("button", { name: "Remove Okra" }));
    await user.click(within(await dialog()).getByRole("button", { name: "Remove" }));

    expect(await screen.findByText("No crops yet.")).toBeVisible();
    expect(server.crops).toEqual([]);
  });

  it("explains when a crop cannot be removed", async () => {
    const server = fakeServer({ sites: [HOME], crops: [OKRA] });
    server.failNext(
      "DELETE /api/crops/crop-okra",
      409,
      "Remove or move this crop's varieties before removing the crop",
    );
    const { user } = renderApp("/crops");

    await user.click(await screen.findByRole("button", { name: "Remove Okra" }));
    const confirm = within(await dialog());
    await user.click(confirm.getByRole("button", { name: "Remove" }));

    expect(await confirm.findByText(/varieties before removing/)).toBeVisible();
    expect(screen.getByRole("rowheader", { name: "Okra" })).toBeVisible();
  });
});
