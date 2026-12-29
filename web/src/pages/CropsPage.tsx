import {
  Alert,
  Button,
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
import type { Crop } from "../api";
import { ConfirmRemove } from "../components/ConfirmRemove";
import { CropForm } from "../components/CropForm";
import { formatYearsAndMonths } from "../format";
import { useAddCrop, useCrops, useRemoveCrop, useUpdateCrop } from "../queries";

type Dialog =
  { kind: "add" } | { kind: "edit"; crop: Crop } | { kind: "remove"; crop: Crop } | null;

const BLANK = "—";

const number = (value: number | null) => (value === null ? BLANK : `${Number(value.toFixed(1))}`);

const percent = (rate: number | null) => (rate === null ? BLANK : `${Math.round(rate * 100)}%`);

const SOWING_LABELS = { direct: "Direct", transplant: "Transplant" } as const;

export function CropsPage() {
  const crops = useCrops();
  const addCrop = useAddCrop();
  const updateCrop = useUpdateCrop();
  const removeCrop = useRemoveCrop();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [search, setSearch] = useState("");
  const close = () => setDialog(null);

  if (crops.isPending) return <Loader aria-label="Loading crops" />;
  if (crops.isError) {
    return (
      <Alert color="red" title="Couldn't load crops">
        {crops.error.message}
      </Alert>
    );
  }

  const term = search.trim().toLowerCase();
  const shown = crops.data.filter((crop) => crop.name.toLowerCase().includes(term));

  return (
    <Stack>
      <Group justify="space-between">
        <Title order={2}>Crops</Title>
        <Button onClick={() => setDialog({ kind: "add" })}>Add crop</Button>
      </Group>
      <Text c="dimmed">
        These figures drive the coverage, germination, and planting calculations. The app ships with
        typical values; change any that do not match your own experience.
      </Text>

      <TextInput
        label="Find a crop"
        placeholder="Type part of a name"
        value={search}
        onChange={(event) => setSearch(event.currentTarget.value)}
        maw={320}
      />

      {shown.length === 0 ? (
        <Text c="dimmed">
          {crops.data.length === 0 ? "No crops yet." : `No crops match "${search.trim()}".`}
        </Text>
      ) : (
        <Table.ScrollContainer minWidth={720}>
          <Table verticalSpacing="xs" striped highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Crop</Table.Th>
                <Table.Th>Plants per person</Table.Th>
                <Table.Th>Seeds per gram</Table.Th>
                <Table.Th>Fresh germination</Table.Th>
                <Table.Th>Storage life</Table.Th>
                <Table.Th>Sowing</Table.Th>
                <Table.Th aria-label="Actions" />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {shown.map((crop) => (
                <Table.Tr key={crop.id}>
                  <Table.Th scope="row" fw={500}>
                    {crop.name}
                  </Table.Th>
                  <Table.Td>{number(crop.plantsPerPerson)}</Table.Td>
                  <Table.Td>{number(crop.seedsPerGram)}</Table.Td>
                  <Table.Td>{percent(crop.freshGerminationRate)}</Table.Td>
                  <Table.Td>
                    {crop.storageLifeYears === null
                      ? BLANK
                      : formatYearsAndMonths(crop.storageLifeYears)}
                  </Table.Td>
                  <Table.Td>
                    {crop.sowingMethod ? SOWING_LABELS[crop.sowingMethod] : BLANK}
                  </Table.Td>
                  <Table.Td>
                    <Group gap="xs" justify="flex-end" wrap="nowrap">
                      <Button
                        variant="subtle"
                        size="compact-sm"
                        aria-label={`Edit ${crop.name}`}
                        onClick={() => setDialog({ kind: "edit", crop })}
                      >
                        Edit
                      </Button>
                      <Button
                        variant="subtle"
                        color="red"
                        size="compact-sm"
                        aria-label={`Remove ${crop.name}`}
                        onClick={() => setDialog({ kind: "remove", crop })}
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

      <Modal opened={dialog?.kind === "add"} onClose={close} title="Add crop" size="lg" centered>
        <CropForm
          submitLabel="Add crop"
          onCancel={close}
          onSubmit={async (values) => {
            await addCrop.mutateAsync(values);
            close();
          }}
        />
      </Modal>

      <Modal
        opened={dialog?.kind === "edit"}
        onClose={close}
        title={dialog?.kind === "edit" ? `Edit ${dialog.crop.name}` : ""}
        size="lg"
        centered
      >
        {dialog?.kind === "edit" && (
          <CropForm
            initial={dialog.crop}
            submitLabel="Save"
            onCancel={close}
            onSubmit={async (changes) => {
              await updateCrop.mutateAsync({ id: dialog.crop.id, changes });
              close();
            }}
          />
        )}
      </Modal>

      <ConfirmRemove
        name={dialog?.kind === "remove" ? dialog.crop.name : null}
        detail="The crop will no longer appear. A crop that still has varieties cannot be removed."
        onClose={close}
        onConfirm={async () => {
          if (dialog?.kind === "remove") await removeCrop.mutateAsync(dialog.crop.id);
        }}
      />
    </Stack>
  );
}
