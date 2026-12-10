// The text of a certificate file, exactly in the three shapes lean/README.md fixes: the "no" file,
// the chunked "no" file and the "yes" file. Pure functions from data to text: the same data gives
// the same bytes.
//
// These functions print whatever they are given. Whether a list is closed or a trace is real is
// the business of self-check.ts before a file is written, and of Lean after.
import { braun, chunkDepth, needsChunks, subtreesAt, type Braun } from "./braun.ts";

/** Every model lives in Model.lean, so every certificate imports this one module beside the library. */
export const MODEL_MODULE = "Model";

export type CertRow = {
  /** A closed Lean term of the state type. */
  readonly state: string;
  /** For each event of the machine's `events` list, in order, the index of the row it leads to. */
  readonly succ: readonly number[];
};

export type NoCertificate = {
  /** For example "Certs.Q1_all": the module and the namespace. */
  readonly module: string;
  /** The constant names from model.json: the state type, the machine, the question's predicate. */
  readonly state: string;
  readonly machine: string;
  readonly bad: string;
  /** Row 0 is the start state. */
  readonly rows: readonly CertRow[];
};

export type TraceStep = {
  /** A Lean term of the event type. */
  readonly event: string;
  /** A closed Lean term: the state this event leads to. */
  readonly state: string;
};

export type YesCertificate = {
  readonly module: string;
  readonly state: string;
  readonly event: string;
  readonly machine: string;
  readonly bad: string;
  /** Oldest event first; empty when the start state is already bad. */
  readonly steps: readonly TraceStep[];
};

const LEAF = "Factory.Tree.leaf";

function header(module: string): string {
  return `import Factory\nimport ${MODEL_MODULE}\n\nnamespace ${module}\n\n`;
}

function rowTerm(row: CertRow): string {
  return `(Factory.Row.mk ${row.state} [${row.succ.join(", ")}])`;
}

function rowAt(rows: readonly CertRow[], index: number): CertRow {
  const row = rows[index];
  if (row === undefined) throw new RangeError("the tree names a row the list does not hold");
  return row;
}

/** A subtree as Lean text. `named` replaces a subtree by a name: the chunked shape cuts the tree there. */
function treeText(tree: Braun, rows: readonly CertRow[], indent: number, named: (tree: Exclude<Braun, null>) => string | null): string {
  if (tree === null) return LEAF;
  const name = named(tree);
  if (name !== null) return name;
  const pad = " ".repeat(indent + 2);
  const left = treeText(tree.left, rows, indent + 2, named);
  const right = treeText(tree.right, rows, indent + 2, named);
  return `(Factory.Tree.node\n${pad}${left}\n${pad}${rowTerm(rowAt(rows, tree.index))}\n${pad}${right})`;
}

const whole = (): null => null;

function treeType(c: NoCertificate): string {
  return `Factory.Tree (Factory.Row ${c.state})`;
}

function answerNo(c: NoCertificate): string {
  return `theorem answer_no : Factory.Machine.Never ${c.machine} ${c.bad} :=\n  Factory.never_of_checkNever ${c.machine} ${c.bad} cert cert_ok\n\nend ${c.module}\n`;
}

/** The "no" file: one tree, one check. */
export function noFile(c: NoCertificate): string {
  return (
    header(c.module) +
    `noncomputable def cert : ${treeType(c)} :=\n  ${treeText(braun(c.rows.length), c.rows, 2, whole)}\n\n` +
    `theorem cert_ok : Factory.checkNever ${c.machine} ${c.bad} cert = true := by decide +kernel\n\n` +
    answerNo(c)
  );
}

/** The proof that every row passes: it mirrors the top of the tree and names the chunk theorems below it. */
function rowsProof(tree: Braun, chunkOf: ReadonlyMap<Braun, number>): string {
  if (tree === null) return "Factory.checkRows_leaf";
  const chunk = chunkOf.get(tree);
  if (chunk !== undefined) return `chunk_${chunk}`;
  return `(Factory.checkRows_node (by decide +kernel) ${rowsProof(tree.left, chunkOf)} ${rowsProof(tree.right, chunkOf)})`;
}

/**
 * The chunked "no" file: the same tree, with every subtree rooted `depth` levels below the root
 * as a definition of its own and checked in a theorem of its own, so the kernel's memory is
 * bounded by one chunk.
 */
export function chunkedNoFile(c: NoCertificate, depth: number): string {
  if (!Number.isSafeInteger(depth) || depth < 1) throw new RangeError("the chunk depth must be a whole number from 1 up");
  const tree = braun(c.rows.length);
  const chunks = subtreesAt(tree, depth);
  const chunkOf = new Map<Braun, number>(chunks.map((chunk, k) => [chunk, k]));
  const named = (subtree: Exclude<Braun, null>): string | null => {
    const k = chunkOf.get(subtree);
    return k === undefined ? null : `cert_c${k}`;
  };
  return (
    header(c.module) +
    chunks.map((chunk, k) => `noncomputable def cert_c${k} : ${treeType(c)} :=\n  ${treeText(chunk, c.rows, 2, whole)}\n\n`).join("") +
    `noncomputable def cert : ${treeType(c)} :=\n  ${treeText(tree, c.rows, 2, named)}\n\n` +
    chunks.map((_, k) => `theorem chunk_${k} : Factory.checkRows ${c.machine} ${c.bad} cert cert_c${k} = true := by decide +kernel\n\n`).join("") +
    `theorem rows_ok : Factory.checkRows ${c.machine} ${c.bad} cert cert = true :=\n  ${rowsProof(tree, chunkOf)}\n\n` +
    `theorem start_ok : Factory.checkStart ${c.machine} cert = true := by decide +kernel\n\n` +
    `theorem cert_ok : Factory.checkNever ${c.machine} ${c.bad} cert = true :=\n  Factory.checkNever_of_rows start_ok rows_ok\n\n` +
    answerNo(c)
  );
}

/** The "no" file in the shape its size calls for. `events` is the number of events of the machine. */
export function noFileFor(c: NoCertificate, events: number): string {
  return needsChunks(c.rows.length, events) ? chunkedNoFile(c, chunkDepth(c.rows.length, events)) : noFile(c);
}

/** The "yes" file: the trace, one pair per event. */
export function yesFile(c: YesCertificate): string {
  const pairs = c.steps.map((step) => `(${step.event}, ${step.state})`).join(",\n   ");
  return (
    header(c.module) +
    `noncomputable def trace : List (${c.event} × ${c.state}) :=\n  [${pairs}]\n\n` +
    `theorem trace_ok : Factory.checkSometimes ${c.machine} ${c.bad} trace = true := by decide +kernel\n\n` +
    `theorem answer_yes : Factory.Machine.Sometimes ${c.machine} ${c.bad} :=\n` +
    `  Factory.sometimes_of_checkSometimes ${c.machine} ${c.bad} trace trace_ok\n\n` +
    `end ${c.module}\n`
  );
}
