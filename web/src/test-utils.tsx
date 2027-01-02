import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { vi } from "vitest";
import { App } from "./App";
import type {
  Container,
  ContainerDetail,
  Crop,
  CropCoverage,
  ExportTable,
  GerminationTestChanges,
  HistoryEntry,
  ImportPlan,
  Location,
  LocationReport,
  Lot,
  LotSummary,
  NewContainer,
  NewGerminationTest,
  RotationReport,
  Settings,
  Site,
  Variety,
} from "./api";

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

export const PANTRY: Location = {
  id: "location-pantry",
  siteId: "site-a",
  name: "Pantry",
  storageType: "room",
};

export const FRIDGE: Location = {
  id: "location-fridge",
  siteId: "site-a",
  name: "Fridge",
  storageType: "fridge",
};

/** A gram lot of okra with 40 g in the pantry and an empty jar in the fridge. */
export const OKRA_LOT: Lot = {
  id: "lot-okra",
  code: "A24-001",
  varietyId: "variety-clemson",
  varietyName: "Clemson Spineless",
  cropId: "crop-okra",
  cropName: "Okra",
  sourceType: "saved",
  sourceName: "Back garden",
  harvestYear: 2024,
  unit: "grams",
  seedsPerGram: null,
  seedsPerGramUsed: 18,
  plantsSavedFrom: 12,
  germinationRate: 0.5,
  germinationBasis: "estimated",
  lastTestedOn: null,
  lastTestRate: null,
  germinationTests: [],
  quantity: 40,
  seedCount: 720,
  isEmpty: false,
  containers: [
    {
      id: "container-1",
      code: "A24-001-A1",
      lotId: "lot-okra",
      locationId: "location-pantry",
      locationName: "Pantry",
      siteId: "site-a",
      siteCode: "A",
      siteName: "Home",
      sealDate: "2024-11-02",
      desiccantDate: null,
      quantity: 40,
      seedCount: 720,
      isEmpty: false,
      storageType: "room",
      germinationRate: 0.5,
    },
    {
      id: "container-2",
      code: "A24-001-A2",
      lotId: "lot-okra",
      locationId: "location-fridge",
      locationName: "Fridge",
      siteId: "site-a",
      siteCode: "A",
      siteName: "Home",
      sealDate: null,
      desiccantDate: null,
      quantity: 0,
      seedCount: 0,
      isEmpty: true,
      storageType: "fridge",
      germinationRate: 0.5,
    },
  ],
};

