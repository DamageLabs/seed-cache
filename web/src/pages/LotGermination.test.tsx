import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { GerminationTest, Lot } from "../api";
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

const dialog = () => screen.findByRole("dialog");
const closed = () => waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
const rowOf = (text: string) => screen.getByText(text).closest("tr") as HTMLElement;

const MARCH_TEST: GerminationTest = {
  id: "test-march",
  createdAt: "2025-03-01T10:00:00.000Z",
  containerId: "container-1",
  containerCode: "A24-001-A1",
  testedOn: "2025-03-01",
  seedsTested: 10,
  seedsSprouted: 8,
  rate: 0.8,
  deduction: 0.5556,
};

const TESTED_LOT: Lot = {
  ...OKRA_LOT,
  germinationRate: 0.8,
  germinationBasis: "tested",
  lastTestedOn: "2025-03-01",
  lastTestRate: 0.8,
  germinationTests: [MARCH_TEST],
};

/** A lot counted in seeds, with 50 in one packet. */
const SEED_LOT: Lot = {
  ...OKRA_LOT,
  unit: "seeds",
  seedsPerGramUsed: 18,
  quantity: 50,
  seedCount: 50,
  containers: [
    { ...(OKRA_LOT.containers[0] as Lot["containers"][number]), quantity: 50, seedCount: 50 },
  ],
};

const start = (lot: Lot = OKRA_LOT) =>
  fakeServer({
    sites: [HOME],
    locations: [PANTRY, FRIDGE],
    crops: [OKRA],
    varieties: [CLEMSON],
    inventory: [lot],
  });

describe("a lot's germination", () => {
  it("shows the crop's rate as an estimate until the lot is tested", async () => {
    start();
    renderApp("/lots/lot-okra");

    expect(await screen.findByText("From the crop's figure and the seed's age")).toBeVisible();
    // The lot's own figure and each container's carry the label.
    expect(screen.getAllByText("50% estimated")).toHaveLength(3);
    expect(screen.getByText(/This lot has not been tested/)).toBeVisible();
  });

  it("says the rate is not known when the crop has none", async () => {
    start({ ...OKRA_LOT, germinationRate: null, germinationBasis: null });
    renderApp("/lots/lot-okra");

    expect(await screen.findByText("This lot has not been tested.")).toBeVisible();
    expect(screen.getAllByText("Not known").length).toBeGreaterThan(0);
    expect(screen.queryByText(/estimated$/)).not.toBeInTheDocument();
  });

  it("lists the tests and shows the latest as the lot's rate", async () => {
    start(TESTED_LOT);
    renderApp("/lots/lot-okra");

    expect(await screen.findByText("Test of 1 Mar 2025 found 80%")).toBeVisible();
    const test = within(rowOf("8 of 10"));
    expect(test.getByText("1 Mar 2025")).toBeVisible();
    expect(test.getByText("80%")).toBeVisible();
    expect(test.getByText("0.56 g")).toBeVisible();
    expect(test.getByRole("link", { name: "A24-001-A1" })).toHaveAttribute(
      "href",
      "/containers/container-1",
    );
  });
});

