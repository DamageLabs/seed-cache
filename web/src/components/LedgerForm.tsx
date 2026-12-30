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
import type {
  Addition,
  ContainerDetail,
  Correction,
  Transfer,
  Withdrawal,
  WithdrawalReason,
} from "../api";
import { formatAmount, REASON_LABELS, todayLocal } from "../format";
import { applyServerError } from "./formErrors";

export type LedgerAction = "withdraw" | "add" | "transfer" | "correct";

/** What each action sends. */
export type LedgerEntry =
  | { action: "withdraw"; entry: Withdrawal }
  | { action: "add"; entry: Addition }
  | { action: "transfer"; entry: Transfer }
  | { action: "correct"; entry: Correction };

const WORDING: Record<LedgerAction, { amount: string; submit: string }> = {
  withdraw: { amount: "Amount to take out", submit: "Withdraw" },
  add: { amount: "Amount to add", submit: "Add" },
  transfer: { amount: "Amount to move", submit: "Move" },
  correct: { amount: "Counted amount", submit: "Correct" },
};

const WITHDRAWAL_REASONS: WithdrawalReason[] = ["sown", "given_away", "discarded"];

interface Values {
  amount: number | "";
  reason: WithdrawalReason;
  toContainerId: string;
  occurredOn: string;
  note: string;
}

interface LedgerFormProps {
  action: LedgerAction;
  container: ContainerDetail;
  onSubmit: (entry: LedgerEntry) => Promise<unknown>;
  onCancel: () => void;
}

/** One form for the four things that change what a container holds. */
export function LedgerForm({ action, container, onSubmit, onCancel }: LedgerFormProps) {
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { unit } = container.lot;
  const held = formatAmount(container.quantity, unit);
  const takesOut = action === "withdraw" || action === "transfer";

  const form = useForm<Values>({
    initialValues: {
      amount: "",
      reason: "sown",
      // With only one other container there is nothing to choose.
      toContainerId: container.siblings.length === 1 ? (container.siblings[0]?.id ?? "") : "",
      occurredOn: todayLocal(),
      note: "",
    },
    validate: {
      amount: (value) => {
        if (value === "") return "Enter an amount";
        if (unit === "seeds" && !Number.isInteger(value)) return "Seeds must be a whole number";
        if (action === "correct") {
          if (value < 0) return "Counted amount must be 0 or more";
          if (value === container.quantity) return "That is what the record already shows";
          return null;
        }
        if (value <= 0) return "Amount must be more than 0";
        if (takesOut && value > container.quantity) {
          return container.isEmpty
            ? "This container is empty"
            : `This container holds only ${held}`;
        }
        return null;
      },
      toContainerId: (value) =>
        action === "transfer" && !value ? "Choose a container to move seed to" : null,
      occurredOn: (value) => {
        if (!value) return "Date is required";
        return value > todayLocal() ? "Date cannot be in the future" : null;
      },
    },
  });

  async function submit(values: Values) {
    const amount = values.amount as number;
    const details = { occurredOn: values.occurredOn, note: values.note.trim() || null };
    const entries: Record<LedgerAction, LedgerEntry> = {
      withdraw: {
        action: "withdraw",
        entry: { quantity: amount, reason: values.reason, ...details },
      },
      add: { action: "add", entry: { quantity: amount, ...details } },
      transfer: {
        action: "transfer",
        entry: { quantity: amount, toContainerId: values.toContainerId, ...details },
      },
      correct: { action: "correct", entry: { countedQuantity: amount, ...details } },
    };
    setSaving(true);
    setProblem(null);
    try {
      await onSubmit(entries[action]);
    } catch (error) {
      setProblem(applyServerError(form, error, { quantity: "amount", countedQuantity: "amount" }));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={form.onSubmit(submit)} noValidate>
      <Stack>
        <Text size="sm" c="dimmed">
          {action === "correct"
            ? `The record shows ${held}. Enter what is really there, and the difference is recorded as a correction.`
            : `This container holds ${held}.`}
        </Text>
        <NumberInput
          label={WORDING[action].amount}
          required
          data-autofocus
          suffix={unit === "grams" ? " g" : " seeds"}
          min={0}
          allowDecimal={unit === "grams"}
          inputMode={unit === "grams" ? "decimal" : "numeric"}
          {...form.getInputProps("amount")}
        />
        {action === "withdraw" && (
          <NativeSelect
            label="Reason"
            data={WITHDRAWAL_REASONS.map((value) => ({ value, label: REASON_LABELS[value] }))}
            {...form.getInputProps("reason")}
          />
        )}
        {action === "transfer" && (
          <NativeSelect
            label="Move to"
            required
            data={[
              { value: "", label: "Choose a container" },
              ...container.siblings.map((sibling) => ({
                value: sibling.id,
                label: `${sibling.code} · ${sibling.siteName}: ${sibling.locationName} (${formatAmount(sibling.quantity, unit)})`,
              })),
            ]}
            {...form.getInputProps("toContainerId")}
          />
        )}
        <TextInput type="date" label="Date" required {...form.getInputProps("occurredOn")} />
        <TextInput
          label="Note"
          description="Optional."
          maxLength={100}
          {...form.getInputProps("note")}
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
            {WORDING[action].submit}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
