import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fakeServer, HOME, renderApp } from "./test-utils";

describe("first-run setup", () => {
  it("asks for the first site before anything else", async () => {
    fakeServer();
    renderApp("/settings");

    expect(await screen.findByRole("heading", { name: "Welcome to Seed Cache" })).toBeVisible();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Settings" })).not.toBeInTheDocument();
    expect(screen.getByLabelText(/^Code/)).toHaveValue("A");
  });

  it("creates the site and opens the app", async () => {
    const server = fakeServer();
    const { user } = renderApp();

    await user.type(await screen.findByLabelText(/^Name/), "Home");
    await user.selectOptions(screen.getByLabelText("Average last spring frost: month"), "April");
    await user.selectOptions(screen.getByLabelText("Average last spring frost: day"), "15");
    await user.click(screen.getByRole("button", { name: "Create site" }));

    expect(await screen.findByRole("navigation", { name: "Main" })).toBeVisible();
    expect(server.requests).toContainEqual({
      call: "POST /api/setup",
      body: { name: "Home", code: "A", lastSpringFrost: "04-15", firstFallFrost: null },
    });
  });

  it("checks the form before sending it", async () => {
    const server = fakeServer();
    const { user } = renderApp();

    await user.clear(await screen.findByLabelText(/^Code/));
    await user.click(screen.getByRole("button", { name: "Create site" }));

    expect(await screen.findByText("Name is required")).toBeVisible();
    expect(screen.getByText("Code must be a single letter")).toBeVisible();
    expect(server.requests.some((request) => request.call === "POST /api/setup")).toBe(false);
  });

  it("shows a problem the server reports on the field it names", async () => {
    const server = fakeServer();
    server.failNext("POST /api/setup", 409, "Code A is already used by another site", "code");
    const { user } = renderApp();

    await user.type(await screen.findByLabelText(/^Name/), "Home");
    await user.click(screen.getByRole("button", { name: "Create site" }));

    expect(await screen.findByText("Code A is already used by another site")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Welcome to Seed Cache" })).toBeVisible();
  });
});

describe("app shell", () => {
  it("shows the inventory page and navigation once set up", async () => {
    fakeServer({ sites: [HOME] });
    renderApp();

    expect(await screen.findByRole("heading", { name: "Inventory" })).toBeVisible();
    expect(await screen.findByText("Server and database connected")).toBeVisible();
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(within(nav).getByRole("link", { name: "Inventory" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("moves between pages from the navigation", async () => {
    fakeServer({ sites: [HOME] });
    const { user } = renderApp();

    await user.click(await screen.findByRole("link", { name: "Settings" }));
    expect(await screen.findByRole("heading", { name: "Settings" })).toBeVisible();

    await user.click(screen.getByRole("link", { name: "Sites and locations" }));
    expect(await screen.findByRole("heading", { name: "Sites and locations" })).toBeVisible();
  });

  it("says so when a page does not exist", async () => {
    fakeServer({ sites: [HOME] });
    renderApp("/nowhere");
    expect(await screen.findByRole("heading", { name: "Page not found" })).toBeVisible();
  });

  it("explains when the server cannot be reached, and can retry", async () => {
    const server = fakeServer({ sites: [HOME] });
    server.goOffline();
    renderApp();

    expect(await screen.findByText("Can't reach the server")).toBeVisible();
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
    await waitFor(() => expect(screen.queryByRole("navigation")).not.toBeInTheDocument());
  });
});
