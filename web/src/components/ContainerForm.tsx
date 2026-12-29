import { Alert, Button, Group, Stack } from "@mantine/core";
import { useForm } from "@mantine/form";
import { useState } from "react";
import type { Container, Location, NewContainer, Site, Unit } from "../api";
import {
  ContainerFields,
  type ContainerFieldValues,
  emptyContainerFields,
  locationChoices,
  quantityProblem,
} from "./ContainerFields";
import { applyServerError } from "./formErrors";

interface ContainerFormProps {
  locations: Location[];
  sites: Site[];
  unit: Unit;
  /** The container being edited. Leave out to add one. */
  initial?: Container;
  submitLabel: string;
  onSubmit: (values: NewContainer) => Promise<unknown>;
  onCancel: () => void;
}

export function ContainerForm({
  locations,
  sites,
  unit,
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: ContainerFormProps) {
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const form = useForm<ContainerFieldValues>({
    initialValues: initial
      ? {
          locationId: initial.locationId,
          quantity: "",
          sealDate: initial.sealDate ?? "",
          desiccantDate: initial.desiccantDate ?? "",
        }
      : emptyContainerFields(),
    validate: {
      locationId: (value) => (value ? null : "Location is required"),
      quantity: (value) => quantityProblem(value, unit),
    },
  });

  async function submit(values: ContainerFieldValues) {
    setSaving(true);
    setProblem(null);
    try {
      await onSubmit({
        locationId: values.locationId,
        quantity: values.quantity === "" ? null : values.quantity,
        sealDate: values.sealDate || null,
        desiccantDate: values.desiccantDate || null,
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
        <ContainerFields
          locations={locationChoices(locations, sites)}
          unit={unit}
          withQuantity={!initial}
          inputProps={(field) => form.getInputProps(field)}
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
