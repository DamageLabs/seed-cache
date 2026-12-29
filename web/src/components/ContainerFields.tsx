import { NativeSelect, NumberInput, SimpleGrid, TextInput } from "@mantine/core";
import type { Location, Site, Unit } from "../api";

/** Locations as choices, named with their site: "Home: Pantry". */
export function locationChoices(locations: Location[], sites: Site[]) {
  const siteName = (id: string) => sites.find((site) => site.id === id)?.name ?? "";
  return [
    { value: "", label: "Choose a location" },
    ...locations
      .map((location) => ({
        value: location.id,
        label: `${siteName(location.siteId)}: ${location.name}`,
      }))
      .sort((a, b) => a.label.localeCompare(b.label)),
  ];
}

export interface ContainerFieldValues {
  locationId: string;
  quantity: number | "";
  sealDate: string;
  desiccantDate: string;
}

export const emptyContainerFields = (locationId = ""): ContainerFieldValues => ({
  locationId,
  quantity: "",
  sealDate: "",
  desiccantDate: "",
});

/** Null when a quantity is fine; otherwise what is wrong with it. */
export function quantityProblem(quantity: number | "", unit: Unit): string | null {
  if (quantity === "") return null;
  if (quantity <= 0) return "Quantity must be more than 0";
  if (unit === "seeds" && !Number.isInteger(quantity)) return "Seeds must be a whole number";
  return null;
}

interface ContainerFieldsProps {
  locations: { value: string; label: string }[];
  unit: Unit;
  /** Props for each input, from the form that owns these fields. */
  inputProps: (field: keyof ContainerFieldValues) => object;
  /** The quantity is only asked for when the container is created. */
  withQuantity: boolean;
}

/** The inputs for one container, shared by the lot form and the container form. */
export function ContainerFields({
  locations,
  unit,
  inputProps,
  withQuantity,
}: ContainerFieldsProps) {
  return (
    <>
      <NativeSelect label="Location" required data={locations} {...inputProps("locationId")} />
      <SimpleGrid cols={{ base: 1, xs: withQuantity ? 3 : 2 }}>
        {withQuantity && (
          <NumberInput
            label="Quantity"
            description="Leave blank if empty."
            suffix={unit === "grams" ? " g" : " seeds"}
            min={0}
            allowDecimal={unit === "grams"}
            {...inputProps("quantity")}
          />
        )}
        <TextInput
          type="date"
          label="Sealed on"
          description="Optional."
          {...inputProps("sealDate")}
        />
        <TextInput
          type="date"
          label="Desiccant added"
          description="Optional."
          {...inputProps("desiccantDate")}
        />
      </SimpleGrid>
    </>
  );
}
