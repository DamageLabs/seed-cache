import { Container, Paper, Stack, Text, Title } from "@mantine/core";
import { AcornLogo } from "../components/AcornLogo";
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
      </Stack>
    </Container>
  );
}
