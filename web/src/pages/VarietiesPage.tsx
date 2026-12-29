import {
  Alert,
  Anchor,
  Button,
  Group,
  Loader,
  Modal,
  NativeSelect,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { useState } from "react";
import { Link } from "react-router";
import type { Variety } from "../api";
import { ConfirmRemove } from "../components/ConfirmRemove";
import { VarietyForm } from "../components/VarietyForm";
import { POLLINATION_LABELS } from "../format";
import {
  useAddVariety,
  useCrops,
  useRemoveVariety,
  useUpdateVariety,
  useVarieties,
} from "../queries";

type Dialog =
  | { kind: "add" }
  | { kind: "edit"; variety: Variety }
  | { kind: "remove"; variety: Variety }
  | null;

const BLANK = "—";

/** Species already entered, for suggestions. */
export function speciesIn(varieties: Variety[]): string[] {
  return [...new Set(varieties.flatMap((variety) => variety.species ?? []))].sort();
}

export function VarietiesPage() {
  const varieties = useVarieties();
  const crops = useCrops();
  const addVariety = useAddVariety();
  const updateVariety = useUpdateVariety();
  const removeVariety = useRemoveVariety();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [search, setSearch] = useState("");
  const [cropFilter, setCropFilter] = useState("");
  const close = () => setDialog(null);

  if (varieties.isPending || crops.isPending) return <Loader aria-label="Loading varieties" />;
  if (varieties.isError || crops.isError) {
    return (
      <Alert color="red" title="Couldn't load varieties">
        {(varieties.error ?? crops.error)?.message}
      </Alert>
    );
  }

  const term = search.trim().toLowerCase();
  const shown = varieties.data.filter(
    (variety) =>
      variety.name.toLowerCase().includes(term) && (!cropFilter || variety.cropId === cropFilter),
  );
  // Only crops that have varieties are worth filtering by.
  const cropsInUse = crops.data.filter((crop) =>
    varieties.data.some((variety) => variety.cropId === crop.id),
  );
  const knownSpecies = speciesIn(varieties.data);

  return (
    <Stack>
      <Group justify="space-between">
        <Title order={2}>Varieties</Title>
        <Button onClick={() => setDialog({ kind: "add" })}>Add variety</Button>
      </Group>

      <Group align="flex-end">
        <TextInput
          label="Find a variety"
          placeholder="Type part of a name"
          value={search}
          onChange={(event) => setSearch(event.currentTarget.value)}
          w={{ base: "100%", xs: 280 }}
        />
        <NativeSelect
          label="Crop"
          data={[
            { value: "", label: "All crops" },
            ...cropsInUse.map((crop) => ({ value: crop.id, label: crop.name })),
          ]}
          value={cropFilter}
          onChange={(event) => setCropFilter(event.currentTarget.value)}
          w={{ base: "100%", xs: 220 }}
        />
      </Group>

      {shown.length === 0 ? (
        <Text c="dimmed">
          {varieties.data.length === 0
            ? "No varieties yet. Add the first one to start recording seed lots."
            : "No varieties match."}
        </Text>
      ) : (
        <Table.ScrollContainer minWidth={720}>
          <Table verticalSpacing="xs" striped highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Variety</Table.Th>
                <Table.Th>Crop</Table.Th>
                <Table.Th>Species</Table.Th>
                <Table.Th>Type</Table.Th>
                <Table.Th>Lots</Table.Th>
                <Table.Th aria-label="Actions" />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {shown.map((variety) => (
                <Table.Tr key={variety.id}>
                  <Table.Th scope="row" fw={500}>
                    <Anchor component={Link} to={`/varieties/${variety.id}`} inherit>
                      {variety.name}
                    </Anchor>
                  </Table.Th>
                  <Table.Td>{variety.cropName}</Table.Td>
                  <Table.Td fs={variety.species ? "italic" : undefined}>
                    {variety.species ?? BLANK}
                  </Table.Td>
                  <Table.Td>
                    {variety.pollination ? POLLINATION_LABELS[variety.pollination] : BLANK}
                  </Table.Td>
                  <Table.Td>{variety.lotCount}</Table.Td>
                  <Table.Td>
                    <Group gap="xs" justify="flex-end" wrap="nowrap">
                      <Button
                        variant="subtle"
                        size="compact-sm"
                        aria-label={`Edit ${variety.name}`}
                        onClick={() => setDialog({ kind: "edit", variety })}
                      >
                        Edit
                      </Button>
                      <Button
                        variant="subtle"
                        color="red"
                        size="compact-sm"
                        aria-label={`Remove ${variety.name}`}
                        onClick={() => setDialog({ kind: "remove", variety })}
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

      <Modal opened={dialog?.kind === "add"} onClose={close} title="Add variety" centered>
        <VarietyForm
          crops={crops.data}
          knownSpecies={knownSpecies}
          defaultCropId={cropFilter}
          submitLabel="Add variety"
          onCancel={close}
          onSubmit={async (values) => {
            await addVariety.mutateAsync(values);
            close();
          }}
        />
      </Modal>

      <Modal
        opened={dialog?.kind === "edit"}
        onClose={close}
        title={dialog?.kind === "edit" ? `Edit ${dialog.variety.name}` : ""}
        centered
      >
        {dialog?.kind === "edit" && (
          <VarietyForm
            crops={crops.data}
            knownSpecies={knownSpecies}
            initial={dialog.variety}
            submitLabel="Save"
            onCancel={close}
            onSubmit={async (changes) => {
              await updateVariety.mutateAsync({ id: dialog.variety.id, changes });
              close();
            }}
          />
        )}
      </Modal>

      <ConfirmRemove
        name={dialog?.kind === "remove" ? dialog.variety.name : null}
        detail="A variety that still has lots cannot be removed."
        onClose={close}
        onConfirm={async () => {
          if (dialog?.kind === "remove") await removeVariety.mutateAsync(dialog.variety.id);
        }}
      />
    </Stack>
  );
}
