// The probe: before proving, test each goal on the implementation, on the implementation with each
// rule removed and on each wrong version, over every history up to a bound, in compiled Lean.
//
// How. A scratch tree built the way `make build` builds (src/rows/scratch.ts) compiles Spec,
// Check, Impl and Wrong; a kit-written driver, run with `lean --run` in that tree and nowhere
// else, walks `Check.worlds k` shortest first and prints, per (goal, implementation), the first
// world the check admits on which `Check.ok<N>` fails the implementation's answers. Each such
// history then becomes a theorem, `¬ <goal statement> <implementation>`, by `Factory.not_of_check`
// and `decide +kernel`, compiled in the same tree: a counterexample is printed as checked only once
// Lean accepted that theorem. Only goals with a check in Check.lean are probed.
//
// WHAT IT CLAIMS. A counterexample line is a theorem Lean checked in a scratch tree; the gate has
// not audited it until the writer puts it into a component file the gate reads (Wrong.lean, or
// `Verdict.goal<N>_refuted`). "No counterexample up to k calls" is the tool's claim and nothing
// more: it never reaches REPORT.md and is never evidence that a goal holds.
//
// What it runs. The driver runs the component's own compiled Lean (the writer's Impl, Check and
// Wrong) after the scan, as `make build` compiles it: no TypeScript of the component.
import { join } from "node:path";
import { readManifest, readModelFile, readWrongVersions } from "../component/manifest.ts";
import { readTextFile } from "../component/read-text.ts";
import { next, withNext, type Next } from "../readback/direction.ts";
import type { GatePaths } from "../gate/run-gate.ts";
import { stripComments } from "../scan/strip-comments.ts";
import type { ExitCode } from "../types.ts";
import { checkedGoals } from "./check-text.ts";
import { CHECK_MODULE } from "./lean.ts";
import { buildScratch, dropScratch, rebuildWith, runDriver } from "./scratch.ts";
import { leanWorld, parseNames, parseWorld, rowWords } from "./vocab.ts";

export const DEFAULT_PROBE_BOUND = 6;
export const MAX_PROBE_BOUND = 16;

export type ProbeOptions = { readonly bound: number; readonly keep: boolean; readonly extra: readonly string[] };
export type ProbeOutcome = { readonly code: ExitCode; readonly lines: readonly string[] };

type Target = { readonly label: string; readonly term: string; readonly kind: "implementation" | "rule removed" | "wrong version" | "named"; readonly rule?: string; readonly goal?: number };

function implCode(dir: string): string {
  const impl = readTextFile(join(dir, "Impl.lean"), "Impl.lean");
  return impl.kind === "text" ? stripComments(impl.text) : "";
}

/**
 * The rules that can be switched off one at a time: model.json's switches of kind `rule`, or the
 * constructors of `inductive Rule` in Impl.lean; none when Impl.lean has no `handlerWithout`.
 */
function ruleNames(dir: string): string[] {
  const code = implCode(dir);
  if (!/\bdef\s+handlerWithout\b/.test(code)) return [];
  const model = readModelFile(dir);
  if (model.ok && model.value !== null) {
    const rules = model.value.switches.filter((entry) => entry.kind === "rule").map((entry) => entry.id);
    if (rules.length > 0) return rules;
  }
  const block = /inductive\s+Rule\s+where([\s\S]*?)(?:\n\s*deriving|\n\s*\n|$)/.exec(code);
  if (block === null) return [];
  return [...(block[1] ?? "").matchAll(/^\s*\|\s*([A-Za-z_][A-Za-z0-9_]*)/gm)].map((match) => match[1] ?? "").filter((name) => name !== "");
}

function targetsOf(dir: string, implementation: string, extra: readonly string[], hasWrong: boolean): Target[] {
  const targets: Target[] = [{ label: implementation, term: implementation, kind: "implementation" }];
  for (const rule of ruleNames(dir)) targets.push({ label: `Impl.handlerWithout [${rule}]`, term: `(Impl.handlerWithout [Impl.Rule.${rule}])`, kind: "rule removed", rule });
  const wrong = readWrongVersions(dir);
  if (hasWrong && wrong.ok) for (const entry of wrong.value.wrong) targets.push({ label: entry.implementation, term: entry.implementation, kind: "wrong version", goal: entry.goal });
  for (const name of extra) targets.push({ label: name, term: name, kind: "named" });
  return targets;
}

