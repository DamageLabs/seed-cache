import { Alert, Button, Group, Modal, Stack, Text } from "@mantine/core";
import { useState } from "react";

interface ConfirmRemoveProps {
  /** What is being removed, such as "Pantry". Null keeps the dialog closed. */
  name: string | null;
  detail?: string;
  onConfirm: () => Promise<unknown>;
  onClose: () => void;
}

export function ConfirmRemove({ name, detail, onConfirm, onClose }: ConfirmRemoveProps) {
  const [removing, setRemoving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  function close() {
    setProblem(null);
    onClose();
  }

  async function confirm() {
    setRemoving(true);
    setProblem(null);
    try {
      await onConfirm();
      close();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Something went wrong. Try again.");
    } finally {
      setRemoving(false);
    }
  }

  return (
    <Modal opened={name !== null} onClose={close} title={`Remove ${name ?? ""}?`} centered>
      <Stack>
        {detail && <Text>{detail}</Text>}
        {problem && (
          <Alert color="red" title="Couldn't remove">
            {problem}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={close} disabled={removing}>
            Cancel
          </Button>
          <Button color="red" onClick={confirm} loading={removing}>
            Remove
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
