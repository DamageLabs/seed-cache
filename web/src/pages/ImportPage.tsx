import {
  Alert,
  Anchor,
  Badge,
  Button,
  Code,
  FileInput,
  Group,
  List,
  Loader,
  Stack,
  Table,
  Text,
  Title,
} from "@mantine/core";
import { useState } from "react";
import { Link } from "react-router";
import type { ImportLot, ImportSummary } from "../api";
import { formatAmount, formatDate, formatPercent, SOURCE_LABELS } from "../format";
import { usePreviewImport, useRunImport } from "../queries";

const countOf = (count: number, one: string, many: string) =>
  count === 1 ? `1 ${one}` : `${count} ${many}`;

/** "3 lots, 4 containers, 2 new varieties and 1 germination test". */
function describe(summary: ImportSummary): string {
  const parts = [
    countOf(summary.lots, "lot", "lots"),
    countOf(summary.containers, "container", "containers"),
  ];
  if (summary.newVarieties > 0) {
    parts.push(countOf(summary.newVarieties, "new variety", "new varieties"));
  }
  if (summary.tests > 0)
    parts.push(countOf(summary.tests, "germination test", "germination tests"));
  const last = parts.pop();
  return `${parts.join(", ")} and ${last}`;
}

function source(lot: ImportLot): string {
  const parts = [lot.sourceType ? SOURCE_LABELS[lot.sourceType] : null, lot.sourceName];
  return parts.filter(Boolean).join(": ") || "—";
}

