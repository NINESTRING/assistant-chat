/** A PostgreSQL SQLSTATE, such as `22P05`: five digits or capital letters. */
const SQLSTATE = /^[0-9A-Z]{5}$/;

/**
 * An error as it may be logged: its class name and, when it or any error in its `cause` chain has one, the
 * database's error code, such as `DrizzleQueryError (22P05)`. Never its message, `detail`, `where`, query or
 * params: a failed insert of a turn carries the user's messages and what the tools returned in all of those.
 */
export function describeError(error: unknown): string {
  if (!(error instanceof Error)) {
    return typeof error;
  }
  const seen = new Set<unknown>();
  let code: string | undefined;
  for (let current: unknown = error; current instanceof Error && !seen.has(current); current = current.cause) {
    seen.add(current);
    const candidate = (current as { code?: unknown }).code;
    if (typeof candidate === 'string' && SQLSTATE.test(candidate)) {
      code = candidate;
      break;
    }
  }
  return code ? `${error.name} (${code})` : error.name;
}
