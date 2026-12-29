import { AppShell, Badge, Container, Group, Stack, Text, Title } from "@mantine/core";
import { useEffect, useState } from "react";

type Health = "checking" | "ok" | "down";

const HEALTH_LABEL: Record<Health, { text: string; color: string }> = {
  checking: { text: "Checking the server…", color: "gray" },
  ok: { text: "Server and database connected", color: "green" },
  down: { text: "Can't reach the server", color: "red" },
};

async function fetchHealth(signal: AbortSignal): Promise<Health> {
  const response = await fetch("/api/health", { signal });
  if (!response.ok) return "down";
  const body: { status?: string } = await response.json();
  return body.status === "ok" ? "ok" : "down";
}

export function App() {
  const [health, setHealth] = useState<Health>("checking");

  useEffect(() => {
    const controller = new AbortController();
    fetchHealth(controller.signal)
      .then(setHealth)
      .catch(() => {
        if (!controller.signal.aborted) setHealth("down");
      });
    return () => controller.abort();
  }, []);

  const label = HEALTH_LABEL[health];

  return (
    <AppShell header={{ height: 56 }} padding="md">
      <AppShell.Header>
        <Group h="100%" px="md">
          <Title order={1} size="h3">
            Seed Cache
          </Title>
        </Group>
      </AppShell.Header>
      <AppShell.Main>
        <Container size="sm">
          <Stack align="flex-start">
            <Text>Inventory screens have not been built yet.</Text>
            <Badge color={label.color} variant="light" size="lg" role="status">
              {label.text}
            </Badge>
          </Stack>
        </Container>
      </AppShell.Main>
    </AppShell>
  );
}
