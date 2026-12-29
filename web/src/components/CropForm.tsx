import {
  Alert,
  Button,
  Checkbox,
  Fieldset,
  Group,
  NativeSelect,
  NumberInput,
  SimpleGrid,
  Stack,
  TextInput,
} from "@mantine/core";
import { useForm } from "@mantine/form";
import { useState } from "react";
import type { Crop, CropInput, SowingMethod } from "../api";
import { toYearsAndMonths } from "../format";
import { applyServerError } from "./formErrors";

interface CropFormProps {
  initial?: Crop;
  submitLabel: string;
  onSubmit: (values: CropInput) => Promise<unknown>;
  onCancel: () => void;
}

/** Number inputs hold "" when empty, which means "not known". */
type Figure = number | "";

interface CropFormValues {
  name: string;
  plantsPerPerson: Figure;
  seedsPerPlant: Figure;
  seedsPerGram: Figure;
  /** Shown as a percentage; stored as a fraction. */
  freshGerminationPercent: Figure;
  /** Storage life is entered as years and months; stored in years. */
  storageLifeYearsPart: Figure;
  storageLifeMonthsPart: Figure;
  defaultSpecies: string;
  isolationDistanceFt: Figure;
  minPlantsForSeed: Figure;
  sowingMethod: SowingMethod | "";
  springOffsetWeeks: Figure;
  weeksIndoors: Figure;
  fallSuitable: boolean;
}

const figure = (value: number | null | undefined): Figure => value ?? "";
const orNull = (value: Figure): number | null => (value === "" ? null : value);

function toFormValues(crop?: Crop): CropFormValues {
  const life = crop?.storageLifeYears == null ? null : toYearsAndMonths(crop.storageLifeYears);
  return {
    name: crop?.name ?? "",
    plantsPerPerson: figure(crop?.plantsPerPerson),
    seedsPerPlant: figure(crop?.seedsPerPlant),
    seedsPerGram: figure(crop?.seedsPerGram),
    freshGerminationPercent:
      crop?.freshGerminationRate == null ? "" : Math.round(crop.freshGerminationRate * 1000) / 10,
    storageLifeYearsPart: figure(life?.years),
    storageLifeMonthsPart: figure(life?.months),
    defaultSpecies: crop?.defaultSpecies ?? "",
    isolationDistanceFt: figure(crop?.isolationDistanceFt),
    minPlantsForSeed: figure(crop?.minPlantsForSeed),
    sowingMethod: crop?.sowingMethod ?? "",
    springOffsetWeeks: figure(crop?.springOffsetWeeks),
    weeksIndoors: crop?.weeksIndoors ?? 0,
    fallSuitable: crop?.fallSuitable ?? false,
  };
}

function toInput(values: CropFormValues): CropInput {
  const { storageLifeYearsPart: lifeYears, storageLifeMonthsPart: lifeMonths } = values;
  const storageLifeYears =
    lifeYears === "" && lifeMonths === ""
      ? null
      : Math.round((((lifeYears || 0) * 12 + (lifeMonths || 0)) / 12) * 10000) / 10000;
  return {
    name: values.name.trim(),
    plantsPerPerson: orNull(values.plantsPerPerson),
    seedsPerPlant: orNull(values.seedsPerPlant),
    seedsPerGram: orNull(values.seedsPerGram),
    freshGerminationRate:
      values.freshGerminationPercent === ""
        ? null
        : Math.round(values.freshGerminationPercent * 10) / 1000,
    storageLifeYears,
    defaultSpecies: values.defaultSpecies.trim() || null,
    isolationDistanceFt: orNull(values.isolationDistanceFt),
    minPlantsForSeed: orNull(values.minPlantsForSeed),
    sowingMethod: values.sowingMethod === "" ? null : values.sowingMethod,
    springOffsetWeeks: orNull(values.springOffsetWeeks),
    weeksIndoors: orNull(values.weeksIndoors) ?? 0,
    fallSuitable: values.fallSuitable,
  };
}

