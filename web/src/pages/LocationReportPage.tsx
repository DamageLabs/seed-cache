import {
  Alert,
  Anchor,
  Badge,
  Group,
  List,
  Loader,
  Stack,
  Table,
  Text,
  Title,
} from "@mantine/core";
import { Link } from "react-router";
import type { LocationReportSite } from "../api";
import {
  formatDate,
  formatGermination,
  formatQuantity,
  formatSeeds,
  STORAGE_LABELS,
} from "../format";
import { useLocationReport } from "../queries";

type ReportLocation = LocationReportSite["locations"][number];

const countOf = (count: number, one: string, many: string) =>
  count === 1 ? `1 ${one}` : `${count} ${many}`;

function LocationSection({ site, location }: { site: string; location: ReportLocation }) {
  return (
    <Stack gap="xs">
      <Group gap="sm">
        <Title order={4}>{location.locationName}</Title>
        <Text size="sm" c="dimmed">
          {STORAGE_LABELS[location.storageType]}
        </Text>
      </Group>
      {location.containers.length === 0 ? (
        <Text c="dimmed">Nothing is kept here.</Text>
      ) : (
        <Table.ScrollContainer minWidth={680}>
          <Table verticalSpacing="xs" striped aria-label={`${site}: ${location.locationName}`}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Container</Table.Th>
                <Table.Th>Variety</Table.Th>
                <Table.Th>Harvested</Table.Th>
                <Table.Th>Holds</Table.Th>
                <Table.Th>Germination today</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {location.containers.map((container) => (
                <Table.Tr key={container.containerId}>
                  <Table.Th scope="row" fw={500} ff="monospace" style={{ whiteSpace: "nowrap" }}>
                    <Anchor component={Link} to={`/containers/${container.containerId}`} inherit>
                      {container.code}
                    </Anchor>
                  </Table.Th>
                  <Table.Td>
                    {container.varietyName}
                    <Text size="sm" c="dimmed">
                      {container.cropName}
                    </Text>
                  </Table.Td>
                  <Table.Td>{container.harvestYear}</Table.Td>
                  <Table.Td>
                    {formatQuantity(container.quantity, container.unit, container.seedCount)}
                  </Table.Td>
                  <Table.Td>
                    {formatGermination(container.germinationRate, container.germinationBasis)}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
    </Stack>
  );
}

export function LocationReportPage() {
  const report = useLocationReport();

  if (report.isPending) return <Loader aria-label="Loading the location report" />;
  if (report.isError) {
    return (
      <Alert color="red" title="Couldn't load the location report">
        {report.error.message}
      </Alert>
    );
  }

  const { asOf, sites, singleSiteCrops } = report.data;
  const anySeed = sites.some((site) => site.containerCount > 0);

  return (
    <Stack>
      <Title order={2}>By location</Title>
      <Text c="dimmed">
        What each site and location holds, at the germination estimated for {formatDate(asOf)}.
        Empty containers are left out.
      </Text>

      {singleSiteCrops.length > 0 ? (
        <Alert
          color="yellow"
          title={`${countOf(singleSiteCrops.length, "crop is", "crops are")} at one site only`}
        >
          <Text size="sm" mb="xs">
            All the viable seed of each of these is at one site, so losing that site loses the crop.
          </Text>
          <List size="sm" aria-label="Crops at one site only">
            {singleSiteCrops.map((crop) => (
              <List.Item key={crop.cropId}>
                <Text span fw={600} inherit>
                  {crop.cropName}
                </Text>
                : {crop.siteName}, {countOf(crop.lotCount, "lot", "lots")},{" "}
                {formatSeeds(crop.viableSeeds)} viable
              </List.Item>
            ))}
          </List>
        </Alert>
      ) : sites.length < 2 ? (
        <Text c="dimmed">
          There is only one site, so no crop can be spread across sites.{" "}
          <Anchor component={Link} to="/sites" inherit>
            Add a second site
          </Anchor>
        </Text>
      ) : (
        anySeed && (
          <Alert color="green" title="No crop is at one site only">
            Every crop with seed has viable seed at more than one site.
          </Alert>
        )
      )}

      {sites.map((site) => (
        <Stack key={site.siteId} gap="sm" mt="md">
          <Group gap="sm">
            <Title order={3}>{site.siteName}</Title>
            <Badge variant="light" color={site.containerCount > 0 ? "blue" : "gray"} tt="none">
              {countOf(site.containerCount, "container", "containers")}
            </Badge>
          </Group>
          {site.locations.length === 0 ? (
            <Text c="dimmed">
              This site has no locations.{" "}
              <Anchor component={Link} to="/sites" inherit>
                Add one
              </Anchor>
            </Text>
          ) : (
            site.locations.map((location) => (
              <LocationSection key={location.locationId} site={site.siteName} location={location} />
            ))
          )}
        </Stack>
      ))}
    </Stack>
  );
}
