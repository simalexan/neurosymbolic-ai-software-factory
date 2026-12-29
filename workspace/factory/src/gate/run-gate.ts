// The gate: its checks in a fixed order, and a verdict that is green only when every line is ok.
//
// The order: toolchain, kit, layout, manifest, frozen, approval, sentences, scan, table, observed
// (connect gate only), build, audit (with the auditor's own lines), kernel, kernel-independent,
// frozen-after, and then goals, wrong-versions and rows (proof gate), answers (evidence gate) or
// observed-goals (connect gate).
//
// What a green verdict claims. For the files whose hashes make up `inputs`: the frozen files are
// the ones frozen.sha256 records, and approval.json records the same files and the behaviour rows
// the goals were cleared through, each of which Lean decides again as it was answered; Table.lean, when
// there is one, is the generated text; for the connect gate, Observed.lean is the text generated
// from connect/observed.json, whose abstraction is the approved one; the folder holds nothing the
// closed world forbids; the gate
// compiled those files itself, in an empty tree, with the pinned Lean; and in the compiled
// modules each theorem the manifest names exists with exactly the approved statement, rests on
// Lean's three standard axioms only, and is accepted by Lean's kernel a second time.
//
// Under which assumptions: the toolchain under ELAN_HOME is the real one; the kit's own files are
// the ones kit.sha256 records, and that record and this program were not tampered with; Lean's
// kernel is sound (the paranoid level asks four other kernels, and Doppio on x86-64 Linux).
//
// What it leaves out: whether the goals say enough, whether the model matches the world, the
// production code (the connect gate runs none: whether connect/observed.json is what production
// does is the CI re-run's, bin/observe.ts --check), and anything a process with the same user's
// rights does to this program.
//
// It makes no judgement call and repairs nothing. A check whose precondition failed is not run
// and says so; every other check runs whatever failed before it.
import { homedir } from "node:os";
import { join } from "node:path";
import { componentModules, frozenModules } from "../component/modules.ts";
import { componentsDir, workspaceRoot } from "../component/workspace.ts";
import type { Check, GateName, Verdict } from "../types.ts";
import { compareCodeUnits } from "../util/paths.ts";
import { transientDir } from "../util/transient-dir.ts";
import { runAudit } from "./audit.ts";
import { requestFor, type AuditRequest } from "./audit-request.ts";
import { kitLibraryModules, runBuild, writeBuildTree, type BuildResult } from "./build.ts";
import { listingChanges, readComponent } from "./component-inputs.ts";
import { count, firstOf, notRun, scrubber } from "./detail.ts";
import { askDoppio, withDoppio } from "./doppio.ts";
import { elanHome } from "./hermetic.ts";
import { changedInputs, inputLines, inputsDigest, readInput, textOf, type InputFile } from "./inputs.ts";
import { EXPORT_FILE, runIndependentKernels, SKIPPED_AT_STANDARD } from "./kernel-independent.ts";
import { runKernel } from "./kernel.ts";
import { checkKit, listKitFiles, readKit } from "./kit-files.ts";
import { connectOutcome, evidenceOutcome, obligationPassed, proofOutcome } from "./outcome.ts";
import { DOPPIO_FILE, DOPPIO_SHA256 } from "./pins.ts";
import { approvalCheck, expectedDocStrings, frozenCheck, layoutCheck, manifestCheck, observedCheck, scanCheck, sentencesCheck, snapshotFiles, tableCheck } from "./text-checks.ts";
import { checkToolchain } from "./toolchain.ts";
import { createTree, hermeticOf, removeTree, writeInto, type Tree } from "./tree.ts";
import { assembleVerdict } from "./verdict.ts";
import { readApproval } from "../readback/approval.ts";
import { specWorldFields } from "../rows/check-text.ts";
import { buildWithRows, rowsToProve } from "../rows/gate.ts";
import { CHECK_MODULE } from "../rows/lean.ts";
import type { ApprovedRows } from "./outcome.ts";

/** Where things are. The command line sets `components` only; tests point `kit` and `transient` at copies. */
export type GatePaths = {
  /** The folder that holds lean-toolchain. */
  readonly workspace: string;
  /** The kit folder: lean/, audit/, src/gate/lean/ and kit.sha256. */
  readonly kit: string;
  readonly components: string;
  /** The gate's trees are made under <transient>/build/. */
  readonly transient: string;
  readonly elanHome: string;
};

export type GateRequest = {
  readonly gate: GateName;
  readonly component: string;
  readonly paranoid: boolean;
  /** Keep the temporary tree for inspection. Changes no check. */
  readonly keep: boolean;
};

export type GateRun = { readonly verdict: Verdict; readonly keptTree: string | null };

