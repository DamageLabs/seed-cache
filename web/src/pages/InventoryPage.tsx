import {
  Alert,
  Anchor,
  Badge,
  Button,
  Checkbox,
  Group,
  Loader,
  Modal,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import type { Lot } from "../api";
import { ConfirmRemove } from "../components/ConfirmRemove";
import { LotForm } from "../components/LotForm";
import { formatGermination, formatQuantity } from "../format";
import {
  useAddLot,
  useLocations,
  useLots,
  useRemoveSampleData,
  useSetupStatus,
  useSites,
  useVarieties,
} from "../queries";

/** Where a lot's seed is, naming each place once. Empty containers do not count. */
function storedIn(lot: Lot): string {
  const places = lot.containers
    .filter((container) => !container.isEmpty)
    .map((container) => `${container.siteName}: ${container.locationName}`);
  return [...new Set(places)].join(", ") || "—";
}

export function InventoryPage() {
  const navigate = useNavigate();
  const lots = useLots();
  const varieties = useVarieties();
  const locations = useLocations();
  const sites = useSites();
  const addLot = useAddLot();
  const setup = useSetupStatus();
  const removeSampleData = useRemoveSampleData();
  const [removingSamples, setRemovingSamples] = useState(false);
  const [adding, setAdding] = useState(false);
  const [search, setSearch] = useState("");
  const [showEmpty, setShowEmpty] = useState(false);

  if (lots.isPending || varieties.isPending || locations.isPending || sites.isPending) {
    return <Loader aria-label="Loading inventory" />;
  }
  if (lots.isError || varieties.isError || locations.isError || sites.isError) {
    return (
      <Alert color="red" title="Couldn't load the inventory">
        {(lots.error ?? varieties.error ?? locations.error ?? sites.error)?.message}
      </Alert>
    );
  }

  const term = search.trim().toLowerCase();
  const matching = lots.data.filter((lot) =>
    [lot.code, lot.varietyName, lot.cropName].some((text) => text.toLowerCase().includes(term)),
  );
  const shown = matching.filter((lot) => showEmpty || !lot.isEmpty);
  const hidden = matching.length - shown.length;

  // A lot needs a variety to belong to and somewhere to be kept.
  const missing =
    varieties.data.length === 0
      ? { what: "a variety", to: "/varieties", label: "Add a variety" }
      : locations.data.length === 0
        ? { what: "a storage location", to: "/sites", label: "Add a location" }
        : null;

  return (
    <Stack>
      <Group justify="space-between">
        <Title order={2}>Inventory</Title>
        <Button onClick={() => setAdding(true)} disabled={missing !== null}>
          Add lot
        </Button>
      </Group>

      {setup.data?.hasSampleData && (
        <Alert color="yellow" title="Sample data is loaded">
          <Group justify="space-between" gap="sm">
            <Text size="sm">
              Some of these lots and varieties are examples for trying the app out.
            </Text>
            <Button variant="default" size="xs" onClick={() => setRemovingSamples(true)}>
              Remove sample data
            </Button>
          </Group>
        </Alert>
      )}

      {missing && (
        <Alert color="blue" title={`Add ${missing.what} first`}>
          A seed lot needs {missing.what}.{" "}
          <Anchor component={Link} to={missing.to} inherit>
            {missing.label}
          </Anchor>
        </Alert>
      )}

      <Group align="flex-end">
        <TextInput
          label="Find a lot"
          placeholder="Variety, crop or lot code"
          value={search}
          onChange={(event) => setSearch(event.currentTarget.value)}
          w={{ base: "100%", xs: 280 }}
        />
        <Checkbox
          label="Show empty lots"
          checked={showEmpty}
          onChange={(event) => setShowEmpty(event.currentTarget.checked)}
          mb={8}
        />
      </Group>

      {shown.length === 0 ? (
        <Text c="dimmed">
          {lots.data.length === 0
            ? "No seed lots yet."
            : matching.length === 0
              ? "No lots match."
              : "No lots with seed match."}
        </Text>
      ) : (
        <Table.ScrollContainer minWidth={840}>
          <Table verticalSpacing="xs" striped highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Lot</Table.Th>
                <Table.Th>Variety</Table.Th>
                <Table.Th>Harvest year</Table.Th>
                <Table.Th>Quantity</Table.Th>
                <Table.Th>Germination today</Table.Th>
                <Table.Th>Stored in</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {shown.map((lot) => (
                <Table.Tr key={lot.id}>
                  <Table.Th scope="row" fw={500} ff="monospace" style={{ whiteSpace: "nowrap" }}>
                    <Anchor component={Link} to={`/lots/${lot.id}`} inherit>
                      {lot.code}
                    </Anchor>
                  </Table.Th>
                  <Table.Td>
                    {lot.varietyName}
                    <Text size="sm" c="dimmed">
                      {lot.cropName}
                    </Text>
                  </Table.Td>
                  <Table.Td>{lot.harvestYear}</Table.Td>
                  <Table.Td>
                    {lot.isEmpty ? (
                      <Badge color="gray" variant="light">
                        Empty
                      </Badge>
                    ) : (
                      formatQuantity(lot.quantity, lot.unit, lot.seedCount)
                    )}
                  </Table.Td>
                  <Table.Td>
                    {formatGermination(lot.germinationRate, lot.germinationBasis)}
                  </Table.Td>
                  <Table.Td>{storedIn(lot)}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}

      {hidden > 0 && (
        <Text size="sm" c="dimmed">
          {hidden === 1 ? "1 empty lot is hidden." : `${hidden} empty lots are hidden.`}
        </Text>
      )}

      <ConfirmRemove
        name={removingSamples ? "the sample data" : null}
        detail="The example lots and varieties are deleted, with anything recorded against them. Your own records are kept."
        onClose={() => setRemovingSamples(false)}
        onConfirm={() => removeSampleData.mutateAsync()}
      />

      <Modal opened={adding} onClose={() => setAdding(false)} title="Add lot" size="lg" centered>
        <LotForm
          varieties={varieties.data}
          locations={locations.data}
          sites={sites.data}
          submitLabel="Add lot"
          onCancel={() => setAdding(false)}
          onSubmit={async (values) => {
            const lot = await addLot.mutateAsync(values);
            // Straight to the new lot, where its codes are, ready for labels.
            navigate(`/lots/${lot.id}`);
          }}
        />
      </Modal>
    </Stack>
  );
}
