import { Container, Paper, Stack, Text, Title } from "@mantine/core";
import { AcornLogo } from "../components/AcornLogo";
import { RestoreForm } from "../components/RestoreForm";
import { SiteForm } from "../components/SiteForm";
import { useSetUp } from "../queries";

/** First-run setup. Shown instead of the app until the first site exists. */
export function SetupPage() {
  const setUp = useSetUp();

  return (
    <Container size="xs" py="xl">
      <Stack>
        <div>
          <AcornLogo size={56} />
          <Title order={1}>Welcome to Seed Cache</Title>
          <Text mt="xs">
            Start by adding the house where this copy of the app lives. You can add a second house
            later.
          </Text>
        </div>
        <Paper withBorder p="md" radius="md">
          <SiteForm
            initial={{ code: "A" }}
            submitLabel="Create site"
            onSubmit={(values) => setUp.mutateAsync(values)}
          />
        </Paper>
        <Paper withBorder p="md" radius="md">
          <Stack gap="xs">
            <Title order={2} size="h4">
              Or restore from an export
            </Title>
            <Text size="sm">
              If you have a file from the Export page of another install, load it here to bring back
              every record.
            </Text>
            <RestoreForm />
          </Stack>
        </Paper>
      </Stack>
    </Container>
  );
}
