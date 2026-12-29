import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type LocationChanges, type SiteChanges } from "./api";

const keys = {
  health: ["health"],
  setup: ["setup"],
  sites: ["sites"],
  locations: ["locations"],
  settings: ["settings"],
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

export function useUpdateSettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.updateSettings,
    onSuccess: (settings) => client.setQueryData(keys.settings, settings),
  });
}