export interface FakeServer {
  sites: Site[];
  locations: Location[];
  crops: Crop[];
  varieties: Variety[];
  /** Lots by variety id, shown on the variety page. */
  lots: Record<string, LotSummary[]>;
  /** Lots with their containers, as the inventory shows them. */
  inventory: Lot[];
  /** Ledger entries by container id, newest first. A container with none gets a starting entry. */
  history: Record<string, HistoryEntry[]>;
  /** Lines of the coverage report, as the server would work them out. */
  coverage: CropCoverage[];
  /** The rotation lists, as the server would work them out. */
  rotation: Pick<RotationReport, "plantFirst" | "test" | "replace">;
  /** The location report, as the server would work it out. */
  locationReport: Pick<LocationReport, "sites" | "singleSiteCrops">;
  /** What checking an import file returns, whatever the file holds. */
  importPlan: ImportPlan;
  /** The tables the Export page lists. */
  exportTables: ExportTable[];
  /** Whether the inventory counts as sample data. */
  hasSampleData: boolean;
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
    inventory?: Lot[];
    hasSampleData?: boolean;
    coverage?: CropCoverage[];
    rotation?: Partial<Pick<RotationReport, "plantFirst" | "test" | "replace">>;
    locationReport?: Partial<Pick<LocationReport, "sites" | "singleSiteCrops">>;
    importPlan?: ImportPlan;
    exportTables?: ExportTable[];
    history?: Record<string, HistoryEntry[]>;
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
    inventory: structuredClone(initial.inventory ?? []),
    hasSampleData: initial.hasSampleData ?? false,
    coverage: structuredClone(initial.coverage ?? []),
    rotation: structuredClone({ plantFirst: [], test: [], replace: [], ...initial.rotation }),
    locationReport: structuredClone({ sites: [], singleSiteCrops: [], ...initial.locationReport }),
    importPlan: structuredClone(
      initial.importPlan ?? {
        rowCount: 0,
        errors: [],
        lots: [],
        summary: { lots: 0, containers: 0, newVarieties: 0, tests: 0 },
      },
    ),
    exportTables: structuredClone(
      initial.exportTables ?? [
        { table: "site", rows: 2, removed: 0 },
        { table: "variety", rows: 12, removed: 1 },
        { table: "lot", rows: 1, removed: 0 },
        { table: "ledger_transaction", rows: 40, removed: 0 },
      ],
    ),
    history: structuredClone(initial.history ?? {}),
    settings: { ...DEFAULT_SETTINGS },
    requests: [],
    failNext: (call, status, error, field) => failures.set(call, json(status, { error, field })),
    goOffline: () => {
      offline = true;
    },
  };

  const cropName = (cropId: string) => server.crops.find((crop) => crop.id === cropId)?.name ?? "";

  /** A container as the server would return it, named from its location and site. */
  const buildContainer = (lot: Lot, input: NewContainer): Container => {
    const location = server.locations.find((candidate) => candidate.id === input.locationId);
    const site = server.sites.find((candidate) => candidate.id === location?.siteId);
    const quantity = input.quantity ?? 0;
    return {
      id: `container-${nextId++}`,
      code: `${lot.code}-A${lot.containers.length + 1}`,
      lotId: lot.id,
      locationId: input.locationId,
      locationName: location?.name ?? "",
      siteId: site?.id ?? "",
      siteCode: site?.code ?? "",
      siteName: site?.name ?? "",
      sealDate: input.sealDate,
      desiccantDate: input.desiccantDate,
      quantity,
      seedCount: lot.unit === "seeds" ? quantity : null,
      isEmpty: quantity <= 0,
      storageType: location?.storageType ?? "room",
      germinationRate: lot.germinationRate,
    };
  };

  const retotal = (lot: Lot) => {
    lot.quantity = lot.containers.reduce((total, container) => total + container.quantity, 0);
    lot.seedCount = lot.unit === "seeds" ? lot.quantity : null;
    lot.isEmpty = lot.quantity <= 0;
    return lot;
  };

  const lotHolding = (containerId: string) =>
    server.inventory.find((lot) => lot.containers.some((c) => c.id === containerId));

  const historyOf = (container: Container): HistoryEntry[] => {
    server.history[container.id] ??= container.isEmpty
      ? []
      : [
          {
            kind: "transaction",
            id: `entry-${nextId++}`,
            occurredOn: "2024-11-02",
            reason: "initial",
            quantityChange: container.quantity,
            balance: container.quantity,
            note: null,
            otherContainerId: null,
            otherContainerCode: null,
            seedsTested: null,
            seedsSprouted: null,
          },
        ];
    return server.history[container.id] as HistoryEntry[];
  };

  /** Change what a container holds and record it, as the ledger would. */
  const record = (
    lot: Lot,
    container: Container,
    change: number,
    entry: Partial<HistoryEntry> & { reason: HistoryEntry["reason"] },
    body: Record<string, unknown>,
  ) => {
    const history = historyOf(container);
    container.quantity += change;
    container.isEmpty = container.quantity <= 0;
    container.seedCount = lot.unit === "seeds" ? container.quantity : null;
    history.unshift({
      kind: "transaction",
      id: `entry-${nextId++}`,
      occurredOn: (body.occurredOn as string) ?? "2026-01-01",
      quantityChange: change,
      balance: container.quantity,
      note: (body.note as string | null) ?? null,
      otherContainerId: null,
      otherContainerCode: null,
      seedsTested: null,
      seedsSprouted: null,
      ...entry,
    });
  };

  /** A lot's seed count and rate, as the server works them out. */
  const seedsIn = (lot: Lot, quantity: number) =>
    lot.unit === "seeds"
      ? quantity
      : lot.seedsPerGramUsed === null
        ? null
        : Math.round(quantity * lot.seedsPerGramUsed);

  /** Take a test's seeds from its container, or give them back with a negative count. */
  const takeSeeds = (lot: Lot, containerId: string, count: number) => {
    const container = lot.containers.find((candidate) => candidate.id === containerId);
    if (!container) return;
    const amount = lot.unit === "seeds" ? count : count / (lot.seedsPerGramUsed ?? 1);
    container.quantity = Math.round((container.quantity - amount) * 10000) / 10000;
    container.isEmpty = container.quantity <= 0;
    container.seedCount = seedsIn(lot, container.quantity);
  };

  const rerate = (lot: Lot) => {
    lot.germinationTests.sort((a, b) => b.testedOn.localeCompare(a.testedOn));
    const latest = lot.germinationTests[0];
    const crop = server.crops.find((candidate) => candidate.id === lot.cropId);
    lot.germinationRate = latest ? latest.rate : (crop?.freshGerminationRate ?? null);
    lot.germinationBasis = latest ? "tested" : lot.germinationRate === null ? null : "estimated";
    lot.lastTestedOn = latest?.testedOn ?? null;
    lot.lastTestRate = latest?.rate ?? null;
    // The stand-in does no ageing: every container is at the lot's rate.
    for (const container of lot.containers) container.germinationRate = lot.germinationRate;
    lot.quantity = lot.containers.reduce((total, container) => total + container.quantity, 0);
    lot.seedCount = seedsIn(lot, lot.quantity);
    lot.isEmpty = lot.quantity <= 0;
    return lot;
  };

  const lotTested = (testId: string) =>
    server.inventory.find((lot) => lot.germinationTests.some((test) => test.id === testId));

  const detail = (lot: Lot, container: Container): ContainerDetail => ({
    ...container,
    lot: {
      id: lot.id,
      code: lot.code,
      varietyId: lot.varietyId,
      varietyName: lot.varietyName,
      cropName: lot.cropName,
      harvestYear: lot.harvestYear,
      unit: lot.unit,
      germinationBasis: lot.germinationBasis,
    },
    siblings: lot.containers
      .filter((other) => other.id !== container.id)
      .map(({ id, code, locationName, siteName, quantity }) => ({
        id,
        code,
        locationName,
        siteName,
        quantity,
      })),
    history: historyOf(container),
  });

  const handle = (method: string, path: string, body: Record<string, unknown>): Response => {
    const [, , resource, id, part] = path.split("/");
    const key = `${method} /api/${resource}`;

    switch (key) {
      case "GET /api/health":
        return json(200, { status: "ok", database: "ok" });
      case "GET /api/setup": {
        const own = server.sites.find((site) => site.isThisInstall);
        return json(200, {
          needsSetup: !own,
          siteId: own?.id ?? null,
          hasSampleData: server.hasSampleData,
        });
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
      case "GET /api/lots": {
        if (!id) return json(200, server.inventory);
        const lot = server.inventory.find((candidate) => candidate.id === id);
        return lot ? json(200, lot) : json(404, { error: "That lot does not exist" });
      }
      case "POST /api/lots": {
        if (part === "germination-tests") {
          const lot = server.inventory.find((candidate) => candidate.id === id);
          if (!lot) return json(404, { error: "That lot does not exist" });
          const input = body as unknown as NewGerminationTest;
          const container = lot.containers.find((held) => held.id === input.containerId);
          lot.germinationTests.push({
            ...input,
            id: `test-${nextId++}`,
            createdAt: "2026-01-01T00:00:00.000Z",
            containerCode: container?.code ?? "",
            rate: input.seedsSprouted / input.seedsTested,
            deduction:
              lot.unit === "seeds"
                ? input.seedsTested
                : lot.seedsPerGramUsed === null
                  ? null
                  : Math.round((input.seedsTested / lot.seedsPerGramUsed) * 10000) / 10000,
          });
          takeSeeds(lot, input.containerId, input.seedsTested);
          return json(201, rerate(lot));
        }
        if (part === "containers") {
          const lot = server.inventory.find((candidate) => candidate.id === id);
          if (!lot) return json(404, { error: "That lot does not exist" });
          lot.containers.push(buildContainer(lot, body as unknown as NewContainer));
          return json(201, retotal(lot));
        }
        const { containers, ...fields } = body as { containers: NewContainer[] };
        const variety = server.varieties.find((candidate) => candidate.id === body.varietyId);
        const lot = {
          ...fields,
          id: `lot-${nextId++}`,
          code: `A${String(body.harvestYear).slice(2)}-00${server.inventory.length + 1}`,
          varietyName: variety?.name ?? "",
          cropId: variety?.cropId ?? "",
          cropName: variety?.cropName ?? "",
          seedsPerGramUsed: null,
          germinationRate: null,
          germinationBasis: null,
          lastTestedOn: null,
          lastTestRate: null,
          germinationTests: [],
          containers: [],
        } as unknown as Lot;
        for (const container of containers) lot.containers.push(buildContainer(lot, container));
        server.inventory.push(retotal(lot));
        return json(201, lot);
      }
      case "PATCH /api/lots": {
        const lot = server.inventory.find((candidate) => candidate.id === id);
        if (!lot) return json(404, { error: "That lot does not exist" });
        Object.assign(lot, body);
        const variety = server.varieties.find((candidate) => candidate.id === lot.varietyId);
        lot.varietyName = variety?.name ?? lot.varietyName;
        return json(200, lot);
      }
      case "DELETE /api/lots":
        server.inventory = server.inventory.filter((lot) => lot.id !== id);
        return new Response(null, { status: 204 });
      case "GET /api/containers": {
        const lot = lotHolding(id ?? "");
        const container = lot?.containers.find((candidate) => candidate.id === id);
        if (!lot || !container) return json(404, { error: "That container does not exist" });
        return json(200, detail(lot, container));
      }
      case "POST /api/containers": {
        const lot = lotHolding(id ?? "");
        const container = lot?.containers.find((candidate) => candidate.id === id);
        if (!lot || !container) return json(404, { error: "That container does not exist" });
        const amount = body.quantity as number;
        if (part === "withdrawals") {
          record(lot, container, -amount, { reason: body.reason as HistoryEntry["reason"] }, body);
        } else if (part === "additions") {
          record(lot, container, amount, { reason: "received" }, body);
        } else if (part === "corrections") {
          const change = (body.countedQuantity as number) - container.quantity;
          record(lot, container, change, { reason: "correction" }, body);
        } else if (part === "transfers") {
          const other = lot.containers.find((candidate) => candidate.id === body.toContainerId);
          if (!other) return json(400, { error: "No such container", field: "toContainerId" });
          const ends = (to: Container) => ({
            reason: "transfer" as const,
            otherContainerId: to.id,
            otherContainerCode: to.code,
          });
          record(lot, container, -amount, ends(other), body);
          record(lot, other, amount, ends(container), body);
        } else {
          return json(404, { error: "Not found" });
        }
        retotal(lot);
        return json(201, detail(lot, container));
      }
      case "PATCH /api/containers": {
        const lot = lotHolding(id ?? "");
        const container = lot?.containers.find((candidate) => candidate.id === id);
        if (!lot || !container) return json(404, { error: "That container does not exist" });
        Object.assign(container, body);
        const location = server.locations.find((l) => l.id === container.locationId);
        container.locationName = location?.name ?? container.locationName;
        return json(200, lot);
      }
      case "DELETE /api/containers": {
        const lot = lotHolding(id ?? "");
        if (!lot) return json(404, { error: "That container does not exist" });
        lot.containers = lot.containers.filter((container) => container.id !== id);
        retotal(lot);
        return new Response(null, { status: 204 });
      }
      case "PATCH /api/germination-tests": {
        const lot = lotTested(id ?? "");
        const test = lot?.germinationTests.find((candidate) => candidate.id === id);
        if (!lot || !test) return json(404, { error: "That germination test does not exist" });
        const changes = body as unknown as GerminationTestChanges;
        takeSeeds(lot, test.containerId, changes.seedsTested - test.seedsTested);
        Object.assign(test, changes, { rate: changes.seedsSprouted / changes.seedsTested });
        test.deduction =
          lot.unit === "seeds"
            ? test.seedsTested
            : lot.seedsPerGramUsed === null
              ? null
              : Math.round((test.seedsTested / lot.seedsPerGramUsed) * 10000) / 10000;
        return json(200, rerate(lot));
      }
      case "DELETE /api/germination-tests": {
        const lot = lotTested(id ?? "");
        const test = lot?.germinationTests.find((candidate) => candidate.id === id);
        if (!lot || !test) return json(404, { error: "That germination test does not exist" });
        lot.germinationTests = lot.germinationTests.filter((candidate) => candidate.id !== id);
        takeSeeds(lot, test.containerId, -test.seedsTested);
        rerate(lot);
        return new Response(null, { status: 204 });
      }
      case "GET /api/reports":
        if (id === "locations") return json(200, { asOf: "2026-06-01", ...server.locationReport });
        if (id === "rotation") {
          const { plantFirstBelowRate, replaceBelowRate, retestAfterMonths } = server.settings;
          return json(200, {
            asOf: "2026-06-01",
            thresholds: { plantFirstBelowRate, replaceBelowRate, retestAfterMonths },
            ...server.rotation,
          });
        }
        return json(200, {
          peopleCount: server.settings.peopleCount,
          asOf: "2026-06-01",
          crops: server.coverage,
        });
      case "POST /api/import":
        if (id === "preview") return json(200, server.importPlan);
        return json(201, server.importPlan.summary);
      case "GET /api/export":
        return json(200, { schemaVersion: 4, tables: server.exportTables });
      case "POST /api/restore": {
        // Enough of the real thing for the pages: the file's sites arrive,
        // and the chosen one becomes this install's.
        const file = body.file as {
          schemaVersion: number;
          exportedAt: string;
          tables: Record<string, Record<string, unknown>[]>;
        };
        const sites = (file.tables.site ?? []).map((row) => ({
          id: String(row.id),
          name: String(row.name),
          code: String(row.code),
          lastSpringFrost: null,
          firstFallFrost: null,
          isThisInstall: row.id === body.siteId,
        }));
        const own = sites.find((site) => site.isThisInstall);
        if (!own) return json(400, { error: "That site is not in this export file" });
        server.sites.push(...sites);
        const rows = Object.fromEntries(
          Object.entries(file.tables).map(([table, list]) => [table, list.length]),
        );
        return json(201, {
          site: { id: own.id, code: own.code, name: own.name },
          schemaVersion: file.schemaVersion,
          exportedAt: file.exportedAt,
          rows,
          totalRows: Object.values(rows).reduce((sum, count) => sum + count, 0),
        });
      }
      case "DELETE /api/sample-data":
        server.inventory = [];
        server.hasSampleData = false;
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
