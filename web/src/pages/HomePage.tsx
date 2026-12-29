import { Badge, Stack, Text, Title } from "@mantine/core";
import { useHealth } from "../queries";

export function HomePage() {
  const health = useHealth();

  const status = health.isPending
    ? { text: "Checking the server…", color: "gray" }
    : health.data?.status === "ok"
      ? { text: "Server and database connected", color: "green" }
      : { text: "Can't reach the server", color: "red" };

  return (
    <Stack align="flex-start">
      <Title order={2}>Inventory</Title>
      <Text>Inventory screens have not been built yet.</Text>
      <Badge color={status.color} variant="light" size="lg" role="status">
        {status.text}
      </Badge>
    </Stack>
  );
}
