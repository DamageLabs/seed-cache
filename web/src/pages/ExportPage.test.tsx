import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fakeServer, HOME, renderApp } from "../test-utils";

describe("the export page", () => {
  it("opens from the menu and offers everything as one file", async () => {
    fakeServer({ sites: [HOME] });
    const { user } = renderApp("/");

    await user.click(await screen.findByRole("link", { name: "Export" }));

    expect(await screen.findByRole("heading", { name: "Export" })).toBeVisible();
    const everything = screen.getByRole("link", { name: "Download everything" });
    expect(everything).toHaveAttribute("href", "/api/export/json");
    expect(everything).toHaveAttribute("download");
  });

  it("lists each table with its count and a CSV download", async () => {
    fakeServer({ sites: [HOME] });
    renderApp("/export");

    const table = within(await screen.findByRole("table", { name: "Tables to export" }));
    const rows = table.getAllByRole("row").slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      "Sites2CSV",
      "Varieties12CSV",
      "Lots1CSV",
      "Ledger40CSV",
    ]);
    const ledger = table.getByRole("link", { name: "Download Ledger as CSV" });
    expect(ledger).toHaveAttribute("href", "/api/export/csv/ledger_transaction");
    expect(ledger).toHaveAttribute("download");
  });

  it("says so when the tables cannot be loaded", async () => {
    const server = fakeServer({ sites: [HOME] });
    server.failNext("GET /api/export", 500, "Something went wrong on the server");
    renderApp("/export");

    expect(await screen.findByText("Couldn't load the tables")).toBeVisible();
    expect(screen.getByRole("link", { name: "Download everything" })).toBeVisible();
  });
});