function PlannedLots({ lots }: { lots: ImportLot[] }) {
  return (
    <Table.ScrollContainer minWidth={760}>
      <Table verticalSpacing="xs" striped aria-label="Lots this file will create">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Variety</Table.Th>
            <Table.Th>Harvested</Table.Th>
            <Table.Th>Source</Table.Th>
            <Table.Th>Containers</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {lots.map((lot) => (
            <Table.Tr key={lot.containers[0]?.row}>
              <Table.Th scope="row" fw={500}>
                <Group gap="xs">
                  {lot.varietyName}
                  {lot.isNewVariety && (
                    <Badge size="sm" variant="light" color="green" tt="none">
                      New variety
                    </Badge>
                  )}
                </Group>
                <Text size="sm" c="dimmed" fw={400}>
                  {lot.cropName}
                </Text>
              </Table.Th>
              <Table.Td>{lot.harvestYear}</Table.Td>
              <Table.Td>{source(lot)}</Table.Td>
              <Table.Td>
                <List size="sm" listStyleType="none">
                  {lot.containers.map((container) => (
                    <List.Item key={container.row}>
                      {formatAmount(container.quantity, lot.unit)} at {container.siteName}:{" "}
                      {container.locationName}
                      {container.test && (
                        <Text span c="dimmed" inherit>
                          {" "}
                          (tested {formatDate(container.test.testedOn)}:{" "}
                          {container.test.seedsSprouted} of {container.test.seedsTested},{" "}
                          {formatPercent(container.test.seedsSprouted / container.test.seedsTested)}
                          )
                        </Text>
                      )}
                    </List.Item>
                  ))}
                </List>
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  );
}

export function ImportPage() {
  const preview = usePreviewImport();
  const run = useRunImport();
  const [file, setFile] = useState<File | null>(null);
  const [csv, setCsv] = useState<string | null>(null);
  const [readError, setReadError] = useState<string | null>(null);

  async function choose(chosen: File | null) {
    setFile(chosen);
    setCsv(null);
    setReadError(null);
    preview.reset();
    run.reset();
    if (!chosen) return;
    try {
      const text = await chosen.text();
      setCsv(text);
      preview.mutate(text);
    } catch {
      setReadError("That file could not be read. Choose it again.");
    }
  }

  const plan = preview.data;
  const badRows = plan ? new Set(plan.errors.map((error) => error.row)).size : 0;

  return (
    <Stack>
      <Title order={2}>Import</Title>
      <Text c="dimmed">
        Load a seed collection from one CSV file, with one row for each container. Rows that share a
        variety, harvest year and source become one lot. Nothing is saved until every row is right.
      </Text>

      <Stack gap="xs">
        <Title order={3}>1. Fill in the template</Title>
        <Text>
          <Anchor href="/api/import/template" download>
            Download the template
          </Anchor>{" "}
          and add a row for each jar, packet or tin.
        </Text>
        <List size="sm" spacing={4}>
          <List.Item>
            <Code>crop</Code> must already be on the{" "}
            <Anchor component={Link} to="/crops" inherit>
              Crops page
            </Anchor>
            . <Code>variety</Code> is created if it is new, with <Code>species</Code> and{" "}
            <Code>type</Code> (open-pollinated or hybrid).
          </List.Item>
          <List.Item>
            <Code>source</Code> is bought, traded or saved, and <Code>source_name</Code> is who or
            where from. Both can be blank.
          </List.Item>
          <List.Item>
            <Code>unit</Code> is grams or seeds, and <Code>quantity</Code> is what the container
            held before any test in the same row.
          </List.Item>
          <List.Item>
            <Code>location</Code> must already be on the{" "}
            <Anchor component={Link} to="/sites" inherit>
              Sites and locations page
            </Anchor>
            . Fill in <Code>site</Code> when both sites have a location of that name.
          </List.Item>
          <List.Item>
            For a germination test, fill in <Code>seeds_tested</Code> and{" "}
            <Code>seeds_sprouted</Code>, and <Code>test_date</Code> as 2026-04-15. The seeds tested
            are taken out of the container.
          </List.Item>
        </List>
      </Stack>

      <Stack gap="xs">
        <Title order={3}>2. Check the file</Title>
        <FileInput
          label="CSV file"
          placeholder="Choose a file"
          accept=".csv,text/csv"
          value={file}
          onChange={choose}
          clearable
          maw={420}
        />
        {readError && <Alert color="red">{readError}</Alert>}
        {preview.isPending && <Loader aria-label="Checking the file" size="sm" />}
        {preview.isError && (
          <Alert color="red" title="Couldn't check the file">
            {preview.error.message}
          </Alert>
        )}

        {plan && plan.errors.length > 0 && (
          <>
            <Alert
              color="red"
              title={
                plan.errors.every((error) => error.row === null)
                  ? "This file can't be imported"
                  : `${countOf(badRows, "row has", "rows have")} a problem`
              }
            >
              Nothing has been saved. Fix the file and choose it again.
            </Alert>
            <Table verticalSpacing="xs" striped aria-label="Problems in the file">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Row</Table.Th>
                  <Table.Th>Column</Table.Th>
                  <Table.Th>Problem</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {plan.errors.map((error) => (
                  <Table.Tr key={`${error.row}-${error.column}-${error.message}`}>
                    <Table.Td>{error.row ?? "—"}</Table.Td>
                    <Table.Td>{error.column ? <Code>{error.column}</Code> : "—"}</Table.Td>
                    <Table.Td>{error.message}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </>
        )}
      </Stack>

      {plan && plan.errors.length === 0 && csv !== null && (
        <Stack gap="xs">
          <Title order={3}>3. Import</Title>
          {run.isSuccess ? (
            <Alert color="green" title="Import finished">
              Added {describe(run.data)}.{" "}
              <Anchor component={Link} to="/" inherit>
                See the inventory
              </Anchor>
            </Alert>
          ) : (
            <>
              <Text>
                {countOf(plan.rowCount, "row is", "rows are")} ready. This will add{" "}
                {describe(plan.summary)}. Importing the same file twice adds everything twice.
              </Text>
              <PlannedLots lots={plan.lots} />
              {run.isError && (
                <Alert color="red" title="Nothing was imported">
                  {run.error.message}
                </Alert>
              )}
              <Group>
                <Button onClick={() => run.mutate(csv)} loading={run.isPending}>
                  Import {countOf(plan.summary.lots, "lot", "lots")}
                </Button>
              </Group>
            </>
          )}
        </Stack>
      )}
    </Stack>
  );
}
