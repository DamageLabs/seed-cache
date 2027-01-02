import { Alert, Anchor, Button, Loader, Stack, Table, Text, Title } from "@mantine/core";
import { useExportList } from "../queries";

/** Names for the tables, in the words the rest of the app uses. */
const TABLE_LABELS: Record<string, string> = {
  site: "Sites",
  location: "Locations",
  bed: "Beds",
  setting: "Settings",
  crop: "Crops",
  variety: "Varieties",
  lot: "Lots",
  lot_parent: "Lot parents",
  container: "Containers",
  ledger_transaction: "Ledger",
  germination_test: "Germination tests",
  planting: "Plantings",
};

export function ExportPage() {
  const list = useExportList();

  return (
    <Stack>
      <Title order={2}>Export</Title>
      <Text c="dimmed">
        Your records are yours to take anywhere. Download everything as one file to keep as a copy
        or to set up another install, or one table at a time to open in a spreadsheet.
      </Text>

      <Stack gap="xs" align="flex-start">
        <Title order={3}>Everything</Title>
        <Text>
          One JSON file with every record, including ones that have been removed. A new install can
          be restored from it on its welcome screen.
        </Text>
        <Button component="a" href="/api/export/json" download>
          Download everything
        </Button>
      </Stack>

      <Stack gap="xs">
        <Title order={3}>One table</Title>
        <Text>
          Each table as a CSV file. Removed records are left out, and records refer to each other by
          id.
        </Text>
        {list.isPending && <Loader aria-label="Loading the tables" size="sm" />}
        {list.isError && (
          <Alert color="red" title="Couldn't load the tables">
            {list.error.message}
          </Alert>
        )}
        {list.data && (
          <Table verticalSpacing="xs" striped aria-label="Tables to export" maw={480}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Table</Table.Th>
                <Table.Th ta="right">Records</Table.Th>
                <Table.Th>Download</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {list.data.tables.map((entry) => {
                const label = TABLE_LABELS[entry.table] ?? entry.table;
                return (
                  <Table.Tr key={entry.table}>
                    <Table.Th scope="row" fw={500}>
                      {label}
                    </Table.Th>
                    <Table.Td ta="right">{entry.rows.toLocaleString("en-US")}</Table.Td>
                    <Table.Td>
                      <Anchor
                        href={`/api/export/csv/${entry.table}`}
                        download
                        aria-label={`Download ${label} as CSV`}
                      >
                        CSV
                      </Anchor>
                    </Table.Td>
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        )}
      </Stack>
    </Stack>
  );
}
