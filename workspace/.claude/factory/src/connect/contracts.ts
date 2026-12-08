// Step 14, as a listing: which contract test files exist for which assumption.
//
// A contract test is a file connect/contracts/<name>.test.ts whose first line is
// `// Assumption: <sentence>`, the sentence word for word as in an `Assumption:` line of Spec.lean.
//
// WHAT A LISTING SHOWS: that such a file exists. It does not show that the file tests the
// sentence, that it was ever run, or that the real service passed it. Contract tests run against
// the real service; nothing in this kit runs them, and the gate never does.
import { lstatSync, readdirSync, type Dirent } from "node:fs";
import { join } from "node:path";
import { classifyPath } from "../component/closed-world.ts";
import { printable } from "../component/control-chars.ts";
import { readTextFile } from "../component/read-text.ts";
import { isSafeRelativePath } from "../component/safe-path.ts";
import type { SpecLine } from "../spec/parse-spec.ts";
import { compareCodeUnits } from "../util/paths.ts";

export const CONTRACTS_DIR = "connect/contracts";
export const FIRST_LINE_PREFIX = "// Assumption: ";

export type ContractTest = {
  /** Relative to the component folder, for example "connect/contracts/repeats.test.ts". */
  path: string;
  /** The sentence its first line names, or null when the first line does not have the form. */
  sentence: string | null;
};

export type AssumptionCoverage = {
  sentence: string;
  /** The declaration the `Assumption:` line sits above, as the text of Spec.lean suggests it. */
  declaration: string | null;
  /** The 1-based line of the `Assumption:` line in Spec.lean. */
  line: number;
  /** The contract test files that name this sentence, sorted. */
  tests: string[];
};

export type ContractCoverage = {
  /** Every assumption, in the order of Spec.lean. One with an empty `tests` list has no contract test. */
  assumptions: AssumptionCoverage[];
  /** One line per file that names no assumption and per thing in the folder that is not a contract test. */
  problems: string[];
  /** How many contract test files name an assumption. */
  testCount: number;
  /** True when every assumption has at least one test file and `problems` is empty. */
  ok: boolean;
};

function show(name: string): string {
  return isSafeRelativePath(name) ? name : printable(JSON.stringify(name));
}

/** The contract test files of the component in `dir`, sorted by path, and what else sits in that folder. */
export function listContractTests(dir: string): { tests: ContractTest[]; problems: string[] } {
  const tests: ContractTest[] = [];
  const problems: string[] = [];
  const folder = join(dir, CONTRACTS_DIR);
  let entries: Dirent[];
  try {
    const stat = lstatSync(folder);
    if (!stat.isDirectory()) return { tests, problems: [`${CONTRACTS_DIR} is not a folder (or is a symlink)`] };
    entries = readdirSync(folder, { withFileTypes: true });
  } catch (error) {
    const code = (error as NodeJS.ErrnoException | null)?.code;
    // No folder is no test, not a problem of its own: each assumption then reports that it has none.
    return { tests, problems: code === "ENOENT" || code === "ENOTDIR" ? [] : [`${CONTRACTS_DIR} cannot be listed`] };
  }
  entries.sort((a, b) => compareCodeUnits(a.name, b.name));
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const path = `${CONTRACTS_DIR}/${entry.name}`;
    if (entry.isSymbolicLink() || !entry.isFile()) {
      problems.push(`${CONTRACTS_DIR}/${show(entry.name)} is not a regular file`);
    } else if (classifyPath(path) === null) {
      problems.push(`${CONTRACTS_DIR}/${show(entry.name)} is not a contract test: the name must end in .test.ts and hold letters, digits, dot, dash and underscore only`);
    } else {
      const file = readTextFile(join(dir, path), path);
      if (file.kind !== "text") {
        problems.push(file.kind === "absent" ? `${path} disappeared while it was read` : file.problem);
        continue;
      }
      const newline = file.text.indexOf("\n");
      const firstLine = newline === -1 ? file.text : file.text.slice(0, newline);
      // With a carriage return the sentence would differ from every assumption by one unseen character.
      if (firstLine.endsWith("\r")) problems.push(`${path}: the first line ends with a carriage return (line ends must be LF)`);
      else tests.push({ path, sentence: firstLine.startsWith(FIRST_LINE_PREFIX) ? firstLine.slice(FIRST_LINE_PREFIX.length) : null });
    }
  }
  return { tests, problems };
}

/**
 * Each assumption with the contract test files that name it, and every reason the listing is not
 * complete. Sentences are compared exactly: same characters, same spaces, same case.
 */
export function contractCoverage(dir: string, assumptions: readonly SpecLine[]): ContractCoverage {
  const listed = listContractTests(dir);
  const problems = [...listed.problems];
  const coverage: AssumptionCoverage[] = assumptions.map((assumption) => ({
    sentence: assumption.sentence,
    declaration: assumption.declaration,
    line: assumption.line,
    tests: listed.tests.filter((test) => test.sentence === assumption.sentence).map((test) => test.path),
  }));
  let testCount = 0;
  for (const test of listed.tests) {
    if (test.sentence === null) problems.push(`${test.path}: the first line is not "${FIRST_LINE_PREFIX}<sentence>"`);
    else if (!assumptions.some((assumption) => assumption.sentence === test.sentence)) problems.push(`${test.path}: its first line names a sentence that is not an "Assumption:" line of Spec.lean`);
    else testCount += 1;
  }
  return { assumptions: coverage, problems, testCount, ok: problems.length === 0 && coverage.every((entry) => entry.tests.length > 0) };
}
