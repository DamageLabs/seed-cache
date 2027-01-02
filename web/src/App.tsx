import {
  Alert,
  AppShell,
  Burger,
  Button,
  Center,
  Container,
  Group,
  Loader,
  NavLink,
  Stack,
  Title,
} from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { Link, Route, Routes, useLocation } from "react-router";
import { AcornLogo } from "./components/AcornLogo";
import { ContainerPage } from "./pages/ContainerPage";
import { CoveragePage } from "./pages/CoveragePage";
import { CropsPage } from "./pages/CropsPage";
import { ExportPage } from "./pages/ExportPage";
import { ImportPage } from "./pages/ImportPage";
import { InventoryPage } from "./pages/InventoryPage";
import { LocationReportPage } from "./pages/LocationReportPage";
import { LotPage } from "./pages/LotPage";
import { RotationPage } from "./pages/RotationPage";
import { SettingsPage } from "./pages/SettingsPage";
import { SetupPage } from "./pages/SetupPage";
import { SitesPage } from "./pages/SitesPage";
import { VarietiesPage } from "./pages/VarietiesPage";
import { VarietyPage } from "./pages/VarietyPage";
import { useSetupStatus } from "./queries";

const PAGES = [
  { path: "/", label: "Inventory" },
  { path: "/coverage", label: "Coverage" },
  { path: "/rotation", label: "Rotation" },
  { path: "/by-location", label: "By location" },
  { path: "/varieties", label: "Varieties" },
  { path: "/crops", label: "Crops" },
  { path: "/sites", label: "Sites and locations" },
  { path: "/import", label: "Import" },
  { path: "/export", label: "Export" },
  { path: "/settings", label: "Settings" },
];

export function App() {
  const setup = useSetupStatus();

  if (setup.isPending) {
    return (
      <Center h="100vh">
        <Loader aria-label="Loading Seed Cache" />
      </Center>
    );
  }

  if (setup.isError) {
    return (
      <Container size="xs" py="xl">
        <Stack align="flex-start">
          <Title order={1}>Seed Cache</Title>
          <Alert color="red" title="Can't reach the server" w="100%">
            {setup.error.message}
          </Alert>
          <Button onClick={() => setup.refetch()} loading={setup.isFetching}>
            Try again
          </Button>
        </Stack>
      </Container>
    );
  }

  // Nothing else is reachable until the first site exists.
  if (setup.data.needsSetup) return <SetupPage />;

  return <Shell />;
}

function Shell() {
  const [menuOpen, menu] = useDisclosure(false);
  const { pathname } = useLocation();

  return (
    <AppShell
      header={{ height: 56 }}
      navbar={{ width: 240, breakpoint: "sm", collapsed: { mobile: !menuOpen } }}
      padding="md"
    >
      <AppShell.Header>
        <Group h="100%" px="md" gap="sm" wrap="nowrap">
          <Burger
            opened={menuOpen}
            onClick={menu.toggle}
            hiddenFrom="sm"
            size="sm"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
          />
          <Group gap={8} wrap="nowrap">
            <AcornLogo />
            <Title order={1} size="h3">
              Seed Cache
            </Title>
          </Group>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar p="xs" component="nav" aria-label="Main">
        {PAGES.map((page) => {
          // A page stays highlighted on the pages beneath it, such as one variety.
          const active =
            pathname === page.path ||
            (page.path === "/"
              ? pathname.startsWith("/lots/") || pathname.startsWith("/containers/")
              : pathname.startsWith(`${page.path}/`));
          return (
            <NavLink
              key={page.path}
              component={Link}
              to={page.path}
              label={page.label}
              active={active}
              aria-current={active ? "page" : undefined}
              onClick={menu.close}
            />
          );
        })}
      </AppShell.Navbar>

      <AppShell.Main>
        <Container size="md" px={0} ml={0}>
          <Routes>
            <Route path="/" element={<InventoryPage />} />
            <Route path="/lots/:id" element={<LotPage />} />
            <Route path="/containers/:id" element={<ContainerPage />} />
            <Route path="/coverage" element={<CoveragePage />} />
            <Route path="/rotation" element={<RotationPage />} />
            <Route path="/by-location" element={<LocationReportPage />} />
            <Route path="/varieties" element={<VarietiesPage />} />
            <Route path="/varieties/:id" element={<VarietyPage />} />
            <Route path="/crops" element={<CropsPage />} />
            <Route path="/sites" element={<SitesPage />} />
            <Route path="/import" element={<ImportPage />} />
            <Route path="/export" element={<ExportPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route
              path="*"
              element={
                <Stack align="flex-start">
                  <Title order={2}>Page not found</Title>
                  <Button component={Link} to="/" variant="light">
                    Go to inventory
                  </Button>
                </Stack>
              }
            />
          </Routes>
        </Container>
      </AppShell.Main>
    </AppShell>
  );
}
