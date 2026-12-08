// What every strict reader answers: a value, or the problems that stopped it, one clear line each.
// A reader never returns a value together with problems, so a caller cannot use a half-checked file.

export type Result<T> = { ok: true; value: T } | { ok: false; problems: string[] };

export function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

export function fail(problems: readonly string[]): { ok: false; problems: string[] } {
  return { ok: false, problems: [...problems] };
}
