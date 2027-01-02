export type StorageType = "room" | "fridge" | "freezer";

export interface SetupStatus {
  needsSetup: boolean;
  siteId: string | null;
  /** Example inventory has been loaded and can be removed again. */
  hasSampleData: boolean;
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
  /** Offered as the species of a new variety. Null for crops that span several. */
  defaultSpecies: string | null;
  isolationDistanceFt: number | null;
  minPlantsForSeed: number | null;
  sowingMethod: SowingMethod | null;
  springOffsetWeeks: number | null;
  weeksIndoors: number;
  fallSuitable: boolean;
}

export type CropInput = Omit<Crop, "id">;

export type Pollination = "open_pollinated" | "hybrid";

export interface Variety {
  id: string;
  cropId: string;
  cropName: string;
  name: string;
  /** Kept apart from the crop: varieties cross within a species. */
  species: string | null;
  pollination: Pollination | null;
  daysToMaturity: number | null;
  spacingIn: number | null;
  lotCount: number;
}

export type VarietyInput = Omit<Variety, "id" | "cropName" | "lotCount">;

export interface LotSummary {
  id: string;
  code: string;
  harvestYear: number;
  sourceType: "bought" | "traded" | "saved" | null;
  sourceName: string | null;
  unit: "grams" | "seeds";
}

export interface VarietyDetail extends Variety {
  lots: LotSummary[];
}

export type SourceType = "bought" | "traded" | "saved";
export type Unit = "grams" | "seeds";

/** A jar, packet or bag holding part of a lot. Its quantity is worked out, never stored. */
export interface Container {
  id: string;
  code: string;
  lotId: string;
  locationId: string;
  locationName: string;
  siteId: string;
  siteCode: string;
  siteName: string;
  sealDate: string | null;
  desiccantDate: string | null;
  /** In the lot's unit. */
  quantity: number;
  /** Null on a gram lot when seeds per gram is not known. */
  seedCount: number | null;
  isEmpty: boolean;
  storageType: StorageType;
  /** Estimated for today, where the container is kept now. Null when not known. */
  germinationRate: number | null;
}

/** Whether a rate starts from a test of the lot, or from the crop's figure. */
export type GerminationBasis = "tested" | "estimated";

/** A germination test. It deducts its own seeds from the container they came from. */
export interface GerminationTest {
  id: string;
  createdAt: string;
  containerId: string;
  containerCode: string;
  testedOn: string;
  seedsTested: number;
  seedsSprouted: number;
  /** Sprouted over tested, from 0 to 1. */
  rate: number;
  /** What the test took, in the lot's unit. Null on a gram lot with no seeds per gram. */
  deduction: number | null;
}

export interface Lot {
  id: string;
  code: string;
  varietyId: string;
  varietyName: string;
  cropId: string;
  cropName: string;
  sourceType: SourceType | null;
  sourceName: string | null;
  harvestYear: number;
  unit: Unit;
  /** The lot's own figure. Null means the crop's is used. */
  seedsPerGram: number | null;
  /** The figure counts are worked out with: the lot's, or else the crop's. */
  seedsPerGramUsed: number | null;
  plantsSavedFrom: number | null;
  /** Estimated for today: its containers' rates, weighted by what each holds. */
  germinationRate: number | null;
  germinationBasis: GerminationBasis | null;
  lastTestedOn: string | null;
  /** What the latest test found, before any ageing since. */
  lastTestRate: number | null;
  /** Newest first. */
  germinationTests: GerminationTest[];
  quantity: number;
  seedCount: number | null;
  isEmpty: boolean;
  containers: Container[];
}

export interface NewGerminationTest {
  containerId: string;
  testedOn: string;
  seedsTested: number;
  seedsSprouted: number;
}

export type GerminationTestChanges = Omit<NewGerminationTest, "containerId">;

export type WithdrawalReason = "sown" | "given_away" | "discarded";
export type LedgerReason = WithdrawalReason | "initial" | "received" | "transfer" | "correction";

/**
 * One line of a container's history: a ledger entry or a germination test.
 * Plantings will join these as their own kind.
 */
export interface HistoryEntry {
  kind: "transaction" | "germination_test";
  id: string;
  occurredOn: string;
  reason: LedgerReason | "germination_test";
  /** In the lot's unit; negative when seed left the container. */
  quantityChange: number;
  /** What the container held after this entry. */
  balance: number;
  note: string | null;
  /** For a transfer, the container at the other end. */
  otherContainerId: string | null;
  otherContainerCode: string | null;
  /** For a germination test, its result. */
  seedsTested: number | null;
  seedsSprouted: number | null;
}

