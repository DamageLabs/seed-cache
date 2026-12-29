import { MantineProvider } from "@mantine/core";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { App } from "./App";

function renderApp() {
  return render(
    <MantineProvider>
      <App />
    </MantineProvider>,
  );
}

describe("App", () => {
  it("shows the app name", () => {
    vi.stubGlobal("fetch", vi.fn().mockReturnValue(new Promise(() => {})));
    renderApp();
    expect(screen.getByRole("heading", { name: "Seed Cache" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Checking the server…");
  });

  it("reports a healthy server", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ status: "ok", database: "ok" }));
    vi.stubGlobal("fetch", fetchMock);
    renderApp();
    expect(await screen.findByText("Server and database connected")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/health", expect.anything());
  });

  it("reports an unhealthy database", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(Response.json({ status: "error" }, { status: 503 })),
    );
    renderApp();
    expect(await screen.findByText("Can't reach the server")).toBeInTheDocument();
  });

  it("reports a server that cannot be reached", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    renderApp();
    expect(await screen.findByText("Can't reach the server")).toBeInTheDocument();
  });
});