describe("recording a germination test", () => {
  it("saves the test, deducts its seeds, and marks the lot as tested", async () => {
    const server = start(SEED_LOT);
    const { user } = renderApp("/lots/lot-okra");

    await user.click(await screen.findByRole("button", { name: "Record a test" }));
    const form = within(await dialog());
    // The only container with seed is already chosen, and the date is today.
    expect(form.getByLabelText(/^Container the seeds came from/)).toHaveValue("container-1");
    expect(form.getByLabelText(/^Tested on/)).toHaveValue(todayLocal());
    await user.type(form.getByLabelText(/^Seeds tested/), "10");
    await user.type(form.getByLabelText(/^Seeds sprouted/), "8");
    expect(form.getByText("A germination rate of 80%.")).toBeVisible();
    await user.click(form.getByRole("button", { name: "Record test" }));

    await closed();
    expect(server.requests).toContainEqual({
      call: "POST /api/lots/lot-okra/germination-tests",
      body: {
        containerId: "container-1",
        testedOn: todayLocal(),
        seedsTested: 10,
        seedsSprouted: 8,
      },
    });
    expect(await screen.findByText(/^Test of .* found 80%$/)).toBeVisible();
    expect(screen.getAllByText("80% tested").length).toBeGreaterThan(0);
    expect(within(rowOf("8 of 10")).getByText("10 seeds")).toBeVisible();
    // 50 seeds, less the 10 tested.
    expect(screen.getAllByText("40 seeds").length).toBeGreaterThan(0);
  });

  it("says what the seeds weigh on a gram lot", async () => {
    start();
    const { user } = renderApp("/lots/lot-okra");

    await user.click(await screen.findByRole("button", { name: "Record a test" }));
    const form = within(await dialog());
    await user.type(form.getByLabelText(/^Seeds tested/), "9");

    // 9 seeds at 18 seeds per gram.
    expect(form.getByText("Deducted from the container: about 0.5 g.")).toBeVisible();
  });

  it("offers only containers that hold seed", async () => {
    start();
    const { user } = renderApp("/lots/lot-okra");

    await user.click(await screen.findByRole("button", { name: "Record a test" }));
    const options = within(
      within(await dialog()).getByLabelText(/^Container the seeds came from/),
    ).getAllByRole("option");

    expect(options.map((option) => option.textContent)).toEqual([
      "Choose a container",
      "A24-001-A1 · Home: Pantry (40 g (about 720 seeds))",
    ]);
  });

  it("will not take more sprouted than tested", async () => {
    const server = start(SEED_LOT);
    const { user } = renderApp("/lots/lot-okra");

    await user.click(await screen.findByRole("button", { name: "Record a test" }));
    const form = within(await dialog());
    await user.type(form.getByLabelText(/^Seeds tested/), "10");
    await user.type(form.getByLabelText(/^Seeds sprouted/), "11");
    await user.click(form.getByRole("button", { name: "Record test" }));

    expect(await form.findByText("Seeds sprouted cannot be more than seeds tested")).toBeVisible();
    expect(server.requests.some(({ call }) => call.startsWith("POST"))).toBe(false);
  });

  it("will not test more seeds than the container holds", async () => {
    const server = start(SEED_LOT);
    const { user } = renderApp("/lots/lot-okra");

    await user.click(await screen.findByRole("button", { name: "Record a test" }));
    const form = within(await dialog());
    await user.type(form.getByLabelText(/^Seeds tested/), "51");
    await user.type(form.getByLabelText(/^Seeds sprouted/), "40");
    await user.click(form.getByRole("button", { name: "Record test" }));

    expect(await form.findByText("This container holds only 50 seeds")).toBeVisible();
    expect(server.requests.some(({ call }) => call.startsWith("POST"))).toBe(false);
  });

  it("needs both counts", async () => {
    start(SEED_LOT);
    const { user } = renderApp("/lots/lot-okra");

    await user.click(await screen.findByRole("button", { name: "Record a test" }));
    const form = within(await dialog());
    await user.click(form.getByRole("button", { name: "Record test" }));

    expect(await form.findByText("Enter how many seeds were tested")).toBeVisible();
    expect(form.getByText("Enter how many seeds sprouted")).toBeVisible();
  });

  it("shows a problem the server finds on the field it is about", async () => {
    const server = start(SEED_LOT);
    server.failNext(
      "POST /api/lots/lot-okra/germination-tests",
      400,
      "This container holds only 3 seeds",
      "seedsTested",
    );
    const { user } = renderApp("/lots/lot-okra");

    await user.click(await screen.findByRole("button", { name: "Record a test" }));
    const form = within(await dialog());
    await user.type(form.getByLabelText(/^Seeds tested/), "10");
    await user.type(form.getByLabelText(/^Seeds sprouted/), "8");
    await user.click(form.getByRole("button", { name: "Record test" }));

    expect(await form.findByText("This container holds only 3 seeds")).toBeVisible();
    expect(screen.getByRole("dialog")).toBeVisible();
  });

  it("cannot be started when no container holds seed", async () => {
    const empty = OKRA_LOT.containers[1] as Lot["containers"][number];
    start({ ...OKRA_LOT, quantity: 0, seedCount: 0, isEmpty: true, containers: [empty] });
    renderApp("/lots/lot-okra");

    expect(await screen.findByRole("button", { name: "Record a test" })).toBeDisabled();
    expect(screen.getByText("A test needs a container with seed in it.")).toBeVisible();
  });
});