/** A container with its lot, its history, and where a transfer could go. */
export interface ContainerDetail extends Container {
  lot: {
    id: string;
    code: string;
    varietyId: string;
    varietyName: string;
    cropName: string;
    harvestYear: number;
    unit: Unit;
    germinationBasis: GerminationBasis | null;
  };
  siblings: {
    id: string;
    code: string;
    locationName: string;
    siteName: string;
    quantity: number;
  }[];
  history: HistoryEntry[];
}

/** Fields every ledger entry takes. The date is left out for today. */
interface EntryDetails {
  occurredOn?: string;
  note: string | null;
}

export interface Withdrawal extends EntryDetails {
  quantity: number;
  reason: WithdrawalReason;
}

export interface Addition extends EntryDetails {
  quantity: number;
}

export interface Transfer extends EntryDetails {
  quantity: number;
  toContainerId: string;
}

export interface Correction extends EntryDetails {
  countedQuantity: number;
}

export interface NewContainer {
  locationId: string;
  /** Null for a container that starts empty. */
  quantity: number | null;
  sealDate: string | null;
  desiccantDate: string | null;
}

export type ContainerChanges = Omit<NewContainer, "quantity">;

export interface LotChanges {
  varietyId: string;
  sourceType: SourceType | null;
  sourceName: string | null;
  seedsPerGram: number | null;
  plantsSavedFrom: number | null;
}

export interface NewLot extends LotChanges {
  harvestYear: number;
  unit: Unit;
  containers: NewContainer[];
}

/** One crop's line in the coverage report. */
export interface CropCoverage {
  cropId: string;
  cropName: string;
  plantsPerPerson: number | null;
  seedsPerPlant: number | null;
  /** Seeds to sow each year. Null when the crop has no planting target. */
  yearlyNeed: number | null;
  /** Lots with seed in them. */
  lotCount: number;
  seedCount: number;
  /** Seed count times estimated germination. */
  viableSeeds: number;
  testedViableSeeds: number;
  estimatedViableSeeds: number;
  /** Tested viable seed as a share of all viable seed. Null when there is none. */
  testedShare: number | null;
  /** Null when the crop has no planting target. */
  yearsOfSupply: number | null;
  /** Lots with seed that could not be counted: no seeds per gram, or no rate. */
  uncountedLots: number;
}

export interface CoverageReport {
  peopleCount: number;
  /** Germination is estimated for this date. */
  asOf: string;
  crops: CropCoverage[];
}

/** One lot's line in a rotation list. */
export interface RotationEntry {
  lotId: string;
  code: string;
  varietyId: string;
  varietyName: string;
  cropName: string;
  harvestYear: number;
  unit: Unit;
  quantity: number;
  seedCount: number | null;
  germinationRate: number | null;
  germinationBasis: GerminationBasis | null;
  lastTestedOn: string | null;
  lastTestRate: number | null;
  /** The sites holding seed of this lot. */
  sites: string[];
}

/** A problem in an import file. Row 1 is the header; null is the file as a whole. */
export interface ImportError {
  row: number | null;
  column: string | null;
  message: string;
}

export interface ImportSummary {
  lots: number;
  containers: number;
  newVarieties: number;
  tests: number;
}

export interface ImportLot {
  cropName: string;
  varietyName: string;
  isNewVariety: boolean;
  harvestYear: number;
  unit: Unit;
  sourceType: "bought" | "traded" | "saved" | null;
  sourceName: string | null;
  containers: {
    row: number;
    locationName: string;
    siteName: string;
    quantity: number;
    test: { testedOn: string; seedsTested: number; seedsSprouted: number } | null;
  }[];
}

/** What an import file would create, and every problem in it. */
export interface ImportPlan {
  rowCount: number;
  errors: ImportError[];
  lots: ImportLot[];
  summary: ImportSummary;
}

/** One table that can be exported, with how many rows it holds. */
export interface ExportTable {
  table: string;
  rows: number;
  /** Rows that have been removed. They are in the full export only. */
  removed: number;
}

export interface ExportList {
  schemaVersion: number;
  tables: ExportTable[];
}

/** What restoring an export loaded. */
export interface RestoreSummary {
  site: { id: string; code: string; name: string };
  schemaVersion: number;
  exportedAt: string | null;
  rows: Record<string, number>;
  totalRows: number;
}

/** A container with seed, as the location report lists it. */
export interface HeldContainer {
  containerId: string;
  code: string;
  lotId: string;
  lotCode: string;
  cropName: string;
  varietyName: string;
  harvestYear: number;
  unit: Unit;
  quantity: number;
  seedCount: number | null;
  germinationRate: number | null;
  germinationBasis: GerminationBasis | null;
}

