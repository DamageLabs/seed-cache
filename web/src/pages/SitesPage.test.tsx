import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Location, Site } from "../api";
import { fakeServer, HOME, renderApp } from "../test-utils";

const CABIN: Site = {
  id: "site-b",
  name: "Cabin",
  code: "B",
  lastSpringFrost: null,
  firstFallFrost: "10-05",
  isThisInstall: false,
};

const PANTRY: Location = { id: "loc-1", siteId: HOME.id, name: "Pantry", storageType: "room" };

const dialog = () => screen.findByRole("dialog");

describe("sites and locations", () => {
  it("lists each site with its frost dates and locations", async () => {
    fakeServer({ sites: [HOME, CABIN], locations: [PANTRY] });
    renderApp("/sites");

    const home = await screen.findByRole("region", { name: "Home" });
    expect(within(home).getByText("This install")).toBeVisible();
    expect(within(home).getByText(/Last spring frost: April 15/)).toBeVisible();
    expect(within(home).getByText(/First fall frost: Not set/)).toBeVisible();
    expect(within(home).getByRole("cell", { name: "Pantry" })).toBeVisible();
    expect(within(home).getByRole("cell", { name: "Room temperature" })).toBeVisible();

    const cabin = screen.getByRole("region", { name: "Cabin" });
    expect(within(cabin).getByText(/First fall frost: October 5/)).toBeVisible();
    expect(within(cabin).getByText(/No locations yet/)).toBeVisible();
  });

  it("only offers to remove a site this install does not belong to", async () => {
    fakeServer({ sites: [HOME, CABIN] });
    renderApp("/sites");

    await screen.findByRole("region", { name: "Home" });
    expect(screen.queryByRole("button", { name: "Remove Home" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove Cabin" })).toBeVisible();
  });

  it("adds a second site", async () => {
    const server = fakeServer({ sites: [HOME] });
    const { user } = renderApp("/sites");

    await user.click(await screen.findByRole("button", { name: "Add site" }));
    const form = within(await dialog());
    await user.type(form.getByLabelText(/^Name/), "Cabin");
    await user.type(form.getByLabelText(/^Code/), "b");
    await user.click(form.getByRole("button", { name: "Add site" }));

    expect(await screen.findByRole("region", { name: "Cabin" })).toBeVisible();
    expect(server.requests).toContainEqual({
      call: "POST /api/sites",
      body: { name: "Cabin", code: "B", lastSpringFrost: null, firstFallFrost: null },
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("edits a site without letting its code change", async () => {
    const server = fakeServer({ sites: [HOME] });
    const { user } = renderApp("/sites");

    await user.click(await screen.findByRole("button", { name: "Edit Home" }));
    const form = within(await dialog());
    expect(form.getByLabelText(/^Code/)).toBeDisabled();
    const name = form.getByLabelText(/^Name/);
    await user.clear(name);
    await user.type(name, "Farmhouse");
    await user.click(form.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("region", { name: "Farmhouse" })).toBeVisible();
    expect(server.requests).toContainEqual({
      call: "PATCH /api/sites/site-a",
      body: { name: "Farmhouse", lastSpringFrost: "04-15", firstFallFrost: null },
    });
  });

  it("removes a site after confirming", async () => {
    const server = fakeServer({ sites: [HOME, CABIN] });
    const { user } = renderApp("/sites");

    await user.click(await screen.findByRole("button", { name: "Remove Cabin" }));
    const confirm = within(await dialog());
    expect(confirm.getByText("Remove Cabin?")).toBeVisible();
    await user.click(confirm.getByRole("button", { name: "Remove" }));

    await waitFor(() =>
      expect(screen.queryByRole("region", { name: "Cabin" })).not.toBeInTheDocument(),
    );
    expect(server.sites).toEqual([HOME]);
  });

  it("adds a location to a site", async () => {
    const server = fakeServer({ sites: [HOME] });
    const { user } = renderApp("/sites");

    await user.click(await screen.findByRole("button", { name: "Add location at Home" }));
    const form = within(await dialog());
    await user.type(form.getByLabelText(/^Name/), "Chest freezer");
    await user.selectOptions(form.getByLabelText(/^Storage/), "Freezer");
    await user.click(form.getByRole("button", { name: "Add location" }));

    expect(await screen.findByRole("cell", { name: "Chest freezer" })).toBeVisible();
    expect(screen.getByRole("cell", { name: "Freezer" })).toBeVisible();
    expect(server.requests).toContainEqual({
      call: "POST /api/locations",
      body: { siteId: "site-a", name: "Chest freezer", storageType: "freezer" },
    });
  });

  it("edits a location", async () => {
    const server = fakeServer({ sites: [HOME], locations: [PANTRY] });
    const { user } = renderApp("/sites");

    await user.click(await screen.findByRole("button", { name: "Edit Pantry" }));
    const form = within(await dialog());
    expect(form.getByLabelText(/^Name/)).toHaveValue("Pantry");
    await user.selectOptions(form.getByLabelText(/^Storage/), "Fridge");
    await user.click(form.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("cell", { name: "Fridge" })).toBeVisible();
    expect(server.requests).toContainEqual({
      call: "PATCH /api/locations/loc-1",
      body: { name: "Pantry", storageType: "fridge" },
    });
  });

  it("keeps the dialog open and explains when a save is refused", async () => {
    const server = fakeServer({ sites: [HOME], locations: [PANTRY] });
    server.failNext(
      "POST /api/locations",
      409,
      'This site already has a location named "Pantry"',
      "name",
    );
    const { user } = renderApp("/sites");

    await user.click(await screen.findByRole("button", { name: "Add location at Home" }));
    const form = within(await dialog());
    await user.type(form.getByLabelText(/^Name/), "Pantry");
    await user.click(form.getByRole("button", { name: "Add location" }));

    expect(await form.findByText(/already has a location named/)).toBeVisible();
    expect(server.locations).toEqual([PANTRY]);
  });

  it("removes a location after confirming", async () => {
    const server = fakeServer({ sites: [HOME], locations: [PANTRY] });
    const { user } = renderApp("/sites");

    await user.click(await screen.findByRole("button", { name: "Remove Pantry" }));
    await user.click(within(await dialog()).getByRole("button", { name: "Remove" }));

    expect(await screen.findByText(/No locations yet/)).toBeVisible();
    expect(server.locations).toEqual([]);
  });

  it("explains when a location cannot be removed", async () => {
    const server = fakeServer({ sites: [HOME], locations: [PANTRY] });
    server.failNext(
      "DELETE /api/locations/loc-1",
      409,
      "Move the containers out of this location before removing it",
    );
    const { user } = renderApp("/sites");

    await user.click(await screen.findByRole("button", { name: "Remove Pantry" }));
    const confirm = within(await dialog());
    await user.click(confirm.getByRole("button", { name: "Remove" }));

    expect(await confirm.findByText(/Move the containers out/)).toBeVisible();
    expect(screen.getByRole("cell", { name: "Pantry" })).toBeVisible();
  });
});
