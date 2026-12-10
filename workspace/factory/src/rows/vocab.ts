// The words of a row and the Lean text of its parts. A world comes from a driver as Lean's `repr`
// of a `Check.World`, `{ calls := [Spec.Call.press], pressed := true }`; it is parsed here into
// its calls and its flags, and written back as Lean only from parts that passed a strict grammar,
// so text from a record can never carry Lean of its own into a generated module.
//
// The words a person sees are mechanical: a call or an answer is the last part of its
// constructor's name, a Bool flag is its field name or `not <field name>`, any other flag is
// `<field name> = <value>`. A writer chooses the flag names in Check.lean; `flagNameProblems`
// (src/rows/check-text.ts) holds them to the field names of Spec's World. A misleading name can
// mislead the person's answer, never Lean's verdict, which does not depend on the flags at all
// (an implementation sees only the calls).

const IDENT = /^[A-Za-z_][A-Za-z0-9_']*$/;
const DOTTED = /^[A-Za-z_][A-Za-z0-9_']*(\.[A-Za-z_][A-Za-z0-9_']*)*$/;

export type FlagValue = boolean | number | string;
export type World = { readonly calls: readonly string[]; readonly flags: readonly (readonly [string, FlagValue])[] };

export function isIdent(name: string): boolean {
  return IDENT.test(name);
}

export function isDotted(name: string): boolean {
  return DOTTED.test(name);
}

function parseValue(text: string): FlagValue | string[] | null {
  const t = text.trim();
  if (t === "true") return true;
  if (t === "false") return false;
  if (/^[0-9]{1,15}$/.test(t)) return Number(t);
  if (DOTTED.test(t)) return t;
  if (t.startsWith("[") && t.endsWith("]")) {
    const inner = t.slice(1, -1).trim();
    if (inner === "") return [];
    const parts = inner.split(",").map((part) => part.trim());
    return parts.every((part) => DOTTED.test(part)) ? parts : null;
  }
  return null;
}

/** A `Check.World` as `repr` prints it, or null when it is not of the simple form rows support. */
export function parseWorld(text: string): World | null {
  const t = text.trim();
  if (!t.startsWith("{") || !t.endsWith("}")) return null;
  const body = t.slice(1, -1);
  // Split on commas outside brackets.
  const fields: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of body) {
    if (ch === "[") depth += 1;
    if (ch === "]") depth -= 1;
    if (ch === "," && depth === 0) {
      fields.push(current);
      current = "";
    } else current += ch;
  }
  if (current.trim() !== "") fields.push(current);
  let calls: string[] | null = null;
  const flags: [string, FlagValue][] = [];
  for (const field of fields) {
    const at = field.indexOf(":=");
    if (at < 0) return null;
    const name = field.slice(0, at).trim();
    if (!IDENT.test(name)) return null;
    const value = parseValue(field.slice(at + 2));
    if (value === null) return null;
    if (name === "calls") {
      if (!Array.isArray(value) || calls !== null) return null;
      calls = value;
    } else {
      if (Array.isArray(value) || flags.some(([known]) => known === name)) return null;
      flags.push([name, value]);
    }
  }
  return calls === null ? null : { calls, flags };
}

/** A list of constructors as `repr` prints it: `[Spec.Response.ring, Spec.Response.silent]`. Null when it is not one. */
export function parseNames(text: string): string[] | null {
  const value = parseValue(text);
  return Array.isArray(value) ? value : null;
}

export function lastPart(name: string): string {
  return name.slice(name.lastIndexOf(".") + 1);
}

/** `pressed`, `not pressed`, `paid = 2`; joined by commas. Empty when the world has no flag. */
export function flagWords(flags: readonly (readonly [string, FlagValue])[]): string {
  return flags.map(([name, value]) => (value === true ? name : value === false ? `not ${name}` : `${name} = ${typeof value === "string" ? lastPart(value) : value}`)).join(", ");
}

/** `press, noise`, or `(no call)`. */
export function callWords(calls: readonly string[]): string {
  return calls.length === 0 ? "(no call)" : calls.map(lastPart).join(", ");
}

/** `pressed; press, press -> ring, silent`. */
export function rowWords(flags: readonly (readonly [string, FlagValue])[], calls: readonly string[], answers: readonly string[]): string {
  const world = flagWords(flags);
  const rs = answers.length === 0 ? "(no answer)" : answers.map(lastPart).join(", ");
  return `${world === "" ? "" : `${world}; `}${callWords(calls)} -> ${rs}`;
}

function leanValue(value: FlagValue): string {
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") {
    if (!Number.isInteger(value) || value < 0) throw new Error(`not a whole number: ${value}`);
    return String(value);
  }
  if (!DOTTED.test(value)) throw new Error(`not a Lean name: ${value}`);
  return value;
}

export function leanList(items: readonly string[]): string {
  for (const item of items) if (!DOTTED.test(item)) throw new Error(`not a Lean name: ${item}`);
  return `[${items.join(", ")}]`;
}

/** The world as a Lean term of type `Check.World`, from validated parts only. */
export function leanWorld(world: World): string {
  const fields = [`calls := ${leanList(world.calls)}`, ...world.flags.map(([name, value]) => {
    if (!IDENT.test(name)) throw new Error(`not a field name: ${name}`);
    return `${name} := ${leanValue(value)}`;
  })];
  return `({ ${fields.join(", ")} } : Check.World)`;
}

/** The checks of the goals `goals`, together: `Check.ok1`, or `Factory.both W R Check.ok1 (Factory.both W R Check.ok2 Check.ok3)`. */
export function bothChecks(goals: readonly number[], responseType: string): string {
  const [first, ...rest] = goals;
  if (first === undefined) throw new Error("no goal to check");
  if (rest.length === 0) return `Check.ok${first}`;
  return `(Factory.both Check.World ${responseType} Check.ok${first} ${bothChecks(rest, responseType)})`;
}

/** The words for a list of goals: `goal 1`, `goals 1 and 2`, `goals 1, 2 and 3`. */
export function goalList(goals: readonly number[]): string {
  if (goals.length === 1) return `goal ${goals[0] ?? ""}`;
  return `goals ${goals.slice(0, -1).join(", ")} and ${goals[goals.length - 1] ?? ""}`;
}
