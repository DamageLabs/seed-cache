import {
  Alert,
  Autocomplete,
  Button,
  Group,
  NativeSelect,
  NumberInput,
  SimpleGrid,
  Stack,
  TextInput,
} from "@mantine/core";
import { useForm } from "@mantine/form";
import { useState } from "react";
import type { Crop, Pollination, Variety, VarietyInput } from "../api";
import { applyServerError } from "./formErrors";

interface VarietyFormProps {
  crops: Crop[];
  /** Species already in use, offered as suggestions so spellings stay the same. */
  knownSpecies: string[];
  initial?: Variety;
  /** Crop to start on when adding. */
  defaultCropId?: string;
  submitLabel: string;
  onSubmit: (values: VarietyInput) => Promise<unknown>;
  onCancel: () => void;
}

interface VarietyFormValues {
  cropId: string;
  name: string;
  species: string;
  pollination: Pollination | "";
  daysToMaturity: number | "";
  spacingIn: number | "";
}

export function VarietyForm({
  crops,
  knownSpecies,
  initial,
  defaultCropId,
  submitLabel,
  onSubmit,
  onCancel,
}: VarietyFormProps) {
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const speciesOf = (cropId: string) =>
    crops.find((crop) => crop.id === cropId)?.defaultSpecies ?? "";

  const form = useForm<VarietyFormValues>({
    initialValues: {
      cropId: initial?.cropId ?? defaultCropId ?? "",
      name: initial?.name ?? "",
      species: initial ? (initial.species ?? "") : speciesOf(defaultCropId ?? ""),
      pollination: initial?.pollination ?? "",
      daysToMaturity: initial?.daysToMaturity ?? "",
      spacingIn: initial?.spacingIn ?? "",
    },
    validate: {
      cropId: (value) => (value ? null : "Crop is required"),
      name: (value) => (value.trim() ? null : "Name is required"),
    },
  });

  /** Fill in the crop's species, unless the user has typed their own. */
  function chooseCrop(cropId: string) {
    const { cropId: previous, species } = form.getValues();
    form.setFieldValue("cropId", cropId);
    if (species.trim() === "" || species === speciesOf(previous)) {
      form.setFieldValue("species", speciesOf(cropId));
    }
  }

  async function submit(values: VarietyFormValues) {
    setSaving(true);
    setProblem(null);
    try {
      await onSubmit({
        cropId: values.cropId,
        name: values.name.trim(),
        species: values.species.trim() || null,
        pollination: values.pollination || null,
        daysToMaturity: values.daysToMaturity === "" ? null : values.daysToMaturity,
        spacingIn: values.spacingIn === "" ? null : values.spacingIn,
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
          label="Crop"
          required
          data={[
            { value: "", label: "Choose a crop" },
            ...crops.map((crop) => ({ value: crop.id, label: crop.name })),
          ]}
          {...form.getInputProps("cropId")}
          onChange={(event) => chooseCrop(event.currentTarget.value)}
        />
        <TextInput label="Name" required maxLength={100} {...form.getInputProps("name")} />
        <Autocomplete
          label="Species"
          description="The botanical name, such as Cucurbita moschata. Varieties of the same species can cross."
          maxLength={100}
          data={knownSpecies}
          {...form.getInputProps("species")}
        />
        <NativeSelect
          label="Type"
          description="Seed saved from a hybrid will not come true."
          data={[
            { value: "", label: "Not set" },
            { value: "open_pollinated", label: "Open-pollinated" },
            { value: "hybrid", label: "Hybrid" },
          ]}
          {...form.getInputProps("pollination")}
        />
        <SimpleGrid cols={{ base: 1, xs: 2 }}>
          <NumberInput
            label="Days to maturity"
            description="From planting to first harvest."
            min={1}
            allowDecimal={false}
            {...form.getInputProps("daysToMaturity")}
          />
          <NumberInput
            label="Spacing"
            description="Between plants in the row."
            suffix=" in"
            min={0}
            {...form.getInputProps("spacingIn")}
          />
        </SimpleGrid>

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
