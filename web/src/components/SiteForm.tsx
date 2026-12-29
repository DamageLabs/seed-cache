import { Alert, Button, Group, Stack, TextInput } from "@mantine/core";
import { useForm } from "@mantine/form";
import { useState } from "react";
import type { SiteInput } from "../api";
import { applyServerError } from "./formErrors";
import { MonthDayInput } from "./MonthDayInput";

interface SiteFormProps {
  initial?: Partial<SiteInput>;
  /** A site's code cannot change once it exists, so editing locks it. */
  codeLocked?: boolean;
  submitLabel: string;
  onSubmit: (values: SiteInput) => Promise<unknown>;
  onCancel?: () => void;
}

export function SiteForm({ initial, codeLocked, submitLabel, onSubmit, onCancel }: SiteFormProps) {
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const form = useForm<SiteInput>({
    initialValues: {
      name: initial?.name ?? "",
      code: initial?.code ?? "",
      lastSpringFrost: initial?.lastSpringFrost ?? null,
      firstFallFrost: initial?.firstFallFrost ?? null,
    },
    validate: {
      name: (value) => (value.trim() ? null : "Name is required"),
      code: (value) => (/^[A-Za-z]$/.test(value.trim()) ? null : "Code must be a single letter"),
    },
  });

  async function submit(values: SiteInput) {
    setSaving(true);
    setProblem(null);
    try {
      await onSubmit({
        ...values,
        name: values.name.trim(),
        code: values.code.trim().toUpperCase(),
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
        <TextInput
          label="Name"
          description="What you call this house, such as Home or Cabin."
          required
          maxLength={100}
          {...form.getInputProps("name")}
        />
        <TextInput
          label="Code"
          description={
            codeLocked
              ? "The code is part of this site's lot codes, so it cannot be changed."
              : "One letter that starts every lot code created here, such as A in A24-007. It cannot be changed later."
          }
          required
          maxLength={1}
          disabled={codeLocked}
          w={{ base: "100%", xs: 280 }}
          {...form.getInputProps("code")}
          onChange={(event) => form.setFieldValue("code", event.currentTarget.value.toUpperCase())}
        />
        <MonthDayInput
          label="Average last spring frost"
          description="Used to work out spring planting dates. You can add it later."
          value={form.values.lastSpringFrost}
          onChange={(value) => form.setFieldValue("lastSpringFrost", value)}
          error={form.errors.lastSpringFrost}
        />
        <MonthDayInput
          label="Average first fall frost"
          description="Used to work out fall planting dates. You can add it later."
          value={form.values.firstFallFrost}
          onChange={(value) => form.setFieldValue("firstFallFrost", value)}
          error={form.errors.firstFallFrost}
        />
        {problem && (
          <Alert color="red" title="Couldn't save">
            {problem}
          </Alert>
        )}
        <Group justify="flex-end">
          {onCancel && (
            <Button variant="default" onClick={onCancel} disabled={saving}>
              Cancel
            </Button>
          )}
          <Button type="submit" loading={saving}>
            {submitLabel}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
