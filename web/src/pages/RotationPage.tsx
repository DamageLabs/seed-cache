import { Alert, Anchor, Badge, Group, Loader, Stack, Table, Text, Title } from "@mantine/core";
import type { ReactNode } from "react";
import { Link } from "react-router";
import type { PlantFirstReason, RotationEntry, TestReason } from "../api";
import { formatDate, formatGermination, formatPercent, formatQuantity } from "../format";
import { useRotation } from "../queries";

const PLANT_FIRST_LABELS: Record<PlantFirstReason, string> = {
  oldest: "Oldest lot",
  low_germination: "Low germination",
};

const TEST_LABELS: Record<TestReason, string> = {
  never_tested: "Never tested",
  test_out_of_date: "Test out of date",
};

function months(count: number): string {
  return count === 1 ? "1 month" : `${count} months`;
}

/** One rotation list: its heading, its rule in a sentence, and its lots. */
function RotationList<Entry extends RotationEntry>({
  title,
  rule,
  empty,
  entries,
  lastColumn,
  lastCell,
}: {
  title: string;
  rule: string;
  empty: string;
  entries: Entry[];
  lastColumn: string;
  lastCell: (entry: Entry) => ReactNode;
}) {
  return (
    <Stack gap="xs">
      <Group gap="sm" mt="md">
        <Title order={3}>{title}</Title>
        <Badge variant="light" color={entries.length > 0 ? "blue" : "gray"} tt="none">
          {entries.length === 1 ? "1 lot" : `${entries.length} lots`}
        </Badge>
      </Group>
      <Text c="dimmed">{rule}</Text>
      {entries.length === 0 ? (
        <Text>{empty}</Text>
      ) : (
        <Table.ScrollContainer minWidth={760}>
          <Table verticalSpacing="xs" striped aria-label={title}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Lot</Table.Th>
                <Table.Th>Variety</Table.Th>
                <Table.Th>Harvested</Table.Th>
                <Table.Th>On hand</Table.Th>
                <Table.Th>Germination today</Table.Th>
                <Table.Th>Kept at</Table.Th>
                <Table.Th>{lastColumn}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {entries.map((entry) => (
                <Table.Tr key={entry.lotId}>
                  <Table.Th scope="row" fw={500} ff="monospace" style={{ whiteSpace: "nowrap" }}>
                    <Anchor component={Link} to={`/lots/${entry.lotId}`} inherit>
                      {entry.code}
                    </Anchor>
                  </Table.Th>
                  <Table.Td>
                    {entry.varietyName}
                    <Text size="sm" c="dimmed">
                      {entry.cropName}
                    </Text>
                  </Table.Td>
                  <Table.Td>{entry.harvestYear}</Table.Td>
                  <Table.Td>{formatQuantity(entry.quantity, entry.unit, entry.seedCount)}</Table.Td>
                  <Table.Td>
                    {formatGermination(entry.germinationRate, entry.germinationBasis)}
                  </Table.Td>
                  <Table.Td>{entry.sites.join(", ")}</Table.Td>
                  <Table.Td>{lastCell(entry)}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
    </Stack>
  );
}

export function RotationPage() {
  const rotation = useRotation();

  if (rotation.isPending) return <Loader aria-label="Loading rotation lists" />;
  if (rotation.isError) {
    return (
      <Alert color="red" title="Couldn't load the rotation lists">
        {rotation.error.message}
      </Alert>
    );
  }

  const { asOf, thresholds, plantFirst, test, replace } = rotation.data;
  const plantBelow = formatPercent(thresholds.plantFirstBelowRate);
  const replaceBelow = formatPercent(thresholds.replaceBelowRate);

  return (
    <Stack>
      <Title order={2}>Rotation</Title>
      <Text c="dimmed">
        Lots with seed that need attention, at the germination estimated for {formatDate(asOf)}. A
        lot can be on more than one list.{" "}
        <Anchor component={Link} to="/settings" inherit>
          Change the thresholds
        </Anchor>
      </Text>

      <RotationList
        title="Plant first"
        rule={`The oldest lot of a variety that also has a newer one, and any lot below ${plantBelow}.`}
        empty="Nothing needs planting ahead of the rest."
        entries={plantFirst}
        lastColumn="Why"
        lastCell={(entry) => entry.reasons.map((reason) => PLANT_FIRST_LABELS[reason]).join(", ")}
      />

      <RotationList
        title="Test"
        rule={`Lots over a year old with no germination test in the last ${months(thresholds.retestAfterMonths)}.`}
        empty="No lot is due a germination test."
        entries={test}
        lastColumn="Last tested"
        lastCell={(entry) =>
          entry.reason === "never_tested"
            ? TEST_LABELS.never_tested
            : formatDate(entry.lastTestedOn)
        }
      />

      <RotationList
        title="Replace"
        rule={`Lots whose germination today, or whose latest test, is below ${replaceBelow}.`}
        empty="No lot needs replacing."
        entries={replace}
        lastColumn="Latest test"
        lastCell={(entry) =>
          entry.lastTestRate === null || entry.lastTestedOn === null
            ? "Never tested"
            : `${formatPercent(entry.lastTestRate)} on ${formatDate(entry.lastTestedOn)}`
        }
      />
    </Stack>
  );
}
