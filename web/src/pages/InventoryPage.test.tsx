import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Lot, Variety } from "../api";
import {
  CLEMSON,
  FRIDGE,
  fakeServer,
  HOME,
  OKRA,
  OKRA_LOT,
  PANTRY,
  renderApp,
} from "../test-utils";

const BRANDYWINE: Variety = {
  ...CLEMSON,
  id: "variety-brandywine",
  cropName: "Tomato",
  name: "Brandywine",
};

const EMPTY_LOT: Lot = {
  ...OKRA_LOT,
  id: "lot-empty",
  code: "A22-001",
  harvestYear: 2022,
  quantity: 0,
  seedCount: 0,
  isEmpty: true,
  containers: [],
};

const SEED_LOT: Lot = {
  ...OKRA_LOT,
  id: "lot-tomato",
  code: "A25-001",
  varietyId: "variety-brandywine",
  varietyName: "Brandywine",
  cropName: "Tomato",
  harvestYear: 2025,
  unit: "seeds",
  quantity: 45,
  seedCount: 45,
  containers: [],
};

const dialog = () => screen.findByRole("dialog");
const row = (name: string) => screen.getByRole("rowheader", { name }).closest("tr") as HTMLElement;
const start = (inventory: Lot[] = [OKRA_LOT, EMPTY_LOT, SEED_LOT]) =>
  fakeServer({
    sites: [HOME],
    locations: [PANTRY, FRIDGE],
    crops: [OKRA],
    varieties: [CLEMSON, BRANDYWINE],
    inventory,
  });

