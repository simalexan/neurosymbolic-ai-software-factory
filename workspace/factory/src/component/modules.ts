// Which Lean modules each gate compiles, and how a certificate module is named.
import type { GateName } from "../types.ts";
import { compareCodeUnits } from "../util/paths.ts";
import { classifyPath } from "./closed-world.ts";
import type { ComponentFile } from "./files.ts";

/** The proof gate's modules. Each is compiled when its file is present; Table is the only optional one by design. */
export const PROOF_MODULES: readonly string[] = ["Spec", "Check", "Bridge", "Impl", "Proofs", "Verdict", "Wrong", "Table"];

/** The connect gate's modules: the frozen goals, the bridge, production's observed step and the proofs about it. Nothing of Impl. */
export const CONNECT_MODULES: readonly string[] = ["Spec", "Bridge", "Observed", "ObservedProofs"];

const CERTIFICATE_PREFIX = "Certs.";

/**
 * The modules a gate compiles, sorted by code unit: the modules of the listed files, filtered by
 * gate. The proof gate takes Spec, Bridge, Impl, Proofs, Verdict, Wrong and Table; the evidence
 * gate adds Model and every Certs.* module; the connect gate takes Spec, Bridge, Observed and
 * ObservedProofs and nothing else. Only files that exist are listed, so a missing Spec or Verdict
 * shows up later as a failed obligation, not as a Lake error about a missing file.
 */
export function componentModules(files: readonly ComponentFile[], gate: GateName): string[] {
  const modules = new Set<string>();
  for (const file of files) {
    const name = file.leanModule;
    if (name === null) continue;
    if (gate === "connect") {
      if (CONNECT_MODULES.includes(name)) modules.add(name);
      continue;
    }
    const forProof = PROOF_MODULES.includes(name);
    const forEvidenceOnly = name === "Model" || name.startsWith(CERTIFICATE_PREFIX);
    if (forProof || (gate === "evidence" && forEvidenceOnly)) modules.add(name);
  }
  return [...modules].sort(compareCodeUnits);
}

/** Every module of the listed files that some gate compiles, sorted: the evidence gate's and the connect gate's together. For the folder's lakefile and the developer's build. */
export function everyGateModule(files: readonly ComponentFile[]): string[] {
  return [...new Set([...componentModules(files, "evidence"), ...componentModules(files, "connect")])].sort(compareCodeUnits);
}

/**
 * The modules an auditor treats as the person's approved statements, sorted: the Lean files that
 * are goal files by their place in the folder, which is Spec.lean. What factory.json freezes
 * besides does not count. A frozen Impl.lean is held to its hash, and it is still code a writer
 * wrote: as a frozen module the auditor would stop looking at its flags and its extension tables,
 * and would let an approved statement be declared in it. The scan goes by place for the same reason.
 */
export function frozenModules(files: readonly ComponentFile[]): string[] {
  const modules = files.flatMap((file) => (file.leanModule !== null && classifyPath(file.path)?.kind === "frozen" ? [file.leanModule] : []));
  return [...new Set(modules)].sort(compareCodeUnits);
}

function certificateStem(question: string, without: string | null): string {
  return `${question}_${without ?? "all"}`;
}

/** For example ("Q1", null) is "Certs.Q1_all" and ("Q1", "dedupe") is "Certs.Q1_dedupe". */
export function certificateModule(question: string, without: string | null): string {
  return `${CERTIFICATE_PREFIX}${certificateStem(question, without)}`;
}

/** The certificate's file, relative to the component folder, for example "Certs/Q1_all.lean". */
export function certificatePath(question: string, without: string | null): string {
  return `Certs/${certificateStem(question, without)}.lean`;
}