/** The server names fields as it knows them; one differs on this form. */
const SERVER_FIELD_NAMES: Record<string, string> = {
  freshGerminationRate: "freshGerminationPercent",
  storageLifeYears: "storageLifeYearsPart",
};

export function CropForm({ initial, submitLabel, onSubmit, onCancel }: CropFormProps) {
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const form = useForm<CropFormValues>({
    initialValues: toFormValues(initial),
    validate: {
      name: (value) => (value.trim() ? null : "Name is required"),
    },
  });

  async function submit(values: CropFormValues) {
    setSaving(true);
    setProblem(null);
    try {
      await onSubmit(toInput(values));
    } catch (error) {
      setProblem(applyServerError(form, error, SERVER_FIELD_NAMES));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={form.onSubmit(submit)} noValidate>
      <Stack>
        <TextInput label="Name" required maxLength={100} {...form.getInputProps("name")} />

        <Fieldset legend="How much to grow">
          <SimpleGrid cols={{ base: 1, xs: 2 }}>
            <NumberInput
              label="Plants per person"
              description="Plants to grow each year for one person. Leave blank for no target."
              min={0}
              {...form.getInputProps("plantsPerPerson")}
            />
            <NumberInput
              label="Seeds sown per plant"
              description="Seeds you sow for each plant that establishes."
              min={0}
              {...form.getInputProps("seedsPerPlant")}
            />
          </SimpleGrid>
        </Fieldset>

        <Fieldset legend="Seed">
          <SimpleGrid cols={{ base: 1, xs: 2 }}>
            <NumberInput label="Seeds per gram" min={0} {...form.getInputProps("seedsPerGram")} />
            <NumberInput
              label="Fresh germination"
              description="Of new, good seed."
              suffix="%"
              min={0}
              max={100}
              {...form.getInputProps("freshGerminationPercent")}
            />
            <NumberInput
              label="Storage life, years"
              description="At room temperature."
              min={0}
              allowDecimal={false}
              {...form.getInputProps("storageLifeYearsPart")}
            />
            <NumberInput
              label="Storage life, months"
              description="Extra months, 0 to 11."
              min={0}
              max={11}
              allowDecimal={false}
              {...form.getInputProps("storageLifeMonthsPart")}
            />
          </SimpleGrid>
        </Fieldset>

        <Fieldset legend="Seed saving">
          <TextInput
            label="Species"
            description="Filled in for new varieties of this crop. Leave blank if the crop spans several species."
            maxLength={100}
            mb="md"
            {...form.getInputProps("defaultSpecies")}
          />
          <SimpleGrid cols={{ base: 1, xs: 2 }}>
            <NumberInput
              label="Isolation distance"
              description="From other varieties of the same species."
              suffix=" ft"
              min={0}
              {...form.getInputProps("isolationDistanceFt")}
            />
            <NumberInput
              label="Minimum plants"
              description="Fewest plants to save seed from."
              min={1}
              allowDecimal={false}
              {...form.getInputProps("minPlantsForSeed")}
            />
          </SimpleGrid>
        </Fieldset>

        <Fieldset legend="Planting calendar">
          <Stack>
            <SimpleGrid cols={{ base: 1, xs: 3 }}>
              <NativeSelect
                label="Sowing method"
                data={[
                  { value: "", label: "Not set" },
                  { value: "direct", label: "Direct sown" },
                  { value: "transplant", label: "Transplanted" },
                ]}
                {...form.getInputProps("sowingMethod")}
              />
              <NumberInput
                label="Spring planting offset"
                description="Weeks from last frost. Negative is before."
                suffix=" weeks"
                {...form.getInputProps("springOffsetWeeks")}
              />
              <NumberInput
                label="Weeks indoors"
                description="Before planting out. 0 if direct sown."
                suffix=" weeks"
                min={0}
                {...form.getInputProps("weeksIndoors")}
              />
            </SimpleGrid>
            <Checkbox
              label="Suitable for a fall planting"
              {...form.getInputProps("fallSuitable", { type: "checkbox" })}
            />
          </Stack>
        </Fieldset>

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
