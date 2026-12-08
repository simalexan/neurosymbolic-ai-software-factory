// The proof gate's part in rows. From approval.json alone (never from rows.json, which can change
// after the freeze): which frozen rows the gate decides again, the Rows.lean it renders for them
// into its own tree, and the build that leaves out a row whose theorem no longer compiles, so that
// the row's own obligation fails and the rest of the gate's lines stay whole.
//
// TRUSTED, with audit-request.ts's `rowsObligations` and outcome.ts's `rows` check: which rows are
// held to which statement. The statement itself is built from the person's frozen answer and the
// frozen goals; the hint only says how to prove it, and a wrong hint only fails.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { renderLakefile } from "../component/lakefile.ts";
import { runBuild, type BuildResult } from "../gate/build.ts";
import type { Scrub } from "../gate/detail.ts";
import type { Hermetic } from "../gate/hermetic.ts";
import type { Tree } from "../gate/tree.ts";
import { scanLean } from "../scan/scan-lean.ts";
import type { Manifest } from "../types.ts";
import { renderRowsModule, rowsAtLine, ROWS_MODULE } from "./lean.ts";
import { effectiveSays, rowedGoals, type FrozenRows, type Hint, type Row } from "./record.ts";

export type ToProve = { readonly row: Row; readonly prove: Hint };

/**
 * The frozen rows the gate decides again: answered, decided by Lean at the freeze, and agreeing with
 * the answer that counts (a row that does not is a problem of the `approval` check, not a theorem).
 * A forbidden row must name a goal rows clear.
 */
export function rowsToProve(manifest: Manifest, rows: FrozenRows): ToProve[] {
  const rowed = rowedGoals(manifest.goals.map((goal) => goal.id), rows);
  return rows.rows.flatMap((row) => {
    const hint = row.lean;
    if (hint === null || hint.verdict === "undecided" || effectiveSays(row) !== hint.verdict) return [];
    if (hint.verdict === "forbidden" && !rowed.includes(hint.goal)) return [];
    return [{ row, prove: hint }];
  });
}

/** Every constructor of the call and answer types the rendered rows name: each must be declared in the frozen Spec. */
export function rowConstructors(rows: FrozenRows, proven: readonly ToProve[]): string[] {
  const names = new Set<string>();
  const used = new Set<number>();
  for (const { row, prove } of proven) {
    for (const name of [...row.calls, ...row.answers]) names.add(name);
    if (prove.verdict === "forbidden" && prove.next !== undefined) for (const name of [prove.next.call, ...prove.next.answers]) names.add(name);
    if (prove.verdict === "allowed") used.add(prove.witness);
  }
  for (const witness of rows.witnesses) {
    if (!used.has(witness.id)) continue;
    for (const [, c, , r] of witness.table) {
      names.add(c);
      names.add(r);
    }
    names.add(witness.sink[1]);
  }
  return [...names].sort();
}

export type RowsBuild = {
  readonly build: BuildResult;
  /** The modules built: the component's and Rows. */
  readonly modules: readonly string[];
  /** Rows left out because their theorem did not compile, each with the first message about it. */
  readonly dropped: ReadonlyMap<number, string>;
};

const ROUNDS = 4;

/**
 * Renders Rows.lean into the tree's component folder, writes the lakefile with it, and builds. A
 * failed build is built again without the rows its errors in Rows.lean belong to, at most ROUNDS
 * times; a build that fails with no error in a row's lines is returned as it is. The rendered text is scanned
 * as a written file first; a finding stops the rows (every row is left out with the finding).
 */
export function buildWithRows(tree: Tree, hermetic: Hermetic, scrub: Scrub, component: string, modules: readonly string[], kitModules: readonly string[], manifest: Manifest, rows: FrozenRows): RowsBuild {
  const rowed = rowedGoals(manifest.goals.map((goal) => goal.id), rows);
  const all = [...modules, ROWS_MODULE];
  const dropped = new Map<number, string>();
  let keep = rowsToProve(manifest, rows);
  let build: BuildResult | null = null;
  for (let round = 0; round < ROUNDS; round += 1) {
    const rendered = renderRowsModule(manifest, rows, keep, rowed);
    const finding = scanLean(rendered.text, "written")[0];
    if (finding !== undefined) {
      for (const { row } of keep) dropped.set(row.id, `the scan refused the rendered Rows.lean: ${finding.rule} ${finding.message}`);
      keep = [];
      continue;
    }
    writeFileSync(join(tree.component, `${ROWS_MODULE}.lean`), rendered.text);
    writeFileSync(join(tree.component, "lakefile.toml"), renderLakefile(component, all));
    build = runBuild(tree, hermetic, scrub, all, kitModules);
    if (build.check.ok) break;
    // Rows whose lines hold an error are left out and the build runs again. An error elsewhere stays:
    // the next build fails on it alone, and the build line then names the writer's file, not a row.
    const errors = build.messages.filter((message) => message.severity === "error" && message.file.endsWith(`${ROWS_MODULE}.lean`));
    if (errors.length === 0) break;
    const failing = new Set<number>();
    for (const message of errors) {
      for (const k of rowsAtLine(rendered, keep, message.line)) {
        failing.add(k);
        if (!dropped.has(k)) dropped.set(k, `Rows.lean:${message.line}: ${message.text.slice(0, 200)}`);
      }
    }
    if (failing.size === 0) break;
    keep = keep.filter(({ row }) => !failing.has(row.id));
  }
  if (build === null) {
    // Every round was stopped by the scan: build the component's modules without rows.
    writeFileSync(join(tree.component, "lakefile.toml"), renderLakefile(component, modules));
    return { build: runBuild(tree, hermetic, scrub, modules, kitModules), modules, dropped };
  }
  return { build, modules: all, dropped };
}
