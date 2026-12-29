export type StorageType = "room" | "fridge" | "freezer";

export interface SetupStatus {
  needsSetup: boolean;
  siteId: string | null;
}

export interface Site {
  id: string;
  name: string;
  code: string;
  /** MM-DD, or null when not set. */
  lastSpringFrost: string | null;
  firstFallFrost: string | null;
  isThisInstall: boolean;
}

export interface SiteInput {
  name: string;
  code: string;
  lastSpringFrost: string | null;
  firstFallFrost: string | null;
}

export type SiteChanges = Omit<SiteInput, "code">;

export interface Location {
  id: string;
  siteId: string;
  name: string;
  storageType: StorageType;
}

export interface LocationInput {
  siteId: string;
  name: string;
  storageType: StorageType;
}

export type LocationChanges = Omit<LocationInput, "siteId">;

export interface Settings {
  peopleCount: number;
  plantFirstBelowRate: number;
  replaceBelowRate: number;
  retestAfterMonths: number;
  storageMultiplierRoom: number;
  storageMultiplierFridge: number;
  storageMultiplierFreezer: number;
}

export type SowingMethod = "direct" | "transplant";

/** Per-crop defaults. A null figure is one that is not known. */
export interface Crop {
  id: string;
  name: string;
  plantsPerPerson: number | null;
  seedsPerPlant: number | null;
  seedsPerGram: number | null;
  /** From 0 to 1. */
  freshGerminationRate: number | null;
  storageLifeYears: number | null;
  isolationDistanceFt: number | null;
  minPlantsForSeed: number | null;
  sowingMethod: SowingMethod | null;
  springOffsetWeeks: number | null;
  weeksIndoors: number;
  fallSuitable: boolean;
}

export type CropInput = Omit<Crop, "id">;

/** A failed request, with a message written for the user. */
export class ApiError extends Error {
  constructor(
    message: string,
    /** The HTTP status, or 0 when the server could not be reached. */
    readonly status: number,
    /** The input field the error is about, when the server names one. */
    readonly field?: string,
  ) {
    super(message);
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Can't reach the server. Check that it is running.", 0);
  }

  if (response.status === 204) return undefined as T;

  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const problem = (data ?? {}) as { error?: string; field?: string };
    throw new ApiError(
      problem.error ?? "Something went wrong. Try again.",
      response.status,
      problem.field,
    );
  }
  return data as T;
}

export const api = {
  health: () => request<{ status: string }>("GET", "/api/health"),

  setupStatus: () => request<SetupStatus>("GET", "/api/setup"),
  setUp: (site: SiteInput) => request<Site>("POST", "/api/setup", site),

  sites: () => request<Site[]>("GET", "/api/sites"),
  addSite: (site: SiteInput) => request<Site>("POST", "/api/sites", site),
  updateSite: (id: string, changes: SiteChanges) =>
    request<Site>("PATCH", `/api/sites/${id}`, changes),
  removeSite: (id: string) => request<void>("DELETE", `/api/sites/${id}`),

  locations: () => request<Location[]>("GET", "/api/locations"),
  addLocation: (location: LocationInput) => request<Location>("POST", "/api/locations", location),
  updateLocation: (id: string, changes: LocationChanges) =>
    request<Location>("PATCH", `/api/locations/${id}`, changes),
  removeLocation: (id: string) => request<void>("DELETE", `/api/locations/${id}`),

  crops: () => request<Crop[]>("GET", "/api/crops"),
  addCrop: (crop: CropInput) => request<Crop>("POST", "/api/crops", crop),
  updateCrop: (id: string, changes: CropInput) =>
    request<Crop>("PATCH", `/api/crops/${id}`, changes),
  removeCrop: (id: string) => request<void>("DELETE", `/api/crops/${id}`),

  settings: () => request<Settings>("GET", "/api/settings"),
  updateSettings: (changes: Partial<Settings>) =>
    request<Settings>("PATCH", "/api/settings", changes),
};
