import { screen } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { fakeServer, renderApp } from "../test-utils";

const EXPORT = {
  format: "seed-cache-export",
  formatVersion: 1,
  schemaVersion: 4,
  exportedAt: "2026-12-30T15:04:05.000Z",
  sourceSite: { id: "site-k", code: "K", name: "Ranch House" },
  tables: {
    site: [
      { id: "site-k", name: "Ranch House", code: "K", deleted_at: null },
      { id: "site-b", name: "Oak Bend", code: "B", deleted_at: null },
      { id: "site-x", name: "Old Barn", code: "X", deleted_at: "2026-01-01T00:00:00.000Z" },
    ],
    lot: [
      { id: "lot-1", deleted_at: null },
      { id: "lot-2", deleted_at: null },
      { id: "lot-3", deleted_at: "2026-02-02T00:00:00.000Z" },
    ],
    container: [{ id: "jar-1", deleted_at: null }],
  },
};

async function chooseFile(user: UserEvent, text = JSON.stringify(EXPORT)) {
  await screen.findByRole("heading", { name: "Welcome to Seed Cache" });
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  await user.upload(input, new File([text], "seed-cache.json", { type: "application/json" }));
}

describe("restoring on the welcome screen", () => {
  it("offers a restore beside creating the first site", async () => {
    fakeServer();
    renderApp();

    expect(await screen.findByRole("heading", { name: "Or restore from an export" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Restore" })).not.toBeInTheDocument();
  });

  it("describes the file and restores it as the site that wrote it", async () => {
    const server = fakeServer();
    const { user } = renderApp();

    await chooseFile(user);

    expect(await screen.findByText("Exported 30 Dec 2026: 2 lots in 1 container.")).toBeVisible();
    const site = screen.getByLabelText("This copy of the app lives at");
    expect(site).toHaveDisplayValue("Ranch House (K)");
    expect(screen.queryByRole("option", { name: "Old Barn (X)" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Restore" }));

    expect(await screen.findByRole("navigation", { name: "Main" })).toBeVisible();
    expect(server.requests).toContainEqual({
      call: "POST /api/restore",
      body: { file: EXPORT, siteId: "site-k" },
    });
    expect(server.sites.find((entry) => entry.isThisInstall)?.name).toBe("Ranch House");
  });

  it("can restore as the other house", async () => {
    const server = fakeServer();
    const { user } = renderApp();

    await chooseFile(user);
    await user.selectOptions(
      await screen.findByLabelText("This copy of the app lives at"),
      "Oak Bend (B)",
    );
    await user.click(screen.getByRole("button", { name: "Restore" }));

    expect(await screen.findByRole("navigation", { name: "Main" })).toBeVisible();
    expect(server.sites.find((entry) => entry.isThisInstall)?.code).toBe("B");
  });

  it.each([
    ["a file that is not JSON", "crop,variety\nOkra,Clemson"],
    ["JSON that is not an export", JSON.stringify({ hello: "world" })],
  ])("turns away %s without asking the server", async (_name, text) => {
    const server = fakeServer();
    const { user } = renderApp();

    await chooseFile(user, text);

    expect(await screen.findByText(/That is not a Seed Cache export file/)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Restore" })).not.toBeInTheDocument();
    expect(server.requests.some((request) => request.call === "POST /api/restore")).toBe(false);
  });

  it("shows why the server refused and stays on the welcome screen", async () => {
    const server = fakeServer();
    server.failNext(
      "POST /api/restore",
      400,
      "This export was made by a newer copy of Seed Cache (data version 9; this copy is on 4). Update the app, then restore.",
    );
    const { user } = renderApp();

    await chooseFile(user);
    await user.click(await screen.findByRole("button", { name: "Restore" }));

    expect(await screen.findByText("Nothing was restored")).toBeVisible();
    expect(screen.getByText(/made by a newer copy of Seed Cache/)).toBeVisible();
    expect(screen.getByRole("heading", { name: "Welcome to Seed Cache" })).toBeVisible();
  });
});
