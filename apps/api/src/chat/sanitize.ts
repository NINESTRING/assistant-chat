const NUL = /\u0000/g;

/**
 * `value` with every NUL character (U+0000) removed from its strings, object keys included, at any depth of its
 * arrays and plain objects. PostgreSQL's `jsonb` refuses a NUL anywhere in it (22P05), so a turn whose answer or tool
 * result holds one would not be saved, and the writes its tools made would be run again when the user asks again.
 * Only the character: the six characters `\u0000` of an escape are text, and stay. Values other than strings, arrays
 * and plain objects (numbers, `Date`s, bytes) are returned as they are. Two keys that differ only by a NUL become one,
 * the later winning. `value` itself is not changed.
 */
export function stripNul<T>(value: T): T {
  return clean(value) as T;
}

function clean(value: unknown): unknown {
  if (typeof value === 'string') {
    return value.replace(NUL, '');
  }
  if (Array.isArray(value)) {
    return value.map(clean);
  }
  if (isPlainObject(value)) {
    return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key.replace(NUL, ''), clean(inner)]));
  }
  return value;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}
