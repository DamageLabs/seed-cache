import {
  Alert,
  Anchor,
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
import { ApiError } from "../api";
import { ConfirmRemove } from "../components/ConfirmRemove";
import { VarietyForm } from "../components/VarietyForm";
import { POLLINATION_LABELS, SOURCE_LABELS } from "../format";
import { useCrops, useRemoveVariety, useUpdateVariety, useVarieties, useVariety } from "../queries";
import { speciesIn } from "./VarietiesPage";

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

export function VarietyPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const variety = useVariety(id);
  const crops = useCrops();
  const varieties = useVarieties();
  const updateVariety = useUpdateVariety();
  const removeVariety = useRemoveVariety();
  const [dialog, setDialog] = useState<"edit" | "remove" | null>(null);
  const close = () => setDialog(null);

  const back = (
    <Anchor component={Link} to="/varieties" size="sm">
      ← All varieties
    </Anchor>
  );

  if (variety.isPending) return <Loader aria-label="Loading variety" />;
  if (variety.isError) {
    const missing = variety.error instanceof ApiError && variety.error.status === 404;
    return (
      <Stack align="flex-start">
        {back}
        <Alert
          color={missing ? "yellow" : "red"}
          title={missing ? "Variety not found" : "Couldn't load this variety"}
        >
          {missing ? "It may have been removed." : variety.error.message}
        </Alert>
      </Stack>
    );
  }

  const { data } = variety;

  return (
    <Stack>
      {back}
      <Group justify="space-between" align="flex-start">
        <div>
          <Title order={2}>{data.name}</Title>
          <Text c="dimmed">{data.cropName}</Text>
        </div>
        <Group gap="xs">
          <Button variant="default" onClick={() => setDialog("edit")}>
            Edit
          </Button>
          <Button variant="default" c="red" onClick={() => setDialog("remove")}>
            Remove
          </Button>
        </Group>
      </Group>

      <Group component="dl" gap="xl" m={0} align="flex-start">
        <Fact label="Species">{data.species ? <em>{data.species}</em> : BLANK}</Fact>
        <Fact label="Type">{data.pollination ? POLLINATION_LABELS[data.pollination] : BLANK}</Fact>
        <Fact label="Days to maturity">{data.daysToMaturity ?? BLANK}</Fact>
        <Fact label="Spacing">{data.spacingIn === null ? BLANK : `${data.spacingIn} in`}</Fact>
      </Group>

      <Title order={3} mt="md">
        Lots
      </Title>
      {data.lots.length === 0 ? (
        <Text c="dimmed">No lots of this variety yet.</Text>
      ) : (
        <Table.ScrollContainer minWidth={480}>
          <Table verticalSpacing="xs" striped>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Lot</Table.Th>
                <Table.Th>Harvest year</Table.Th>
                <Table.Th>Source</Table.Th>
                <Table.Th>Measured in</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {data.lots.map((lot) => (
                <Table.Tr key={lot.id}>
                  <Table.Th scope="row" fw={500} ff="monospace">
                    <Anchor component={Link} to={`/lots/${lot.id}`} inherit>
                      {lot.code}
                    </Anchor>
                  </Table.Th>
                  <Table.Td>{lot.harvestYear}</Table.Td>
                  <Table.Td>
                    {[lot.sourceType && SOURCE_LABELS[lot.sourceType], lot.sourceName]
                      .filter(Boolean)
                      .join(": ") || BLANK}
                  </Table.Td>
                  <Table.Td>{lot.unit === "grams" ? "Grams" : "Seeds"}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}

      <Modal opened={dialog === "edit"} onClose={close} title={`Edit ${data.name}`} centered>
        <VarietyForm
          crops={crops.data ?? []}
          knownSpecies={speciesIn(varieties.data ?? [])}
          initial={data}
          submitLabel="Save"
          onCancel={close}
          onSubmit={async (changes) => {
            await updateVariety.mutateAsync({ id: data.id, changes });
            close();
          }}
        />
      </Modal>

      <ConfirmRemove
        name={dialog === "remove" ? data.name : null}
        detail="A variety that still has lots cannot be removed."
        onClose={close}
        onConfirm={async () => {
          await removeVariety.mutateAsync(data.id);
          navigate("/varieties");
        }}
      />
    </Stack>
  );
}
