// A reference writer for the three certificate file shapes that lean/README.md fixes.
// It exists so the tests can check the README's shapes at sizes nobody types by hand; the kit's
// own emitter is written from the README, not from this file. A fast test holds this writer to
// the fixture files byte for byte, and the fixture files to the README.

export interface CertRow {
  /** A closed Lean term of the state type. */
  readonly state: string;
  /** For each event of the machine's `events` list, in order, the index of the row it leads to. */
  readonly succ: readonly number[];
}

export interface NoCertificate {
  /** For example "Certs.Q1_all". */
  readonly module: string;
  /** The module that declares the machine, for example "Model". */
  readonly model: string;
  readonly state: string;
  readonly machine: string;
  readonly bad: string;
  /** Row 0 is the start state. */
  readonly rows: readonly CertRow[];
}

export interface TraceStep {
  readonly event: string;
  /** A closed Lean term: the state this event leads to. */
  readonly state: string;
}

export interface YesCertificate {
  readonly module: string;
  readonly model: string;
  readonly state: string;
  readonly event: string;
  readonly machine: string;
  readonly bad: string;
  readonly steps: readonly TraceStep[];
}

function rowTerm(row: CertRow): string {
  return `(Factory.Row.mk ${row.state} [${row.succ.join(", ")}])`;
}

/**
 * The subtree that holds the rows with index `a * m + b` for m = 0, 1, 2, ...: its root is row `b`,
 * its left subtree takes the odd m and its right subtree the even m above 0. `stop` cuts the
 * tree at a named constant, for the chunked shape.
 */
function tree(rows: readonly CertRow[], a: number, b: number, indent: number, stop: (a: number, b: number, level: number) => string | null, level = 0): string {
  const row = rows[b];
  if (row === undefined) return "Factory.Tree.leaf";
  const named = stop(a, b, level);
  if (named !== null) return named;
  const pad = " ".repeat(indent + 2);
  const left = tree(rows, 2 * a, a + b, indent + 2, stop, level + 1);
  const right = tree(rows, 2 * a, 2 * a + b, indent + 2, stop, level + 1);
  return `(Factory.Tree.node\n${pad}${left}\n${pad}${rowTerm(row)}\n${pad}${right})`;
}

const never = (): null => null;

function header(module: string, model: string): string {
  return `import Factory\nimport ${model}\n\nnamespace ${module}\n\n`;
}

/** The plain "no" file. */
export function noFile(c: NoCertificate): string {
  const type = `Factory.Tree (Factory.Row ${c.state})`;
  return (
    header(c.module, c.model) +
    `noncomputable def cert : ${type} :=\n  ${tree(c.rows, 1, 0, 2, never)}\n\n` +
    `theorem cert_ok : Factory.checkNever ${c.machine} ${c.bad} cert = true := by decide +kernel\n\n` +
    `theorem answer_no : Factory.Machine.Never ${c.machine} ${c.bad} :=\n` +
    `  Factory.never_of_checkNever ${c.machine} ${c.bad} cert cert_ok\n\n` +
    `end ${c.module}\n`
  );
}

/** The chunked "no" file: every subtree rooted `depth` levels below the root is checked in its own theorem. */
export function chunkedNoFile(c: NoCertificate, depth: number): string {
  if (!Number.isInteger(depth) || depth < 1) throw new RangeError("depth must be a whole number, 1 or more");
  const type = `Factory.Tree (Factory.Row ${c.state})`;
  const chunkDefs: string[] = [];
  const top = tree(c.rows, 1, 0, 2, (a, b, level) => {
    if (level !== depth) return null;
    const name = `cert_c${chunkDefs.length}`;
    chunkDefs.push(`noncomputable def ${name} : ${type} :=\n  ${tree(c.rows, a, b, 2, never)}\n\n`);
    return name;
  });
  let used = 0;
  const proof = (b: number, a: number, level: number): string => {
    if (b >= c.rows.length) return "Factory.checkRows_leaf";
    if (level === depth) return `chunk_${used++}`;
    return `(Factory.checkRows_node (by decide +kernel) ${proof(a + b, 2 * a, level + 1)} ${proof(2 * a + b, 2 * a, level + 1)})`;
  };
  const rowsProof = proof(0, 1, 0);
  const chunkTheorems = chunkDefs
    .map((_, k) => `theorem chunk_${k} : Factory.checkRows ${c.machine} ${c.bad} cert cert_c${k} = true := by decide +kernel\n\n`)
    .join("");
  return (
    header(c.module, c.model) +
    chunkDefs.join("") +
    `noncomputable def cert : ${type} :=\n  ${top}\n\n` +
    chunkTheorems +
    `theorem rows_ok : Factory.checkRows ${c.machine} ${c.bad} cert cert = true :=\n  ${rowsProof}\n\n` +
    `theorem start_ok : Factory.checkStart ${c.machine} cert = true := by decide +kernel\n\n` +
    `theorem cert_ok : Factory.checkNever ${c.machine} ${c.bad} cert = true :=\n` +
    `  Factory.checkNever_of_rows start_ok rows_ok\n\n` +
    `theorem answer_no : Factory.Machine.Never ${c.machine} ${c.bad} :=\n` +
    `  Factory.never_of_checkNever ${c.machine} ${c.bad} cert cert_ok\n\n` +
    `end ${c.module}\n`
  );
}

/** The "yes" file. */
export function yesFile(c: YesCertificate): string {
  const steps = c.steps.map((s) => `(${s.event}, ${s.state})`).join(",\n   ");
  return (
    header(c.module, c.model) +
    `noncomputable def trace : List (${c.event} × ${c.state}) :=\n  [${steps}]\n\n` +
    `theorem trace_ok : Factory.checkSometimes ${c.machine} ${c.bad} trace = true := by decide +kernel\n\n` +
    `theorem answer_yes : Factory.Machine.Sometimes ${c.machine} ${c.bad} :=\n` +
    `  Factory.sometimes_of_checkSometimes ${c.machine} ${c.bad} trace trace_ok\n\n` +
    `end ${c.module}\n`
  );
}

/** Above this many transitions a "no" certificate is written in the chunked shape. */
export function needsChunks(rows: number, events: number): boolean {
  return rows * events > 8000;
}

/** The smallest depth at which no chunk holds more than `transitionsPerChunk` transitions. */
export function chunkDepth(rows: number, events: number, transitionsPerChunk = 4000): number {
  let depth = 1;
  while ((rows * events) / 2 ** depth > transitionsPerChunk) depth += 1;
  return depth;
}
