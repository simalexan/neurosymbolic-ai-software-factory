// Rows.lean, generated from the rows and their hints, by the rows tool and by the gate, each into
// its own scratch tree, never into a component folder. One theorem per decided row, `Rows.row_<k>`:
//
//   forbidden by goal N:  Factory.Forbids <H> <C> <R> <H>.State <H>.init <H>.step Spec.GoalN Rows.calls_<k> Rows.answers_<k>
//   allowed up to n:      Factory.AllowedUpTo <H> Check.World <C> <R> <H>.State <H>.init <H>.step
//                           Check.World.calls Check.allowed <checks> Rows.bound Rows.calls_<k> Rows.answers_<k>
//
// where <checks> is `Check.ok<N>` of the one goal rows clear, or `Factory.both` of the checks of
// every goal rows clear (a goal approved without rows has no check, and is not among them).
// Each is proven from Check's theorems (`Check.goal<N>`, `Check.worlds_complete`) and closed by
// `decide +kernel` on the concrete history. The statements the gate requires are built from
// approval.json by audit-request.ts, not read from here; what this file contributes that the
// auditor does not compare is the value of `Rows.calls_<k>`, `Rows.answers_<k>` and `Rows.bound`,
// which are written from the record's validated names only (src/rows/vocab.ts), and whose
// constructors the gate holds to the frozen Spec (`spec:` lines).
import type { Manifest } from "../types.ts";
import type { FrozenRows, Hint, Row } from "./record.ts";
import { bothChecks, leanList, leanWorld } from "./vocab.ts";

export const ROWS_MODULE = "Rows";
export const CHECK_MODULE = "Check";

export function rowTheorem(k: number): string {
  return `${ROWS_MODULE}.row_${k}`;
}

export type Rendered = {
  readonly text: string;
  /** Per row, the first and last line of its definitions and theorem. */
  readonly rowLines: ReadonlyMap<number, readonly [number, number]>;
  /** Per witness, the first and last line of its definition and its check. */
  readonly witnessLines: ReadonlyMap<number, readonly [number, number]>;
};

/** The rows whose lines hold `line`, the lines of a witness included. */
export function rowsAtLine(rendered: Rendered, rows: readonly { readonly row: Row; readonly prove: Hint }[], line: number): number[] {
  const found = new Set<number>();
  for (const [k, [from, to]] of rendered.rowLines) if (line >= from && line <= to) found.add(k);
  for (const [w, [from, to]] of rendered.witnessLines) {
    if (line < from || line > to) continue;
    for (const { row, prove } of rows) if (prove.verdict === "allowed" && prove.witness === w) found.add(row.id);
  }
  return [...found];
}

/**
 * The module for `rows`, each with the verdict its hint gives. `rowed`: the goals rows clear, in
 * order; an allowed row meets the checks of exactly those. A row whose hint is `undecided` is left
 * out: nothing is proven of it.
 */
