import type { UseFormReturnType } from "@mantine/form";
import { ApiError } from "../api";

/**
 * Show a failed save on the form. An error the server ties to a field the
 * form has goes on that field; anything else is returned for a general
 * message above the buttons.
 */
export function applyServerError<T extends object>(
  form: UseFormReturnType<T>,
  error: unknown,
  /** Server field names that differ from the form's, mapped to the form's. */
  renamed: Record<string, string> = {},
): string | null {
  const message = error instanceof Error ? error.message : "Something went wrong. Try again.";
  if (error instanceof ApiError && error.field) {
    const field = renamed[error.field] ?? error.field;
    if (field in form.getValues()) {
      form.setFieldError(field as never, message);
      return null;
    }
  }
  return message;
}