describe("inventory", () => {
  it("lists lots that hold seed, with quantity and where it is stored", async () => {
    start();
    renderApp("/");

    await screen.findByRole("rowheader", { name: "A24-001" });
    const okra = within(row("A24-001"));
    expect(okra.getByText("Clemson Spineless")).toBeVisible();
    expect(okra.getByText("Okra")).toBeVisible();
    expect(okra.getByText("2024")).toBeVisible();
    expect(okra.getByText("40 g (about 720 seeds)")).toBeVisible();
    // The empty jar in the fridge is not a place the seed is.
    expect(okra.getByText("Home: Pantry")).toBeVisible();

    expect(within(row("A25-001")).getByText("45 seeds")).toBeVisible();
  });

  it("hides empty lots until asked, and says how many", async () => {
    start();
    const { user } = renderApp("/");

    await screen.findByRole("rowheader", { name: "A24-001" });
    expect(screen.queryByRole("rowheader", { name: "A22-001" })).not.toBeInTheDocument();
    expect(screen.getByText("1 empty lot is hidden.")).toBeVisible();

    await user.click(screen.getByLabelText("Show empty lots"));
    expect(within(row("A22-001")).getByText("Empty")).toBeVisible();
    expect(screen.queryByText(/hidden/)).not.toBeInTheDocument();
  });

  it("finds lots by variety, crop or code", async () => {
    start();
    const { user } = renderApp("/");
    const search = await screen.findByLabelText("Find a lot");

    await user.type(search, "brandy");
    expect(screen.getByRole("rowheader", { name: "A25-001" })).toBeVisible();
    expect(screen.queryByRole("rowheader", { name: "A24-001" })).not.toBeInTheDocument();

    await user.clear(search);
    await user.type(search, "a24");
    expect(screen.getByRole("rowheader", { name: "A24-001" })).toBeVisible();
    expect(screen.queryByRole("rowheader", { name: "A25-001" })).not.toBeInTheDocument();

    await user.clear(search);
    await user.type(search, "zzz");
    expect(screen.getByText("No lots match.")).toBeVisible();
  });

  it("says so when there are no lots", async () => {
    start([]);
    renderApp("/");
    expect(await screen.findByText("No seed lots yet.")).toBeVisible();
  });

  it("asks for a variety, then a location, before a lot can be added", async () => {
    fakeServer({ sites: [HOME], crops: [OKRA] });
    renderApp("/");
    expect(await screen.findByText("Add a variety first")).toBeVisible();
    expect(screen.getByRole("button", { name: "Add lot" })).toBeDisabled();
    expect(screen.getByRole("link", { name: "Add a variety" })).toHaveAttribute(
      "href",
      "/varieties",
    );
  });

  it("asks for a location when there are varieties but nowhere to keep seed", async () => {
    fakeServer({ sites: [HOME], crops: [OKRA], varieties: [CLEMSON] });
    renderApp("/");
    expect(await screen.findByText("Add a storage location first")).toBeVisible();
    expect(screen.getByRole("link", { name: "Add a location" })).toHaveAttribute("href", "/sites");
  });

  it("adds a lot with two containers in one go, then opens it", async () => {
    const server = start([]);
    const { user } = renderApp("/");

    await user.click(await screen.findByRole("button", { name: "Add lot" }));
    const form = within(await dialog());
    await user.selectOptions(form.getByLabelText(/^Variety/), "Okra: Clemson Spineless");
    const year = form.getByLabelText(/^Harvest year/);
    await user.clear(year);
    await user.type(year, "2024");
    await user.selectOptions(form.getByLabelText(/^Source$/), "Saved from my own plants");
    await user.type(form.getByLabelText(/^Source name/), "Back garden");
    await user.type(form.getByLabelText(/^Plants saved from/), "12");

    const first = within(form.getByRole("group", { name: "Container 1" }));
    await user.selectOptions(first.getByLabelText(/^Location/), "Home: Pantry");
    await user.type(first.getByLabelText(/^Quantity/), "40");
    await user.type(first.getByLabelText(/^Sealed on/), "2024-11-02");

    await user.click(form.getByRole("button", { name: "Add another container" }));
    const second = within(form.getByRole("group", { name: "Container 2" }));
    await user.selectOptions(second.getByLabelText(/^Location/), "Home: Fridge");
    await user.type(second.getByLabelText(/^Quantity/), "60.5");

    await user.click(form.getByRole("button", { name: "Add lot" }));

    expect(await screen.findByRole("heading", { name: "A24-001" })).toBeVisible();
    expect(screen.getByRole("rowheader", { name: "A24-001-A1" })).toBeVisible();
    expect(screen.getByRole("rowheader", { name: "A24-001-A2" })).toBeVisible();
    expect(server.requests).toContainEqual({
      call: "POST /api/lots",
      body: {
        varietyId: "variety-clemson",
        harvestYear: 2024,
        unit: "grams",
        sourceType: "saved",
        sourceName: "Back garden",
        seedsPerGram: null,
        plantsSavedFrom: 12,
        containers: [
          {
            locationId: "location-pantry",
            quantity: 40,
            sealDate: "2024-11-02",
            desiccantDate: null,
          },
          { locationId: "location-fridge", quantity: 60.5, sealDate: null, desiccantDate: null },
        ],
      },
    });
  });

  it("checks the lot form before sending it", async () => {
    const server = start([]);
    const { user } = renderApp("/");

    await user.click(await screen.findByRole("button", { name: "Add lot" }));
    const form = within(await dialog());
    await user.clear(form.getByLabelText(/^Harvest year/));
    await user.selectOptions(form.getByLabelText(/^Measured in/), "Seeds (counted)");
    await user.type(form.getByLabelText(/^Quantity/), "2.5");
    await user.click(form.getByRole("button", { name: "Add lot" }));

    expect(await form.findByText("Variety is required")).toBeVisible();
    expect(form.getByText("Enter the year the seed was harvested")).toBeVisible();
    expect(form.getByText("Location is required")).toBeVisible();
    expect(server.requests.some((request) => request.call.startsWith("POST"))).toBe(false);
  });

  it("only asks how many plants seed was saved from when it was saved", async () => {
    start([]);
    const { user } = renderApp("/");

    await user.click(await screen.findByRole("button", { name: "Add lot" }));
    const form = within(await dialog());
    expect(form.queryByLabelText(/^Plants saved from/)).not.toBeInTheDocument();
    await user.selectOptions(form.getByLabelText(/^Source$/), "Bought");
    expect(form.queryByLabelText(/^Plants saved from/)).not.toBeInTheDocument();
    await user.selectOptions(form.getByLabelText(/^Source$/), "Saved from my own plants");
    expect(form.getByLabelText(/^Plants saved from/)).toBeVisible();
  });

  it("offers to remove sample data only when some is loaded", async () => {
    start();
    renderApp("/");
    await screen.findByRole("rowheader", { name: "A24-001" });
    expect(screen.queryByText("Sample data is loaded")).not.toBeInTheDocument();
  });

  it("removes sample data after confirming", async () => {
    const server = fakeServer({
      sites: [HOME],
      locations: [PANTRY],
      crops: [OKRA],
      varieties: [CLEMSON],
      inventory: [OKRA_LOT],
      hasSampleData: true,
    });
    const { user } = renderApp("/");

    expect(await screen.findByText("Sample data is loaded")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Remove sample data" }));
    await user.click(within(await dialog()).getByRole("button", { name: "Remove" }));

    expect(await screen.findByText("No seed lots yet.")).toBeVisible();
    expect(screen.queryByText("Sample data is loaded")).not.toBeInTheDocument();
    expect(server.requests).toContainEqual({ call: "DELETE /api/sample-data", body: undefined });
  });

  it("explains when sample data cannot be removed", async () => {
    const server = fakeServer({ sites: [HOME], inventory: [OKRA_LOT], hasSampleData: true });
    server.failNext(
      "DELETE /api/sample-data",
      409,
      "Some of your own lots or containers use a sample variety or location.",
    );
    const { user } = renderApp("/");

    await user.click(await screen.findByRole("button", { name: "Remove sample data" }));
    const confirm = within(await dialog());
    await user.click(confirm.getByRole("button", { name: "Remove" }));
    expect(await confirm.findByText(/Some of your own lots/)).toBeVisible();
  });

  it("can add a lot with no containers", async () => {
    const server = start([]);
    const { user } = renderApp("/");

    await user.click(await screen.findByRole("button", { name: "Add lot" }));
    const form = within(await dialog());
    await user.selectOptions(form.getByLabelText(/^Variety/), "Okra: Clemson Spineless");
    await user.click(form.getByRole("button", { name: "Remove container 1" }));
    await user.click(form.getByRole("button", { name: "Add lot" }));

    expect(await screen.findByText("This lot has no containers yet.")).toBeVisible();
    await waitFor(() => expect(server.inventory).toHaveLength(1));
    expect(server.inventory[0]?.containers).toEqual([]);
  });
});
