import {
  Alert,
  Badge,
  Button,
  Card,
  Group,
  Loader,
  Modal,
  Stack,
  Table,
  Text,
  Title,
} from "@mantine/core";
import { useState } from "react";
import type { Location, Site } from "../api";
import { ConfirmRemove } from "../components/ConfirmRemove";
import { LocationForm } from "../components/LocationForm";
import { SiteForm } from "../components/SiteForm";
import { formatMonthDay, STORAGE_LABELS } from "../format";
import {
  useAddLocation,
  useAddSite,
  useLocations,
  useRemoveLocation,
  useRemoveSite,
  useSites,
  useUpdateLocation,
  useUpdateSite,
} from "../queries";

/** Which dialog is open, and for what. */
type Dialog =
  | { kind: "addSite" }
  | { kind: "editSite"; site: Site }
  | { kind: "removeSite"; site: Site }
  | { kind: "addLocation"; site: Site }
  | { kind: "editLocation"; location: Location }
  | { kind: "removeLocation"; location: Location }
  | null;

export function SitesPage() {
  const sites = useSites();
  const locations = useLocations();
  const [dialog, setDialog] = useState<Dialog>(null);
  const close = () => setDialog(null);

  const addSite = useAddSite();
  const updateSite = useUpdateSite();
  const removeSite = useRemoveSite();
  const addLocation = useAddLocation();
  const updateLocation = useUpdateLocation();
  const removeLocation = useRemoveLocation();

  if (sites.isPending || locations.isPending) return <Loader aria-label="Loading sites" />;
  if (sites.isError || locations.isError) {
    return (
      <Alert color="red" title="Couldn't load sites">
        {(sites.error ?? locations.error)?.message}
      </Alert>
    );
  }

  return (
    <Stack>
      <Group justify="space-between">
        <Title order={2}>Sites and locations</Title>
        <Button onClick={() => setDialog({ kind: "addSite" })}>Add site</Button>
      </Group>
      <Text c="dimmed">
        A site is a house. A location is a place in that house where seed is kept.
      </Text>

      {sites.data.map((site) => (
        <SiteCard
          key={site.id}
          site={site}
          locations={locations.data.filter((location) => location.siteId === site.id)}
          onDialog={setDialog}
        />
      ))}

      <Modal opened={dialog?.kind === "addSite"} onClose={close} title="Add site" centered>
        <SiteForm
          submitLabel="Add site"
          onCancel={close}
          onSubmit={async (values) => {
            await addSite.mutateAsync(values);
            close();
          }}
        />
      </Modal>

      <Modal
        opened={dialog?.kind === "editSite"}
        onClose={close}
        title={dialog?.kind === "editSite" ? `Edit ${dialog.site.name}` : ""}
        centered
      >
        {dialog?.kind === "editSite" && (
          <SiteForm
            initial={dialog.site}
            codeLocked
            submitLabel="Save"
            onCancel={close}
            onSubmit={async ({ code: _code, ...changes }) => {
              await updateSite.mutateAsync({ id: dialog.site.id, changes });
              close();
            }}
          />
        )}
      </Modal>

      <Modal
        opened={dialog?.kind === "addLocation"}
        onClose={close}
        title={dialog?.kind === "addLocation" ? `Add location at ${dialog.site.name}` : ""}
        centered
      >
        {dialog?.kind === "addLocation" && (
          <LocationForm
            submitLabel="Add location"
            onCancel={close}
            onSubmit={async (values) => {
              await addLocation.mutateAsync({ siteId: dialog.site.id, ...values });
              close();
            }}
          />
        )}
      </Modal>

      <Modal
        opened={dialog?.kind === "editLocation"}
        onClose={close}
        title={dialog?.kind === "editLocation" ? `Edit ${dialog.location.name}` : ""}
        centered
      >
        {dialog?.kind === "editLocation" && (
          <LocationForm
            initial={dialog.location}
            submitLabel="Save"
            onCancel={close}
            onSubmit={async (changes) => {
              await updateLocation.mutateAsync({ id: dialog.location.id, changes });
              close();
            }}
          />
        )}
      </Modal>

      <ConfirmRemove
        name={dialog?.kind === "removeSite" ? dialog.site.name : null}
        detail="The site will no longer appear. Its code stays reserved, because old lot codes still use it."
        onClose={close}
        onConfirm={async () => {
          if (dialog?.kind === "removeSite") await removeSite.mutateAsync(dialog.site.id);
        }}
      />

      <ConfirmRemove
        name={dialog?.kind === "removeLocation" ? dialog.location.name : null}
        onClose={close}
        onConfirm={async () => {
          if (dialog?.kind === "removeLocation") {
            await removeLocation.mutateAsync(dialog.location.id);
          }
        }}
      />
    </Stack>
  );
}

interface SiteCardProps {
  site: Site;
  locations: Location[];
  onDialog: (dialog: Dialog) => void;
}

function SiteCard({ site, locations, onDialog }: SiteCardProps) {
  return (
    <Card withBorder radius="md" component="section" aria-label={site.name}>
      <Stack gap="sm">
        <Group justify="space-between" align="flex-start">
          <Group gap="sm">
            <Badge size="xl" radius="sm" variant="filled" aria-label={`Code ${site.code}`}>
              {site.code}
            </Badge>
            <Title order={3}>{site.name}</Title>
            {site.isThisInstall && (
              <Badge variant="light" color="green">
                This install
              </Badge>
            )}
          </Group>
          <Group gap="xs">
            <Button
              variant="default"
              size="xs"
              aria-label={`Edit ${site.name}`}
              onClick={() => onDialog({ kind: "editSite", site })}
            >
              Edit
            </Button>
            {!site.isThisInstall && (
              <Button
                variant="default"
                size="xs"
                aria-label={`Remove ${site.name}`}
                onClick={() => onDialog({ kind: "removeSite", site })}
              >
                Remove
              </Button>
            )}
          </Group>
        </Group>

        <Text size="sm">
          Last spring frost: {formatMonthDay(site.lastSpringFrost)} · First fall frost:{" "}
          {formatMonthDay(site.firstFallFrost)}
        </Text>

        {locations.length === 0 ? (
          <Text c="dimmed" size="sm">
            No locations yet. Add one before storing seed here.
          </Text>
        ) : (
          <Table.ScrollContainer minWidth={320}>
            <Table verticalSpacing="xs">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Location</Table.Th>
                  <Table.Th>Storage</Table.Th>
                  <Table.Th aria-label="Actions" />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {locations.map((location) => (
                  <Table.Tr key={location.id}>
                    <Table.Td>{location.name}</Table.Td>
                    <Table.Td>{STORAGE_LABELS[location.storageType]}</Table.Td>
                    <Table.Td>
                      <Group gap="xs" justify="flex-end" wrap="nowrap">
                        <Button
                          variant="subtle"
                          size="compact-sm"
                          aria-label={`Edit ${location.name}`}
                          onClick={() => onDialog({ kind: "editLocation", location })}
                        >
                          Edit
                        </Button>
                        <Button
                          variant="subtle"
                          color="red"
                          size="compact-sm"
                          aria-label={`Remove ${location.name}`}
                          onClick={() => onDialog({ kind: "removeLocation", location })}
                        >
                          Remove
                        </Button>
                      </Group>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}

        <Group>
          <Button
            variant="light"
            size="xs"
            aria-label={`Add location at ${site.name}`}
            onClick={() => onDialog({ kind: "addLocation", site })}
          >
            Add location
          </Button>
        </Group>
      </Stack>
    </Card>
  );
}
