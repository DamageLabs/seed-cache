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
import { Link, useNavigate, useParams } from "react-router";
import { ApiError, type Container, type GerminationTest } from "../api";
import { ConfirmRemove } from "../components/ConfirmRemove";
import { ContainerForm } from "../components/ContainerForm";
import { GerminationTestForm } from "../components/GerminationTestForm";
import { LotForm } from "../components/LotForm";
import {
  formatAmount,
  formatDate,
  formatGermination,
  formatPercent,
  formatQuantity,
  SOURCE_LABELS,
} from "../format";
import {
  useAddContainer,
  useAddGerminationTest,
  useLocations,
  useLot,
  useRemoveContainer,
  useRemoveGerminationTest,
  useRemoveLot,
  useSites,
  useUpdateContainer,
  useUpdateGerminationTest,
  useUpdateLot,
  useVarieties,
} from "../queries";

type Dialog =
  | { kind: "edit" }
  | { kind: "remove" }
  | { kind: "addContainer" }
  | { kind: "editContainer"; container: Container }
  | { kind: "removeContainer"; container: Container }
  | { kind: "addTest" }
  | { kind: "editTest"; test: GerminationTest }
  | { kind: "removeTest"; test: GerminationTest }
  | null;

const BLANK = "—";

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

export function LotPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const lot = useLot(id);
  const varieties = useVarieties();
  const locations = useLocations();
  const sites = useSites();
  const updateLot = useUpdateLot();
  const removeLot = useRemoveLot();
  const addContainer = useAddContainer();
  const updateContainer = useUpdateContainer();
  const removeContainer = useRemoveContainer();
  const addTest = useAddGerminationTest();
  const updateTest = useUpdateGerminationTest();
  const removeTest = useRemoveGerminationTest();
  const [dialog, setDialog] = useState<Dialog>(null);
  const close = () => setDialog(null);

  const back = (
    <Anchor component={Link} to="/" size="sm">
      ← Inventory
    </Anchor>
  );

  if (lot.isPending) return <Loader aria-label="Loading lot" />;
  if (lot.isError) {
    const missing = lot.error instanceof ApiError && lot.error.status === 404;
    return (
      <Stack align="flex-start">
        {back}
        <Alert
          color={missing ? "yellow" : "red"}
          title={missing ? "Lot not found" : "Couldn't load this lot"}
        >
          {missing ? "It may have been removed." : lot.error.message}
        </Alert>
      </Stack>
    );
  }

  const { data } = lot;
  const source =
    [data.sourceType && SOURCE_LABELS[data.sourceType], data.sourceName]
      .filter(Boolean)
      .join(": ") || BLANK;
  const hasSeed = data.containers.some((container) => !container.isEmpty);
  // Today's figure is always an estimate; say what it starts from.
  const startsFrom =
    data.germinationBasis === "tested" && data.lastTestRate !== null
      ? `Test of ${formatDate(data.lastTestedOn)} found ${formatPercent(data.lastTestRate)}`
      : data.germinationBasis === "estimated"
        ? "From the crop's figure and the seed's age"
        : null;

  return (
    <Stack>
      {back}
      <Group justify="space-between" align="flex-start">
        <div>
          <Title order={2} ff="monospace">
            {data.code}
          </Title>
          <Text>
            <Anchor component={Link} to={`/varieties/${data.varietyId}`} inherit>
              {data.varietyName}
            </Anchor>{" "}
            <Text span c="dimmed">
              {data.cropName}
            </Text>
          </Text>
        </div>
        <Group gap="xs">
          <Button variant="default" onClick={() => setDialog({ kind: "edit" })}>
            Edit lot
          </Button>
          <Button variant="default" c="red" onClick={() => setDialog({ kind: "remove" })}>
            Remove lot
          </Button>
        </Group>
      </Group>

      <Group component="dl" gap="xl" m={0} align="flex-start">
        <Fact label="Total">
          {data.isEmpty ? "Empty" : formatQuantity(data.quantity, data.unit, data.seedCount)}
        </Fact>
        <Fact label="Germination today">
          {formatGermination(data.germinationRate, data.germinationBasis)}
          {startsFrom && (
            <Text size="sm" c="dimmed">
              {startsFrom}
            </Text>
          )}
        </Fact>
        <Fact label="Harvest year">{data.harvestYear}</Fact>
        <Fact label="Source">{source}</Fact>
        <Fact label="Measured in">{data.unit === "grams" ? "Grams" : "Seeds"}</Fact>
        <Fact label="Seeds per gram">{data.seedsPerGram ?? "Crop's figure"}</Fact>
        {data.plantsSavedFrom !== null && (
          <Fact label="Plants saved from">{data.plantsSavedFrom}</Fact>
        )}
      </Group>

      <Group justify="space-between" mt="md">
        <Title order={3}>Containers</Title>
        <Button variant="default" onClick={() => setDialog({ kind: "addContainer" })}>
          Add container
        </Button>
      </Group>
      {data.containers.length === 0 ? (
        <Text c="dimmed">This lot has no containers yet.</Text>
      ) : (
        <Table.ScrollContainer minWidth={640}>
          <Table verticalSpacing="xs" striped>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Container</Table.Th>
                <Table.Th>Location</Table.Th>
                <Table.Th>Quantity</Table.Th>
                <Table.Th>Germination today</Table.Th>
                <Table.Th>Sealed</Table.Th>
                <Table.Th>Desiccant</Table.Th>
                <Table.Th aria-label="Actions" />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {data.containers.map((container) => (
                <Table.Tr key={container.id}>
                  <Table.Th scope="row" fw={500} ff="monospace">
                    <Anchor component={Link} to={`/containers/${container.id}`} inherit>
                      {container.code}
                    </Anchor>
                  </Table.Th>
                  <Table.Td>
                    {container.locationName}
                    <Text size="sm" c="dimmed">
                      {container.siteName}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    {container.isEmpty ? (
                      <Badge color="gray" variant="light">
                        Empty
                      </Badge>
                    ) : (
                      formatQuantity(container.quantity, data.unit, container.seedCount)
                    )}
                  </Table.Td>
                  <Table.Td>
                    {formatGermination(container.germinationRate, data.germinationBasis)}
                  </Table.Td>
                  <Table.Td>{formatDate(container.sealDate)}</Table.Td>
                  <Table.Td>{formatDate(container.desiccantDate)}</Table.Td>
                  <Table.Td>
                    <Group gap="xs" justify="flex-end" wrap="nowrap">
                      <Button
                        variant="subtle"
                        size="compact-sm"
                        aria-label={`Move or edit ${container.code}`}
                        onClick={() => setDialog({ kind: "editContainer", container })}
                      >
                        Move or edit
                      </Button>
                      <Button
                        variant="subtle"
                        color="red"
                        size="compact-sm"
                        aria-label={`Remove ${container.code}`}
                        onClick={() => setDialog({ kind: "removeContainer", container })}
                      >
                        Remove
                      </Button>
                    </Group>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}

      <Group justify="space-between" mt="md">
        <Title order={3}>Germination tests</Title>
        <Button
          variant="default"
          onClick={() => setDialog({ kind: "addTest" })}
          disabled={!hasSeed}
        >
          Record a test
        </Button>
      </Group>
      {data.germinationTests.length === 0 ? (
        <Text c="dimmed">
          {data.germinationBasis === "estimated"
            ? "This lot has not been tested. Its rate is estimated from the crop's figure and the seed's age."
            : "This lot has not been tested."}
        </Text>
      ) : (
        <Table.ScrollContainer minWidth={640}>
          <Table verticalSpacing="xs" striped>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Tested on</Table.Th>
                <Table.Th>Container</Table.Th>
                <Table.Th ta="right">Sprouted</Table.Th>
                <Table.Th ta="right">Rate</Table.Th>
                <Table.Th ta="right">Seed used</Table.Th>
                <Table.Th aria-label="Actions" />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {data.germinationTests.map((test) => {
                const label = `test of ${formatDate(test.testedOn)}`;
                return (
                  <Table.Tr key={test.id}>
                    <Table.Td style={{ whiteSpace: "nowrap" }}>
                      {formatDate(test.testedOn)}
                    </Table.Td>
                    <Table.Td ff="monospace">
                      <Anchor component={Link} to={`/containers/${test.containerId}`} inherit>
                        {test.containerCode}
                      </Anchor>
                    </Table.Td>
                    <Table.Td ta="right">
                      {test.seedsSprouted} of {test.seedsTested}
                    </Table.Td>
                    <Table.Td ta="right" fw={600}>
                      {formatPercent(test.rate)}
                    </Table.Td>
                    <Table.Td ta="right" style={{ whiteSpace: "nowrap" }}>
                      {test.deduction === null
                        ? "Not known"
                        : formatAmount(test.deduction, data.unit)}
                    </Table.Td>
                    <Table.Td>
                      <Group gap="xs" justify="flex-end" wrap="nowrap">
                        <Button
                          variant="subtle"
                          size="compact-sm"
                          aria-label={`Edit the ${label}`}
                          onClick={() => setDialog({ kind: "editTest", test })}
                        >
                          Edit
                        </Button>
                        <Button
                          variant="subtle"
                          color="red"
                          size="compact-sm"
                          aria-label={`Remove the ${label}`}
                          onClick={() => setDialog({ kind: "removeTest", test })}
                        >
                          Remove
                        </Button>
                      </Group>
                    </Table.Td>
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
      {!hasSeed && (
        <Text size="sm" c="dimmed">
          A test needs a container with seed in it.
        </Text>
      )}

      <Modal
        opened={dialog?.kind === "addTest"}
        onClose={close}
        title={`Record a germination test for ${data.code}`}
        centered
      >
        <GerminationTestForm
          lot={data}
          submitLabel="Record test"
          onCancel={close}
          onSubmit={async (test) => {
            await addTest.mutateAsync({ lotId: data.id, test });
            close();
          }}
        />
      </Modal>

      <Modal
        opened={dialog?.kind === "editTest"}
        onClose={close}
        title={
          dialog?.kind === "editTest" ? `Edit the test of ${formatDate(dialog.test.testedOn)}` : ""
        }
        centered
      >
        {dialog?.kind === "editTest" && (
          <GerminationTestForm
            lot={data}
            initial={dialog.test}
            submitLabel="Save"
            onCancel={close}
            onSubmit={async ({ testedOn, seedsTested, seedsSprouted }) => {
              await updateTest.mutateAsync({
                id: dialog.test.id,
                changes: { testedOn, seedsTested, seedsSprouted },
              });
              close();
            }}
          />
        )}
      </Modal>

      <Modal
        opened={dialog?.kind === "edit"}
        onClose={close}
        title={`Edit ${data.code}`}
        size="lg"
        centered
      >
        <LotForm
          varieties={varieties.data ?? []}
          locations={[]}
          sites={[]}
          initial={data}
          submitLabel="Save"
          onCancel={close}
          onSubmit={async ({
            varietyId,
            sourceType,
            sourceName,
            seedsPerGram,
            plantsSavedFrom,
          }) => {
            await updateLot.mutateAsync({
              id: data.id,
              changes: { varietyId, sourceType, sourceName, seedsPerGram, plantsSavedFrom },
            });
            close();
          }}
        />
      </Modal>

      <Modal
        opened={dialog?.kind === "addContainer"}
        onClose={close}
        title={`Add a container to ${data.code}`}
        centered
      >
        <ContainerForm
          locations={locations.data ?? []}
          sites={sites.data ?? []}
          unit={data.unit}
          submitLabel="Add container"
          onCancel={close}
          onSubmit={async (container) => {
            await addContainer.mutateAsync({ lotId: data.id, container });
            close();
          }}
        />
      </Modal>

      <Modal
        opened={dialog?.kind === "editContainer"}
        onClose={close}
        title={dialog?.kind === "editContainer" ? `Move or edit ${dialog.container.code}` : ""}
        centered
      >
        {dialog?.kind === "editContainer" && (
          <ContainerForm
            locations={locations.data ?? []}
            sites={sites.data ?? []}
            unit={data.unit}
            initial={dialog.container}
            submitLabel="Save"
            onCancel={close}
            onSubmit={async ({ locationId, sealDate, desiccantDate }) => {
              await updateContainer.mutateAsync({
                id: dialog.container.id,
                changes: { locationId, sealDate, desiccantDate },
              });
              close();
            }}
          />
        )}
      </Modal>

      <ConfirmRemove
        name={dialog?.kind === "remove" ? data.code : null}
        detail="A lot that still has containers cannot be removed."
        onClose={close}
        onConfirm={async () => {
          await removeLot.mutateAsync(data.id);
          navigate("/");
        }}
      />
      <ConfirmRemove
        name={
          dialog?.kind === "removeTest" ? `the test of ${formatDate(dialog.test.testedOn)}` : null
        }
        detail="Its seeds go back into the container's count, and the lot's rate falls back to the test before it."
        onClose={close}
        onConfirm={async () => {
          if (dialog?.kind === "removeTest") await removeTest.mutateAsync(dialog.test.id);
        }}
      />
      <ConfirmRemove
        name={dialog?.kind === "removeContainer" ? dialog.container.code : null}
        detail="Only an empty container, or one added by mistake, can be removed. Its code is not reused."
        onClose={close}
        onConfirm={async () => {
          if (dialog?.kind === "removeContainer") {
            await removeContainer.mutateAsync(dialog.container.id);
          }
        }}
      />
    </Stack>
  );
}
