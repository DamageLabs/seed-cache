import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, fakeServer, HOME, renderApp } from "../test-utils";

describe("settings", () => {
  it("shows the PRD defaults, with thresholds as percentages", async () => {
    fakeServer({ sites: [HOME] });
    renderApp("/settings");

    expect(await screen.findByLabelText("Number of people")).toHaveValue("1");
    expect(screen.getByLabelText("Plant first below")).toHaveValue("70%");
    expect(screen.getByLabelText("Replace below")).toHaveValue("50%");
    expect(screen.getByLabelText("Months between tests")).toHaveValue("24");
    expect(screen.getByLabelText("Room temperature")).toHaveValue("1");
    expect(screen.getByLabelText("Fridge")).toHaveValue("2");
    expect(screen.getByLabelText("Freezer")).toHaveValue("4");
  });

  it("saves changes, sending thresholds back as fractions", async () => {
    const server = fakeServer({ sites: [HOME] });
    const { user } = renderApp("/settings");

    const people = await screen.findByLabelText("Number of people");
    await user.clear(people);
    await user.type(people, "4");
    const plantFirst = screen.getByLabelText("Plant first below");
    await user.clear(plantFirst);
    await user.type(plantFirst, "65");
    await user.click(screen.getByRole("button", { name: "Save settings" }));

    expect(await screen.findByText("Settings saved.")).toBeVisible();
    expect(server.requests).toContainEqual({
      call: "PATCH /api/settings",
      body: { ...DEFAULT_SETTINGS, peopleCount: 4, plantFirstBelowRate: 0.65 },
    });
  });

  it("will not save an empty field", async () => {
    const server = fakeServer({ sites: [HOME] });
    const { user } = renderApp("/settings");

    await user.clear(await screen.findByLabelText("Fridge"));
    await user.click(screen.getByRole("button", { name: "Save settings" }));

    expect(await screen.findByText("Enter a number")).toBeVisible();
    expect(server.requests.some((request) => request.call === "PATCH /api/settings")).toBe(false);
  });

  it("shows a problem the server reports on the field it names", async () => {
    const server = fakeServer({ sites: [HOME] });
    server.failNext(
      "PATCH /api/settings",
      400,
      "The replace threshold cannot be higher than the plant-first threshold",
      "replaceBelowRate",
    );
    const { user } = renderApp("/settings");

    await user.click(await screen.findByRole("button", { name: "Save settings" }));

    expect(await screen.findByText(/cannot be higher than/)).toBeVisible();
    expect(screen.queryByText("Settings saved.")).not.toBeInTheDocument();
  });
});
