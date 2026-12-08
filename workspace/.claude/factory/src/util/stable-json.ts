// Canonical JSON: object keys sorted by code unit at every level, arrays in their own order,
// no whitespace. Rejects values JSON cannot carry faithfully (undefined, NaN, Infinity, bigint, functions).

export function stableStringify(value: unknown): string {
  if (value === null) return "null";
  switch (typeof value) {
    case "string":
    case "boolean":
      return JSON.stringify(value);
    case "number":
      if (!Number.isFinite(value)) throw new TypeError("non-finite number is not representable in JSON");
      return JSON.stringify(value);
    case "object": {
      if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
      const record = value as Record<string, unknown>;
      const keys = Object.keys(record).sort();
      return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(record[k])}`).join(",")}}`;
    }
    default:
      throw new TypeError(`${typeof value} is not representable in JSON`);
  }
}
