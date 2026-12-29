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
): string | null {
  const message = error instanceof Error ? error.message : "Something went wrong. Try again.";
  if (error instanceof ApiError && error.field && error.field in form.getValues()) {
    form.setFieldError(error.field as never, message);
    return null;
  }
  return message;
}
