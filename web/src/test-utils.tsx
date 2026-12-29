import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { vi } from "vitest";
import { App } from "./App";
import type { Crop, Location, LotSummary, Settings, Site, Variety } from "./api";

export const DEFAULT_SETTINGS: Settings = {
  peopleCount: 1,
  plantFirstBelowRate: 0.7,
  replaceBelowRate: 0.5,
  retestAfterMonths: 24,
  storageMultiplierRoom: 1,
  storageMultiplierFridge: 2,
  storageMultiplierFreezer: 4,
};

export const HOME: Site = {
  id: "site-a",
  name: "Home",
  code: "A",
  lastSpringFrost: "04-15",
  firstFallFrost: null,
  isThisInstall: true,
};

export const OKRA: Crop = {
  id: "crop-okra",
  name: "Okra",
  plantsPerPerson: 6,
  seedsPerPlant: 2,
  seedsPerGram: 18,
  freshGerminationRate: 0.5,
  storageLifeYears: 1.5833,
  defaultSpecies: "Abelmoschus esculentus",
  isolationDistanceFt: 500,
  minPlantsForSeed: 10,
  sowingMethod: "direct",
  springOffsetWeeks: 2,
  weeksIndoors: 0,
  fallSuitable: false,
};

export const CLEMSON: Variety = {
  id: "variety-clemson",
  cropId: "crop-okra",
  cropName: "Okra",
  name: "Clemson Spineless",
  species: "Abelmoschus esculentus",
  pollination: "open_pollinated",
  daysToMaturity: 56,
  spacingIn: 12,
  lotCount: 0,
};

export interface FakeServer {
  sites: Site[];
  locations: Location[];
  crops: Crop[];
  varieties: Variety[];
  /** Lots by variety id, shown on the variety page. */
  lots: Record<string, LotSummary[]>;
  settings: Settings;
  /** Every request made, as "METHOD /path", with its parsed body. */
  requests: { call: string; body: unknown }[];
  /** Make the next matching request fail. */
  failNext: (call: string, status: number, error: string, field?: string) => void;
  /** Make every request fail as if the server were down. */
  goOffline: () => void;
}

const json = (status: number, body: unknown) => Response.json(body, { status });

/**
 * Replace fetch with an in-memory stand-in for the API, so tests exercise the
 * real pages and requests. Starts already set up with `sites`; pass none for a
 * fresh install.
 */
