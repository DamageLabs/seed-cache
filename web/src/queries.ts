import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  type Addition,
  api,
  type ContainerChanges,
  type Correction,
  type CropInput,
  type GerminationTestChanges,
  type LocationChanges,
  type LotChanges,
  type NewContainer,
  type NewGerminationTest,
  type SiteChanges,
  type Transfer,
  type VarietyInput,
  type Withdrawal,
} from "./api";

const keys = {
  health: ["health"],
  setup: ["setup"],
  sites: ["sites"],
  locations: ["locations"],
  settings: ["settings"],
  crops: ["crops"],
  varieties: ["varieties"],
  lots: ["lots"],
  containers: ["containers"],
  coverage: ["reports", "coverage"],
  rotation: ["reports", "rotation"],
  locationReport: ["reports", "locations"],
} as const;

export const useHealth = () =>
  useQuery({ queryKey: keys.health, queryFn: api.health, retry: false });

export const useSetupStatus = () => useQuery({ queryKey: keys.setup, queryFn: api.setupStatus });

export const useSites = () => useQuery({ queryKey: keys.sites, queryFn: api.sites });

export const useLocations = () => useQuery({ queryKey: keys.locations, queryFn: api.locations });

export const useSettings = () => useQuery({ queryKey: keys.settings, queryFn: api.settings });

export function useSetUp() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.setUp,
    onSuccess: () => client.invalidateQueries(),
  });
}

export function useAddSite() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.addSite,
    onSuccess: () => client.invalidateQueries({ queryKey: keys.sites }),
  });
}

export function useUpdateSite() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, changes }: { id: string; changes: SiteChanges }) =>
      api.updateSite(id, changes),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.sites }),
  });
}

export function useRemoveSite() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.removeSite,
    onSuccess: () => client.invalidateQueries({ queryKey: keys.sites }),
  });
}

export function useAddLocation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.addLocation,
    onSuccess: () => client.invalidateQueries({ queryKey: keys.locations }),
  });
}

export function useUpdateLocation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, changes }: { id: string; changes: LocationChanges }) =>
      api.updateLocation(id, changes),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.locations }),
  });
}

export function useRemoveLocation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.removeLocation,
    onSuccess: () => client.invalidateQueries({ queryKey: keys.locations }),
  });
}

export const useCrops = () => useQuery({ queryKey: keys.crops, queryFn: api.crops });

export function useAddCrop() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.addCrop,
    onSuccess: () => client.invalidateQueries({ queryKey: keys.crops }),
  });
}

export function useUpdateCrop() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, changes }: { id: string; changes: CropInput }) =>
      api.updateCrop(id, changes),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.crops }),
  });
}

export function useRemoveCrop() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.removeCrop,
    onSuccess: () => client.invalidateQueries({ queryKey: keys.crops }),
  });
}

export const useVarieties = () => useQuery({ queryKey: keys.varieties, queryFn: api.varieties });

/** One variety with its lots. Shares a key prefix with the list, so both refresh together. */
export const useVariety = (id: string) =>
  useQuery({ queryKey: [...keys.varieties, id], queryFn: () => api.variety(id) });

export function useAddVariety() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.addVariety,
    onSuccess: () => client.invalidateQueries({ queryKey: keys.varieties }),
  });
}

export function useUpdateVariety() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, changes }: { id: string; changes: VarietyInput }) =>
      api.updateVariety(id, changes),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.varieties }),
  });
}

export function useRemoveVariety() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.removeVariety,
    onSuccess: () => client.invalidateQueries({ queryKey: keys.varieties }),
  });
}

export const useLots = () => useQuery({ queryKey: keys.lots, queryFn: api.lots });

export const useLot = (id: string) =>
  useQuery({ queryKey: [...keys.lots, id], queryFn: () => api.lot(id) });