describe("changing a germination test", () => {
  it("edits the counts and date, but not the container", async () => {
    const server = start(TESTED_LOT);
    const { user } = renderApp("/lots/lot-okra");

    await user.click(await screen.findByRole("button", { name: "Edit the test of 1 Mar 2025" }));
    const form = within(await dialog());
    expect(form.queryByLabelText(/^Container the seeds came from/)).not.toBeInTheDocument();
    expect(form.getByText("A24-001-A1")).toBeVisible();
    const tested = form.getByLabelText(/^Seeds tested/);
    expect(tested).toHaveValue("10");
    await user.clear(tested);
    await user.type(tested, "20");
    await user.click(form.getByRole("button", { name: "Save" }));

    await closed();
    expect(server.requests).toContainEqual({
      call: "PATCH /api/germination-tests/test-march",
      body: { testedOn: "2025-03-01", seedsTested: 20, seedsSprouted: 8 },
    });
    expect(await screen.findByText("Test of 1 Mar 2025 found 40%")).toBeVisible();
    expect(screen.getByText("8 of 20")).toBeVisible();
  });

  it("removes a test, which puts the lot back on its estimate", async () => {
    const server = start(TESTED_LOT);
    const { user } = renderApp("/lots/lot-okra");

    await user.click(await screen.findByRole("button", { name: "Remove the test of 1 Mar 2025" }));
    const confirm = within(await dialog());
    expect(confirm.getByText(/Its seeds go back into the container's count/)).toBeVisible();
    await user.click(confirm.getByRole("button", { name: "Remove" }));

    await closed();
    expect(server.requests).toContainEqual({
      call: "DELETE /api/germination-tests/test-march",
      body: undefined,
    });
    expect(await screen.findByText("From the crop's figure and the seed's age")).toBeVisible();
    expect(screen.queryByText("8 of 10")).not.toBeInTheDocument();
  });
});

describe("a germination test in a container's history", () => {
  it("is listed with its result and the seed it used", async () => {
    fakeServer({
      sites: [HOME],
      locations: [PANTRY, FRIDGE],
      crops: [OKRA],
      varieties: [CLEMSON],
      inventory: [TESTED_LOT],
      history: {
        "container-1": [
          {
            kind: "germination_test",
            id: "test-march",
            occurredOn: "2025-03-01",
            reason: "germination_test",
            quantityChange: -0.5556,
            balance: 40,
            note: null,
            otherContainerId: null,
            otherContainerCode: null,
            seedsTested: 10,
            seedsSprouted: 8,
          },
        ],
      },
    });
    renderApp("/containers/container-1");

    const line = within(
      (await screen.findByText("Germination test: 8 of 10 sprouted")).closest("tr") as HTMLElement,
    );
    expect(line.getByText("1 Mar 2025")).toBeVisible();
    expect(line.getByText("−0.56 g")).toBeVisible();
  });
});

describe("every screen that shows a rate", () => {
  it("labels it estimated in the inventory until the lot is tested", async () => {
    start();
    renderApp("/");

    const lot = within(
      (await screen.findByRole("rowheader", { name: "A24-001" })).closest("tr") as HTMLElement,
    );
    expect(lot.getByText("50% estimated")).toBeVisible();
    expect(screen.getByRole("columnheader", { name: "Germination today" })).toBeVisible();
  });

  it("labels it tested in the inventory once the lot has a test", async () => {
    start(TESTED_LOT);
    renderApp("/");

    const lot = within(
      (await screen.findByRole("rowheader", { name: "A24-001" })).closest("tr") as HTMLElement,
    );
    expect(lot.getByText("80% tested")).toBeVisible();
  });

  it("labels each container's rate on the lot page", async () => {
    const [jar, bag] = OKRA_LOT.containers as [
      Lot["containers"][number],
      Lot["containers"][number],
    ];
    // The same lot ages more slowly in the fridge.
    start({
      ...TESTED_LOT,
      containers: [
        { ...jar, germinationRate: 0.72 },
        { ...bag, germinationRate: 0.76 },
      ],
    });
    renderApp("/lots/lot-okra");

    const row = (name: string) =>
      within(screen.getByRole("rowheader", { name }).closest("tr") as HTMLElement);
    expect((await screen.findAllByText("80% tested")).length).toBe(1);
    expect(row("A24-001-A1").getByText("72% tested")).toBeVisible();
    expect(row("A24-001-A2").getByText("76% tested")).toBeVisible();
  });

  it("labels the rate on the container page", async () => {
    start(TESTED_LOT);
    renderApp("/containers/container-1");

    expect(await screen.findByText("50% tested")).toBeVisible();
    expect(screen.getByText("Germination today")).toBeVisible();
  });

  it("says not known when there is nothing to estimate from", async () => {
    const containers = OKRA_LOT.containers.map((held) => ({ ...held, germinationRate: null }));
    start({ ...OKRA_LOT, germinationRate: null, germinationBasis: null, containers });
    renderApp("/containers/container-1");

    expect(await screen.findByText("Not known")).toBeVisible();
  });
});
