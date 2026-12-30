import {
  Alert,
  Anchor,
  Badge,
  Button,
  Group,
  Loader,
  Modal,
  Stack,
  Table,
  Text,
  Title,
} from "@mantine/core";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { ApiError, type HistoryEntry } from "../api";
import { type LedgerAction, type LedgerEntry, LedgerForm } from "../components/LedgerForm";
import {
  formatChange,
  formatDate,
  formatGermination,
  formatQuantity,
  REASON_LABELS,
} from "../format";
import { useAddSeed, useContainer, useCorrect, useTransfer, useWithdraw } from "../queries";

const TITLES: Record<LedgerAction, string> = {
  withdraw: "Withdraw from",
  add: "Add to",
  transfer: "Move seed from",
  correct: "Correct the count of",
};

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <Text size="sm" c="dimmed" component="dt">
        {label}
      </Text>
      <Text component="dd" m={0}>
        {children}
      </Text>
    </div>
  );
}

/** What happened, in words: a transfer names the container at the other end. */
function describeEntry(entry: HistoryEntry) {
  if (entry.kind === "germination_test") {
    return `Germination test: ${entry.seedsSprouted} of ${entry.seedsTested} sprouted`;
  }
  if (entry.reason !== "transfer" || !entry.otherContainerId) return REASON_LABELS[entry.reason];
  return (
    <>
      {entry.quantityChange < 0 ? "Moved to " : "Moved from "}
      <Anchor component={Link} to={`/containers/${entry.otherContainerId}`} inherit ff="monospace">
        {entry.otherContainerCode}
      </Anchor>
    </>
  );
}

export function ContainerPage() {
  const { id = "" } = useParams();
  const container = useContainer(id);
  const withdraw = useWithdraw();
  const addSeed = useAddSeed();
  const transfer = useTransfer();
  const correct = useCorrect();
  const [action, setAction] = useState<LedgerAction | null>(null);
  const close = () => setAction(null);

  if (container.isPending) return <Loader aria-label="Loading container" />;
  if (container.isError) {
    const missing = container.error instanceof ApiError && container.error.status === 404;
    return (
      <Stack align="flex-start">
        <Anchor component={Link} to="/" size="sm">
          ← Inventory
        </Anchor>
        <Alert
          color={missing ? "yellow" : "red"}
          title={missing ? "Container not found" : "Couldn't load this container"}
        >
          {missing ? "It may have been removed." : container.error.message}
        </Alert>
      </Stack>
    );
  }

  const { data } = container;
  const { lot } = data;

  async function save({ action: kind, entry }: LedgerEntry) {
    if (kind === "withdraw") await withdraw.mutateAsync({ id, entry });
    else if (kind === "add") await addSeed.mutateAsync({ id, entry });
    else if (kind === "transfer") await transfer.mutateAsync({ id, entry });
    else await correct.mutateAsync({ id, entry });
    close();
  }

  return (
    <Stack>
      <Anchor component={Link} to={`/lots/${lot.id}`} size="sm">
        ← Lot {lot.code}
      </Anchor>
      <div>
        <Title order={2} ff="monospace">
          {data.code}
        </Title>
        <Text>
          <Anchor component={Link} to={`/varieties/${lot.varietyId}`} inherit>
            {lot.varietyName}
          </Anchor>{" "}
          <Text span c="dimmed">
            {lot.cropName}, {lot.harvestYear}
          </Text>
        </Text>
      </div>

      <Group component="dl" gap="xl" m={0} align="flex-start">
        <Fact label="Holds">
          {data.isEmpty ? (
            <Badge color="gray" variant="light">
              Empty
            </Badge>
          ) : (
            <Text span fw={600} size="lg">
              {formatQuantity(data.quantity, lot.unit, data.seedCount)}
            </Text>
          )}
        </Fact>
        <Fact label="Germination today">
          {formatGermination(data.germinationRate, lot.germinationBasis)}
        </Fact>
        <Fact label="Stored in">
          {data.siteName}: {data.locationName}
        </Fact>
        <Fact label="Sealed">{formatDate(data.sealDate)}</Fact>
        <Fact label="Desiccant">{formatDate(data.desiccantDate)}</Fact>
      </Group>

      <Group gap="xs">
        <Button onClick={() => setAction("withdraw")} disabled={data.isEmpty}>
          Withdraw
        </Button>
        <Button variant="default" onClick={() => setAction("add")}>
          Add
        </Button>
        <Button
          variant="default"
          onClick={() => setAction("transfer")}
          disabled={data.isEmpty || data.siblings.length === 0}
        >
          Move to another container
        </Button>
        <Button variant="default" onClick={() => setAction("correct")}>
          Correct count
        </Button>
      </Group>
      {data.siblings.length === 0 && (
        <Text size="sm" c="dimmed">
          Seed can be moved once this lot has a second container.
        </Text>
      )}

      <Title order={3} mt="md">
        History
      </Title>
      {data.history.length === 0 ? (
        <Text c="dimmed">Nothing has been recorded for this container yet.</Text>
      ) : (
        <Table.ScrollContainer minWidth={560}>
          <Table verticalSpacing="xs" striped>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Date</Table.Th>
                <Table.Th>What</Table.Th>
                <Table.Th ta="right">Change</Table.Th>
                <Table.Th ta="right">Held after</Table.Th>
                <Table.Th>Note</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {data.history.map((entry) => (
                <Table.Tr key={entry.id}>
                  <Table.Td style={{ whiteSpace: "nowrap" }}>
                    {formatDate(entry.occurredOn)}
                  </Table.Td>
                  <Table.Td>{describeEntry(entry)}</Table.Td>
                  <Table.Td ta="right" style={{ whiteSpace: "nowrap" }}>
                    {formatChange(entry.quantityChange, lot.unit)}
                  </Table.Td>
                  <Table.Td ta="right" style={{ whiteSpace: "nowrap" }}>
                    {formatQuantity(entry.balance, lot.unit, null)}
                  </Table.Td>
                  <Table.Td>{entry.note}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
      <Text size="sm" c="dimmed">
        Entries are never changed or removed. To fix a mistake, correct the count. A germination
        test is changed or removed from its lot's page.
      </Text>

      <Modal
        opened={action !== null}
        onClose={close}
        title={action ? `${TITLES[action]} ${data.code}` : ""}
        centered
      >
        {action && <LedgerForm action={action} container={data} onSubmit={save} onCancel={close} />}
      </Modal>
    </Stack>
  );
}