/** A change to lots or containers also changes what each variety and location holds. */
function useLotMutation<Input, Result>(mutationFn: (input: Input) => Promise<Result>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: keys.lots }),
        client.invalidateQueries({ queryKey: keys.varieties }),
        client.invalidateQueries({ queryKey: keys.containers }),
      ]),
  });
}

export const useAddLot = () => useLotMutation(api.addLot);
export const useUpdateLot = () =>
  useLotMutation(({ id, changes }: { id: string; changes: LotChanges }) =>
    api.updateLot(id, changes),
  );
export const useRemoveLot = () => useLotMutation(api.removeLot);
export const useAddContainer = () =>
  useLotMutation(({ lotId, container }: { lotId: string; container: NewContainer }) =>
    api.addContainer(lotId, container),
  );
export const useUpdateContainer = () =>
  useLotMutation(({ id, changes }: { id: string; changes: ContainerChanges }) =>
    api.updateContainer(id, changes),
  );
export const useRemoveContainer = () => useLotMutation(api.removeContainer);

export const useContainer = (id: string) =>
  useQuery({ queryKey: [...keys.containers, id], queryFn: () => api.container(id) });

/** Ledger entries change what a container holds, and so its lot and variety. */
export const useWithdraw = () =>
  useLotMutation(({ id, entry }: { id: string; entry: Withdrawal }) => api.withdraw(id, entry));
export const useAddSeed = () =>
  useLotMutation(({ id, entry }: { id: string; entry: Addition }) => api.addSeed(id, entry));
export const useTransfer = () =>
  useLotMutation(({ id, entry }: { id: string; entry: Transfer }) => api.transfer(id, entry));
export const useCorrect = () =>
  useLotMutation(({ id, entry }: { id: string; entry: Correction }) => api.correct(id, entry));

/** A test deducts its seeds, so it changes quantities as well as the lot's rate. */
export const useAddGerminationTest = () =>
  useLotMutation(({ lotId, test }: { lotId: string; test: NewGerminationTest }) =>
    api.addGerminationTest(lotId, test),
  );
export const useUpdateGerminationTest = () =>
  useLotMutation(({ id, changes }: { id: string; changes: GerminationTestChanges }) =>
    api.updateGerminationTest(id, changes),
  );
export const useRemoveGerminationTest = () => useLotMutation(api.removeGerminationTest);

/**
 * Coverage rests on lots, crops and settings, so it is read fresh each time
 * the report is opened instead of being kept in step with all three.
 */
export const useCoverage = () =>
  useQuery({ queryKey: keys.coverage, queryFn: api.coverage, gcTime: 0 });

/** The rotation lists rest on lots, tests and settings, so they are read fresh too. */
export const useRotation = () =>
  useQuery({ queryKey: keys.rotation, queryFn: api.rotation, gcTime: 0 });

/** What each site and location holds, read fresh each time it opens. */
export const useLocationReport = () =>
  useQuery({ queryKey: keys.locationReport, queryFn: api.locationReport, gcTime: 0 });

/** Sample data spans varieties, lots and locations, so everything is read again. */
export function useRemoveSampleData() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.removeSampleData,
    onSuccess: () => client.invalidateQueries(),
  });
}

/** Checking a file changes nothing, so it is a mutation only to be run on demand. */
export const usePreviewImport = () => useMutation({ mutationFn: api.previewImport });

/** An import adds varieties, lots and containers, so everything is read again. */
export function useRunImport() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.runImport,
    onSuccess: () => client.invalidateQueries(),
  });
}

/** Read fresh each time the page opens, so the counts match what would download. */
export const useExportList = () =>
  useQuery({ queryKey: ["export"], queryFn: api.exportList, gcTime: 0 });

/** A restore fills an empty install, so everything is read again. */
export function useRestore() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.restore,
    onSuccess: () => client.invalidateQueries(),
  });
}

export function useUpdateSettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.updateSettings,
    onSuccess: (settings) => client.setQueryData(keys.settings, settings),
  });
}