export function defaultPaths(componentsDirOverride?: string): GatePaths {
  const workspace = workspaceRoot();
  return { workspace, kit: join(workspace, "factory"), components: componentsDir(componentsDirOverride), transient: transientDir(), elanHome: elanHome() };
}

const TOOLCHAIN_FILE = "lean-toolchain";
const INPUT_LIST = "inputs.sha256";

function judge(request: GateRequest, paths: GatePaths, tree: Tree): Verdict {
  const { gate, component } = request;
  const hermetic = hermeticOf(tree, paths.elanHome);
  const liveDir = join(paths.components, component);
  const checks: Check[] = [];

  // Every input is read here, once. From now on the gate works on these bytes.
  const toolchainFile = readInput(join(paths.workspace, TOOLCHAIN_FILE), TOOLCHAIN_FILE);
  const kit = readKit(paths.kit);
  const kitListing = listKitFiles(paths.kit);
  const read = readComponent(liveDir, component, gate, tree.snapshot);
  const inputs: InputFile[] = [...("file" in toolchainFile ? [toolchainFile.file] : []), ...(kit.record === null ? [] : [kit.record]), ...kit.files, ...read.files.values()];
  writeInto(tree.root, INPUT_LIST, inputLines(inputs));

  // toolchain
  const toolchain = checkToolchain("file" in toolchainFile ? textOf(toolchainFile.file) : null, hermetic, tree.root);
  checks.push(toolchain.check);
  const scrub = scrubber([
    { path: tree.root, word: "<tree>" },
    { path: toolchain.sysroot ?? "", word: "<toolchain>" },
    { path: paths.elanHome, word: "<elan>" },
    { path: homedir(), word: "<home>" },
  ]);

  // kit
  const kitCheck = checkKit(kit);
  checks.push({ id: "kit", ok: kitCheck.ok, detail: kitCheck.detail });

  // layout, manifest, frozen, approval, sentences, scan, table: text only, read from the snapshot.
  const manifests = manifestCheck(tree.snapshot, gate);
  const files = snapshotFiles(tree.snapshot, manifests.manifest);
  // The evidence gate's model also says which certificate files the folder may hold.
  checks.push(layoutCheck(read, component, tree.snapshot, files, manifests.model));
  checks.push(manifests.check);
  checks.push(frozenCheck(tree.snapshot, manifests.manifest));
  // Straight after `frozen`: that check says the files are the recorded ones, this one that the record is the approved one.
  checks.push(approvalCheck(tree.snapshot));
  // The rows the person answered before the freeze, from approval.json and nothing else (rows.json can change after it).
  const approvalRead = readApproval(tree.snapshot);
  const approved: ApprovedRows = approvalRead.ok ? { state: "rows", rows: approvalRead.value.rows } : { state: "unread" };
  let droppedRows: ReadonlyMap<number, string> = new Map();
  checks.push(sentencesCheck(tree.snapshot));
  const scan = scanCheck(read);
  checks.push(scan);
  // Last of the text checks, before the build compiles Table.lean. It blocks no build: scanned as
  // a written file, Table.lean is safe to compile whatever it holds; a failure breaks the ground
  // every theorem stands on, like any other failing check that is not a theorem's own line.
  checks.push(tableCheck(read));
  // The connect gate's own text check: Observed.lean is the table of connect/observed.json, and the
  // abstraction is the approved one. Like `table`, it blocks no build: scanned as a written file,
  // Observed.lean is safe to compile whatever it holds, and a failure breaks the ground.
  if (gate === "connect") checks.push(observedCheck(read, manifests.manifest));

  // build. The gate elaborates nothing the scan refused and nothing built on a kit it cannot vouch for.
  const modules = componentModules(files, gate);
  const blockers: string[] = [];
  if (!toolchain.check.ok || toolchain.sysroot === null) blockers.push("toolchain");
  if (!kitCheck.ok) blockers.push("kit");
  if (read.readProblems.length > 0) blockers.push("layout");
  if (!scan.ok) blockers.push("scan");
  let build: BuildResult | null = null;
  if (blockers.length > 0) checks.push({ id: "build", ok: false, detail: notRun(blockers) });
  else if (modules.length === 0) checks.push({ id: "build", ok: false, detail: "the component folder holds no Lean module for this gate to compile" });
  else {
    writeBuildTree(tree, component, modules, files, read, kit);
    // The rows frozen with the goals: Rows.lean is rendered from approval.json into the gate's own
    // tree and nowhere else (src/rows/gate.ts). A row whose theorem no longer compiles is left out
    // and the build run again, so that its own obligation fails and the ground stays whole. With no
    // row to decide, or no Check to decide it from, nothing is rendered: the rows' own lines say so.
    if (gate === "proof" && approved.state === "rows" && manifests.manifest !== null && modules.includes(CHECK_MODULE) && rowsToProve(manifests.manifest, approved.rows).length > 0) {
      const built = buildWithRows(tree, hermetic, scrub, component, modules, kitLibraryModules(kit), manifests.manifest, approved.rows);
      build = built.build;
      droppedRows = built.dropped;
      if (built.modules.length > modules.length) modules.push(...built.modules.slice(modules.length));
    } else {
      build = runBuild(tree, hermetic, scrub, modules, kitLibraryModules(kit));
    }
    checks.push(build.check);
  }
  const sysroot = toolchain.sysroot;
  const built = build !== null && build.check.ok && sysroot !== null ? { kitCompiled: build.kitCompiled, sysroot } : null;

  // audit: one line for the run, then the auditor's own lines.
  let auditRequest: AuditRequest | null = null;
  if (built === null) checks.push({ id: "audit", ok: false, detail: notRun(["build"]) });
  else {
    // The request comes from the manifest files and the keyword lines of the frozen Spec.lean, and from nothing else.
    const docs = expectedDocStrings(tree.snapshot);
    auditRequest =
      manifests.check.ok && manifests.manifest !== null && manifests.wrong !== null
        ? requestFor(gate, manifests.manifest, manifests.wrong, manifests.model, { componentModules: modules, frozenModules: frozenModules(files), docConstants: [...docs.keys()] }, approved.state === "rows" ? approved.rows : null)
        : null;
    if (auditRequest === null) checks.push({ id: "audit", ok: false, detail: notRun(["manifest"]) });
    else checks.push(...runAudit(tree, hermetic, built.sysroot, kit, built.kitCompiled, auditRequest, docs, scrub));
  }

  // kernel
  checks.push(built === null ? { id: "kernel", ok: false, detail: notRun(["build"]) } : runKernel(tree, hermetic, built.sysroot, modules, scrub));

  // kernel-independent
  if (!request.paranoid) checks.push({ id: "kernel-independent", ok: true, detail: SKIPPED_AT_STANDARD });
  else if (built === null) checks.push({ id: "kernel-independent", ok: false, detail: notRun(["build"]) });
  else {
    const audited = (auditRequest?.obligations ?? []).filter((obligation) => obligationPassed(checks, obligation.id)).map((obligation) => obligation.theorem);
    const six = runIndependentKernels(tree, hermetic, built.sysroot, kit, modules, audited, scrub, process.platform);
    // Last, on the export the gate has read back and the six kernels have accepted: Doppio accepts an empty file.
    checks.push(withDoppio(six, process.platform, process.arch, () => askDoppio(join(paths.kit, DOPPIO_FILE), DOPPIO_SHA256, tree, join(tree.root, EXPORT_FILE), scrub)));
  }

  // frozen-after: every input still hashes to what was read, and no source file came or went.
  const changed = [...changedInputs(inputs), ...listingChanges(liveDir, read)];
  const kitNow = listKitFiles(paths.kit);
  if (kitNow.join("\n") !== kitListing.join("\n")) changed.push("the list of kit source files changed while the gate ran");
  checks.push(
    changed.length === 0
      ? { id: "frozen-after", ok: true, detail: `${count(inputs.length, "input file")} still hash to what the gate read before the build` }
      : { id: "frozen-after", ok: false, detail: firstOf(changed.sort(compareCodeUnits)) },
  );

  // goals and wrong-versions, answers, or observed-goals
  const parts = { component, gate, level: request.paranoid ? ("paranoid" as const) : ("standard" as const), lean: toolchain.lean, inputs: inputsDigest(inputs) };
  if (gate === "connect") {
    const outcome = connectOutcome(manifests.manifest, checks);
    return assembleVerdict({ ...parts, checks: [...checks, ...outcome.checks], goals: [], wrong: [], answers: [], observed: outcome.observed });
  }
  if (gate === "proof") {
    const outcome = proofOutcome(manifests.manifest, manifests.wrong, checks, approved, droppedRows, specWorldFields(tree.snapshot));
    return assembleVerdict({ ...parts, checks: [...checks, ...outcome.checks], goals: outcome.goals, wrong: outcome.wrong, answers: [] });
  }
  const outcome = evidenceOutcome(manifests.model, checks);
  return assembleVerdict({ ...parts, checks: [...checks, ...outcome.checks], goals: [], wrong: [], answers: outcome.answers });
}

/**
 * Runs one gate over one component and answers with its verdict. Throws only when the gate could
 * not run at all (the temporary tree cannot be made or written); everything else is a check line.
 */
export function runGate(request: GateRequest, paths: GatePaths): GateRun {
  const tree = createTree(paths.transient, request.component);
  try {
    return { verdict: judge(request, paths, tree), keptTree: request.keep ? tree.root : null };
  } finally {
    if (!request.keep) removeTree(tree);
  }
}
