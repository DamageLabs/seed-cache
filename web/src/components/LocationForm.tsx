import { Alert, Button, Group, NativeSelect, Stack, TextInput } from "@mantine/core";
import { useForm } from "@mantine/form";
import { useState } from "react";
import type { LocationChanges, StorageType } from "../api";
import { STORAGE_LABELS } from "../format";
import { applyServerError } from "./formErrors";

interface LocationFormProps {
  initial?: Partial<LocationChanges>;
  submitLabel: string;
  onSubmit: (values: LocationChanges) => Promise<unknown>;
  onCancel: () => void;
}

const STORAGE_OPTIONS = (Object.keys(STORAGE_LABELS) as StorageType[]).map((value) => ({
  value,
  label: STORAGE_LABELS[value],
}));

export function LocationForm({ initial, submitLabel, onSubmit, onCancel }: LocationFormProps) {
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const form = useForm<LocationChanges>({
    initialValues: {
      name: initial?.name ?? "",
      storageType: initial?.storageType ?? "room",
    },
    validate: {
      name: (value) => (value.trim() ? null : "Name is required"),
    },
  });

  async function submit(values: LocationChanges) {
    setSaving(true);
    setProblem(null);
    try {
      await onSubmit({ ...values, name: values.name.trim() });
    } catch (error) {
      setProblem(applyServerError(form, error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={form.onSubmit(submit)} noValidate>
      <Stack>
        <TextInput
          label="Name"
          description="Where the seed is kept, such as Pantry shelf or Chest freezer."
          required
          maxLength={100}
          {...form.getInputProps("name")}
        />
        <NativeSelect
          label="Storage"
          description="Colder storage keeps seed alive longer, so this changes germination estimates."
          data={STORAGE_OPTIONS}
          {...form.getInputProps("storageType")}
        />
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
