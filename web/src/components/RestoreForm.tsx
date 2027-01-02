import { Alert, Button, FileInput, Group, NativeSelect, Stack, Text } from "@mantine/core";
import { useState } from "react";
import { formatDate } from "../format";
import { useRestore } from "../queries";

interface FileSite {
  id: string;
  name: string;
  code: string;
}

/** What the page needs to know about a chosen file before sending it. */
interface ChosenFile {
  file: unknown;
  sites: FileSite[];
  sourceSiteId: string;
  exportedAt: string | null;
  lots: number;
  containers: number;
}

const NOT_AN_EXPORT =
  "That is not a Seed Cache export file. Choose the JSON file from the Export page.";

const liveRows = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.filter((row) => row && (row.deleted_at ?? null) === null) : [];

/** Read just enough of a file to describe it. The server checks the rest. */
function describeFile(text: string): ChosenFile {
  let file: Record<string, unknown>;
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error(NOT_AN_EXPORT);
  }
  if (file?.format !== "seed-cache-export" || typeof file.tables !== "object" || !file.tables) {
    throw new Error(NOT_AN_EXPORT);
  }
  const tables = file.tables as Record<string, unknown>;
  const sites = liveRows(tables.site).map((row) => ({
    id: String(row.id),
    name: String(row.name),
    code: String(row.code),
  }));
  const source = (file.sourceSite as { id?: unknown } | undefined)?.id;
  const first = sites[0];
  if (!first) throw new Error("That export file has no sites in it.");
  return {
    file,
    sites,
    sourceSiteId: sites.some((site) => site.id === source) ? String(source) : first.id,
    exportedAt: typeof file.exportedAt === "string" ? file.exportedAt.slice(0, 10) : null,
    lots: liveRows(tables.lot).length,
    containers: liveRows(tables.container).length,
  };
}

const countOf = (count: number, one: string, many: string) =>
  `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;

/** Start a new install from an export of another one. */
export function RestoreForm() {
  const restore = useRestore();
  const [picked, setPicked] = useState<File | null>(null);
  const [chosen, setChosen] = useState<ChosenFile | null>(null);
  const [siteId, setSiteId] = useState("");
  const [readError, setReadError] = useState<string | null>(null);

  async function choose(next: File | null) {
    setPicked(next);
    setChosen(null);
    setReadError(null);
    restore.reset();
    if (!next) return;
    try {
      const described = describeFile(await next.text());
      setChosen(described);
      setSiteId(described.sourceSiteId);
    } catch (error) {
      setReadError(error instanceof Error ? error.message : "That file could not be read.");
    }
  }

  return (
    <Stack gap="sm">
      <FileInput
        label="Export file"
        placeholder="Choose a file"
        accept=".json,application/json"
        value={picked}
        onChange={choose}
        clearable
      />
      {readError && <Alert color="red">{readError}</Alert>}
      {chosen && (
        <>
          <Text size="sm">
            Exported{chosen.exportedAt ? ` ${formatDate(chosen.exportedAt)}` : ""}:{" "}
            {countOf(chosen.lots, "lot", "lots")} in{" "}
            {countOf(chosen.containers, "container", "containers")}.
          </Text>
          <NativeSelect
            label="This copy of the app lives at"
            description="Pick the other house only when this is a second install."
            data={chosen.sites.map((site) => ({
              value: site.id,
              label: `${site.name} (${site.code})`,
            }))}
            value={siteId}
            onChange={(event) => setSiteId(event.currentTarget.value)}
          />
          {restore.isError && (
            <Alert color="red" title="Nothing was restored">
              {restore.error.message}
            </Alert>
          )}
          <Group>
            <Button
              onClick={() => restore.mutate({ file: chosen.file, siteId })}
              loading={restore.isPending}
            >
              Restore
            </Button>
          </Group>
        </>
      )}
    </Stack>
  );
}
