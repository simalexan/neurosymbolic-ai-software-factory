// The checks that read text and run no Lean: layout, manifest, frozen, approval, sentences, scan, table,
// and the connect gate's observed.
// Each one calls the part of the kit that owns the rule and reads the gate's snapshot, so all of
// them judge the very bytes the build compiles.
import { listComponentFiles, type ComponentFile } from "../component/files.ts";
import { checkLakefile } from "../component/lakefile.ts";
import { readManifest, readModelFile, readWrongVersions } from "../component/manifest.ts";
import { certificatePath } from "../component/modules.ts";
import { checkTableBytes } from "../connect/table-check.ts";
import { TABLE_JSON } from "../connect/table-format.ts";
import { TABLE_LEAN } from "../connect/table-lean.ts";
import { ALPHA_APPROVAL, checkObservedBytes } from "../connect/observed-check.ts";
import { OBSERVED_JSON } from "../connect/observed-format.ts";
import { OBSERVED_LEAN } from "../connect/observed-lean.ts";
import { verifyFrozen } from "../frozen/frozen-file.ts";
import { verifyApproval } from "../readback/approval.ts";
import { classOfComponentFile } from "../scan/file-class.ts";
import { scanLean, type FileClass } from "../scan/scan-lean.ts";
import { expectedDocs } from "../spec/expected-docs.ts";
import { readSpec } from "../spec/read-spec.ts";
import { checkSentences } from "../spec/sentences.ts";
import type { Check, GateName, Manifest, ModelFile, WrongVersions } from "../types.ts";
import { compareCodeUnits } from "../util/paths.ts";
import { answerSlots } from "./audit-request.ts";
import type { ComponentRead } from "./component-inputs.ts";
import { count, firstOf, notRun } from "./detail.ts";
import { textOf } from "./inputs.ts";

/** A wrong version's name becomes part of a check id (`wrong:<name>`), and the auditor's ids hold no prime. */
const WRONG_NAME_IN_AN_ID = /^[A-Za-z][A-Za-z0-9_]{0,99}$/;

const CERTIFICATE_FILE = /^Certs\/[^/]+\.lean$/;

/**
 * The certificate files model.json does not call for: one problem line each. model.json calls for
 * one file per question, for the full machine and for each switch. Any other file under Certs/
 * would be compiled and audited with no statement to hold it to, so it is not let through.
 */
export function strayCertificates(listed: readonly ComponentFile[], model: ModelFile): string[] {
  const called = new Set(answerSlots(model).map((slot) => certificatePath(slot.question, slot.without)));
  return listed
    .map((file) => file.path)
    .filter((path) => CERTIFICATE_FILE.test(path) && !called.has(path))
    .sort(compareCodeUnits)
    .map((path) => `${path} matches no question and machine of model.json (run evidence.ts again, which removes it, or delete it)`);
}

/**
 * `layout`: the folder holds nothing the closed world forbids, every file could be read, and
 * lakefile.toml is the generated text. For the evidence gate, which passes its model: Certs/
 * holds no certificate that model.json does not call for.
 */
export function layoutCheck(read: ComponentRead, component: string, snapshotDir: string, snapshotFiles: readonly ComponentFile[], model: ModelFile | null = null): Check {
  const problems = [...read.walkProblems, ...read.readProblems];
  const lakefile = checkLakefile(snapshotDir, component, snapshotFiles);
  if (!lakefile.ok) problems.push(lakefile.detail);
  if (model !== null) problems.push(...strayCertificates(read.listed, model));
  return problems.length === 0
    ? { id: "layout", ok: true, detail: `${count(read.listed.length, "file")}, all allowed; lakefile.toml is the generated text` }
    : { id: "layout", ok: false, detail: firstOf(problems) };
}

export type Manifests = {
  readonly check: Check;
  readonly manifest: Manifest | null;
  readonly wrong: WrongVersions | null;
  /** The evidence gate's model; null for the proof gate and when model.json is missing or unreadable. */
  readonly model: ModelFile | null;
};

/** `manifest`: factory.json and wrong.json parse strictly; for the evidence gate model.json is there and parses strictly too. */
export function manifestCheck(snapshotDir: string, gate: GateName): Manifests {
  const problems: string[] = [];
  const manifest = readManifest(snapshotDir);
  if (!manifest.ok) problems.push(...manifest.problems);
  const wrongRead = readWrongVersions(snapshotDir);
  let wrong: WrongVersions | null = null;
  if (!wrongRead.ok) problems.push(...wrongRead.problems);
  else {
    const badNames = wrongRead.value.wrong.flatMap((entry, index) =>
      WRONG_NAME_IN_AN_ID.test(entry.name) ? [] : [`wrong.json: wrong[${index}].name must be letters, digits and underscore, at most 100 characters, to be part of a check id`],
    );
    problems.push(...badNames);
    if (badNames.length === 0) wrong = wrongRead.value;
  }
  let model: ModelFile | null = null;
  if (gate === "evidence") {
    const read = readModelFile(snapshotDir);
    if (!read.ok) problems.push(...read.problems);
    else if (read.value === null) problems.push("model.json is missing: the evidence gate has no question to check");
    else model = read.value;
  }
  const m = manifest.ok ? manifest.value : null;
  if (problems.length > 0 || m === null || wrong === null) {
    return { check: { id: "manifest", ok: false, detail: firstOf(problems.length > 0 ? problems : ["factory.json or wrong.json could not be read"]) }, manifest: m, wrong, model };
  }
  const parts = [
    `factory.json: ${count(m.goals.length, "goal")}, ${m.bridge === null ? "no bridge" : "a bridge"}, ${count(m.frozen.length, "frozen path")}`,
    `wrong.json: ${count(wrong.wrong.length, "wrong version")}`,
  ];
  if (model !== null) parts.push(`model.json: ${count(model.questions.length, "question")}, ${count(model.switches.length, "switch", "switches")}`);
  return { check: { id: "manifest", ok: true, detail: parts.join("; ") }, manifest: m, wrong, model };
}