export function renderRowsModule(manifest: Manifest, record: FrozenRows, rows: readonly { readonly row: Row; readonly prove: Hint }[], rowed: readonly number[]): Rendered {
  const H = manifest.implementationType;
  const C = record.callType;
  const R = record.responseType;
  const head = `${H} ${C} ${R} ${H}.State ${H}.init ${H}.step`;
  const statementOf = (id: number): string => manifest.goals.find((goal) => goal.id === id)?.statement ?? `Spec.Goal${id}`;
  const lines: string[] = ["import Spec", "import Check", "import Factory", "", "set_option autoImplicit false", "", `namespace ${ROWS_MODULE}`, "", `def bound : Nat := ${record.bound}`, ""];
  const rowLines = new Map<number, readonly [number, number]>();
  const witnessLines = new Map<number, readonly [number, number]>();
  const used = new Set(rows.flatMap(({ prove }) => (prove.verdict === "allowed" ? [prove.witness] : [])));
  const checks = rowed.length === 0 ? null : bothChecks(rowed, R);
  for (const witness of record.witnesses) {
    if (!used.has(witness.id) || checks === null) continue;
    const start = lines.length + 1;
    const table = witness.table.map(([s, c, t, r]) => `((${s}, ${c}), (${t}, ${r}))`).join(", ");
    lines.push(`def witness_${witness.id} : ${H} :=`);
    lines.push(`  Check.machine (Factory.tableStep [${table}] (${witness.sink[0]}, ${witness.sink[1]}))`);
    lines.push("");
    lines.push(`theorem witness_${witness.id}_meets : (Check.worlds ${ROWS_MODULE}.bound).all (fun w => !Check.allowed w || ${checks} w (Factory.answers (${H}.step ${ROWS_MODULE}.witness_${witness.id}) (${H}.init ${ROWS_MODULE}.witness_${witness.id}) (Check.World.calls w))) = true := by`);
    lines.push("  decide +kernel");
    lines.push("");
    witnessLines.set(witness.id, [start, lines.length]);
  }
  for (const { row, prove } of rows) {
    if (prove.verdict === "undecided" || (prove.verdict === "allowed" && checks === null)) continue;
    const k = row.id;
    const start = lines.length + 1;
    lines.push(`def calls_${k} : List ${C} := ${leanList(row.calls)}`);
    lines.push(`def answers_${k} : List ${R} := ${leanList(row.answers)}`);
    if (prove.verdict === "forbidden") {
      lines.push(`theorem row_${k} : Factory.Forbids ${head} ${statementOf(prove.goal)} ${ROWS_MODULE}.calls_${k} ${ROWS_MODULE}.answers_${k} :=`);
      if (prove.next !== undefined) {
        // Whatever the implementation answers to one more call, the longer history breaks the goal.
        const next = prove.next;
        const calls = `(${ROWS_MODULE}.calls_${k} ++ [${next.call}])`;
        const parts = next.worlds.map((flags, i) => {
          const world = leanWorld({ calls: [...row.calls, next.call], flags });
          return `Factory.forbids_of_prefix Check.goal${prove.goal} ${calls} (${ROWS_MODULE}.answers_${k} ++ [${next.answers[i] ?? ""}]) ${row.calls.length + 1} ${world} (by decide +kernel) (by decide +kernel) (by decide +kernel)`;
        });
        lines.push(`  Factory.forbids_of_next Check.allResponses Check.allResponses_complete ${ROWS_MODULE}.calls_${k} ${ROWS_MODULE}.answers_${k} ${next.call}`);
        lines.push(`    (Factory.AllOf.mem ⟨${[...parts, "trivial"].join(",\n      ")}⟩)`);
      } else {
        const world = leanWorld({ calls: row.calls.slice(0, prove.prefix), flags: prove.world });
        lines.push(`  Factory.forbids_of_prefix Check.goal${prove.goal} ${ROWS_MODULE}.calls_${k} ${ROWS_MODULE}.answers_${k} ${prove.prefix} ${world} (by decide +kernel) (by decide +kernel) (by decide +kernel)`);
      }
    } else {
      lines.push(`theorem row_${k} : Factory.AllowedUpTo ${H} Check.World ${C} ${R} ${H}.State ${H}.init ${H}.step Check.World.calls Check.allowed ${checks ?? ""} ${ROWS_MODULE}.bound ${ROWS_MODULE}.calls_${k} ${ROWS_MODULE}.answers_${k} :=`);
      lines.push(`  Factory.allowedUpTo_of_check Check.worlds Check.worlds_complete ${ROWS_MODULE}.bound ${ROWS_MODULE}.calls_${k} ${ROWS_MODULE}.answers_${k} ${ROWS_MODULE}.witness_${prove.witness} (by decide +kernel) ${ROWS_MODULE}.witness_${prove.witness}_meets`);
    }
    lines.push("");
    rowLines.set(k, [start, lines.length]);
  }
  lines.push(`end ${ROWS_MODULE}`, "");
  return { text: lines.join("\n"), rowLines, witnessLines };
}
