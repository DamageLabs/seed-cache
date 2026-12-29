import { Group, Input, NativeSelect } from "@mantine/core";
import { DAYS_IN_MONTH, MONTHS } from "../format";

interface MonthDayInputProps {
  label: string;
  description?: string;
  /** MM-DD, or null when not set. */
  value: string | null;
  onChange: (value: string | null) => void;
  error?: React.ReactNode;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Picks a day of the year, such as an average frost date. */
export function MonthDayInput({ label, description, value, onChange, error }: MonthDayInputProps) {
  const month = value ? Number(value.slice(0, 2)) : 0;
  const day = value ? Number(value.slice(3, 5)) : 0;
  const daysInMonth = DAYS_IN_MONTH[month - 1] ?? 31;

  function changeMonth(next: number) {
    if (!next) return onChange(null);
    // Keep the day where possible: 31 March becomes 30 April, not 1 April.
    const nextDay = Math.min(day || 1, DAYS_IN_MONTH[next - 1] ?? 31);
    onChange(`${pad(next)}-${pad(nextDay)}`);
  }

  return (
    <Input.Wrapper
      label={label}
      description={description}
      error={error}
      component="fieldset"
      bd={0}
      p={0}
      m={0}
    >
      <Group gap="xs" mt={4} grow>
        <NativeSelect
          aria-label={`${label}: month`}
          value={month ? String(month) : ""}
          onChange={(event) => changeMonth(Number(event.currentTarget.value))}
          data={[
            { value: "", label: "Not set" },
            ...MONTHS.map((name, index) => ({ value: String(index + 1), label: name })),
          ]}
        />
        <NativeSelect
          aria-label={`${label}: day`}
          value={day ? String(day) : ""}
          disabled={!month}
          onChange={(event) => onChange(`${pad(month)}-${pad(Number(event.currentTarget.value))}`)}
          data={
            month
              ? Array.from({ length: daysInMonth }, (_, index) => String(index + 1))
              : [{ value: "", label: "—" }]
          }
        />
      </Group>
    </Input.Wrapper>
  );
}