export function fakeServer(
  initial: {
    sites?: Site[];
    locations?: Location[];
    crops?: Crop[];
    varieties?: Variety[];
    lots?: Record<string, LotSummary[]>;
  } = {},
): FakeServer {
  let offline = false;
  let nextId = 1;
  const failures = new Map<string, Response>();

  const server: FakeServer = {
    // Copies, so a test that edits a site cannot change the shared fixtures.
    sites: structuredClone(initial.sites ?? []),
    locations: structuredClone(initial.locations ?? []),
    crops: structuredClone(initial.crops ?? []),
    varieties: structuredClone(initial.varieties ?? []),
    lots: structuredClone(initial.lots ?? {}),
    settings: { ...DEFAULT_SETTINGS },
    requests: [],
    failNext: (call, status, error, field) => failures.set(call, json(status, { error, field })),
    goOffline: () => {
      offline = true;
    },
  };

  const cropName = (cropId: string) => server.crops.find((crop) => crop.id === cropId)?.name ?? "";

  const handle = (method: string, path: string, body: Record<string, unknown>): Response => {
    const [, , resource, id] = path.split("/");
    const key = `${method} /api/${resource}`;

    switch (key) {
      case "GET /api/health":
        return json(200, { status: "ok", database: "ok" });
      case "GET /api/setup": {
        const own = server.sites.find((site) => site.isThisInstall);
        return json(200, { needsSetup: !own, siteId: own?.id ?? null });
      }
      case "POST /api/setup":
      case "POST /api/sites": {
        const site = {
          lastSpringFrost: null,
          firstFallFrost: null,
          ...body,
          id: `site-${nextId++}`,
          isThisInstall: resource === "setup",
        } as Site;
        server.sites.push(site);
        return json(201, site);
      }
      case "GET /api/sites":
        return json(200, server.sites);
      case "PATCH /api/sites": {
        const site = server.sites.find((candidate) => candidate.id === id);
        if (!site) return json(404, { error: "That site does not exist" });
        Object.assign(site, body);
        return json(200, site);
      }
      case "DELETE /api/sites":
        server.sites = server.sites.filter((site) => site.id !== id);
        return new Response(null, { status: 204 });
      case "GET /api/locations":
        return json(200, server.locations);
      case "POST /api/locations": {
        const location = { ...body, id: `location-${nextId++}` } as Location;
        server.locations.push(location);
        return json(201, location);
      }
      case "PATCH /api/locations": {
        const location = server.locations.find((candidate) => candidate.id === id);
        if (!location) return json(404, { error: "That location does not exist" });
        Object.assign(location, body);
        return json(200, location);
      }
      case "DELETE /api/locations":
        server.locations = server.locations.filter((location) => location.id !== id);
        return new Response(null, { status: 204 });
      case "GET /api/crops":
        return json(200, server.crops);
      case "POST /api/crops": {
        const crop = { ...body, id: `crop-${nextId++}` } as Crop;
        server.crops.push(crop);
        return json(201, crop);
      }
      case "PATCH /api/crops": {
        const crop = server.crops.find((candidate) => candidate.id === id);
        if (!crop) return json(404, { error: "That crop does not exist" });
        Object.assign(crop, body);
        return json(200, crop);
      }
      case "DELETE /api/crops":
        server.crops = server.crops.filter((crop) => crop.id !== id);
        return new Response(null, { status: 204 });
      case "GET /api/varieties": {
        if (!id) return json(200, server.varieties);
        const variety = server.varieties.find((candidate) => candidate.id === id);
        if (!variety) return json(404, { error: "That variety does not exist" });
        return json(200, { ...variety, lots: server.lots[id] ?? [] });
      }
      case "POST /api/varieties": {
        const variety = {
          ...body,
          id: `variety-${nextId++}`,
          cropName: cropName(body.cropId as string),
          lotCount: 0,
        } as Variety;
        server.varieties.push(variety);
        return json(201, variety);
      }
      case "PATCH /api/varieties": {
        const variety = server.varieties.find((candidate) => candidate.id === id);
        if (!variety) return json(404, { error: "That variety does not exist" });
        Object.assign(variety, body);
        variety.cropName = cropName(variety.cropId);
        return json(200, variety);
      }
      case "DELETE /api/varieties":
        server.varieties = server.varieties.filter((variety) => variety.id !== id);
        return new Response(null, { status: 204 });
      case "GET /api/settings":
        return json(200, server.settings);
      case "PATCH /api/settings":
        Object.assign(server.settings, body);
        return json(200, server.settings);
      default:
        return json(404, { error: "Not found" });
    }
  };

  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit = {}) => {
      if (offline) throw new TypeError("Failed to fetch");
      const method = init.method ?? "GET";
      const body = init.body ? JSON.parse(init.body as string) : undefined;
      const call = `${method} ${url}`;
      server.requests.push({ call, body });

      const failure = failures.get(call);
      if (failure) {
        failures.delete(call);
        return failure;
      }
      return handle(method, url, body ?? {});
    }),
  );

  return server;
}

/** Render the whole app at `path`, as the browser would. */
export function renderApp(path = "/") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const user = userEvent.setup();
  render(
    // Animations only slow tests down and leave closing dialogs in the page.
    <MantineProvider
      theme={{
        components: { Modal: { defaultProps: { transitionProps: { duration: 0 } } } },
      }}
    >
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[path]}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>
    </MantineProvider>,
  );
  return { user };
}
