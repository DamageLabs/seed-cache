import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Crop, Variety } from "../api";
import { CLEMSON, fakeServer, HOME, OKRA, renderApp } from "../test-utils";

const TOMATO: Crop = { ...OKRA, id: "crop-tomato", name: "Tomato", defaultSpecies: null };
const SQUASH: Crop = {
  ...OKRA,
  id: "crop-squash",
  name: "Squash (summer)",
  defaultSpecies: "Cucurbita pepo",
};

const BRANDYWINE: Variety = {
  id: "variety-brandywine",
  cropId: "crop-tomato",
  cropName: "Tomato",
  name: "Brandywine",
  species: null,
  pollination: null,
  daysToMaturity: null,
  spacingIn: null,
  lotCount: 2,
};

const dialog = () => screen.findByRole("dialog");
const row = (name: string) => screen.getByRole("rowheader", { name }).closest("tr") as HTMLElement;
const start = (varieties: Variety[] = [CLEMSON, BRANDYWINE]) =>
  fakeServer({ sites: [HOME], crops: [OKRA, TOMATO], varieties });

describe("varieties", () => {
  it("lists varieties with crop, species, type and lot count", async () => {
    start();
    renderApp("/varieties");

    await screen.findByRole("rowheader", { name: "Clemson Spineless" });
    const clemson = within(row("Clemson Spineless"));
    expect(clemson.getByText("Okra")).toBeVisible();
    expect(clemson.getByText("Abelmoschus esculentus")).toBeVisible();
    expect(clemson.getByText("Open-pollinated")).toBeVisible();

    const brandywine = within(row("Brandywine"));
    expect(brandywine.getAllByText("—")).toHaveLength(2);
    expect(brandywine.getByText("2")).toBeVisible();
  });

  it("is reached from the menu", async () => {
    start();
    const { user } = renderApp("/");
    await user.click(await screen.findByRole("link", { name: "Varieties" }));
    expect(await screen.findByRole("heading", { name: "Varieties" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Varieties" })).toHaveAttribute("aria-current", "page");
  });

  it("says so when there are none", async () => {
    start([]);
    renderApp("/varieties");
    expect(await screen.findByText(/No varieties yet/)).toBeVisible();
  });

  it("searches by name", async () => {
    start();
    const { user } = renderApp("/varieties");

    await user.type(await screen.findByLabelText("Find a variety"), "brandy");
    expect(screen.getByRole("rowheader", { name: "Brandywine" })).toBeVisible();
    expect(screen.queryByRole("rowheader", { name: "Clemson Spineless" })).not.toBeInTheDocument();

    await user.type(screen.getByLabelText("Find a variety"), "zzz");
    expect(screen.getByText("No varieties match.")).toBeVisible();
  });

  it("filters by crop, and combines with the search", async () => {
    start();
    const { user } = renderApp("/varieties");

    await user.selectOptions(await screen.findByLabelText("Crop"), "Okra");
    expect(screen.getByRole("rowheader", { name: "Clemson Spineless" })).toBeVisible();
    expect(screen.queryByRole("rowheader", { name: "Brandywine" })).not.toBeInTheDocument();

    await user.type(screen.getByLabelText("Find a variety"), "brandy");
    expect(screen.getByText("No varieties match.")).toBeVisible();
  });

  it("adds a variety, sending blanks as unknown", async () => {
    const server = start([]);
    const { user } = renderApp("/varieties");

    await user.click(await screen.findByRole("button", { name: "Add variety" }));
    const form = within(await dialog());
    await user.selectOptions(form.getByLabelText(/^Crop/), "Tomato");
    await user.type(form.getByLabelText(/^Name/), "Cherokee Purple");
    await user.type(form.getByLabelText(/^Species/), "Solanum lycopersicum");
    await user.selectOptions(form.getByLabelText(/^Type/), "Open-pollinated");
    await user.type(form.getByLabelText(/^Days to maturity/), "80");
    await user.click(form.getByRole("button", { name: "Add variety" }));

    expect(await screen.findByRole("rowheader", { name: "Cherokee Purple" })).toBeVisible();
    expect(server.requests).toContainEqual({
      call: "POST /api/varieties",
      body: {
        cropId: "crop-tomato",
        name: "Cherokee Purple",
        species: "Solanum lycopersicum",
        pollination: "open_pollinated",
        daysToMaturity: 80,
        spacingIn: null,
      },
    });
  });

  it("fills in the crop's species, and follows a change of crop", async () => {
    fakeServer({ sites: [HOME], crops: [OKRA, TOMATO, SQUASH] });
    const { user } = renderApp("/varieties");

    await user.click(await screen.findByRole("button", { name: "Add variety" }));
    const form = within(await dialog());
    const species = form.getByLabelText(/^Species/);
    expect(species).toHaveValue("");

    await user.selectOptions(form.getByLabelText(/^Crop/), "Okra");
    expect(species).toHaveValue("Abelmoschus esculentus");
    await user.selectOptions(form.getByLabelText(/^Crop/), "Squash (summer)");
    expect(species).toHaveValue("Cucurbita pepo");
    await user.selectOptions(form.getByLabelText(/^Crop/), "Tomato");
    expect(species).toHaveValue("");
  });

  it("keeps a species the user typed when the crop changes", async () => {
    fakeServer({ sites: [HOME], crops: [OKRA, TOMATO, SQUASH] });
    const { user } = renderApp("/varieties");

    await user.click(await screen.findByRole("button", { name: "Add variety" }));
    const form = within(await dialog());
    await user.selectOptions(form.getByLabelText(/^Crop/), "Squash (summer)");
    const species = form.getByLabelText(/^Species/);
    await user.clear(species);
    await user.type(species, "Cucurbita moschata");
    await user.selectOptions(form.getByLabelText(/^Crop/), "Okra");
    expect(species).toHaveValue("Cucurbita moschata");
  });

  it("will not add a variety without a crop and a name", async () => {
    const server = start([]);
    const { user } = renderApp("/varieties");

    await user.click(await screen.findByRole("button", { name: "Add variety" }));
    const form = within(await dialog());
    await user.click(form.getByRole("button", { name: "Add variety" }));

    expect(await form.findByText("Crop is required")).toBeVisible();
    expect(form.getByText("Name is required")).toBeVisible();
    expect(server.requests.some((request) => request.call.startsWith("POST"))).toBe(false);
  });

  it("starts a new variety on the crop being filtered", async () => {
    start();
    const { user } = renderApp("/varieties");

    await user.selectOptions(await screen.findByLabelText("Crop"), "Okra");
    await user.click(screen.getByRole("button", { name: "Add variety" }));
    const form = within(await dialog());
    expect(form.getByLabelText(/^Crop/)).toHaveValue("crop-okra");
    expect(form.getByLabelText(/^Species/)).toHaveValue("Abelmoschus esculentus");
  });

  it("edits a variety", async () => {
    const server = start();
    const { user } = renderApp("/varieties");

    await user.click(await screen.findByRole("button", { name: "Edit Clemson Spineless" }));
    const form = within(await dialog());
    expect(form.getByLabelText(/^Spacing/)).toHaveValue("12 in");
    await user.selectOptions(form.getByLabelText(/^Type/), "Hybrid");
    await user.click(form.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(within(row("Clemson Spineless")).getByText("Hybrid")).toBeVisible());
    expect(server.requests).toContainEqual({
      call: "PATCH /api/varieties/variety-clemson",
      body: {
        cropId: "crop-okra",
        name: "Clemson Spineless",
        species: "Abelmoschus esculentus",
        pollination: "hybrid",
        daysToMaturity: 56,
        spacingIn: 12,
      },
    });
  });

  it("shows a name clash on the name field", async () => {
    const server = start();
    server.failNext(
      "PATCH /api/varieties/variety-clemson",
      409,
      'This crop already has a variety named "Clemson Spineless"',
      "name",
    );
    const { user } = renderApp("/varieties");

    await user.click(await screen.findByRole("button", { name: "Edit Clemson Spineless" }));
    const form = within(await dialog());
    await user.click(form.getByRole("button", { name: "Save" }));
    expect(await form.findByText(/already has a variety named/)).toBeVisible();
  });

  it("removes a variety after confirming", async () => {
    const server = start([CLEMSON]);
    const { user } = renderApp("/varieties");

    await user.click(await screen.findByRole("button", { name: "Remove Clemson Spineless" }));
    await user.click(within(await dialog()).getByRole("button", { name: "Remove" }));

    expect(await screen.findByText(/No varieties yet/)).toBeVisible();
    expect(server.varieties).toEqual([]);
  });

  it("explains when a variety cannot be removed", async () => {
    const server = start();
    server.failNext(
      "DELETE /api/varieties/variety-brandywine",
      409,
      "Remove this variety's lots before removing the variety",
    );
    const { user } = renderApp("/varieties");

    await user.click(await screen.findByRole("button", { name: "Remove Brandywine" }));
    const confirm = within(await dialog());
    await user.click(confirm.getByRole("button", { name: "Remove" }));
    expect(await confirm.findByText(/lots before removing/)).toBeVisible();
  });
});

describe("a variety's page", () => {
  const withLots = () =>
    fakeServer({
      sites: [HOME],
      crops: [OKRA, TOMATO],
      varieties: [CLEMSON],
      lots: {
        "variety-clemson": [
          {
            id: "lot-2",
            code: "A26-001",
            harvestYear: 2026,
            sourceType: "saved",
            sourceName: null,
            unit: "grams",
          },
          {
            id: "lot-1",
            code: "A24-007",
            harvestYear: 2024,
            sourceType: "bought",
            sourceName: "Baker Creek",
            unit: "seeds",
          },
        ],
      },
    });

  it("opens from the list and shows the variety's details and lots", async () => {
    withLots();
    const { user } = renderApp("/varieties");

    await user.click(await screen.findByRole("link", { name: "Clemson Spineless" }));

    expect(await screen.findByRole("heading", { name: "Clemson Spineless" })).toBeVisible();
    expect(screen.getByText("Abelmoschus esculentus")).toBeVisible();
    expect(screen.getByText("Open-pollinated")).toBeVisible();
    expect(screen.getByText("12 in")).toBeVisible();

    const older = within(
      screen.getByRole("rowheader", { name: "A24-007" }).closest("tr") as HTMLElement,
    );
    expect(older.getByText("2024")).toBeVisible();
    expect(older.getByText("Bought: Baker Creek")).toBeVisible();
    expect(older.getByText("Seeds")).toBeVisible();
    expect(screen.getByRole("rowheader", { name: "A26-001" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Varieties" })).toHaveAttribute("aria-current", "page");
  });

  it("says so when the variety has no lots", async () => {
    fakeServer({ sites: [HOME], crops: [OKRA], varieties: [CLEMSON] });
    renderApp("/varieties/variety-clemson");
    expect(await screen.findByText("No lots of this variety yet.")).toBeVisible();
  });

  it("edits from the page and shows the change", async () => {
    withLots();
    const { user } = renderApp("/varieties/variety-clemson");

    await user.click(await screen.findByRole("button", { name: "Edit" }));
    const form = within(await dialog());
    const name = form.getByLabelText(/^Name/);
    await user.clear(name);
    await user.type(name, "Clemson 80");
    await user.click(form.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("heading", { name: "Clemson 80" })).toBeVisible();
  });

  it("returns to the list after removing", async () => {
    const server = fakeServer({ sites: [HOME], crops: [OKRA], varieties: [CLEMSON] });
    const { user } = renderApp("/varieties/variety-clemson");

    await user.click(await screen.findByRole("button", { name: "Remove" }));
    await user.click(within(await dialog()).getByRole("button", { name: "Remove" }));

    expect(await screen.findByRole("heading", { name: "Varieties" })).toBeVisible();
    expect(server.varieties).toEqual([]);
  });

  it("says so when the variety does not exist", async () => {
    fakeServer({ sites: [HOME], crops: [OKRA] });
    renderApp("/varieties/nope");
    expect(await screen.findByText("Variety not found")).toBeVisible();
    expect(screen.getByRole("link", { name: /All varieties/ })).toBeVisible();
  });
});
