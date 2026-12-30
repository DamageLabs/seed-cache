import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Lot } from "../api";
import { todayLocal } from "../format";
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

const today = todayLocal();

/** A counted lot with one container, so nowhere to move seed to. */
const PACKET_LOT: Lot = {
  ...OKRA_LOT,
  id: "lot-packet",
  code: "A25-001",
  unit: "seeds",
  quantity: 45,
  seedCount: 45,
  containers: [
    {
      ...(OKRA_LOT.containers[0] as Lot["containers"][number]),
      id: "packet-1",
      code: "A25-001-A1",
      lotId: "lot-packet",
      quantity: 45,
      seedCount: 45,
    },
  ],
};

const dialog = () => screen.findByRole("dialog");
const rows = () => screen.getAllByRole("row").slice(1);
const start = () =>
  fakeServer({
    sites: [HOME],
    locations: [PANTRY, FRIDGE],
    crops: [OKRA],
    varieties: [CLEMSON],
    inventory: [OKRA_LOT, PACKET_LOT],
  });

describe("a container's page", () => {
  it("opens from its lot and shows what it holds and its history", async () => {
    start();
    const { user } = renderApp("/lots/lot-okra");

    await user.click(await screen.findByRole("link", { name: "A24-001-A1" }));

    expect(await screen.findByRole("heading", { name: "A24-001-A1" })).toBeVisible();
    expect(screen.getByRole("link", { name: "← Lot A24-001" })).toHaveAttribute(
      "href",
      "/lots/lot-okra",
    );
    expect(screen.getByRole("link", { name: "Clemson Spineless" })).toBeVisible();
    expect(screen.getByText("Okra, 2024")).toBeVisible();
    expect(screen.getByText("40 g (about 720 seeds)")).toBeVisible();
    expect(screen.getByText("Home: Pantry")).toBeVisible();

    const [opening] = rows();
    const cells = within(opening as HTMLElement);
    expect(cells.getByText("2 Nov 2024")).toBeVisible();
    expect(cells.getByText("Starting amount")).toBeVisible();
    expect(cells.getByText("+40 g")).toBeVisible();
    expect(screen.getByRole("link", { name: "Inventory" })).toHaveAttribute("aria-current", "page");
  });

  it("withdraws in two taps and an amount, defaulting to sown today", async () => {
    const server = start();
    const { user } = renderApp("/containers/container-1");

    await user.click(await screen.findByRole("button", { name: "Withdraw" }));
    const form = within(await dialog());
    expect(form.getByText("This container holds 40 g.")).toBeVisible();
    await user.type(form.getByLabelText(/^Amount to take out/), "12.5");
    await user.click(form.getByRole("button", { name: "Withdraw" }));

    // Shown as what it holds and as the latest balance.
    expect((await screen.findAllByText("27.5 g"))[0]).toBeVisible();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    const latest = within(rows()[0] as HTMLElement);
    expect(latest.getByText("Sown")).toBeVisible();
    expect(latest.getByText("−12.5 g")).toBeVisible();
    expect(server.requests).toContainEqual({
      call: "POST /api/containers/container-1/withdrawals",
      body: { quantity: 12.5, reason: "sown", occurredOn: today, note: null },
    });
  });

  it("records a reason, date and note with a withdrawal", async () => {
    const server = start();
    const { user } = renderApp("/containers/container-1");

    await user.click(await screen.findByRole("button", { name: "Withdraw" }));
    const form = within(await dialog());
    await user.type(form.getByLabelText(/^Amount to take out/), "5");
    await user.selectOptions(form.getByLabelText("Reason"), "Given away");
    await user.clear(form.getByLabelText(/^Date/));
    await user.type(form.getByLabelText(/^Date/), "2025-04-01");
    await user.type(form.getByLabelText(/^Note/), " For the seed swap ");
    await user.click(form.getByRole("button", { name: "Withdraw" }));

    const latest = within((await screen.findByText("Given away")).closest("tr") as HTMLElement);
    expect(latest.getByText("1 Apr 2025")).toBeVisible();
    expect(latest.getByText("For the seed swap")).toBeVisible();
    expect(server.requests).toContainEqual({
      call: "POST /api/containers/container-1/withdrawals",
      body: {
        quantity: 5,
        reason: "given_away",
        occurredOn: "2025-04-01",
        note: "For the seed swap",
      },
    });
  });

  it("will not withdraw more than the container holds, or nothing", async () => {
    const server = start();
    const { user } = renderApp("/containers/container-1");

    await user.click(await screen.findByRole("button", { name: "Withdraw" }));
    const form = within(await dialog());
    await user.click(form.getByRole("button", { name: "Withdraw" }));
    expect(await form.findByText("Enter an amount")).toBeVisible();

    await user.type(form.getByLabelText(/^Amount to take out/), "41");
    await user.click(form.getByRole("button", { name: "Withdraw" }));
    expect(await form.findByText("This container holds only 40 g")).toBeVisible();
    expect(server.requests.some((request) => request.call.startsWith("POST"))).toBe(false);
  });

  it("will not date an entry in the future", async () => {
    start();
    const { user } = renderApp("/containers/container-1");

    await user.click(await screen.findByRole("button", { name: "Withdraw" }));
    const form = within(await dialog());
    await user.type(form.getByLabelText(/^Amount to take out/), "1");
    await user.clear(form.getByLabelText(/^Date/));
    await user.type(form.getByLabelText(/^Date/), "2999-01-01");
    await user.click(form.getByRole("button", { name: "Withdraw" }));
    expect(await form.findByText("Date cannot be in the future")).toBeVisible();
  });

  it("shows the server's refusal on the amount", async () => {
    const server = start();
    server.failNext(
      "POST /api/containers/container-1/withdrawals",
      400,
      "This container holds only 3 g",
      "quantity",
    );
    const { user } = renderApp("/containers/container-1");

    await user.click(await screen.findByRole("button", { name: "Withdraw" }));
    const form = within(await dialog());
    await user.type(form.getByLabelText(/^Amount to take out/), "5");
    await user.click(form.getByRole("button", { name: "Withdraw" }));
    expect(await form.findByText("This container holds only 3 g")).toBeVisible();
  });

  it("adds seed", async () => {
    const server = start();
    const { user } = renderApp("/containers/container-1");

    await user.click(await screen.findByRole("button", { name: "Add" }));
    const form = within(await dialog());
    expect(form.queryByLabelText("Reason")).not.toBeInTheDocument();
    await user.type(form.getByLabelText(/^Amount to add/), "9.5");
    await user.click(form.getByRole("button", { name: "Add" }));

    // Shown as what it holds and as the latest balance.
    expect((await screen.findAllByText("49.5 g"))[0]).toBeVisible();
    expect(within(rows()[0] as HTMLElement).getByText("Added")).toBeVisible();
    expect(server.requests).toContainEqual({
      call: "POST /api/containers/container-1/additions",
      body: { quantity: 9.5, occurredOn: today, note: null },
    });
  });

  it("moves seed to the lot's other container, and links the two ends", async () => {
    const server = start();
    const { user } = renderApp("/containers/container-1");

    await user.click(await screen.findByRole("button", { name: "Move to another container" }));
    const form = within(await dialog());
    // The only other container is already chosen.
    expect(form.getByLabelText(/^Move to/)).toHaveValue("container-2");
    expect(form.getByRole("option", { name: "A24-001-A2 · Home: Fridge (0 g)" })).toBeVisible();
    await user.type(form.getByLabelText(/^Amount to move/), "15");
    await user.click(form.getByRole("button", { name: "Move" }));

    // Shown as what it holds and as the latest balance.
    expect((await screen.findAllByText("25 g"))[0]).toBeVisible();
    const latest = within(rows()[0] as HTMLElement);
    expect(latest.getByText(/Moved to/)).toBeVisible();
    expect(latest.getByText("−15 g")).toBeVisible();
    expect(server.requests).toContainEqual({
      call: "POST /api/containers/container-1/transfers",
      body: { quantity: 15, toContainerId: "container-2", occurredOn: today, note: null },
    });

    await user.click(latest.getByRole("link", { name: "A24-001-A2" }));
    expect(await screen.findByRole("heading", { name: "A24-001-A2" })).toBeVisible();
    const arrival = within(rows()[0] as HTMLElement);
    expect(arrival.getByText(/Moved from/)).toBeVisible();
    expect(arrival.getByText("+15 g")).toBeVisible();
    expect(arrival.getByRole("link", { name: "A24-001-A1" })).toBeVisible();
  });

  it("corrects the count by entering what is there", async () => {
    const server = start();
    const { user } = renderApp("/containers/container-1");

    await user.click(await screen.findByRole("button", { name: "Correct count" }));
    const form = within(await dialog());
    expect(form.getByText(/The record shows 40 g\./)).toBeVisible();

    await user.type(form.getByLabelText(/^Counted amount/), "40");
    await user.click(form.getByRole("button", { name: "Correct" }));
    expect(await form.findByText("That is what the record already shows")).toBeVisible();

    await user.clear(form.getByLabelText(/^Counted amount/));
    await user.type(form.getByLabelText(/^Counted amount/), "36.2");
    await user.click(form.getByRole("button", { name: "Correct" }));

    // Shown as what it holds and as the latest balance.
    expect((await screen.findAllByText("36.2 g"))[0]).toBeVisible();
    const latest = within(rows()[0] as HTMLElement);
    expect(latest.getByText("Corrected to count")).toBeVisible();
    expect(latest.getByText("−3.8 g")).toBeVisible();
    expect(server.requests).toContainEqual({
      call: "POST /api/containers/container-1/corrections",
      body: { countedQuantity: 36.2, occurredOn: today, note: null },
    });
  });

  it("offers an empty container only what makes sense", async () => {
    start();
    renderApp("/containers/container-2");

    expect(await screen.findByText("Empty")).toBeVisible();
    expect(screen.getByRole("button", { name: "Withdraw" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Move to another container" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Add" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Correct count" })).toBeEnabled();
    expect(screen.getByText("Nothing has been recorded for this container yet.")).toBeVisible();
  });

  it("counts whole seeds, and cannot move seed in a lot with one container", async () => {
    start();
    const { user } = renderApp("/containers/packet-1");

    expect((await screen.findAllByText("45 seeds"))[0]).toBeVisible();
    expect(screen.getByRole("button", { name: "Move to another container" })).toBeDisabled();
    expect(
      screen.getByText("Seed can be moved once this lot has a second container."),
    ).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Withdraw" }));
    const form = within(await dialog());
    await user.type(form.getByLabelText(/^Amount to take out/), "44");
    await user.click(form.getByRole("button", { name: "Withdraw" }));
    // Shown as what it holds and as the latest balance.
    expect((await screen.findAllByText("1 seed"))[0]).toBeVisible();
    expect(within(rows()[0] as HTMLElement).getByText("−44 seeds")).toBeVisible();
  });

  it("has no way to edit or remove an entry", async () => {
    start();
    renderApp("/containers/container-1");

    const table = within(await screen.findByRole("table"));
    expect(table.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByText(/Entries are never changed or removed/)).toBeVisible();
  });

  it("says so when the container does not exist", async () => {
    start();
    renderApp("/containers/nope");
    expect(await screen.findByText("Container not found")).toBeVisible();
    await waitFor(() => expect(screen.getByRole("link", { name: "← Inventory" })).toBeVisible());
  });
});
