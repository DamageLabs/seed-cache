import type { z } from "zod";
import type { Db } from "./db.js";
import { getLocalSiteId } from "./local-state.js";
import type { WriteContext } from "./store.js";

/** An error with a message that is safe and useful to show the user. */
export class HttpError extends Error {
  constructor(
    readonly statusCode: number,
    message: string,
    /** The input field the error is about, when there is one. */
    readonly field?: string,
  ) {
    super(message);
  }
}

/** Check a request body against a schema, reporting the first problem found. */
export function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body ?? {});
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  if (issue?.code === "unrecognized_keys") {
    const names = issue.keys.map((key) => `"${key}"`).join(", ");
    throw new HttpError(400, `${names} cannot be set here`, issue.keys[0]);
  }
  const field = issue?.path.join(".") || undefined;
  throw new HttpError(400, issue?.message ?? "The request is not valid", field);
}

/**
 * The write context for this install. Every write needs to know which site
 * made it, so writes are refused until first-run setup has been done.
 */
export function requireContext(db: Db): WriteContext & { siteId: string } {
  const siteId = getLocalSiteId(db);
  if (!siteId) {
    throw new HttpError(409, "Set up this install before making changes");
  }
  return { siteId };
}