function imports(targets: readonly Target[]): string[] {
  return ["import Spec", "import Check", "import Impl", ...(targets.some((target) => target.kind === "wrong version" || target.term.startsWith("Wrong.")) ? ["import Wrong"] : [])];
}

export function probeDriver(implementationType: string, targets: readonly Target[], goals: readonly number[]): string {
  return [
    ...imports(targets),
    "",
    `def handlers : List (String × ${implementationType}) := [`,
    targets.map((target) => `  (${JSON.stringify(target.label)}, ${target.term})`).join(",\n"),
    "]",
    "",
    "def main (args : List String) : IO Unit := do",
    "  let k := (args.head? >>= String.toNat?).getD 6",
    "  let ws := Check.worlds k",
    "  IO.println s!\"N\\t{ws.length}\"",
    "  for (name, h) in handlers do",
    ...goals.flatMap((goal) => [
      `    match ws.find? (fun w => Check.allowed w && !Check.ok${goal} w (Factory.answers h.step h.init w.calls)) with`,
      `    | some w => IO.println s!"X\\t{name}\\t${goal}\\t{(repr w).pretty 100000}\\t{(repr (Factory.answers h.step h.init w.calls)).pretty 100000}"`,
      `    | none => IO.println s!"O\\t{name}\\t${goal}"`,
    ]),
    "",
  ].join("\n");
}