/** `frozen`: frozen.sha256 parses strictly, lists exactly the manifest's frozen paths, and every hash matches. */
export function frozenCheck(snapshotDir: string, manifest: Manifest | null): Check {
  if (manifest === null) return { id: "frozen", ok: false, detail: notRun(["manifest"]) };
  const verified = verifyFrozen(snapshotDir, manifest);
  return { id: "frozen", ok: verified.ok, detail: verified.detail };
}

/**
 * `approval`: approval.json is there, parses strictly, lists the files and hashes frozen.sha256
 * lists, and holds for every goal a reading made against the frozen Spec.lean that was `same` or
 * kept by the person. It shows that the freeze tool wrote the two records together. It does not
 * show that the person it names was asked: the tool records the name it is given.
 */
export function approvalCheck(snapshotDir: string): Check {
  const verified = verifyApproval(snapshotDir);
  return { id: "approval", ok: verified.ok, detail: verified.detail };
}

/** `sentences`: goals.md and world.md say word for word what the keyword lines of Spec.lean say. */
export function sentencesCheck(snapshotDir: string): Check {
  const checked = checkSentences(snapshotDir);
  return { id: "sentences", ok: checked.ok, detail: checked.detail };
}

/**
 * The doc string Lean must have stored for each constant under a keyword line of Spec.lean.
 * Empty when Spec.lean does not follow the grammar: then `sentences` has failed already and
 * there is no reading of the text to hold the compiled file to.
 */
export function expectedDocStrings(snapshotDir: string): Map<string, string[]> {
  const docs = new Map<string, string[]>();
  const spec = readSpec(snapshotDir);
  if (!spec.ok) return docs;
  for (const entry of expectedDocs(spec.value)) docs.set(entry.constant, [...(docs.get(entry.constant) ?? []), entry.doc]);
  return docs;
}

/**
 * The scan class of a component's Lean file: by its place in the folder, whatever factory.json
 * freezes. The edit hook calls this same function, so both report the same findings for a file.
 */
export function scanClass(path: string): FileClass {
  return classOfComponentFile(path);
}

/**
 * `scan`: no banned construct in any Lean file of the folder, by file class. Both gates scan
 * every Lean file, also the ones they do not compile. A file that is not UTF-8 is a finding.
 */
export function scanCheck(read: ComponentRead): Check {
  const paths = [...read.files.keys()].filter((path) => path.endsWith(".lean")).sort(compareCodeUnits);
  const findings: string[] = [];
  const filesWithFindings = new Set<string>();
  for (const path of paths) {
    const file = read.files.get(path);
    if (file === undefined) continue;
    const source = textOf(file);
    if (source === null) {
      findings.push(`${path}:1:1 lexical the file is not valid UTF-8`);
      filesWithFindings.add(path);
      continue;
    }
    for (const finding of scanLean(source, scanClass(path))) {
      findings.push(`${path}:${finding.line}:${finding.column} ${finding.rule} ${finding.message}`);
      filesWithFindings.add(path);
    }
  }
  if (findings.length === 0) return { id: "scan", ok: true, detail: `${count(paths.length, "Lean file")}, no banned construct` };
  const first = findings[0] ?? "";
  return { id: "scan", ok: false, detail: findings.length === 1 ? first : `${findings.length} findings in ${count(filesWithFindings.size, "file")}; first: ${first}` };
}

/**
 * `table`: Table.lean is, byte for byte, what the connect tool generates from connect/table.json.
 * A component with neither file passes: the table is optional. Judged on the bytes the gate read,
 * which are the bytes it compiles.
 */
export function tableCheck(read: ComponentRead): Check {
  const checked = checkTableBytes(read.files.get(TABLE_JSON)?.bytes ?? null, read.files.get(TABLE_LEAN)?.bytes ?? null);
  return { id: "table", ok: checked.ok, detail: checked.detail };
}

/**
 * `observed` (connect gate only): Observed.lean is, byte for byte, what the generator gives for
 * connect/observed.json and factory.json's implementation type; production's step is total on the
 * observed table; the abstraction the harness ran has the SHA-256 that connect/alpha.sha256 records;
 * and factory.json freezes that file, so the person approved it. Judged on the bytes the gate read.
 * It never runs production: whether the table is what production does is the CI re-run's.
 */
export function observedCheck(read: ComponentRead, manifest: Manifest | null): Check {
  const checked = checkObservedBytes(read.files.get(OBSERVED_JSON)?.bytes ?? null, read.files.get(OBSERVED_LEAN)?.bytes ?? null, read.files.get(ALPHA_APPROVAL)?.bytes ?? null, manifest?.implementationType ?? null);
  const problems = [...checked.problems];
  if (manifest !== null && !manifest.frozen.includes(ALPHA_APPROVAL)) problems.push(`factory.json does not freeze ${ALPHA_APPROVAL}: the person approves the abstraction at /freeze, with the goals`);
  if (problems.length === 0) return { id: "observed", ok: true, detail: checked.detail };
  return { id: "observed", ok: false, detail: firstOf(problems) };
}

/** The snapshot's files with the kinds the manifest gives them (a frozen path is `frozen`). */
export function snapshotFiles(snapshotDir: string, manifest: Manifest | null): ComponentFile[] {
  return listComponentFiles(snapshotDir, { frozen: manifest?.frozen ?? [] }).files;
}
