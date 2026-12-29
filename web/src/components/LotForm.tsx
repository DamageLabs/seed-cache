import {
  Alert,
  Button,
  Fieldset,
  Group,
  NativeSelect,
  NumberInput,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { useForm } from "@mantine/form";
import { randomId } from "@mantine/hooks";
import { useState } from "react";
import type { Location, Lot, NewLot, Site, SourceType, Unit, Variety } from "../api";
import {
  ContainerFields,
  type ContainerFieldValues,
  emptyContainerFields,
  locationChoices,
  quantityProblem,
} from "./ContainerFields";
import { applyServerError } from "./formErrors";

interface LotFormProps {
  varieties: Variety[];
  locations: Location[];
  sites: Site[];
  /** The lot being edited. Leave out to add one, with its containers. */
  initial?: Lot;
  /** Variety to start on when adding. */
  defaultVarietyId?: string;
  submitLabel: string;
  onSubmit: (values: NewLot) => Promise<unknown>;
  onCancel: () => void;
}

interface LotFormValues {
  varietyId: string;
  harvestYear: number | "";
  unit: Unit;
  sourceType: SourceType | "";
  sourceName: string;
  seedsPerGram: number | "";
  plantsSavedFrom: number | "";
  containers: (ContainerFieldValues & { key: string })[];
}

const newContainerRow = () => ({ ...emptyContainerFields(), key: randomId() });

export function LotForm({
  varieties,
  locations,
  sites,
  initial,
  defaultVarietyId,
  submitLabel,
  onSubmit,
  onCancel,
}: LotFormProps) {
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const adding = !initial;
  const thisYear = new Date().getFullYear();

  const form = useForm<LotFormValues>({
    initialValues: {
      varietyId: initial?.varietyId ?? defaultVarietyId ?? "",
      harvestYear: initial?.harvestYear ?? thisYear,
      unit: initial?.unit ?? "grams",
      sourceType: initial?.sourceType ?? "",
      sourceName: initial?.sourceName ?? "",
      seedsPerGram: initial?.seedsPerGram ?? "",
      plantsSavedFrom: initial?.plantsSavedFrom ?? "",
      containers: adding ? [newContainerRow()] : [],
    },
    validate: {
      varietyId: (value) => (value ? null : "Variety is required"),
      harvestYear: (value) =>
        value === "" || value < 1900 || value > thisYear + 1 || !Number.isInteger(value)
          ? "Enter the year the seed was harvested"
          : null,
      containers: {
        locationId: (value) => (value ? null : "Location is required"),
        quantity: (value, values) => quantityProblem(value, values.unit),
      },
    },
  });

  const { unit, sourceType, containers } = form.getValues();
  const choices = locationChoices(locations, sites);

  async function submit(values: LotFormValues) {
    setSaving(true);
    setProblem(null);
    try {
      await onSubmit({
        varietyId: values.varietyId,
        harvestYear: values.harvestYear as number,
        unit: values.unit,
        sourceType: values.sourceType || null,
        sourceName: values.sourceName.trim() || null,
        seedsPerGram: values.seedsPerGram === "" ? null : values.seedsPerGram,
        // Only saved seed has parent plants.
        plantsSavedFrom:
          values.sourceType === "saved" && values.plantsSavedFrom !== ""
            ? values.plantsSavedFrom
            : null,
        containers: values.containers.map((container) => ({
          locationId: container.locationId,
          quantity: container.quantity === "" ? null : container.quantity,
          sealDate: container.sealDate || null,
          desiccantDate: container.desiccantDate || null,
        })),
      });
    } catch (error) {
      setProblem(applyServerError(form, error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={form.onSubmit(submit)} noValidate>
      <Stack>
        <NativeSelect
          label="Variety"
          required
          data={[
            { value: "", label: "Choose a variety" },
            ...varieties.map((variety) => ({
              value: variety.id,
              label: `${variety.cropName}: ${variety.name}`,
            })),
          ]}
          {...form.getInputProps("varietyId")}
        />

        {adding && (
          <SimpleGrid cols={{ base: 1, xs: 2 }}>
            <NumberInput
              label="Harvest year"
              description="For bought seed, the year before the packed-for year."
              required
              allowDecimal={false}
              thousandSeparator={false}
              {...form.getInputProps("harvestYear")}
            />
            <NativeSelect
              label="Measured in"
              description="Cannot be changed later."
              data={[
                { value: "grams", label: "Grams" },
                { value: "seeds", label: "Seeds (counted)" },
              ]}
              {...form.getInputProps("unit")}
            />
          </SimpleGrid>
        )}

        <SimpleGrid cols={{ base: 1, xs: 2 }}>
          <NativeSelect
            label="Source"
            data={[
              { value: "", label: "Not set" },
              { value: "bought", label: "Bought" },
              { value: "traded", label: "Traded" },
              { value: "saved", label: "Saved from my own plants" },
            ]}
            {...form.getInputProps("sourceType")}
          />
          <TextInput
            label="Source name"
            description="A seed company, a person, or a garden bed."
            maxLength={100}
            {...form.getInputProps("sourceName")}
          />
        </SimpleGrid>

        <SimpleGrid cols={{ base: 1, xs: 2 }}>
          <NumberInput
            label="Seeds per gram"
            description="Leave blank to use the crop's figure."
            min={0}
            {...form.getInputProps("seedsPerGram")}
          />
          {sourceType === "saved" && (
            <NumberInput
              label="Plants saved from"
              description="How many plants the seed came from."
              min={1}
              allowDecimal={false}
              {...form.getInputProps("plantsSavedFrom")}
            />
          )}
        </SimpleGrid>

        {adding && (
          <>
            {containers.map((container, index) => (
              <Fieldset key={container.key} legend={`Container ${index + 1}`}>
                <Stack gap="sm">
                  <ContainerFields
                    locations={choices}
                    unit={unit}
                    withQuantity
                    inputProps={(field) => form.getInputProps(`containers.${index}.${field}`)}
                  />
                  <Group justify="flex-end">
                    <Button
                      variant="subtle"
                      color="red"
                      size="compact-sm"
                      aria-label={`Remove container ${index + 1}`}
                      onClick={() => form.removeListItem("containers", index)}
                    >
                      Remove this container
                    </Button>
                  </Group>
                </Stack>
              </Fieldset>
            ))}
            <Group justify="space-between">
              <Text size="sm" c="dimmed">
                A jar, packet or bag. Each gets its own code for a label.
              </Text>
              <Button
                variant="default"
                onClick={() => form.insertListItem("containers", newContainerRow())}
              >
                Add another container
              </Button>
            </Group>
          </>
        )}

        {problem && (
          <Alert color="red" title="Couldn't save">
            {problem}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onCancel} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            {submitLabel}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