function slug(label: string): string {
  return label.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

/** The proof of `¬ <goal> <implementation>` from one history: what a writer pastes into Wrong.lean or Verdict.lean. */
export function refutationProof(goal: number, term: string, world: string): string {
  return `Factory.not_of_check Check.goal${goal} ${term} ${world} (by decide +kernel) (by decide +kernel)`;
}

type Found = { readonly target: Target; readonly goal: number; readonly world: string; readonly answers: readonly string[] };

export function probe(component: string, paths: GatePaths, options: ProbeOptions): ProbeOutcome {
  const dir = join(paths.components, component);
  const manifest = readManifest(dir);
  if (!manifest.ok) return { code: 1, lines: [`REFUSED ${withNext(`probe factory.json cannot be used: ${manifest.problems[0] ?? ""}`, next("writer", "repairs factory.json (check-spec lists every problem)"))}`] };
  const statementOf = (goal: number): string => manifest.value.goals.find((entry) => entry.id === goal)?.statement ?? `Spec.Goal${goal}`;
  const goalIds = manifest.value.goals.map((goal) => goal.id);
  const goals = checkedGoals(dir).filter((goal) => goalIds.includes(goal));
  const unprobed = goalIds.filter((goal) => !goals.includes(goal));
  const notes = unprobed.map((goal) => `note goal ${goal} has no check in Check.lean (Check.ok${goal}), so the probe does not test it`);
  if (goals.length === 0) return { code: 1, lines: [...notes, `REFUSED ${withNext(`probe no goal of ${component} has a check in Check.lean`, next("writer", "writes Check.lean with Check.ok<N> and Check.goal<N> for each goal that fits the row form (factory-writing says how)"))}`] };
  const scratch = buildScratch(component, paths, ["Spec", CHECK_MODULE, "Impl", "Wrong"]);
  const lines = [...scratch.lines, ...notes];
  try {
    if (!scratch.ok) return { code: 1, lines: [...lines, withNext("PROBE not run: the scratch build failed", next("writer", `makes Spec, Check, Impl and Wrong compile (make build COMPONENT=${component})`))] };
    if (!scratch.modules.includes("Impl")) return { code: 1, lines: [...lines, withNext("PROBE not run: there is no Impl.lean to probe", next("writer", "writes Impl.lean"))] };
    const targets = targetsOf(dir, manifest.value.implementation, options.extra, scratch.modules.includes("Wrong"));
    const run = runDriver(scratch, "ProbeMain", probeDriver(manifest.value.implementationType, targets, goals), [String(options.bound)]);
    if (!run.ok) return { code: 1, lines: [...lines, withNext(`PROBE not run: the driver failed: ${run.problem ?? ""}`, next("writer", "checks that Check.lean declares Check.worlds, Check.allowed and Check.ok<N> for every goal with a check, and that every implementation probed has the implementation type"))] };
    const found: Found[] = [];
    const none: { target: Target; goal: number }[] = [];
    let worlds = 0;
    for (const raw of run.stdout.split("\n")) {
      const parts = raw.split("\t");
      if (parts[0] === "N") worlds = Number(parts[1]);
      const target = targets.find((candidate) => candidate.label === parts[1]);
      if (target === undefined) continue;
      if (parts[0] === "X") found.push({ target, goal: Number(parts[2]), world: parts[3] ?? "", answers: parseNames(parts[4] ?? "") ?? [] });
      else if (parts[0] === "O") none.push({ target, goal: Number(parts[2]) });
    }
    // Every counterexample becomes a theorem, compiled in the same tree.
    const theorems = found.map((entry) => ({ entry, world: parseWorld(entry.world), name: `goal${entry.goal}_${slug(entry.target.label)}` }));
    const module = [
      ...imports(targets),
      "import Factory",
      "",
      "namespace ProbeCex",
      "",
      ...theorems.flatMap(({ entry, world, name }) => (world === null ? [] : [`theorem ${name} : ¬ ${statementOf(entry.goal)} ${entry.target.term} :=`, `  ${refutationProof(entry.goal, entry.target.term, leanWorld(world))}`, ""])),
      "end ProbeCex",
      "",
    ].join("\n");
    const checked = theorems.length === 0 ? scratch : rebuildWith(scratch, [{ module: "ProbeCex", text: module }]);
    const failedLines = new Set(checked.messages.filter((message) => message.severity === "error" && message.file.endsWith("ProbeCex.lean")).map((message) => message.line));
    const moduleLines = module.split("\n");
    const out: string[] = [];
    let problems = 0;
    for (const { entry, world, name } of theorems) {
      const at = moduleLines.findIndex((text) => text.startsWith(`theorem ${name} `)) + 1;
      const words = world === null ? entry.world : rowWords(world.flags, world.calls, entry.answers);
      const accepted = world !== null && (checked.ok || (!failedLines.has(at) && !failedLines.has(at + 1)));
      if (accepted && world !== null) {
        out.push(`probe goal ${entry.goal}, ${entry.target.label}: counterexample ${words}; checked by Lean in a scratch tree: ¬ ${statementOf(entry.goal)} ${entry.target.term}`);
        out.push(`  proof: ${refutationProof(entry.goal, entry.target.term, leanWorld(world))}`);
      } else {
        problems += 1;
        out.push(`FAIL probe goal ${entry.goal}, ${entry.target.label}: the driver found ${words}, and Lean did not accept the theorem; next: the writer checks that Check.goal${entry.goal} and Check.ok${entry.goal} are the ones the driver ran`);
      }
    }
    for (const entry of none) out.push(`probe goal ${entry.goal}, ${entry.target.label}: no counterexample up to ${options.bound} calls (${worlds} worlds): the tool's claim, never evidence`);
    // What the writer or the person does next.
    const nexts: Next[] = [];
    const broken = found.filter((entry) => entry.target.kind === "implementation");
    if (broken.length > 0) nexts.push(next("writer", `fixes Impl.lean: ${broken.length === 1 ? "goal" : "goals"} ${broken.map((entry) => entry.goal).join(", ")} ${broken.length === 1 ? "is" : "are"} refuted for this implementation by a history Lean checked; a goal false for any code is proven so instead (Verdict.goal<N>_false)`));
    for (const target of targets.filter((candidate) => candidate.kind === "wrong version")) {
      if (!found.some((entry) => entry.target === target && entry.goal === target.goal)) nexts.push(next("writer", `looks again at ${target.label}: the probe found no history up to ${options.bound} calls on which it breaks goal ${target.goal ?? "?"}`));
    }
    for (const target of targets.filter((candidate) => candidate.kind === "rule removed")) {
      if (!found.some((entry) => entry.target === target)) nexts.push(next("person", `hears that rule ${target.rule ?? ""} holds up no goal up to ${options.bound} calls (the tool's claim): dead code, a weak goal or a gap in the world`));
    }
    const summary = `PROBE ${component}: ${found.length - problems} ${found.length - problems === 1 ? "counterexample" : "counterexamples"} checked by Lean, ${none.length} ${none.length === 1 ? "pair" : "pairs"} with none up to ${options.bound} calls (the tool's claim); ${targets.length} implementations, ${goals.length} ${goals.length === 1 ? "goal" : "goals"}`;
    const last = nexts.reduce((text, direction) => withNext(text, direction), summary);
    return { code: problems > 0 || broken.length > 0 ? 1 : 0, lines: [...lines, ...out, last] };
  } finally {
    dropScratch(scratch, options.keep);
  }
}
