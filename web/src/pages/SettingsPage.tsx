import {
  Alert,
  Button,
  Fieldset,
  Group,
  Loader,
  NumberInput,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import { useForm } from "@mantine/form";
import { useState } from "react";
import type { Settings } from "../api";
import { applyServerError } from "../components/formErrors";
import { useSettings, useUpdateSettings } from "../queries";

export function SettingsPage() {
  const settings = useSettings();

  if (settings.isPending) return <Loader aria-label="Loading settings" />;
  if (settings.isError) {
    return (
      <Alert color="red" title="Couldn't load settings">
        {settings.error.message}
      </Alert>
    );
  }
  return <SettingsForm settings={settings.data} />;
}

/** Thresholds are stored as fractions and shown as percentages. */
const toPercent = (rate: number) => Math.round(rate * 1000) / 10;
const toRate = (percent: number) => Math.round(percent * 10) / 1000;

const required = (value: number | string) => (typeof value === "number" ? null : "Enter a number");

function SettingsForm({ settings }: { settings: Settings }) {
  const update = useUpdateSettings();
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const form = useForm<Settings>({
    initialValues: {
      ...settings,
      plantFirstBelowRate: toPercent(settings.plantFirstBelowRate),
      replaceBelowRate: toPercent(settings.replaceBelowRate),
    },
    validate: {
      peopleCount: required,
      plantFirstBelowRate: required,
      replaceBelowRate: required,
      retestAfterMonths: required,
      storageMultiplierRoom: required,
      storageMultiplierFridge: required,
      storageMultiplierFreezer: required,
    },
    onValuesChange: () => setSaved(false),
  });

  async function submit(values: Settings) {
    setProblem(null);
    setSaved(false);
    try {
      await update.mutateAsync({
        ...values,
        plantFirstBelowRate: toRate(values.plantFirstBelowRate),
        replaceBelowRate: toRate(values.replaceBelowRate),
      });
      setSaved(true);
    } catch (error) {
      setProblem(applyServerError(form, error));
    }
  }

  return (
    <form onSubmit={form.onSubmit(submit)} noValidate>
      <Stack maw={560}>
        <Title order={2}>Settings</Title>
        <Text c="dimmed">These apply to both houses.</Text>

        <Fieldset legend="Household">
          <NumberInput
            label="Number of people"
            description="How many people the seed supply has to feed, across both houses."
            min={1}
            allowDecimal={false}
            {...form.getInputProps("peopleCount")}
          />
        </Fieldset>

        <Fieldset legend="Rotation">
          <Stack>
            <NumberInput
              label="Plant first below"
              description="A lot goes on the plant-first list when its estimated germination falls below this."
              suffix="%"
              min={0}
              max={100}
              {...form.getInputProps("plantFirstBelowRate")}
            />
            <NumberInput
              label="Replace below"
              description="A lot goes on the replace list when its germination falls below this."
              suffix="%"
              min={0}
              max={100}
              {...form.getInputProps("replaceBelowRate")}
            />
            <NumberInput
              label="Months between tests"
              description="A lot goes on the test list when its last germination test is older than this."
              min={1}
              allowDecimal={false}
              {...form.getInputProps("retestAfterMonths")}
            />
          </Stack>
        </Fieldset>

        <Fieldset legend="Storage life">
          <Stack>
            <Text size="sm" c="dimmed">
              How many times longer seed lasts in each kind of storage, compared with room
              temperature.
            </Text>
            <NumberInput
              label="Room temperature"
              min={0.1}
              step={0.5}
              {...form.getInputProps("storageMultiplierRoom")}
            />
            <NumberInput
              label="Fridge"
              min={0.1}
              step={0.5}
              {...form.getInputProps("storageMultiplierFridge")}
            />
            <NumberInput
              label="Freezer"
              min={0.1}
              step={0.5}
              {...form.getInputProps("storageMultiplierFreezer")}
            />
          </Stack>
        </Fieldset>

        {problem && (
          <Alert color="red" title="Couldn't save">
            {problem}
          </Alert>
        )}
        {saved && (
          <Alert color="green" role="status">
            Settings saved.
          </Alert>
        )}
        <Group>
          <Button type="submit" loading={update.isPending}>
            Save settings
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
