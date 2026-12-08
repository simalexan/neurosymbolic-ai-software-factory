// Asks every question of a component's model, of the full machine and of each machine with one
// switch removed (FACTORY.md, steps 10 to 12), and writes what Lean needs to check each answer:
// one certificate file per answer under Certs/ and the record evidence.json. Certificate files
// left from an earlier run that belong to no answer any more are removed.
// Its lines say "claims no" and "claims yes". Whether a claim holds is for the evidence gate.
// Usage: node .claude/factory/bin/evidence.ts <component> [--max-states <n>] [--components-dir <dir>]
// Exit:  0 every answer was written; 1 nothing was written because the model is broken or an
//        answer was refused (the state limit, evidence that fails the tool's own check), or a
//        file could not be written; 2 usage, no such component, or a component without a model.
import { listComponentFiles } from "../src/component/files.ts";
import { checkLakefile } from "../src/component/lakefile.ts";
import { allClaims } from "../src/evidence/all-claims.ts";
import { EVIDENCE_FILE } from "../src/evidence/evidence-file.ts";
import { openModel, parseMaxStates, type Outcome } from "../src/evidence/open-model.ts";
import { DEFAULT_MAX_STATES } from "../src/evidence/search.ts";
import { boundsLines, claimLine, count, machineLabel } from "../src/evidence/words.ts";
import { writeEvidence } from "../src/evidence/write-evidence.ts";

const USAGE = "usage: evidence.ts <component> [--max-states <n>] [--components-dir <dir>]\n";

type Request = { component: string; maxStates: number; componentsDir: string | undefined };

export function parseArgs(argv: readonly string[]): Request | null {
  let component: string | undefined;
  const options = new Map<string, string>();
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? "";
    if (arg === "--max-states" || arg === "--components-dir") {
      const value = argv[i + 1];
      if (value === undefined || options.has(arg)) return null;
      options.set(arg, value);
      i += 1;
    } else if (arg.startsWith("-") || component !== undefined) {
      return null;
    } else {
      component = arg;
    }
  }
  const limit = options.get("--max-states");
  const maxStates = limit === undefined ? DEFAULT_MAX_STATES : parseMaxStates(limit);
  if (component === undefined || maxStates === null) return null;
  return { component, maxStates, componentsDir: options.get("--components-dir") };
}

function text(lines: readonly string[]): string {
  return lines.map((line) => `${line}\n`).join("");
}

export async function run(argv: readonly string[]): Promise<Outcome> {
  const request = parseArgs(argv);
  if (request === null) return { code: 2, stdout: "", stderr: USAGE };
  const { component } = request;
  const opened = await openModel("evidence", component, request.componentsDir);
  if (!opened.ok) return opened.outcome;

  const { claims, failures } = allClaims(opened.loaded, request.maxStates);
  const asked = claims.length + failures.length;
  if (failures.length > 0) {
    // All or nothing: a folder with certificates for some answers and stale ones for the rest would read as complete.
    const lines = failures.map((failure) => `FAIL ${failure.question} ${machineLabel(failure.without)}: ${failure.problem}`);
    lines.push(`EVIDENCE not written: ${failures.length} of ${count(asked, "answer")} refused`);
    return { code: 1, stdout: text(lines), stderr: "" };
  }

  const written = writeEvidence(opened.dir, component, claims);
  const removed = written.removed.map((path) => `removed ${path} (left from an earlier run)`);
  if (written.problems.length > 0) {
    // No "claims" line here: a line that names a certificate file would read as if the file were there.
    const lines = [...removed, ...written.problems.map((problem) => `FAIL write ${problem}`), "EVIDENCE incomplete: not every file could be written"];
    return { code: 1, stdout: text(lines), stderr: "" };
  }

  const lines = [...claims.map(claimLine), ...removed];
  lines.push(`EVIDENCE written for ${component}: ${count(claims.length, "certificate")} under Certs/ and ${EVIDENCE_FILE}`);
  lines.push(...boundsLines(opened.loaded.modelFile));
  lines.push("These are the search tool's claims. Run the evidence gate: only Lean's check of each certificate counts.");
  const lakefile = checkLakefile(opened.dir, component, listComponentFiles(opened.dir, { frozen: [] }).files);
  if (!lakefile.ok) lines.push(`note lakefile.toml is not the generated text for the Lean modules now present; run: node .claude/factory/bin/lakefile.ts ${component} --write`);
  return { code: 0, stdout: text(lines), stderr: "" };
}

export async function main(argv: readonly string[]): Promise<number> {
  const outcome = await run(argv);
  process.stdout.write(outcome.stdout);
  process.stderr.write(outcome.stderr);
  return outcome.code;
}

if (import.meta.main) {
  process.exitCode = await main(process.argv.slice(2));
}
