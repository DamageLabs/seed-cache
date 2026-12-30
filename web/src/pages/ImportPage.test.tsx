import { screen, waitFor, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { ImportPlan } from "../api";
import { fakeServer, HOME, renderApp } from "../test-utils";

const CSV =
  "crop,variety,harvest_year,unit,quantity,location\nOkra,Clemson Spineless,2025,seeds,100,Pantry\n";

const GOOD: ImportPlan = {
  rowCount: 3,
  errors: [],
  summary: { lots: 2, containers: 3, newVarieties: 1, tests: 1 },
  lots: [
    {
      cropName: "Okra",
      varietyName: "Clemson Spineless",
      isNewVariety: false,
      harvestYear: 2025,
      unit: "seeds",
      sourceType: "saved",
      sourceName: "Back garden",
      containers: [
        { row: 2, locationName: "Pantry", siteName: "Home", quantity: 100, test: null },
        {
          row: 3,
          locationName: "Freezer",
          siteName: "Oak Bend",
          quantity: 50,
          test: { testedOn: "2025-03-09", seedsTested: 20, seedsSprouted: 17 },
        },
      ],
    },
    {
      cropName: "Okra",
      varietyName: "Burgundy",
      isNewVariety: true,
      harvestYear: 2024,
      unit: "grams",
      sourceType: null,
      sourceName: null,
      containers: [
        { row: 4, locationName: "Pantry", siteName: "Home", quantity: 12.5, test: null },
      ],
    },
  ],
};

const BAD: ImportPlan = {
  rowCount: 3,
  errors: [
    { row: 3, column: "quantity", message: "Quantity must be a number more than 0, such as 12.5" },
    { row: 3, column: "unit", message: "Unit must be grams or seeds" },
    {
      row: 4,
      column: "crop",
      message: 'There is no crop named "Dragonfruit". Add it on the Crops page first.',
    },
  ],
  lots: [],
  summary: { lots: 0, containers: 0, newVarieties: 0, tests: 0 },
};

async function chooseFile(user: UserEvent, text = CSV) {
  await screen.findByRole("heading", { name: "Import" });
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  await user.upload(input, new File([text], "seeds.csv", { type: "text/csv" }));
}

describe("the import page", () => {
  it("opens from the menu and offers the template", async () => {
    fakeServer({ sites: [HOME] });
    const { user } = renderApp("/");

    await user.click(await screen.findByRole("link", { name: "Import" }));

    const template = await screen.findByRole("link", { name: "Download the template" });
    expect(template).toHaveAttribute("href", "/api/import/template");
    expect(template).toHaveAttribute("download");
    expect(screen.queryByRole("button", { name: /^Import/ })).not.toBeInTheDocument();
  });

  it("names each bad row and its reason, and offers nothing to import", async () => {
    const server = fakeServer({ sites: [HOME], importPlan: BAD });
    const { user } = renderApp("/import");

    await chooseFile(user);

    expect(await screen.findByText("2 rows have a problem")).toBeVisible();
    expect(screen.getByText(/Nothing has been saved/)).toBeVisible();
    const problems = within(screen.getByRole("table", { name: "Problems in the file" }));
    const rows = problems.getAllByRole("row").slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      "3quantityQuantity must be a number more than 0, such as 12.5",
      "3unitUnit must be grams or seeds",
      '4cropThere is no crop named "Dragonfruit". Add it on the Crops page first.',
    ]);
    expect(screen.queryByRole("button", { name: /^Import/ })).not.toBeInTheDocument();
    expect(server.requests.map((request) => request.call)).not.toContain("POST /api/import");
    expect(
      server.requests.find((request) => request.call === "POST /api/import/preview")?.body,
    ).toEqual({
      csv: CSV,
    });
  });

  it("says so when the whole file is unusable", async () => {
    fakeServer({
      sites: [HOME],
      importPlan: {
        ...BAD,
        rowCount: 0,
        errors: [
          { row: null, column: null, message: "The file is empty. Start from the template." },
        ],
      },
    });
    const { user } = renderApp("/import");

    await chooseFile(user, "");

    expect(await screen.findByText("This file can't be imported")).toBeVisible();
    expect(screen.getByText("The file is empty. Start from the template.")).toBeVisible();
  });

  it("previews a good file, then imports it", async () => {
    const server = fakeServer({ sites: [HOME], importPlan: GOOD });
    const { user } = renderApp("/import");

    await chooseFile(user);

    expect(
      await screen.findByText(
        /3 rows are ready\. This will add 2 lots, 3 containers, 1 new variety and 1 germination test\./,
      ),
    ).toBeVisible();
    const lots = within(screen.getByRole("table", { name: "Lots this file will create" }));
    const clemson = within(
      lots.getByRole("rowheader", { name: /Clemson Spineless/ }).closest("tr") as HTMLElement,
    );
    expect(clemson.getByText("Saved: Back garden")).toBeVisible();
    expect(clemson.getByText(/100 seeds at Home: Pantry/)).toBeVisible();
    expect(clemson.getByText(/50 seeds at Oak Bend: Freezer/)).toBeVisible();
    expect(clemson.getByText(/tested 9 Mar 2025: 17 of 20, 85%/)).toBeVisible();
    const burgundy = within(
      lots.getByRole("rowheader", { name: /Burgundy/ }).closest("tr") as HTMLElement,
    );
    expect(burgundy.getByText("New variety")).toBeVisible();
    expect(burgundy.getByText(/12\.5 g at Home: Pantry/)).toBeVisible();
    // Nothing is saved by the check alone.
    expect(server.requests.map((request) => request.call)).not.toContain("POST /api/import");

    await user.click(screen.getByRole("button", { name: "Import 2 lots" }));

    expect(await screen.findByText("Import finished")).toBeVisible();
    expect(
      screen.getByText(/Added 2 lots, 3 containers, 1 new variety and 1 germination test\./),
    ).toBeVisible();
    expect(server.requests.find((request) => request.call === "POST /api/import")?.body).toEqual({
      csv: CSV,
    });
    expect(screen.queryByRole("button", { name: /^Import/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See the inventory" })).toHaveAttribute("href", "/");
  });

  it("shows the reason when the import is refused", async () => {
    const server = fakeServer({ sites: [HOME], importPlan: GOOD });
    const { user } = renderApp("/import");
    await chooseFile(user);
    server.failNext("POST /api/import", 400, "1 row has a problem. Nothing was saved.");

    await user.click(await screen.findByRole("button", { name: "Import 2 lots" }));

    expect(await screen.findByText("Nothing was imported")).toBeVisible();
    expect(screen.getByText("1 row has a problem. Nothing was saved.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Import 2 lots" })).toBeEnabled();
  });

  it("shows an error when the file cannot be checked", async () => {
    const server = fakeServer({ sites: [HOME] });
    server.failNext("POST /api/import/preview", 500, "Something went wrong on the server");
    const { user } = renderApp("/import");

    await chooseFile(user);

    expect(await screen.findByText("Couldn't check the file")).toBeVisible();
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /^Import/ })).not.toBeInTheDocument(),
    );
  });
});
