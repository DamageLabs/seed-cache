import {
  Alert,
  Button,
  Group,
  NativeSelect,
  NumberInput,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { useForm } from "@mantine/form";
import { useState } from "react";
import type { GerminationTest, Lot, NewGerminationTest } from "../api";
import { formatAmount, formatPercent, formatQuantity, todayLocal } from "../format";
import { applyServerError } from "./formErrors";

interface Values {
  containerId: string;
  testedOn: string;
  seedsTested: number | "";
  seedsSprouted: number | "";
}

interface GerminationTestFormProps {
  lot: Lot;
  /** The test being edited. Its container cannot be changed. */
  initial?: GerminationTest;
  submitLabel: string;
  onSubmit: (test: NewGerminationTest) => Promise<unknown>;
  onCancel: () => void;
}

const seeds = (count: number) => `${count} ${count === 1 ? "seed" : "seeds"}`;

/** Record or change a germination test. Its seeds come out of one container. */
export function GerminationTestForm({
  lot,
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: GerminationTestFormProps) {
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // A new test can only take seed from a container that has some.
  const choices = lot.containers.filter((container) => !container.isEmpty);

  const form = useForm<Values>({
    initialValues: {
      // With only one container holding seed there is nothing to choose.
      containerId: initial?.containerId ?? (choices.length === 1 ? (choices[0]?.id ?? "") : ""),
      testedOn: initial?.testedOn ?? todayLocal(),
      seedsTested: initial?.seedsTested ?? "",
      seedsSprouted: initial?.seedsSprouted ?? "",
    },
    validate: {
      containerId: (value) => (value ? null : "Choose the container the seeds came from"),
      testedOn: (value) => {
        if (!value) return "Date is required";
        return value > todayLocal() ? "Date cannot be in the future" : null;
      },
      seedsTested: (value, values) => {
        if (value === "") return "Enter how many seeds were tested";
        if (!Number.isInteger(value) || value < 1) return "Seeds tested must be 1 or more";
        // What the container holds, plus what this test already took from it.
        const container = lot.containers.find((held) => held.id === values.containerId);
        if (!container || container.seedCount === null) return null;
        const available = container.seedCount + (initial?.seedsTested ?? 0);
        if (value <= available) return null;
        return `This container holds only ${lot.unit === "grams" ? "about " : ""}${seeds(available)}`;
      },
      seedsSprouted: (value, values) => {
        if (value === "") return "Enter how many seeds sprouted";
        if (!Number.isInteger(value) || value < 0) return "Seeds sprouted must be 0 or more";
        return values.seedsTested !== "" && value > values.seedsTested
          ? "Seeds sprouted cannot be more than seeds tested"
          : null;
      },
    },
  });

  const { seedsTested, seedsSprouted } = form.getValues();
  const tested = typeof seedsTested === "number" && seedsTested > 0 ? seedsTested : null;
  const sprouted = typeof seedsSprouted === "number" ? seedsSprouted : null;
  // On a gram lot the seeds are deducted as a weight, so say what that comes to.
  const weight =
    lot.unit === "grams" && tested !== null && lot.seedsPerGramUsed !== null
      ? formatAmount(tested / lot.seedsPerGramUsed, "grams")
      : null;

  async function submit(values: Values) {
    setSaving(true);
    setProblem(null);
    try {
      await onSubmit({
        containerId: values.containerId,
        testedOn: values.testedOn,
        seedsTested: values.seedsTested as number,
        seedsSprouted: values.seedsSprouted as number,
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
        {initial ? (
          <Text size="sm" c="dimmed">
            Seeds from{" "}
            <Text span ff="monospace">
              {initial.containerCode}
            </Text>
            . To use another container, remove this test and record it again.
          </Text>
        ) : (
          <NativeSelect
            label="Container the seeds came from"
            required
            data={[
              { value: "", label: "Choose a container" },
              ...choices.map((container) => ({
                value: container.id,
                label: `${container.code} · ${container.siteName}: ${container.locationName} (${formatQuantity(container.quantity, lot.unit, container.seedCount)})`,
              })),
            ]}
            {...form.getInputProps("containerId")}
          />
        )}
        <NumberInput
          label="Seeds tested"
          description={
            lot.unit === "grams" && lot.seedsPerGramUsed === null
              ? "This lot has no seeds per gram, so nothing is deducted for the test."
              : weight
                ? `Deducted from the container: about ${weight}.`
                : "Deducted from the container."
          }
          required
          data-autofocus
          min={1}
          allowDecimal={false}
          inputMode="numeric"
          {...form.getInputProps("seedsTested")}
        />
        <NumberInput
          label="Seeds sprouted"
          description={
            tested !== null && sprouted !== null && sprouted <= tested
              ? `A germination rate of ${formatPercent(sprouted / tested)}.`
              : undefined
          }
          required
          min={0}
          allowDecimal={false}
          inputMode="numeric"
          {...form.getInputProps("seedsSprouted")}
        />
        <TextInput type="date" label="Tested on" required {...form.getInputProps("testedOn")} />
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
