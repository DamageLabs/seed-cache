import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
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

const dialog = () => screen.findByRole("dialog");
const row = (name: string) => screen.getByRole("rowheader", { name }).closest("tr") as HTMLElement;
const start = () =>
  fakeServer({
    sites: [HOME],
    locations: [PANTRY, FRIDGE],
    crops: [OKRA],
    varieties: [CLEMSON],
    inventory: [OKRA_LOT],
  });

describe("a lot's page", () => {
  it("opens from the inventory and shows the lot and its containers", async () => {
    start();
    const { user } = renderApp("/");

    await user.click(await screen.findByRole("link", { name: "A24-001" }));

    expect(await screen.findByRole("heading", { name: "A24-001" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Clemson Spineless" })).toHaveAttribute(
      "href",
      "/varieties/variety-clemson",
    );
    expect(screen.getByText("Saved: Back garden")).toBeVisible();
    expect(screen.getByText("Crop's figure")).toBeVisible();
    expect(screen.getByText("12")).toBeVisible();

    const jar = within(row("A24-001-A1"));
    expect(jar.getByText("Pantry")).toBeVisible();
    expect(jar.getByText("40 g (about 720 seeds)")).toBeVisible();
    expect(jar.getByText("2 Nov 2024")).toBeVisible();
    // A container at zero is marked empty.
    expect(within(row("A24-001-A2")).getByText("Empty")).toBeVisible();
    expect(screen.getByRole("link", { name: "Inventory" })).toHaveAttribute("aria-current", "page");
  });

  it("edits the lot, without offering the unit or harvest year", async () => {
    const server = start();
    const { user } = renderApp("/lots/lot-okra");

    await user.click(await screen.findByRole("button", { name: "Edit lot" }));
    const form = within(await dialog());
    expect(form.queryByLabelText(/^Measured in/)).not.toBeInTheDocument();
    expect(form.queryByLabelText(/^Harvest year/)).not.toBeInTheDocument();
    expect(form.queryByRole("button", { name: "Add another container" })).not.toBeInTheDocument();
    await user.type(form.getByLabelText(/^Seeds per gram/), "20");
    await user.click(form.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(server.requests).toContainEqual({
      call: "PATCH /api/lots/lot-okra",
      body: {
        varietyId: "variety-clemson",
        sourceType: "saved",
        sourceName: "Back garden",
        seedsPerGram: 20,
        plantsSavedFrom: 12,
      },
    });
  });

  it("moves a container to another location", async () => {
    const server = start();
    const { user } = renderApp("/lots/lot-okra");

    await user.click(await screen.findByRole("button", { name: "Move or edit A24-001-A1" }));
    const form = within(await dialog());
    expect(form.queryByLabelText(/^Quantity/)).not.toBeInTheDocument();
    expect(form.getByLabelText(/^Sealed on/)).toHaveValue("2024-11-02");
    await user.selectOptions(form.getByLabelText(/^Location/), "Home: Fridge");
    await user.click(form.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(within(row("A24-001-A1")).getByText("Fridge")).toBeVisible());
    expect(server.requests).toContainEqual({
      call: "PATCH /api/containers/container-1",
      body: { locationId: "location-fridge", sealDate: "2024-11-02", desiccantDate: null },
    });
  });

  it("adds a container with an opening quantity", async () => {
    const server = start();
    const { user } = renderApp("/lots/lot-okra");

    await user.click(await screen.findByRole("button", { name: "Add container" }));
    const form = within(await dialog());
    await user.selectOptions(form.getByLabelText(/^Location/), "Home: Pantry");
    await user.type(form.getByLabelText(/^Quantity/), "15");
    await user.click(form.getByRole("button", { name: "Add container" }));

    expect(await screen.findByRole("rowheader", { name: "A24-001-A3" })).toBeVisible();
    expect(server.requests).toContainEqual({
      call: "POST /api/lots/lot-okra/containers",
      body: { locationId: "location-pantry", quantity: 15, sealDate: null, desiccantDate: null },
    });
  });

  it("will not add a container without a location", async () => {
    start();
    const { user } = renderApp("/lots/lot-okra");

    await user.click(await screen.findByRole("button", { name: "Add container" }));
    const form = within(await dialog());
    await user.click(form.getByRole("button", { name: "Add container" }));
    expect(await form.findByText("Location is required")).toBeVisible();
  });

  it("removes a container after confirming", async () => {
    const server = start();
    const { user } = renderApp("/lots/lot-okra");

    await user.click(await screen.findByRole("button", { name: "Remove A24-001-A2" }));
    await user.click(within(await dialog()).getByRole("button", { name: "Remove" }));

    await waitFor(() =>
      expect(screen.queryByRole("rowheader", { name: "A24-001-A2" })).not.toBeInTheDocument(),
    );
    expect(server.inventory[0]?.containers).toHaveLength(1);
  });

  it("explains when a container cannot be removed", async () => {
    const server = start();
    server.failNext(
      "DELETE /api/containers/container-1",
      409,
      "Only an empty container can be removed",
    );
    const { user } = renderApp("/lots/lot-okra");

    await user.click(await screen.findByRole("button", { name: "Remove A24-001-A1" }));
    const confirm = within(await dialog());
    await user.click(confirm.getByRole("button", { name: "Remove" }));
    expect(await confirm.findByText("Only an empty container can be removed")).toBeVisible();
  });

  it("returns to the inventory after removing the lot", async () => {
    const server = start();
    const { user } = renderApp("/lots/lot-okra");

    await user.click(await screen.findByRole("button", { name: "Remove lot" }));
    await user.click(within(await dialog()).getByRole("button", { name: "Remove" }));

    expect(await screen.findByRole("heading", { name: "Inventory" })).toBeVisible();
    expect(server.inventory).toEqual([]);
  });

  it("says so when the lot does not exist", async () => {
    start();
    renderApp("/lots/nope");
    expect(await screen.findByText("Lot not found")).toBeVisible();
    expect(screen.getByRole("link", { name: "← Inventory" })).toBeVisible();
  });
});
