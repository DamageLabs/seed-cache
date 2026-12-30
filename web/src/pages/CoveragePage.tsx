import { Alert, Anchor, Badge, Checkbox, Loader, Stack, Table, Text, Title } from "@mantine/core";
import { useState } from "react";
import { Link } from "react-router";
import type { CropCoverage } from "../api";
import { formatDate, formatPercent, formatSeeds, formatYears } from "../format";
import { useCoverage } from "../queries";

const BLANK = "—";

/** How much of a crop's viable seed rests on a test, and how much on the crop's figure. */
function restsOn(crop: CropCoverage): string {
  if (crop.testedShare === null) return BLANK;
  if (crop.testedShare >= 0.995) return "100% tested";
  if (crop.testedShare < 0.005) return "100% estimated";
  return `${formatPercent(crop.testedShare)} tested, ${formatPercent(1 - crop.testedShare)} estimated`;
}

/** Under a year is short; under two is worth watching. */
function Years({ years }: { years: number }) {
  if (years >= 2) return <Text fw={600}>{formatYears(years)}</Text>;
  return (
    <Badge color={years < 1 ? "red" : "yellow"} variant="light" size="lg" tt="none">
      {years === 0 ? "None" : formatYears(years)}
    </Badge>
  );
}

function Lots({ crop }: { crop: CropCoverage }) {
  return (
    <>
      {crop.lotCount}
      {crop.uncountedLots > 0 && (
        <Text size="sm" c="dimmed">
          {crop.uncountedLots} not counted
        </Text>
      )}
    </>
  );
}

export function CoveragePage() {
  const coverage = useCoverage();
  const [showAll, setShowAll] = useState(false);

  if (coverage.isPending) return <Loader aria-label="Loading coverage" />;
  if (coverage.isError) {
    return (
      <Alert color="red" title="Couldn't load coverage">
        {coverage.error.message}
      </Alert>
    );
  }

  const { peopleCount, asOf, crops } = coverage.data;
  const held = crops.filter((crop) => crop.lotCount > 0);
  const shown = showAll ? crops : held;
  // Shortest supply first: that is where attention is needed.
  const withTarget = shown
    .filter((crop) => crop.yearsOfSupply !== null)
    .sort(
      (a, b) =>
        (a.yearsOfSupply ?? 0) - (b.yearsOfSupply ?? 0) || a.cropName.localeCompare(b.cropName),
    );
  const noTarget = shown.filter((crop) => crop.yearsOfSupply === null);
  const uncounted = shown.some((crop) => crop.uncountedLots > 0);
  const hidden = crops.length - held.length;

  return (
    <Stack>
      <Title order={2}>Coverage</Title>
      <Text c="dimmed">
        Years of seed on hand for {peopleCount} {peopleCount === 1 ? "person" : "people"}, at the
        germination estimated for {formatDate(asOf)}.{" "}
        <Anchor component={Link} to="/settings" inherit>
          Change the number of people
        </Anchor>
      </Text>

      <Checkbox
        label="Show crops with no seed"
        checked={showAll}
        onChange={(event) => setShowAll(event.currentTarget.checked)}
      />

      {withTarget.length === 0 && noTarget.length === 0 ? (
        <Text c="dimmed">
          No crop has seed yet. Add a lot to the inventory to see its coverage.
        </Text>
      ) : (
        <>
          {withTarget.length > 0 && (
            <Table.ScrollContainer minWidth={720}>
              <Table verticalSpacing="xs" striped aria-label="Years of supply by crop">
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Crop</Table.Th>
                    <Table.Th>Years of supply</Table.Th>
                    <Table.Th ta="right">Viable seed</Table.Th>
                    <Table.Th ta="right">Needed each year</Table.Th>
                    <Table.Th>Germination rests on</Table.Th>
                    <Table.Th ta="right">Lots</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {withTarget.map((crop) => (
                    <Table.Tr key={crop.cropId}>
                      <Table.Th scope="row" fw={500}>
                        {crop.cropName}
                      </Table.Th>
                      <Table.Td>
                        <Years years={crop.yearsOfSupply ?? 0} />
                      </Table.Td>
                      <Table.Td ta="right">{formatSeeds(crop.viableSeeds)}</Table.Td>
                      <Table.Td ta="right">
                        {crop.yearlyNeed === null
                          ? BLANK
                          : formatSeeds(Math.round(crop.yearlyNeed))}
                      </Table.Td>
                      <Table.Td>{restsOn(crop)}</Table.Td>
                      <Table.Td ta="right">
                        <Lots crop={crop} />
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
          )}

          {noTarget.length > 0 && (
            <>
              <Title order={3} mt="md">
                No planting target
              </Title>
              <Text c="dimmed">
                These crops have no plants per person, so there is no years figure.{" "}
                <Anchor component={Link} to="/crops" inherit>
                  Set one on the Crops page
                </Anchor>
              </Text>
              <Table.ScrollContainer minWidth={560}>
                <Table verticalSpacing="xs" striped aria-label="Crops with no planting target">
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th>Crop</Table.Th>
                      <Table.Th ta="right">Viable seed</Table.Th>
                      <Table.Th>Germination rests on</Table.Th>
                      <Table.Th ta="right">Lots</Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {noTarget.map((crop) => (
                      <Table.Tr key={crop.cropId}>
                        <Table.Th scope="row" fw={500}>
                          {crop.cropName}
                        </Table.Th>
                        <Table.Td ta="right">{formatSeeds(crop.viableSeeds)}</Table.Td>
                        <Table.Td>{restsOn(crop)}</Table.Td>
                        <Table.Td ta="right">
                          <Lots crop={crop} />
                        </Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              </Table.ScrollContainer>
            </>
          )}
        </>
      )}

      {uncounted && (
        <Text size="sm" c="dimmed">
          A lot is not counted when it is measured in grams with no seeds per gram, or when its crop
          has no germination rate.
        </Text>
      )}
      {!showAll && hidden > 0 && (
        <Text size="sm" c="dimmed">
          {hidden === 1
            ? "1 crop with no seed is hidden."
            : `${hidden} crops with no seed are hidden.`}
        </Text>
      )}
    </Stack>
  );
}