/** A crop whose viable seed is all at one site. */
export interface SingleSiteCrop {
  cropId: string;
  cropName: string;
  siteId: string;
  siteName: string;
  lotCount: number;
  viableSeeds: number;
}

export interface LocationReportSite {
  siteId: string;
  siteName: string;
  siteCode: string;
  /** Containers with seed at this site. */
  containerCount: number;
  locations: {
    locationId: string;
    locationName: string;
    storageType: StorageType;
    containers: HeldContainer[];
  }[];
}

export interface LocationReport {
  asOf: string;
  sites: LocationReportSite[];
  /** Always empty when there is only one site. */
  singleSiteCrops: SingleSiteCrop[];
}

export type PlantFirstReason = "oldest" | "low_germination";
export type TestReason = "never_tested" | "test_out_of_date";

export interface RotationReport {
  asOf: string;
  thresholds: { plantFirstBelowRate: number; replaceBelowRate: number; retestAfterMonths: number };
  plantFirst: (RotationEntry & { reasons: PlantFirstReason[] })[];
  test: (RotationEntry & { reason: TestReason })[];
  replace: RotationEntry[];
}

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

  varieties: () => request<Variety[]>("GET", "/api/varieties"),
  variety: (id: string) => request<VarietyDetail>("GET", `/api/varieties/${id}`),
  addVariety: (variety: VarietyInput) => request<Variety>("POST", "/api/varieties", variety),
  updateVariety: (id: string, changes: VarietyInput) =>
    request<Variety>("PATCH", `/api/varieties/${id}`, changes),
  removeVariety: (id: string) => request<void>("DELETE", `/api/varieties/${id}`),

  lots: () => request<Lot[]>("GET", "/api/lots"),
  lot: (id: string) => request<Lot>("GET", `/api/lots/${id}`),
  addLot: (lot: NewLot) => request<Lot>("POST", "/api/lots", lot),
  updateLot: (id: string, changes: LotChanges) => request<Lot>("PATCH", `/api/lots/${id}`, changes),
  removeLot: (id: string) => request<void>("DELETE", `/api/lots/${id}`),
  addContainer: (lotId: string, container: NewContainer) =>
    request<Lot>("POST", `/api/lots/${lotId}/containers`, container),
  updateContainer: (id: string, changes: ContainerChanges) =>
    request<Lot>("PATCH", `/api/containers/${id}`, changes),
  removeContainer: (id: string) => request<void>("DELETE", `/api/containers/${id}`),

  container: (id: string) => request<ContainerDetail>("GET", `/api/containers/${id}`),
  withdraw: (id: string, entry: Withdrawal) =>
    request<ContainerDetail>("POST", `/api/containers/${id}/withdrawals`, entry),
  addSeed: (id: string, entry: Addition) =>
    request<ContainerDetail>("POST", `/api/containers/${id}/additions`, entry),
  transfer: (id: string, entry: Transfer) =>
    request<ContainerDetail>("POST", `/api/containers/${id}/transfers`, entry),
  correct: (id: string, entry: Correction) =>
    request<ContainerDetail>("POST", `/api/containers/${id}/corrections`, entry),

  addGerminationTest: (lotId: string, test: NewGerminationTest) =>
    request<Lot>("POST", `/api/lots/${lotId}/germination-tests`, test),
  updateGerminationTest: (id: string, changes: GerminationTestChanges) =>
    request<Lot>("PATCH", `/api/germination-tests/${id}`, changes),
  removeGerminationTest: (id: string) => request<void>("DELETE", `/api/germination-tests/${id}`),

  coverage: () => request<CoverageReport>("GET", "/api/reports/coverage"),
  rotation: () => request<RotationReport>("GET", "/api/reports/rotation"),
  locationReport: () => request<LocationReport>("GET", "/api/reports/locations"),
  previewImport: (csv: string) => request<ImportPlan>("POST", "/api/import/preview", { csv }),
  runImport: (csv: string) => request<ImportSummary>("POST", "/api/import", { csv }),

  exportList: () => request<ExportList>("GET", "/api/export"),
  restore: (input: { file: unknown; siteId: string }) =>
    request<RestoreSummary>("POST", "/api/restore", input),

  removeSampleData: () => request<void>("DELETE", "/api/sample-data"),

  settings: () => request<Settings>("GET", "/api/settings"),
  updateSettings: (changes: Partial<Settings>) =>
    request<Settings>("PATCH", "/api/settings", changes),
};
